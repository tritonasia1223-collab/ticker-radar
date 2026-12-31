// Signed, append-only private snapshots. No source audio is removed or rewritten.
import 'dotenv/config';
import {config} from 'dotenv';
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {put,head,get,BlobNotFoundError} from '@vercel/blob';
import {withMeetings} from '../server/meetings/storage.js';
import {exportBackup,verifyBackup} from '../server/meetings/backup.js';
for(const path of ['.env.local','.env.meetings-worker.local'])config({path});
if(!process.env.BLOB_READ_WRITE_TOKEN||!process.env.MEETINGS_ADMIN_SECRET)throw Error('BACKUP_STORAGE_OR_SIGNING_KEY_MISSING');
const ids=await withMeetings(repo=>repo.sql.unsafe(`SELECT id FROM meeting_meetings WHERE purged_at IS NULL ORDER BY id`));
const files=[];
for(let offset=0;offset<ids.length;offset+=25){
 const snapshot=await withMeetings(repo=>exportBackup(repo.sql,ids.slice(offset,offset+25).map(row=>row.id)));
 const contentHash=createHash('sha256').update(JSON.stringify({meetings:snapshot.backup.meetings,transcriptionQualitySettings:snapshot.backup.transcriptionQualitySettings??null})).digest('hex');
 const path=`meeting-backups/${new Date().toISOString().slice(0,10)}/${contentHash}.json`;
 let exists=false;try{await head(path);exists=true;}catch(error){if(!(error instanceof BlobNotFoundError))throw error;}
 if(!exists)await put(path,JSON.stringify(snapshot),{access:'private',addRandomSuffix:false,allowOverwrite:false,contentType:'application/json'});
 const saved=await get(path,{access:'private',useCache:false});if(!saved||saved.statusCode!==200)throw Error('BACKUP_READBACK_FAILED');
 const stored=JSON.parse(await new Response(saved.stream).text());verifyBackup(stored);
 if(createHash('sha256').update(JSON.stringify({meetings:stored.backup.meetings,transcriptionQualitySettings:stored.backup.transcriptionQualitySettings??null})).digest('hex')!==contentHash)throw Error('BACKUP_CONTENT_MISMATCH');
 files.push({path,meetings:stored.backup.meetings.length,transcriptVersions:stored.backup.meetings.reduce((n:number,m:any)=>n+m.recordings.reduce((k:number,r:any)=>k+r.transcripts.length,0),0),existing:exists,verified:true});
}
await mkdir('output',{recursive:true});
const result={at:new Date().toISOString(),private:true,appendOnly:true,files,originalAudioUntouched:true};
await writeFile('output/meeting-transcript-backup-latest.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));

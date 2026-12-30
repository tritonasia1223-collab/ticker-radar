import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {ffmpeg,runMedia,probeAudio,splitAudio,workerDirectory} from '../server/meetings/media.js';
const directory=await workerDirectory(randomUUID());try{
 const file=join(directory.path,'silent.flac');await runMedia(ffmpeg(),['-v','error','-f','lavfi','-i','anullsrc=r=16000:cl=mono','-t','1201','-c:a','flac',file]);
 const digest=createHash('sha256').update(await readFile(file)).digest('hex'),probe=await probeAudio(file,'silent.flac');assert.equal(probe.durationMs,1201000);
 const parts=await splitAudio(file,probe.durationMs,directory.path);assert.ok(parts.length>=3);let covered=0;for(const part of parts){assert.equal(part.offsetMs,covered);covered+=part.durationMs;assert.ok((await stat(part.file)).size<24*1024*1024);const actual=await probeAudio(part.file,'chunk.flac');assert.ok(Math.abs(actual.durationMs-part.durationMs)<2);}assert.equal(covered,probe.durationMs);assert.equal(createHash('sha256').update(await readFile(file)).digest('hex'),digest);
 await assert.rejects(()=>probeAudio(file,'disguised.mp3'),/AUDIO_CONTAINER_MISMATCH/);console.log('PASS: actual FFmpeg 20-minute silent media partition + continuous offsets + bounded chunk sizes + unchanged original + container mismatch rejection');
}finally{await directory.close();}

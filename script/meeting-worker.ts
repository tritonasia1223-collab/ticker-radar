import {readFile,access} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {config,parse} from 'dotenv';
import {withMeetings} from '../server/meetings/storage.js';
import {sweepAutomaticSpeech,speechProviderConfigured} from '../server/meetings/automatic.js';
import {processNext,cleanupWorker} from '../server/meetings/processor.js';
import {ffmpeg,ffprobe} from '../server/meetings/media.js';
config({path:process.env.DOTENV_CONFIG_PATH||'.env'});
const allowed=/^(DATABASE_URL|BLOB_READ_WRITE_TOKEN|OPENAI_API_KEY|OPENAI_CHAT_MODEL|GEMINI_TOKEN|GEMINI_API_KEY|ANTHROPIC_API_KEY|CLOVA_SPEECH_SECRET|CLOVA_SPEECH_INVOKE_URL|MEETINGS_[A-Z_]+|MEETING_[A-Z_]+|FFMPEG_PATH|FFPROBE_PATH|ARCHIVE_PUBLIC_ORIGIN)$/;
for(const file of ['.env.local','.env.meetings-worker.local','.env.meeting-worker',...(process.env.MEETING_ENV_FILE?[process.env.MEETING_ENV_FILE]:[])]){try{const entries=parse(await readFile(resolve(file),'utf8'));for(const [key,value] of Object.entries(entries))if(allowed.test(key)&&value&&value!=='[SENSITIVE]'&&!process.env[key])process.env[key]=value;}catch{}}
const once=process.argv.includes('--once'),drain=process.argv.includes('--drain'),deadline=Date.now()+Number(process.env.MEETING_WORKER_MINUTES||20)*60000,owner=(process.env.GITHUB_ACTIONS?'github:':'local:')+randomUUID();
let stopping=false;process.once('SIGINT',()=>{stopping=true;});process.once('SIGTERM',()=>{stopping=true;});
let wake:(()=>void)|undefined;process.stdin.on('data',data=>{if(String(data).trim()==='stop'){stopping=true;wake?.();}});
const tools=await Promise.all([access(ffmpeg()).then(()=>true,()=>false),access(ffprobe()).then(()=>true,()=>false)]);
const usable=(key:string|undefined)=>!!key&&!/SENSITIVE|REDACTED|PLACEHOLDER/i.test(key);
const capabilities={media:tools.every(Boolean),transcription:{openai:usable(process.env.OPENAI_API_KEY),gemini:usable(process.env.GEMINI_TOKEN||process.env.GEMINI_API_KEY),clova:!!(process.env.CLOVA_SPEECH_SECRET&&process.env.CLOVA_SPEECH_INVOKE_URL)},analysis:usable(process.env.OPENAI_API_KEY)||usable(process.env.ANTHROPIC_API_KEY),mode:process.env.GITHUB_ACTIONS?'scheduled':'continuous'};
const health=()=>withMeetings(repo=>repo.sql.unsafe(`INSERT INTO meeting_worker_health(id,last_seen,capabilities) VALUES($1,clock_timestamp(),$2) ON CONFLICT(id) DO UPDATE SET last_seen=excluded.last_seen,capabilities=excluded.capabilities`,[process.env.GITHUB_ACTIONS?'github-actions':owner,repo.sql.json(capabilities)]));
await health();await withMeetings(repo=>sweepAutomaticSpeech(repo.sql,speechProviderConfigured()));const heartbeat=setInterval(()=>{void health().catch(()=>{});},30000);let cleaned=0,swept=Date.now();
try{while(!stopping&&(!drain||Date.now()<deadline)){if(Date.now()-swept>30000){await withMeetings(repo=>sweepAutomaticSpeech(repo.sql,speechProviderConfigured()));swept=Date.now();}const result=await processNext(owner);if(result)console.log(JSON.stringify(result));if(Date.now()-cleaned>60000){await cleanupWorker();cleaned=Date.now();}if(once)break;if(drain&&!result){const [pending]=await withMeetings(repo=>repo.sql.unsafe(`SELECT EXISTS(SELECT 1 FROM meeting_jobs WHERE state IN('queued','waiting') AND next_run<=now()+interval '30 seconds' AND (type<>'transcribe' OR inputs->>'provider' IS DISTINCT FROM 'gemini' OR $2::boolean) AND (type<>'transcribe' OR inputs->>'provider' IS DISTINCT FROM 'openai' OR $3::boolean) AND ($1::uuid[] IS NULL OR id=ANY($1::uuid[]))) AS soon`,[process.env.MEETING_WORKER_JOB_IDS?repo.sql.array(process.env.MEETING_WORKER_JOB_IDS.split(',').map(id=>id.trim()),2950):null,capabilities.transcription.gemini,capabilities.transcription.openai]));if(!pending.soon)break;}if(!result)await new Promise<void>(ok=>{const timer=setTimeout(()=>{wake=undefined;ok();},5000);wake=()=>{clearTimeout(timer);wake=undefined;ok();};});}}
finally{clearInterval(heartbeat);if(!process.env.GITHUB_ACTIONS)await withMeetings(repo=>repo.sql.unsafe(`DELETE FROM meeting_worker_health WHERE id=$1`,[owner]));}

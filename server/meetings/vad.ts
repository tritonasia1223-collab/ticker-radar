// Worker only: the recording never leaves the machine for VAD inference.
import * as ort from 'onnxruntime-node';
import {createHash} from 'node:crypto';
import {readFile,open,stat} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {ffmpeg,runMedia} from './media.js';
import {unionRanges,type TimeRange} from '../../shared/meeting-quality.js';
export const VAD_MODEL_SHA256='f6f4407b41e05e277e7f5cfd9b9ae957b1dfe763c6076a934734c0b448e09b31';
export const VAD_CONFIG={model:'silero-vad',upstreamCommit:'446da2ad95fc90d67a3b12e12ea3f5410b9b3ec4',modelSha256:VAD_MODEL_SHA256,sampleRate:16000,frameSamples:512,threshold:.5,negativeThreshold:.35,minSpeechMs:250,minSilenceMs:128,paddingMs:64};
let session:Promise<ort.InferenceSession>|undefined;
async function loadModel(){const path=resolve('models/silero-vad/silero_vad.onnx');const bytes=await readFile(path);if(createHash('sha256').update(bytes).digest('hex')!==VAD_MODEL_SHA256)throw Error('VAD_MODEL_HASH_MISMATCH');return ort.InferenceSession.create(bytes,{executionProviders:['cpu'],intraOpNumThreads:1,interOpNumThreads:1});}
export async function detectSpeech(file:string,directory:string,onProgress?:(fraction:number)=>void){
 const pcm=join(directory,'vad-'+Date.now()+'.f32');
 await runMedia(ffmpeg(),['-hide_banner','-nostdin','-threads','1','-v','error','-xerror','-i',file,'-map','0:a:0','-ac','1','-ar','16000','-f','f32le','-y',pcm],30*60000);
 const size=(await stat(pcm)).size;if(!size||size%4)throw Error('VAD_DECODE_INVALID');
 session??=loadModel();const model=await session,sr=new ort.Tensor('int64',BigInt64Array.of(16000n),[]);
 let state:ort.Tensor=new ort.Tensor('float32',new Float32Array(256),[2,1,128]);let context=new Float32Array(64),activeStart:number|null=null,silenceStart:number|null=null;
 const spans:TimeRange[]=[],handle=await open(pcm,'r'),buffer=Buffer.alloc(512*4);let position=0,frames=0;
 try{while(position<size){buffer.fill(0);const {bytesRead}=await handle.read(buffer,0,buffer.length,position);if(!bytesRead)break;
   const input=new Float32Array(576);input.set(context);for(let i=0;i<bytesRead/4;i++)input[i+64]=buffer.readFloatLE(i*4);context=input.slice(512);
   const output=await model.run({input:new ort.Tensor('float32',input,[1,576]),state,sr});state=output.stateN as ort.Tensor;
   const probability=Number(output.output.data[0]),at=position/4/16,until=Math.min(size,position+bytesRead)/4/16;
   if(probability>=.5){if(activeStart===null)activeStart=at;silenceStart=null;}
   else if(probability<.35&&activeStart!==null){silenceStart??=at;if(until-silenceStart>=128){if(silenceStart-activeStart>=250)spans.push({start_ms:Math.max(0,Math.round(activeStart-64)),end_ms:Math.min(Math.round(size/64),Math.round(silenceStart+64))});activeStart=null;silenceStart=null;}}
   position+=bytesRead;if(++frames%2000===0)onProgress?.(position/size);
  }
  const durationMs=size/64;if(activeStart!==null&&durationMs-activeStart>=250)spans.push({start_ms:Math.max(0,Math.round(activeStart-64)),end_ms:Math.round(durationMs)});
  return {configuration:VAD_CONFIG,decodedDurationMs:durationMs,speech:unionRanges(spans),speechMs:unionRanges(spans).reduce((n,s)=>n+s.end_ms-s.start_ms,0),frames};
 }finally{await handle.close();}
}

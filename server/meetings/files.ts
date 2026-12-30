import type {Response} from 'express';
import {issueSignedToken,presignUrl,getDownloadUrl} from '@vercel/blob';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {resolve,sep} from 'node:path';
export async function sendArchiveFile(res:Response,item:{objectPath:string;mode:string;name:string}){res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});if(item.mode==='local'){const root=resolve(process.env.MEETINGS_LOCAL_DIR||'.local/meetings'),file=resolve(root,item.objectPath);if(!file.startsWith(root+sep))throw new Error('INVALID_OBJECT_PATH');res.attachment(item.name);await new Promise<void>((ok,fail)=>res.sendFile(file,{cacheControl:false},error=>error?fail(error):ok()));}else{const token=await issueSignedToken({pathname:item.objectPath,operations:['get'],validUntil:Date.now()+15*60000}),{presignedUrl}=await presignUrl(token,{operation:'get',pathname:item.objectPath,access:'private'});res.redirect(307,getDownloadUrl(presignedUrl));}}
export async function streamText(res:Response,text:string,type='text/plain; charset=utf-8'){res.type(type);res.flushHeaders();const bytes=Buffer.from(text,'utf8');async function* chunks(){for(let i=0;i<bytes.length;i+=64*1024)yield bytes.subarray(i,i+64*1024);}await pipeline(Readable.from(chunks()),res);}

export async function sendRecordingFile(res:Response,item:{objectPath:string;mode:string;originalName:string;contentType:string},download=false){
 res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Access-Control-Allow-Origin':'*','Access-Control-Expose-Headers':'Content-Length,Content-Range,Accept-Ranges,Content-Disposition'});
 if(item.mode==='local'){if(process.env.VERCEL||process.env.DEPLOY_TARGET==='vercel'||process.env.NODE_ENV==='production'){res.status(404).json({error:'원본을 찾을 수 없습니다.'});return;}const root=resolve(process.env.MEETINGS_LOCAL_DIR||'.local/meetings'),file=resolve(root,item.objectPath);if(!file.startsWith(root+sep))throw new Error('INVALID_OBJECT_PATH');res.type(item.contentType);if(download)res.attachment(item.originalName);await new Promise<void>((ok,fail)=>res.sendFile(file,{cacheControl:false},error=>error?fail(error):ok()));return;}
 const token=await issueSignedToken({pathname:item.objectPath,operations:['get'],validUntil:Date.now()+15*60000}),{presignedUrl}=await presignUrl(token,{operation:'get',pathname:item.objectPath,access:'private'});res.redirect(302,download?getDownloadUrl(presignedUrl):presignedUrl);
}

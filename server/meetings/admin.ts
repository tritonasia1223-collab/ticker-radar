import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import type {Request,Response} from 'express';
import {withMeetings} from './storage.js';
import {fail} from './workflow.js';
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
export async function rateLimit(req:Request,res:Response,scope:string,max=120,seconds=60,bytes=0,maxBytes=Infinity){
  if(process.env.MEETINGS_TEST_SCHEMA)return;
  const raw=String(req.headers['x-vercel-forwarded-for']??req.headers['x-forwarded-for']??req.socket.remoteAddress??'unknown').slice(0,256),identity=hash(scope+':'+raw),window=Math.floor(Date.now()/1000/seconds)*seconds;
  const row=await withMeetings(async repo=>(await repo.sql.unsafe(`INSERT INTO meeting_rate_limits(scope,identity,window_at,hits,bytes) VALUES($1,$2,$3,1,$4) ON CONFLICT(scope,identity,window_at) DO UPDATE SET hits=meeting_rate_limits.hits+1,bytes=meeting_rate_limits.bytes+$4 WHERE meeting_rate_limits.hits<$5 AND meeting_rate_limits.bytes+$4<=$6 RETURNING hits`,[scope,identity,window,bytes,max,Number.isFinite(maxBytes)?maxBytes:Number.MAX_SAFE_INTEGER]))[0]);
  if(!row){res.set('Retry-After',String(Math.max(1,window+seconds-Math.floor(Date.now()/1000))));throw fail(429,'RATE_LIMITED','요청 한도를 넘었습니다. 잠시 후 다시 시도하세요.');}
}
const validKey=(key:unknown)=>{const expected=process.env.MEETINGS_ADMIN_SECRET;if(!expected||expected.length<32||typeof key!=='string'||key.length>512)return false;return timingSafeEqual(Buffer.from(hash(key)),Buffer.from(hash(expected)));};
export function sameOrigin(req:Request){const origin=req.get('origin');if(!origin)return false;try{return new URL(origin).host===req.get('host')||origin===process.env.ARCHIVE_PUBLIC_ORIGIN;}catch{return false;}}
export async function adminSession(req:Request){
  const header=req.get('x-meeting-admin');if(header&&validKey(header))return true;
  const token=/(?:^|;\s*)fiscus_meeting_admin=([^;]+)/.exec(req.headers.cookie??'')?.[1];if(!token||token.length>128)return false;
  const rows=await withMeetings(repo=>repo.sql.unsafe(`SELECT token_hash FROM meeting_admin_sessions WHERE token_hash=$1 AND expires_at>now()`,[hash(token)]));return rows.length===1;
}
export async function requireAdmin(req:Request){if(!await adminSession(req))throw fail(401,'ADMIN_REQUIRED','관리 모드를 먼저 열어주세요.');if(!['GET','HEAD'].includes(req.method)&&!req.get('x-meeting-admin')&&!sameOrigin(req))throw fail(403,'ORIGIN_REQUIRED','이 사이트의 관리 화면에서 요청하세요.');}
export async function openAdmin(req:Request,res:Response){await rateLimit(req,res,'admin-login',10,3600);if(!sameOrigin(req))throw fail(403,'ORIGIN_REQUIRED','이 사이트에서 관리 모드를 열어주세요.');if(!validKey(req.body?.key))throw fail(process.env.MEETINGS_ADMIN_SECRET?401:503,'ADMIN_KEY_REQUIRED','관리키를 확인하세요. 서버에 관리키가 설정되어 있어야 합니다.');const token=randomBytes(32).toString('base64url');await withMeetings(repo=>repo.sql.unsafe(`INSERT INTO meeting_admin_sessions(token_hash,expires_at) VALUES($1,now()+interval '7 days')`,[hash(token)]));res.cookie('fiscus_meeting_admin',token,{httpOnly:true,secure:!!process.env.VERCEL||req.secure,sameSite:'strict',path:'/api/meetings',maxAge:7*86400000});res.json({admin:true});}
export async function closeAdmin(req:Request,res:Response){await requireAdmin(req);const token=/(?:^|;\s*)fiscus_meeting_admin=([^;]+)/.exec(req.headers.cookie??'')?.[1];if(token)await withMeetings(repo=>repo.sql.unsafe(`DELETE FROM meeting_admin_sessions WHERE token_hash=$1`,[hash(token)]));res.clearCookie('fiscus_meeting_admin',{path:'/api/meetings'});res.json({admin:false});}

import type {Express,Request,Response} from 'express';
import {z} from 'zod';
import {withMeetings} from './storage.js';
import {readMeeting,fail} from './workflow.js';
import {requireAdmin,rateLimit} from './admin.js';
import {archiveRoute,archiveOrigin} from '../archive/http.js';
import {semanticPolicy,saveSemanticPolicy,semanticPreview,queueSemantic} from './semantic.js';
import {readQuality,queueQuality,decideIssue,previewRepair,queueRepair,acceptRepair} from './quality.js';
const uuid=(value:unknown)=>z.string().uuid().parse(value);
export function registerQualityRoutes(app:Express){
 app.get('/api/meetings/quality/settings',archiveRoute(async(_req,res)=>res.json(await withMeetings(repo=>semanticPolicy(repo.sql)))));
 app.patch('/api/meetings/quality/settings',archiveRoute(async(req,res)=>{await requireAdmin(req);const input=z.object({version:z.number().int().positive(),doc:z.unknown(),confirmed:z.literal(true)}).strict().parse(req.body);res.json(await withMeetings(repo=>saveSemanticPolicy(repo.sql,input)));}));
 app.post('/api/meetings/:id/semantic/preview',archiveRoute(async(req,res)=>{await requireAdmin(req);const version=z.number().int().positive().parse(req.body.version);res.json(await withMeetings(repo=>semanticPreview(repo.sql,uuid(req.params.id),version)));}));
 app.post('/api/meetings/:id/semantic',archiveRoute(async(req,res)=>{await requireAdmin(req);const input=z.object({version:z.number().int().positive(),maximumApiUsd:z.number().positive().max(3),requestId:z.string().uuid(),confirmed:z.literal(true)}).strict().parse(req.body);res.status(202).json(await withMeetings(repo=>queueSemantic(repo.sql,uuid(req.params.id),input.version,input.maximumApiUsd,input.requestId)));}));

 const read=archiveRoute(async(req:Request,res:Response)=>{res.set('Access-Control-Allow-Origin','*');const id=uuid(req.params.id),version=req.query.version==null?null:z.coerce.number().int().positive().parse(req.query.version),cursor=z.coerce.number().int().nonnegative().max(1000000).parse(req.query.cursor??0),limit=z.coerce.number().int().min(1).max(200).parse(req.query.limit??100);
  const result=await withMeetings(async repo=>{await readMeeting(repo.sql,id);return readQuality(repo.sql,id,version,cursor,limit);});res.json({...result,next_url:result.next_cursor===null?null:`${archiveOrigin()}/api/v1/recordings/${id}/quality?version=${result.transcript_version}&cursor=${result.next_cursor}&limit=${limit}`});});
 app.get('/api/v1/recordings/:id/quality',read);app.get('/api/meetings/:id/quality',read);
 app.options('/api/v1/recordings/:id/quality',(_req,res)=>{res.set({'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET, HEAD, OPTIONS','Cache-Control':'no-store'});res.status(204).end();});
 app.post('/api/meetings/:id/quality',archiveRoute(async(req,res)=>{await requireAdmin(req);const id=uuid(req.params.id),input=z.object({version:z.number().int().positive()}).strict().parse(req.body);res.status(202).json(await withMeetings(async repo=>{await readMeeting(repo.sql,id);return queueQuality(repo.sql,id,input.version);}));}));
 app.patch('/api/meetings/:id/quality/issues/:issue',archiveRoute(async(req,res)=>{await requireAdmin(req);const id=uuid(req.params.id),input=z.object({requestId:z.string().uuid(),revision:z.number().int().positive(),status:z.enum(['normal','deferred','unresolved','resolved']),reason:z.string().trim().min(1).max(1000)}).strict().parse(req.body);res.json(await withMeetings(async repo=>{await readMeeting(repo.sql,id);return decideIssue(repo.sql,id,{...input,issueId:uuid(req.params.issue)});}));}));
 const range=z.object({baseVersion:z.number().int().positive(),start_ms:z.number().int().nonnegative(),end_ms:z.number().int().positive()});
 app.post('/api/meetings/:id/repairs/preview',archiveRoute(async(req,res)=>{await requireAdmin(req);const id=uuid(req.params.id),input=range.strict().parse(req.body);res.json(await withMeetings(repo=>previewRepair(repo.sql,id,input.baseVersion,input)));}));
 app.post('/api/meetings/:id/repairs',archiveRoute(async(req,res)=>{await requireAdmin(req);const id=uuid(req.params.id),input=range.extend({requestId:z.string().uuid(),issueIds:z.array(z.string().uuid()).max(50).optional(),estimatedMaximumApiUsd:z.number().positive().max(2),confirmed:z.literal(true)}).strict().parse(req.body);res.status(202).json(await withMeetings(repo=>queueRepair(repo.sql,id,input)));}));
 app.post('/api/meetings/:id/repairs/:job/accept',archiveRoute(async(req,res)=>{await requireAdmin(req);const id=uuid(req.params.id),input=z.object({requestId:z.string().uuid(),currentVersion:z.number().int().positive()}).strict().parse(req.body);res.json(await withMeetings(async repo=>{await readMeeting(repo.sql,id);return acceptRepair(repo.sql,id,{...input,jobId:uuid(req.params.job)});}));}));
 app.get('/api/meetings/:id/repairs/:job/compare',archiveRoute(async(req,res)=>{const id=uuid(req.params.id),jobId=uuid(req.params.job),cursor=z.coerce.number().int().nonnegative().max(1000000).parse(req.query.cursor??0),limit=100;
  const result=await withMeetings(async repo=>{await readMeeting(repo.sql,id);const [repair]=await repo.sql.unsafe('SELECT p.*,j.state AS job_state,j.error_code FROM meeting_transcript_repairs p JOIN meeting_jobs j ON j.id=p.job_id WHERE p.recording_id=$1 AND p.job_id=$2',[id,jobId]);if(!repair)throw fail(404,'REPAIR_NOT_FOUND','재전사 요청을 찾을 수 없습니다.');
   const rows=async(version:number|null)=>version?repo.sql.unsafe(`SELECT s.segment_id,s.seq,s.speaker,s.start_ms::float8 AS start_ms,s.end_ms::float8 AS end_ms,s.text FROM meeting_transcript_segments s JOIN meeting_transcript_versions v ON v.id=s.transcript_id WHERE v.recording_id=$1 AND v.version=$2 AND s.start_ms<$4 AND s.end_ms>$3 ORDER BY s.seq LIMIT $5 OFFSET $6`,[id,version,repair.request.window.start_ms,repair.request.window.end_ms,limit+1,cursor]):[];
   const before=await rows(Number(repair.base_version)),after=await rows(repair.candidate_version==null?null:Number(repair.candidate_version));return {...repair,before:before.slice(0,limit),after:after.slice(0,limit),next_cursor:before.length>limit||after.length>limit?cursor+limit:null};
  });res.json(result);
 }));
}

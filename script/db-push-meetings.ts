import "dotenv/config";
import postgres from 'postgres';
import {MeetingRepository} from '../server/meetings/storage.js';
if(!process.env.DATABASE_URL)throw new Error('DATABASE_URL is required');
const client=postgres(process.env.DATABASE_URL,{prepare:false,max:1,connect_timeout:10,onnotice:()=>{}});
try{await client.begin('isolation level read committed',async sql=>{await new MeetingRepository(sql).initialize();});console.log('회의 전용 스키마 추가·확장 완료 — 기존 원본/ID 보존, 연구 테이블 변경 없음');}
finally{await client.end({timeout:5});}

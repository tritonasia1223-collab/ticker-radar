import 'dotenv/config';
import express from 'express';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {readFile,mkdir,rm} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createServer} from 'node:http';
import {pathToFileURL} from 'node:url';
await mkdir('output',{recursive:true});const file=resolve('output/meeting-native-api-smoke.mjs');
const built=await build({entryPoints:['api/index.ts'],bundle:true,platform:'node',format:'esm',packages:'external',outfile:file,metafile:true,logLevel:'silent'});
assert.ok(!Object.keys(built.metafile.inputs).some(path=>/meetings\/(?:processor|media|providers|vad|quality-worker|semantic-worker|adaptive)\.ts$/.test(path)),'Worker code entered the serverless request graph');
process.env.MEETINGS_TEST_SCHEMA='meeting_test_native_transport_only';process.env.DEPLOY_TARGET='vercel';process.env.NODE_ENV='test';
const {default:handler}=await import(pathToFileURL(file).href);const app=express();app.use(express.json());app.use((req,res)=>{void handler(req,res);});const server=createServer(app);await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
try{const origin='http://127.0.0.1:'+server.address().port;const api=await fetch(origin+'/api/v1');assert.equal(api.status,200);assert.equal((await api.json()).archive_version,2);const mcp=await fetch(origin+'/api/mcp',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list',params:{}})});assert.equal(mcp.status,200);const tools=await mcp.json();assert.ok(tools.result.tools.some(t=>t.name==='get_transcript'));assert.ok(tools.result.tools.some(t=>t.name==='get_transcript_quality'));assert.ok(tools.result.tools.every(t=>t.annotations?.readOnlyHint));console.log('PASS: native serverless API/MCP module graph and HTTP startup; no worker/media binary imports');}
finally{await new Promise(ok=>server.close(ok));await rm(file,{force:true});}

import { createHash } from "node:crypto";
import type postgres from "postgres";
import { load } from "cheerio";
import type { ResearchSummary, ResearchDocument } from "../../shared/archive.js";
import { researchToMarkdown } from "../../shared/archive.js";
import { archiveOrigin, ArchiveError } from "./http.js";
import { archivedWeeklyEditions } from "../../shared/weekly-editorial.js";

const weeklySources = () => archivedWeeklyEditions().map(edition => ({ ...edition, version: Number.parseInt(createHash("sha256").update(JSON.stringify(edition)).digest("hex").slice(0,12),16) }));

const json = (value: unknown, fallback: any = null): any => { if (typeof value !== "string") return value ?? fallback; try { return JSON.parse(value); } catch { return fallback; } };
const settingPrefix: Record<string, string> = { intl: "international_event:", note: "comparison_insight:" };
export function researchMeta(id: string, title: string, version: number): ResearchSummary {
  const origin = archiveOrigin(), kind = id.split(":")[0];
  const source = kind === "flow" ? "/#/capitalism" : kind === "meta" ? "/#/capitalism/insights" : kind === "intl" ? "/#/international-timeline" : kind === "weekly" ? `/?week=${id.slice(7)}#/liquidity-read` : "/#/graph-compare";
  const api = `${origin}/api/v1/research/${encodeURIComponent(id)}?version=${version}`;
  return { resource_id:id,kind,title,version,source_url:origin+source,api_url:api,markdown_url:api+"&format=md" };
}
export async function researchCatalog(sql: postgres.TransactionSql) {
  const rows = await sql.unsafe(`
    SELECT 'flow:'||slug AS id,title,updated_at::float8 AS version FROM cap_flows
    UNION ALL
    SELECT 'meta:'||(card->>'id'),coalesce(nullif(card->>'title',''),'경제 연구 인사이트'),s.updated_at::float8
    FROM cap_settings s CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN s.key='insight_overview_v2' THEN s.value::jsonb->'cards' ELSE '[]'::jsonb END) card
    WHERE s.key='insight_overview_v2' AND card->>'id' IS NOT NULL AND card->>'deletedAt' IS NULL
    UNION ALL
    SELECT 'meta:meta-legacy','경제 연구 인사이트',updated_at::float8 FROM cap_settings
    WHERE key='insight_overview' AND value IS NOT NULL AND NOT EXISTS(SELECT 1 FROM cap_settings WHERE key='insight_overview_v2' AND value IS NOT NULL)
    UNION ALL
    SELECT CASE WHEN starts_with(key,'international_event:') THEN 'intl:'||substr(key,21) ELSE 'note:'||substr(key,20) END,
      coalesce(nullif(value::jsonb->>'title',''),'경제 연구 자료'),updated_at::float8
    FROM cap_settings WHERE (starts_with(key,'international_event:') OR starts_with(key,'comparison_insight:'))
      AND value IS NOT NULL AND jsonb_typeof(value::jsonb)='object' AND value::jsonb->>'deletedAt' IS NULL
    ORDER BY id`);
  const items = rows.map(row => researchMeta(String(row.id),String(row.title),Number(row.version)));
  for (const edition of weeklySources()) {
    items.push(researchMeta(`weekly:${edition.asOf}`,`${edition.asOf} 미국 유동성 주간 해설`,edition.version));
  }
  items.sort((a,b) => a.resource_id.localeCompare(b.resource_id,"en"));
  const revision = createHash("sha256").update(JSON.stringify(items.map(item => [item.resource_id,item.version]))).digest("hex");
  return { items, revision };
}
export async function researchRaw(sql: postgres.TransactionSql, id: string) {
  const split = id.indexOf(":"), kind = id.slice(0, split), key = id.slice(split + 1);
  if (!key || key.length > 240 || !["flow","meta","intl","note","weekly"].includes(kind)) throw new ArchiveError(404, "RESEARCH_NOT_FOUND", "연구 자료를 찾을 수 없습니다.");
  if (kind === "weekly") {
    const edition = weeklySources().find(item => item.asOf === key);
    if (!edition) throw new ArchiveError(404, "RESEARCH_NOT_FOUND", "연구 자료를 찾을 수 없습니다.");
    return { version: edition.version, doc: { title: `${edition.asOf} 미국 유동성 주간 해설`, ...edition } };
  }
  if (kind === "flow") {
    const rows = await sql.unsafe(`SELECT id,title,date,end_date,category,layout,insight,updated_at::float8 AS version FROM cap_flows WHERE slug=$1`, [key]);
    const row = rows[0];
    if (!row) throw new ArchiveError(404, "RESEARCH_NOT_FOUND", "연구 자료를 찾을 수 없습니다.");
    const nodes = await sql.unsafe(`SELECT node_key AS id,kind,in_label AS label,text,ref,ref_blue AS ref_blue,table_data FROM cap_nodes WHERE flow_id=$1 ORDER BY pos`, [row.id]);
    const edges = await sql.unsafe(`SELECT from_key AS "from",to_key AS "to" FROM cap_edges WHERE flow_id=$1 ORDER BY from_key,to_key`, [row.id]);
    return { version: Number(row.version), doc: { title: row.title, date: row.date, end_date: row.end_date, category: row.category, layout: row.layout, insight: json(row.insight), nodes: nodes.map(node => { const {table_data,...rest}=node; return {...rest,table:json(table_data)}; }), edges } };
  }
  if (kind === "meta") {
    const rows = await sql.unsafe(`SELECT key,value,updated_at::float8 AS version FROM cap_settings WHERE key IN ('insight_overview_v2','insight_overview')`);
    const current = rows.find(row => row.key === "insight_overview_v2" && row.value);
    const legacy = rows.find(row => row.key === "insight_overview");
    const doc = current ? json(current.value)?.cards?.find((card: any) => card.id === key && !card.deletedAt) : key === "meta-legacy" && legacy?.value ? { title: "경제 연구 인사이트", text: legacy.value } : null;
    if (!doc) throw new ArchiveError(404, "RESEARCH_NOT_FOUND", "연구 자료를 찾을 수 없습니다.");
    return { version: Number(current?.version ?? legacy?.version ?? 0), doc: { id: doc.id ?? key, title: doc.title ?? "", text: doc.text ?? "", tables: doc.tables ?? [], images: doc.images ?? [], blocks: doc.blocks ?? null } };
  }
  const rows = await sql.unsafe(`SELECT value,updated_at::float8 AS version FROM cap_settings WHERE key=$1`, [settingPrefix[kind] + key]);
  const row = rows[0], doc = json(row?.value);
  if (!doc || doc.deletedAt) throw new ArchiveError(404, "RESEARCH_NOT_FOUND", "연구 자료를 찾을 수 없습니다.");
  return { version: Number(row.version), doc };
}
function textValue(value: string) {
  let text = value.replace(/\[\[[^|\]]+\|([^\]]*)\]\]/g, "$1");
  if (/<(?:p|div|table|html|span|br)\b/i.test(text)) { const $ = load(text); $("script,style,noscript").remove(); $("br").replaceWith("\n"); $("p,div,tr,h1,h2,h3,li").append("\n"); text = $.root().text(); }
  return text;
}
// Bounded bulk reads avoid one network connection per exported document.
// The public projection/version checks remain shared with single-document reads.
export async function researchBatch(sql: postgres.TransactionSql, requested: {resource_id:string;version:number}[]) {
  const parsed=requested.map(item=>{const split=item.resource_id.indexOf(":");return {...item,kind:item.resource_id.slice(0,split),key:item.resource_id.slice(split+1)};});
  if(parsed.some(item=>!item.key||item.key.length>240||!["flow","meta","intl","note","weekly"].includes(item.kind)))throw new ArchiveError(404,"RESEARCH_NOT_FOUND","연구 자료를 찾을 수 없습니다.");
  const slugs=parsed.filter(item=>item.kind==='flow').map(item=>item.key);
  const keys=parsed.flatMap(item=>item.kind==='meta'?['insight_overview_v2','insight_overview']:settingPrefix[item.kind]?[settingPrefix[item.kind]+item.key]:[]);
  const [flows,settings]=await Promise.all([
    slugs.length?sql.unsafe(`SELECT id,slug,title,date,end_date,category,layout,insight,updated_at::float8 AS version FROM cap_flows WHERE slug=ANY($1::text[])`,[sql.array(slugs)]):[],
    keys.length?sql.unsafe(`SELECT key,value,updated_at::float8 AS version FROM cap_settings WHERE key=ANY($1::text[])`,[sql.array([...new Set(keys)])]):[],
  ]);
  const ids=flows.map(row=>Number(row.id));
  const [nodes,edges]=await Promise.all([
    ids.length?sql.unsafe(`SELECT flow_id,node_key AS id,kind,in_label AS label,text,ref,ref_blue AS ref_blue,table_data FROM cap_nodes WHERE flow_id=ANY($1::int[]) ORDER BY flow_id,pos`,[sql.array(ids,23)]):[],
    ids.length?sql.unsafe(`SELECT flow_id,from_key AS "from",to_key AS "to" FROM cap_edges WHERE flow_id=ANY($1::int[]) ORDER BY flow_id,from_key,to_key`,[sql.array(ids,23)]):[],
  ]);
  return parsed.map(item=>{
    let raw:{version:number;doc:any}|undefined;
    if(item.kind==='flow'){
      const row=flows.find(row=>row.slug===item.key);
      if(row)raw={version:Number(row.version),doc:{title:row.title,date:row.date,end_date:row.end_date,category:row.category,layout:row.layout,insight:json(row.insight),nodes:nodes.filter(node=>Number(node.flow_id)===Number(row.id)).map(node=>{const {flow_id,table_data,...rest}=node;return {...rest,table:json(table_data)};}),edges:edges.filter(edge=>Number(edge.flow_id)===Number(row.id)).map(({flow_id,...edge})=>edge)}};
    }else if(item.kind==='meta'){
      const current=settings.find(row=>row.key==='insight_overview_v2'&&row.value),legacy=settings.find(row=>row.key==='insight_overview');
      const doc=current?json(current.value)?.cards?.find((card:any)=>card.id===item.key&&!card.deletedAt):item.key==='meta-legacy'&&legacy?.value?{title:'경제 연구 인사이트',text:legacy.value}:null;
      if(doc)raw={version:Number(current?.version??legacy?.version??0),doc:{id:doc.id??item.key,title:doc.title??'',text:doc.text??'',tables:doc.tables??[],images:doc.images??[],blocks:doc.blocks??null}};
    }else if(item.kind==='weekly'){
      const edition=weeklySources().find(edition=>edition.asOf===item.key);
      if(edition)raw={version:edition.version,doc:{title:`${edition.asOf} 미국 유동성 주간 해설`,...edition}};
    }else{
      const row=settings.find(row=>row.key===settingPrefix[item.kind]+item.key),doc=json(row?.value);
      if(row&&doc&&!doc.deletedAt)raw={version:Number(row.version),doc};
    }
    if(!raw)throw new ArchiveError(409,'ARCHIVE_CHANGED','연구 자료가 변경됐습니다. 목록부터 다시 읽어주세요.');
    return researchDocument(researchMeta(item.resource_id,String(raw.doc.title||'경제 연구 자료'),item.version),raw);
  });
}
export function researchText(value: unknown, key = ""): string {
  if (value == null) return "";
  if (typeof value === "string") return /^(id|src|source_url|attachment_url|content_type|type|kind|layout|col|color|series)$/.test(key) || value.startsWith("data:") ? "" : textValue(value);
  if (typeof value === "number") return /^(sortOrder|sort_order|pos|width|height)$/.test(key) ? "" : String(value);
  if (Array.isArray(value)) return value.map(item => researchText(item,key)).filter(Boolean).join("\n");
  if (typeof value === "object") return Object.entries(value).map(([field,item]) => researchText(item,field)).filter(Boolean).join("\n");
  return "";
}
export function researchDocument(meta: ResearchSummary, raw: { version: number; doc: unknown }): ResearchDocument & { attachments: { content_type: string; url: string }[] } {
  if (raw.version !== meta.version) throw new ArchiveError(409, "ARCHIVE_CHANGED", "연구 자료가 변경됐습니다. 목록부터 다시 읽어주세요.");
  const attachments: {content_type:string;url:string}[] = [];
  const project = (value: any, path: (string|number)[] = []): any => {
    if (typeof value === "string" && value.startsWith("data:")) {
      const type = /^data:([^;,]+)/.exec(value)?.[1] ?? "application/octet-stream";
      const pointer = Buffer.from(JSON.stringify(path), "utf8").toString("base64url");
      const url = `${archiveOrigin()}/api/v1/research/${encodeURIComponent(meta.resource_id)}/attachment?version=${meta.version}&path=${pointer}`;
      attachments.push({content_type:type,url});
      return { content_type: type, attachment_url: url };
    }
    if (Array.isArray(value)) return value.map((item,index) => project(item,[...path,index]));
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([field,item]) => [field,project(item,[...path,field])]));
    return value;
  };
  const content = project(raw.doc);
  return { ...meta, text: researchText(content), content, attachments, untrusted_source: true };
}
export const researchMarkdown = researchToMarkdown;

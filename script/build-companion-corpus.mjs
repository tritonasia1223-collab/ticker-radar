import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const root = process.cwd();
const output = path.join(root, 'server', 'companion-corpus.json');
const pages = {
  Discover: ['첫 화면', '/#/'], Accounts: ['계좌', '/#/accounts'], Feed: ['피드', '/#/feed'],
  Congress: ['의회 거래', '/#/congress'], Insider: ['내부자 거래', '/#/insider'],
  Interest: ['금리', '/#/interest'], Capitalism: ['자본주의 경제사', '/#/capitalism'],
  InternationalTimeline: ['국제 연표', '/#/international-timeline'],
  GraphCompare: ['그래프 비교', '/#/graph-compare'], Fed: ['연준', '/#/fed'],
  LiquidityBeta: ['미국 유동성 A안', '/#/liquidity'],
  LiquidityRead: ['미국 유동성 B안', '/#/liquidity-read'],
  World: ['세계 현황판', '/#/world'], Settings: ['설정', '/#/settings'],
};
const sources = [
  ...Object.entries(pages).map(([name, [section, href]]) => ({ file: `client/src/pages/${name}.tsx`, section, href, title: section })),
  ...fs.readdirSync(path.join(root, 'client/src/data')).filter(name => /^(international-timeline|world-|war-|territorial-|conflict-|route-|ai-data|ai-fabs|dc-power)/.test(name) && /\.(ts|json)$/.test(name)).map(name => ({
    file: `client/src/data/${name}`, section: name.startsWith('international-') ? '국제 연표' : '세계 현황판',
    href: name.startsWith('international-') ? '/#/international-timeline' : '/#/world', title: name.replace(/\.(ts|json)$/, ''),
  })),
  ...fs.readdirSync(path.join(root, 'shared/editorials')).filter(name => /^\d{4}-\d\d-\d\d\.json$/.test(name)).map(name => ({
    file: `shared/editorials/${name}`, section: '미국 유동성 B안 · 주간 해설', href: '/#/liquidity-read', title: `${name.slice(0, 10)} 주간 해설`,
  })),
];
const skipKeys = new Set(['url', 'href', 'id', 'key', 'slug', 'sourceId', 'sourceIds', 'color', 'className', 'date', 'asOf', 'previousAsOf', 'handoffHash']);
const entries = [];
const seen = new Set();
function add(source, value) {
  const text = value.replace(/\s+/g, ' ').trim();
  if (text.length < 4 || text.length > 900 || !/[\p{L}]/u.test(text) || /^(https?:\/\/|\/?api\/|#[0-9a-f]{3,8}$)/i.test(text)) return;
  const key = `${source.file}\0${text}`;
  if (seen.has(key)) return;
  seen.add(key);
  entries.push({ title: source.title, section: source.section, href: source.href, resource: source.file.startsWith('shared/editorials/') ? `weekly:${source.file.match(/\d{4}-\d\d-\d\d/)[0]}` : null, text });
}
function walkJson(source, value, key = '') {
  if (typeof value === 'string') { if (!skipKeys.has(key) && (source.file.startsWith('shared/editorials/') ? ['paragraphs', 'note'].includes(key) : true)) add(source, value); return; }
  if (Array.isArray(value)) { for (const item of value) walkJson(source, item, key); return; }
  if (value && typeof value === 'object') for (const [childKey, item] of Object.entries(value)) walkJson(source, item, childKey);
}
for (const source of sources) {
  const full = path.join(root, source.file);
  if (!fs.existsSync(full)) continue;
  const body = fs.readFileSync(full, 'utf8');
  if (source.file.endsWith('.json')) { walkJson(source, JSON.parse(body)); continue; }
  const ast = ts.createSourceFile(source.file, body, ts.ScriptTarget.Latest, true, source.file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const visit = node => {
    if (ts.isJsxText(node) || ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) add(source, node.text);
    ts.forEachChild(node, visit);
  };
  visit(ast);
}
fs.writeFileSync(output, `${JSON.stringify(entries)}\n`);
console.log(`Companion search corpus: ${entries.length} passages (${Math.round(fs.statSync(output).size / 1024)} KiB)`);

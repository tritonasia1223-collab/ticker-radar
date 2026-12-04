// 미국 유동성(베타) — 라이브 조회 + 6시간 캐시. DB·크론에 쓰지 않는다(베타).
//   FRED 공개 CSV(키 불요), FiscalData의 기존·갱신 입찰 테이블 사용.
//   패턴은 server/treasury-transactions.ts 와 동일: 부분 실패는 errors 로 명시, 실패 응답은 캐시하지 않는다.
import { aggregateAuctions, sankeyData, type AuctionBasis, type AuctionRow, type ContextKey, type LiquidityAuctions, type LiquidityContext, type Obs } from "../shared/liquidity-beta.js";
import { debtWindow } from "../shared/treasury-flow.js";
import { mergeAuctionSources, V2_FIELDS, type RawAuction } from "./auction-v2.js";

const FREDGRAPH = "https://fred.stlouisfed.org/graph/fredgraph.csv";
const FISCAL = "https://api.fiscaldata.treasury.gov/services/api/fiscal_service";
const UA = "ticker-radar admin@tritonasia1223.com"; // FRED 매너: 식별 UA (fed-backfill 과 동일)
const TTL = 6 * 60 * 60 * 1000;
const iso = (d: Date) => d.toISOString().slice(0, 10);

// unit: billions → ×1000 (musd 통일). percent·index 는 원값.
interface ContextSpec { key: ContextKey; id: string; unit: "billions" | "percent" | "index"; years: number }
export const CONTEXT_SERIES: ContextSpec[] = [
  { key: "gdp",      id: "GDP",            unit: "billions", years: 35 },  // 분기, 명목·계절조정 연율
  { key: "m2",       id: "M2SL",           unit: "billions", years: 35 },  // 월간
  // H.6 구성 항목은 월간 계절조정. 은퇴계좌 차감만 공식 M2 산식에 따라 비계절조정값 사용.
  { key: "m2Currency", id: "CURRSL", unit: "billions", years: 35 },
  { key: "m2Demand", id: "DEMDEPSL", unit: "billions", years: 35 },
  { key: "m2Liquid", id: "MDLM", unit: "billions", years: 35 },
  { key: "m2Time", id: "STDSL", unit: "billions", years: 35 },
  { key: "m2Retail", id: "RMFSL", unit: "billions", years: 35 },
  { key: "m2Retirement", id: "IRA", unit: "billions", years: 35 },
  { key: "m2RetirementDeposits", id: "IRADI", unit: "billions", years: 35 },
  { key: "deposits", id: "DPSACBW027SBOG", unit: "billions", years: 35 },  // 주간(수요일) H.8
  { key: "sofr",     id: "SOFR",           unit: "percent",  years: 35 },  // 일간
  { key: "iorb",     id: "IORB",           unit: "percent",  years: 35 },  // 일간
  { key: "nfci",     id: "NFCI",           unit: "index",    years: 35 },  // 주간(금요일)
  { key: "hy",       id: "BAMLH0A0HYM2",   unit: "percent",  years: 35 },  // 일간, OAS %
  { key: "dfii10",   id: "DFII10",         unit: "percent",  years: 35 },  // 일간, 10년 실질금리
  { key: "dtwexbgs", id: "DTWEXBGS",       unit: "index",    years: 35 },  // 일간, 광의 달러지수
  { key: "indpro",   id: "INDPRO",         unit: "index",    years: 35 },  // 월간
  { key: "unrate",   id: "UNRATE",         unit: "percent",  years: 35 },  // 월간
  { key: "cpi",      id: "CPIAUCNS",       unit: "index",    years: 35 },  // 월간, 전체 CPI 비계절조정 · 전년비 계산
  { key: "pcepilfe", id: "PCEPILFE",       unit: "index",    years: 35 },  // 월간, 근원 PCE 지수
];

export async function fetchFredCsv(id: string, cosd: string): Promise<Obs[]> {
  const resp = await fetch(`${FREDGRAPH}?id=${id}&cosd=${cosd}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(12000) });
  if (!resp.ok) throw new Error(`FRED HTTP ${resp.status}`);
  const out: Obs[] = [];
  for (const line of (await resp.text()).split(/\r?\n/)) {
    const c = line.indexOf(",");
    if (c < 0) continue;
    const date = line.slice(0, c).trim(), raw = line.slice(c + 1).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue; // 헤더
    if (raw === "" || raw === ".") continue;          // FRED 결측 마커 — 0 이 아니다
    const value = Number(raw);
    if (Number.isFinite(value)) out.push({ date, value });
  }
  if (!out.length) throw new Error("FRED 관측 없음");
  return out;
}

// ── 맥락 시리즈 ──
let contextCache: { expires: number; data: LiquidityContext } | null = null;
let contextPending: Promise<LiquidityContext> | null = null;

async function collectContext(): Promise<LiquidityContext> {
  const result: LiquidityContext = { fetchedAt: new Date().toISOString(), series: {}, errors: {} };
  await Promise.all(CONTEXT_SERIES.map(async (s) => {
    const cosd = iso(new Date(Date.now() - s.years * 365 * 86_400_000));
    try {
      const obs = await fetchFredCsv(s.id, cosd);
      result.series[s.key] = s.unit === "billions" ? obs.map((o) => ({ date: o.date, value: o.value * 1000 })) : obs;
    } catch (e: any) {
      result.errors[s.key] = `${s.id}: ${String(e?.message || e)}`;
    }
  }));
  return result;
}

export async function liquidityContext(): Promise<LiquidityContext> {
  if (contextCache && contextCache.expires > Date.now()) return contextCache.data;
  if (contextPending) return contextPending;
  contextPending = collectContext().then((data) => {
    if (Object.keys(data.errors).length === 0) contextCache = { data, expires: Date.now() + TTL }; // 완전한 응답만 캐시
    return data;
  }).finally(() => { contextPending = null; });
  return contextPending;
}

// ── 입찰: 만기 → 인수 주체 ──
const AUCTION_FIELDS = "cusip,security_type,security_term,auction_date,issue_date,total_accepted,primary_dealer_accepted,direct_bidder_accepted,indirect_bidder_accepted,noncomp_accepted,soma_accepted,inflation_index_security,floating_rate";
const auctionCache = new Map<string, { expires: number; data: LiquidityAuctions }>();
const auctionPending = new Map<string, Promise<LiquidityAuctions>>();

// 결제월 기준 창: months=3 이면 (이번 달 − 2)의 1일 ~ 오늘. issue_date 가 오늘 이후(미결제)인 입찰은 결과가 null 이라 자연히 제외된다.
//   offset=1 이면 같은 길이의 직전 창(달력 월 블록, 끝은 그 블록의 말일) — 04 '직전 창 대비 딜러 점유율' 비교용.
export function auctionWindow(months: number, today = new Date(), offset = 0): { start: string; end: string } {
  const y = today.getUTCFullYear(), m = today.getUTCMonth(), d = today.getUTCDate();
  const start = Date.UTC(y, m - (months - 1), 1), end = Date.UTC(y, m, d);
  if (offset === 0) return { start: iso(new Date(start)), end: iso(new Date(end)) };
  // 직전 창은 현재 창과 '같은 일수'로, 현재 창 시작 전날에 끝난다. 현재 창이 오늘까지라 달력 블록보다 짧으므로
  //   달력 블록을 쓰면 길이가 어긋난다(Codex F4: 1개월 17일 vs 31일).
  const len = Math.round((end - start) / 86_400_000);
  const prevEnd = start - 86_400_000, prevStart = prevEnd - len * 86_400_000;
  return { start: iso(new Date(prevStart)), end: iso(new Date(prevEnd)) };
}

export async function fetchAuctionSource(start: string, end: string, basis: AuctionBasis, updated: boolean): Promise<RawAuction[]> {
  const rows: RawAuction[] = [];
  const dateField = basis === "auction" ? (updated ? "comp_auction_close_date" : "auction_date") : "issue_date";
  const endpoint = updated ? "treasury_securities_auctions_v2" : "auctions_query";
  for (let page = 1; ; page++) {
    const params = new URLSearchParams({ fields: updated ? V2_FIELDS : AUCTION_FIELDS, filter: `${dateField}:gte:${start},${dateField}:lte:${end}`, sort: dateField, "page[size]": "1000", "page[number]": String(page) });
    const resp = await fetch(`${FISCAL}/v1/accounting/od/${endpoint}?${params}`, { signal: AbortSignal.timeout(12000), headers: { Accept: "application/json", "User-Agent": UA } });
    if (!resp.ok) throw new Error(`FiscalData HTTP ${resp.status}`);
    const j: any = await resp.json();
    const pages = Number(j.meta?.["total-pages"]);
    if (!Array.isArray(j.data) || !Number.isInteger(pages) || pages < 0 || pages > 1000 || (pages === 0 && j.data.length !== 0)) throw new Error("FiscalData 응답 불완전");
    rows.push(...j.data);
    if (page >= pages) break;
  }
  return rows;
}

async function collectAuctions(months: number, offset: number, asOf: string, weeks: 1 | 4 | 13 | undefined, basis: AuctionBasis): Promise<LiquidityAuctions> {
  const { start, end } = weeks ? debtWindow(asOf, weeks, offset) : auctionWindow(months, new Date(asOf + "T00:00:00Z"), offset);
  // offset 을 넘기지 않은 기본 호출은 기존 응답 형태를 그대로 유지한다(Codex F6) — 필드는 offset>0 일 때만.
  const base = { months, basis, ...(offset ? { offset } : {}), start, end, fetchedAt: new Date().toISOString() };
  try {
    const [legacy, updated] = await Promise.all([fetchAuctionSource(start, end, basis, false), fetchAuctionSource(start, end, basis, true)]);
    const rows = mergeAuctionSources(legacy, updated);
    if (!rows.length) throw new Error("해당 기간 입찰 자료 없음");
    const agg = aggregateAuctions(rows, start, end, basis);
    return { ...base, agg, sankey: sankeyData(agg), errors: {} };
  } catch (e: any) {
    return { ...base, agg: null, sankey: null, errors: { auctions: String(e?.message || e) } };
  }
}

export async function liquidityAuctions(months: number, offset = 0, asOf = iso(new Date()), weeks?: 1 | 4 | 13, basis: AuctionBasis = "settlement"): Promise<LiquidityAuctions> {
  if (months !== 1 && months !== 3) throw new Error("months 는 1 또는 3");
  if (offset !== 0 && offset !== 1) throw new Error("offset 은 0 또는 1");
  if (basis !== "auction" && basis !== "settlement") throw new Error("basis 는 auction 또는 settlement");
  const key = `${basis}:${months}:${offset}:${asOf}:${weeks ?? "calendar"}`;
  const found = auctionCache.get(key);
  if (found && found.expires > Date.now()) return found.data;
  const ongoing = auctionPending.get(key);
  if (ongoing) return ongoing;
  const work = collectAuctions(months, offset, asOf, weeks, basis).then((data) => {
    if (!data.errors.auctions) auctionCache.set(key, { data, expires: Date.now() + TTL });
    return data;
  }).finally(() => auctionPending.delete(key));
  auctionPending.set(key, work);
  return work;
}

import { afterEach, describe, expect, it, vi } from "vitest";
import { mergeAuctionSources, normalizeAuctionV2 } from "../server/auction-v2";
import { fetchAuctionSource } from "../server/liquidity-beta";
import { aggregateAuctions } from "../shared/liquidity-beta";

const row = { cusip: "TEST00001", security_type: "Note", security_term: "7-Year", comp_auction_close_date: "2026-11-25", issue_date: "2026-11-30", grand_total_par_awarded: "1100", prim_deal_comp_par_awarded: "100", dir_bid_comp_par_awarded: "200", indir_bid_comp_par_awarded: "600", subtot_noncomp_inside_awrd: "100", subtot_noncomp_outside_awrd: "100", soma_noncomp_par_awarded: "80", inflation_protected: "No", floating_rate: "No" };
afterEach(() => vi.unstubAllGlobals());

describe("FiscalData v2 auction migration", () => {
  it("keeps SOMA separate without losing other outside noncompetitive awards", () => {
    const n = normalizeAuctionV2(row)!;
    expect(n.noncomp_accepted).toBe(120);
    expect(n.soma_accepted).toBe(80);
    const a = aggregateAuctions([n], "2026-11-01", "2026-11-25", "auction");
    expect(a.counted).toBe(1);
    expect(a.attributed.notes).toBeCloseTo(a.reported.notes);
    expect(aggregateAuctions([n], "2026-11-01", "2026-11-25", "settlement").counted).toBe(0);
  });
  it("rejects missing, negative and inconsistent awards rather than inventing zero", () => {
    for (const value of [null, "null", "", undefined, "garbage", -1]) expect(normalizeAuctionV2({ ...row, soma_noncomp_par_awarded: value })).toBeNull();
    expect(normalizeAuctionV2({ ...row, grand_total_par_awarded: "1101" })).toBeNull();
    expect(normalizeAuctionV2({ ...row, soma_noncomp_par_awarded: "201" })).toBeNull();
    expect(normalizeAuctionV2({ ...row, soma_noncomp_par_awarded: "0" })?.noncomp_accepted).toBe(200);
  });
  it("replaces a stale missing legacy result once; retains valid historical legacy rows", () => {
    const legacy = { cusip: row.cusip, ...normalizeAuctionV2(row)!, total_accepted: null };
    expect(mergeAuctionSources([legacy], [row])).toHaveLength(1);
    expect(mergeAuctionSources([legacy], [row])[0].total_accepted).toBe(1100);
    const old = { ...legacy, total_accepted: 1100 };
    expect(mergeAuctionSources([old], [{ ...row, subtot_noncomp_outside_awrd: "null" }])[0]).toEqual(old);
    const missing = mergeAuctionSources([], [{ ...row, grand_total_par_awarded: "null" }]);
    expect(aggregateAuctions(missing, "2026-11-01", "2026-11-30", "auction").skipped).toBe(1);
  });
  it("preserves inflation and floating-rate classifications", () => {
    const a = normalizeAuctionV2({ ...row, inflation_protected: "Yes" })!;
    expect(aggregateAuctions([a], "2026-11-01", "2026-11-30", "auction").countedByMaturity.tips).toBe(1);
  });
  it("fetches all pages with the selected date basis and updated endpoint", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: string) => { urls.push(u); return { ok: true, json: async () => ({ data: [row], meta: { "total-pages": 2 } }) }; }));
    expect(await fetchAuctionSource("2026-11-01", "2026-11-30", "auction", true)).toHaveLength(2);
    expect(urls.every(u => new URL(u).pathname.endsWith("treasury_securities_auctions_v2"))).toBe(true);
    expect(new URL(urls[1]).searchParams.get("page[number]")).toBe("2");
    expect(new URL(urls[0]).searchParams.get("filter")).toContain("comp_auction_close_date:gte:");
    urls.length = 0;
    await fetchAuctionSource("2026-11-01", "2026-11-30", "settlement", false);
    expect(new URL(urls[0]).searchParams.get("filter")).toContain("issue_date:gte:");
  });
  it("accepts a declared empty table and rejects incomplete pagination metadata", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ data: [], meta: { "total-pages": 0 } }) })));
    expect(await fetchAuctionSource("2026-11-01", "2026-11-30", "auction", false)).toEqual([]);
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ data: [row], meta: {} }) })));
    await expect(fetchAuctionSource("2026-11-01", "2026-11-30", "auction", true)).rejects.toThrow("불완전");
  });
});

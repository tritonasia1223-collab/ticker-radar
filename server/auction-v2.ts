import { auctionAmount, type AuctionRow } from "../shared/liquidity-beta.js";

export type RawAuction = Record<string, unknown>;
export const V2_FIELDS = "cusip,security_type,security_term,comp_auction_close_date,issue_date,grand_total_par_awarded,prim_deal_comp_par_awarded,dir_bid_comp_par_awarded,indir_bid_comp_par_awarded,subtot_noncomp_inside_awrd,subtot_noncomp_outside_awrd,soma_noncomp_par_awarded,inflation_protected,floating_rate";

// v2 includes SOMA in its noncompetitive subtotal. Keep the UI's existing
// mutually exclusive bidder categories by subtracting SOMA exactly once.
// Pre-transition v2 records lack the outside subtotal; use legacy rows there.
export function normalizeAuctionV2(r: RawAuction): AuctionRow | null {
  const values = ["grand_total_par_awarded", "prim_deal_comp_par_awarded", "dir_bid_comp_par_awarded", "indir_bid_comp_par_awarded", "subtot_noncomp_inside_awrd", "subtot_noncomp_outside_awrd", "soma_noncomp_par_awarded"].map(k => auctionAmount(r[k]));
  if (values.some(v => !Number.isFinite(v) || v < 0)) return null;
  const [total, dealer, direct, indirect, inside, outside, soma] = values;
  const noncomp = inside + outside - soma;
  if (noncomp < 0 || Math.abs(total - dealer - direct - indirect - inside - outside) > 0.01) return null;
  if (![r.comp_auction_close_date, r.issue_date].every(d => /^\d{4}-\d{2}-\d{2}$/.test(String(d)))) return null;
  return {
    security_type: String(r.security_type), auction_date: String(r.comp_auction_close_date), issue_date: String(r.issue_date),
    total_accepted: total, primary_dealer_accepted: dealer, direct_bidder_accepted: direct,
    indirect_bidder_accepted: indirect, soma_accepted: soma, noncomp_accepted: noncomp,
    inflation_index_security: r.inflation_protected, floating_rate: r.floating_rate,
  };
}

export function mergeAuctionSources(legacy: RawAuction[], updated: RawAuction[]): AuctionRow[] {
  const key = (r: RawAuction, v2: boolean) => `${r.cusip}|${r.issue_date}|${r[v2 ? "comp_auction_close_date" : "auction_date"]}`;
  const rows = new Map<string, AuctionRow>();
  for (const r of legacy) rows.set(key(r, false), r as unknown as AuctionRow);
  for (const r of updated) {
    const normalized = normalizeAuctionV2(r);
    if (normalized) rows.set(key(r, true), normalized);
    else if (!rows.has(key(r, true))) {
      // Expose unpublished/inconsistent results to the existing skipped count.
      rows.set(key(r, true), { security_type: String(r.security_type), issue_date: String(r.issue_date), auction_date: String(r.comp_auction_close_date), total_accepted: null, primary_dealer_accepted: null, direct_bidder_accepted: null, indirect_bidder_accepted: null, noncomp_accepted: null, soma_accepted: null });
    }
  }
  return [...rows.values()];
}

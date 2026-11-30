import { expect, it } from "vitest";
import { buildAppIndex, rankAppIndex, replaceOnce, searchExactIndex } from "../server/companion-data";

it("locates stored timeline, economic-history, and comparison text with page links", () => {
  const index = buildAppIndex(
    [{ id: 1, slug: "bretton", title: "브레턴우즈", date: "1971-08-15", insight: null }],
    [{ flowId: 1, nodeKey: "cause", text: "달러의 금 태환 중단", ref: null, refBlue: null, tableData: null }],
    [{ key: "international_event:oil", value: JSON.stringify({ title: "오일쇼크", body: "1973년 원유 가격 급등", timing: { year: 1973 }, deletedAt: null }) },
      { key: "comparison_insight:rate", value: JSON.stringify({ title: "실질금리", text: "명목금리와 물가 비교", caption: "" }) }],
  );
  expect(rankAppIndex(index, "오일쇼크")[0]).toMatchObject({ resource: "intl:oil", href: "/#/international-timeline" });
  expect(rankAppIndex(index, "금 태환")[0]).toMatchObject({ resource: "flow:bretton", path: ["nodes", "cause", "text"] });
  expect(rankAppIndex(index, "실질금리")[0]).toMatchObject({ resource: "note:rate", href: "/#/graph-compare" });
  expect(rankAppIndex(index, "유동성 B안")[0]).toMatchObject({ href: "/#/liquidity-read", editable: false });
  expect(rankAppIndex(index, "오일쇼크 관련 자료")[0]).toMatchObject({ resource: "intl:oil" });
  expect(rankAppIndex(index, "2026-11-18 주간 해설").some(hit => hit.resource === "weekly:2026-11-18" && hit.href === "/?week=2026-11-18#/liquidity-read")).toBe(true);
});

it("replaces only one exact passage and rejects ambiguous or missing text", () => {
  expect(replaceOnce("앞 문장, 원문, 뒤 문장", "원문", "수정문")).toBe("앞 문장, 수정문, 뒤 문장");
  expect(() => replaceOnce("원문과 원문", "원문", "수정문")).toThrow(/여러/);
  expect(() => replaceOnce("다른 문장", "원문", "수정문")).toThrow(/없습니다/);
});

it("prioritizes matching text on other pages and guides vague searches", () => {
  const index = buildAppIndex(
    [{ id: 1, slug: "bretton", title: "브레턴우즈", date: "1971", insight: null }], [],
    [{ key: "international_event:oil", value: JSON.stringify({ title: "오일쇼크", body: "브레턴우즈 이후 원유 가격이 올랐다", timing: { year: 1973 } }) }],
  );
  expect(searchExactIndex(index, "브레턴우즈", "/capitalism").sources[0].href).not.toBe("/#/capitalism");
  expect(searchExactIndex(index, "브레턴우즈", "/capitalism").currentCount).toBeGreaterThan(0);
  expect(searchExactIndex(index, "브레턴우즈 이후", "/capitalism").sources.every(hit => hit.excerpt.includes("브레턴우즈 이후"))).toBe(true);
  expect(searchExactIndex(index, "금", "/capitalism").status).toBe("short");
  expect(searchExactIndex(index, "하지만", "/capitalism").status).toBe("common");
  expect(searchExactIndex(index, "존재하지않는문구123", "/capitalism").status).toBe("empty");
  const weekly = searchExactIndex(buildAppIndex([], [], []), "지급준비금", "/liquidity-read");
  expect(weekly.sources.find(hit => hit.resource?.startsWith("weekly:"))?.href).toMatch(/\?week=\d{4}-\d{2}-\d{2}#\/liquidity-read$/);
  expect(weekly.currentCount).toBeGreaterThan(0);
});

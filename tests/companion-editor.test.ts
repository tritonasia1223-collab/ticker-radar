import { expect, it } from "vitest";
import { editableFields } from "../server/companion-editor";

it("selects whole-document prose without exposing structural or deleted fields to the editor", () => {
  const doc = { title: "사건", date: "1971-08-15", layout: "branch", order: ["a", "b"], nodes: {
    a: { text: "첫 문단", ref: "근거", refBlue: null, inLabel: "앞", kind: "text", col: "left" },
    b: { text: "둘째 문단", ref: null, refBlue: "첨삭", inLabel: null, kind: "text", col: "right" },
  } } as any;
  expect(editableFields("flow:test", doc)).toEqual([
    { path: ["title"], text: "사건" }, { path: ["nodes", "a", "text"], text: "첫 문단" },
    { path: ["nodes", "a", "ref"], text: "근거" }, { path: ["nodes", "a", "inLabel"], text: "앞" },
    { path: ["nodes", "b", "text"], text: "둘째 문단" }, { path: ["nodes", "b", "refBlue"], text: "첨삭" },
  ]);
  expect(editableFields("flow:test", { ...doc, deletedAt: 1 } as any)).toEqual([]);
});

import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { plainTranscriptSegments, transcriptUploadSchema } from "../shared/transcript-upload";

describe("external transcript boundaries",()=>{
  it("rejects empty, NUL, and multibyte files over the byte limit",()=>{
    const parse=(text:string)=>transcriptUploadSchema.safeParse({id:randomUUID(),baseVersion:0,text}).success;
    expect(parse(" \n\t")).toBe(false);
    expect(parse("원문\0끝")).toBe(false);
    expect(parse("한".repeat(350000))).toBe(false);
    expect(parse("화자와 시각을 알 수 없는 원문")).toBe(true);
  });
  it("does not split Unicode pairs or invent speakers and timestamps",()=>{
    const text="가".repeat(3999)+"😀"+"나".repeat(20);
    const segments=plainTranscriptSegments(text);
    expect(segments.map(item=>item.text).join("")).toBe(text);
    expect(segments.every(item=>item.speaker===null&&item.start_ms===null&&item.end_ms===null)).toBe(true);
    expect(segments.every(item=>new TextDecoder("utf-8",{fatal:true}).decode(new TextEncoder().encode(item.text))===item.text)).toBe(true);
  });
});

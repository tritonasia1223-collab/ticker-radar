import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { readFileSync, readdirSync } from "node:fs";
import { runInNewContext } from "node:vm";

const require = createRequire(import.meta.url);
const dist = dirname(require.resolve("@vercel/blob"));
const decoders = readdirSync(dist).filter(file => /^chunk-.*\.(?:c?js)$/.test(file)).flatMap(file => {
  const source = readFileSync(join(dist, file), "utf8").replace(/\r\n/g, "\n");
  const start = source.indexOf("function base64UrlDecodeToString(segment) {");
  if (start < 0) return [];
  const end = source.indexOf("\n}", start) + 2;
  return [{ file, decode: runInNewContext(`(${source.slice(start, end)})`, { atob, Buffer, Uint8Array, TextDecoder, BlobError: Error }) as (text: string) => string }];
});
describe("Blob JSON text decoding interoperability", () => {
  it("covers both server module formats", () => expect(decoders).toHaveLength(2));
  for (const { file, decode } of decoders) {
    it(`preserves exact Korean, international and ASCII file scopes in ${file}`, () => {
      for (const pathname of ["meetings/test/회의기록-유로달러.wav", "meetings/test/日本語-é-🎤.m4a", "meetings/test/meeting.wav"]) {
        const json = JSON.stringify({ pathname });
        expect(JSON.parse(decode(Buffer.from(json, "utf8").toString("base64url")))).toEqual({ pathname });
      }
    });
    it(`rejects invalid UTF-8 in ${file}`, () => expect(() => decode(Buffer.from([255]).toString("base64url"))).toThrow());
  }
});

import type { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { MeetingError } from "../meetings/storage.js";

export class ArchiveError extends MeetingError {
  constructor(status: number, public code: string, message: string) { super(status, message); }
}
export const archiveOrigin = () => process.env.ARCHIVE_PUBLIC_ORIGIN || "https://ticker-radar-five.vercel.app";
export function pageLimit(input: unknown, fallback = 25, maximum = 100) {
  if (input == null) return fallback;
  if (typeof input !== "string" || !/^[1-9]\d{0,2}$/.test(input)) throw new ArchiveError(400, "INVALID_LIMIT", "limit는 양의 정수여야 합니다.");
  return Math.min(Number(input), maximum);
}
export const encodeCursor = (data: unknown) => Buffer.from(JSON.stringify(data), "utf8").toString("base64url");
export function decodeCursor<T>(raw: unknown, schema: z.ZodType<T>): T | null {
  if (raw == null || raw === "") return null;
  try {
    if (typeof raw !== "string" || raw.length > 2048 || !/^[\w-]+$/.test(raw)) throw new Error();
    return schema.parse(JSON.parse(Buffer.from(raw, "base64url").toString("utf8")));
  } catch { throw new ArchiveError(400, "INVALID_CURSOR", "페이지 커서가 올바르지 않습니다."); }
}
export const archiveRoute = (work: (req: Request, res: Response) => Promise<unknown>) => async (req: Request, res: Response, _next: NextFunction) => {
  res.set({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex, nofollow" });
  try { await work(req, res); }
  catch (error: any) {
    if (res.headersSent) { res.end(); return; }
    const status = error instanceof MeetingError ? error.status : error instanceof z.ZodError ? 400 : error.code === "23505" ? 409 : 503;
    const code = error instanceof ArchiveError ? error.code : error instanceof MeetingError && error.publicCode ? error.publicCode : status === 409 ? "VERSION_CONFLICT" : status === 400 ? "INVALID_REQUEST" : status === 404 ? "NOT_FOUND" : "ARCHIVE_UNAVAILABLE";
    const message = error instanceof MeetingError ? error.message : error instanceof z.ZodError ? error.issues[0]?.message : status === 409 ? "다른 전사문이 먼저 등록됐습니다. 최신 버전을 확인한 뒤 다시 시도하세요." : "자료를 읽거나 저장하지 못했습니다. 잠시 후 다시 시도하세요.";
    if (status >= 500) console.error("[archive]", req.method, req.path, String(error.code || error.name || "unknown"));
    res.status(status).json({ code, message, error: message,...(error.current?{current:error.current,conflicts:error.conflicts}: {}) });
  }
};

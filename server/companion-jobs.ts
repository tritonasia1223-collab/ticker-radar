import { randomUUID, timingSafeEqual } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "./storage.js";
import { capSettings } from "../shared/schema.js";

export const jobInputSchema = z.object({
  kind: z.enum(["ui", "editorial"]), prompt: z.string().trim().min(5).max(4000),
  page: z.string().regex(/^\/[a-z0-9/-]{0,100}$/i).default("/"),
}).strict();
export type CompanionJob = z.infer<typeof jobInputSchema> & {
  id: string; status: "queued" | "running" | "review" | "failed" | "deployed";
  createdAt: number; updatedAt: number; summary?: string; branch?: string; commit?: string; pullRequestUrl?: string; error?: string;
};
const jobKey = (id: string) => `companion_job:${id}`;

export function validWorkerToken(header: string | undefined): boolean {
  const secret = process.env.COMPANION_WORKER_TOKEN;
  if (!secret || secret.length < 32 || !header?.startsWith("Bearer ")) return false;
  const actual = Buffer.from(header.slice(7));
  const expected = Buffer.from(secret);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function createCompanionJob(input: unknown): Promise<CompanionJob> {
  const parsed = jobInputSchema.parse(input);
  const now = Date.now();
  const job: CompanionJob = { ...parsed, id: randomUUID(), status: "queued", createdAt: now, updatedAt: now };
  await db.insert(capSettings).values({ key: jobKey(job.id), value: JSON.stringify(job), updatedAt: now });
  return job;
}

export async function getCompanionJob(id: string): Promise<CompanionJob | null> {
  z.string().uuid().parse(id);
  const row = (await db.select({ value: capSettings.value }).from(capSettings).where(eq(capSettings.key, jobKey(id))))[0];
  return row?.value ? JSON.parse(row.value) as CompanionJob : null;
}

export async function listQueuedCompanionJobs(): Promise<CompanionJob[]> {
  const rows = await db.execute(sql`select value from cap_settings
    where starts_with(key, 'companion_job:') and value::jsonb->>'status' = 'queued'
    order by updated_at asc limit 20`);
  return rows.map(row => JSON.parse(String(row.value)) as CompanionJob);
}

export async function claimCompanionJob(): Promise<CompanionJob | null> {
  return db.transaction(async tx => {
    const result = await tx.execute(sql`select key, value from cap_settings
      where starts_with(key, 'companion_job:') and value::jsonb->>'status' = 'queued'
      order by updated_at asc limit 1 for update skip locked`);
    const row = result[0] as { key: string; value: string } | undefined;
    if (!row) return null;
    const job = JSON.parse(row.value) as CompanionJob;
    job.status = "running"; job.updatedAt = Date.now();
    await tx.update(capSettings).set({ value: JSON.stringify(job), updatedAt: job.updatedAt }).where(eq(capSettings.key, row.key));
    return job;
  });
}

const resultSchema = z.object({ id: z.string().uuid(), status: z.enum(["review", "failed"]),
  summary: z.string().max(4000).optional(), error: z.string().max(2000).optional(),
  branch: z.string().max(200).optional(), commit: z.string().regex(/^[0-9a-f]{7,40}$/).optional(),
  pullRequestUrl: z.string().url().refine(url => new URL(url).hostname === "github.com").optional(),
}).strict();
export async function finishCompanionJob(input: unknown): Promise<CompanionJob> {
  const result = resultSchema.parse(input);
  return db.transaction(async tx => {
    const rows = await tx.execute(sql`select value from cap_settings where key = ${jobKey(result.id)} for update`);
    const row = rows[0] as { value: string } | undefined;
    if (!row) throw new Error("작업을 찾지 못했습니다.");
    const job = JSON.parse(row.value) as CompanionJob;
    if (job.status !== "running") throw new Error("실행 중인 작업이 아닙니다.");
    Object.assign(job, result, { updatedAt: Date.now() });
    await tx.update(capSettings).set({ value: JSON.stringify(job), updatedAt: job.updatedAt }).where(eq(capSettings.key, jobKey(job.id)));
    return job;
  });
}

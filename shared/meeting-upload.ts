// Validation is loaded only by the upload form and API, not by the lightweight list.
import { z } from "zod";
import { MAX_RECORDING_BYTES, recordingType, titleFromRecording } from "./meetings.js";

function validDate(value: string) {
  const date = new Date(value);
  return !isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export function inferRecordingDraft(name: string) {
  const stem = name.replace(/\.[^.]+$/, "").trim();
  const full = /^((?:19|20)\d{2})[-_. ]?(\d{2})[-_. ]?(\d{2})(?:[_ .-]+|$)(.*)$/.exec(stem);
  const short = full ? null : /^(\d{2})(\d{2})(\d{2})(?:[_ .-]+|$)(.*)$/.exec(stem);
  const match = full ?? short;
  if (!match) return { title: titleFromRecording(name), date: "", inferredDate: false, needsDateReview: /^\d{4}(?:[_ .-]|$)/.test(stem) };
  const year = full ? Number(match[1]) : Number(match[1]) + (Number(match[1]) >= 70 ? 1900 : 2000);
  const date = `${year}-${match[2]}-${match[3]}`;
  if (!validDate(date)) return { title: titleFromRecording(name), date: "", inferredDate: false, needsDateReview: true };
  const body = match[4].replace(/_+/g, " ").trim();
  // A clock-like suffix is not a meeting title; keep the original name for review.
  const title = body && !/^\d{6}$/.test(body) ? body.slice(0, 200) : titleFromRecording(name);
  return { title, date, inferredDate: true, needsDateReview: false };
}

export const meetingUploadSchema = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1, "회의 제목을 입력하세요.").max(200),
  meetingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(validDate, "올바른 회의 날짜를 입력하세요.").nullable(),
  originalName: z.string().min(1).max(255).refine(name => !!recordingType(name), "지원하는 녹음파일을 선택하세요."),
  byteSize: z.number().int().positive().max(MAX_RECORDING_BYTES, "파일은 1GB 이하로 올려주세요."),
  researchEnabled:z.boolean().default(true),
  meetingId:z.string().uuid().optional(),batchId:z.string().uuid().optional(),fingerprint:z.string().max(400).optional(),
}).strict();

export function inferRecordingPart(name:string){const stem=name.replace(/\.[^.]+$/,'');const match=/^(.*?)[ _-]+(\d{1,3})$/.exec(stem);return match&&Number(match[2])>0?{groupCandidate:match[1],partNo:Number(match[2])}:null;}

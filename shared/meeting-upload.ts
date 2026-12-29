// Validation is loaded only by the upload form and API, not by the lightweight list.
import { z } from "zod";
import { MAX_RECORDING_BYTES, recordingType } from "./meetings.js";

export const meetingUploadSchema = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1, "회의 제목을 입력하세요.").max(200),
  meetingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
    const date = new Date(value);
    return !isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, "올바른 회의 날짜를 입력하세요.").nullable(),
  originalName: z.string().min(1).max(255).refine(name => !!recordingType(name), "지원하는 녹음파일을 선택하세요."),
  byteSize: z.number().int().positive().max(MAX_RECORDING_BYTES, "파일은 1GB 이하로 올려주세요."),
}).strict();

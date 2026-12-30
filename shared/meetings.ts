export const MEETINGS_PAGE_SIZE = 15;
export const MAX_RECORDING_BYTES = 1024 * 1024 * 1024;
export const RECORDING_TYPES: Record<string, string> = {
  mp3: "audio/mpeg", m4a: "audio/mp4", mp4: "audio/mp4", wav: "audio/wav",
  ogg: "audio/ogg", oga: "audio/ogg", flac: "audio/flac", webm: "audio/webm", aac: "audio/aac",
};
export const RECORDING_ACCEPT = Object.keys(RECORDING_TYPES).map(ext => `.${ext}`).join(",");
export function recordingType(name: string) {
  const extension = name.split(".").pop()?.toLowerCase() ?? "";
  return Object.prototype.hasOwnProperty.call(RECORDING_TYPES, extension) ? RECORDING_TYPES[extension] : undefined;
}
export type MeetingUpload = { id: string; title: string; meetingDate: string | null; originalName: string; byteSize: number; meetingId?:string;batchId?:string;fingerprint?:string;researchEnabled?:boolean };
export type MeetingSummary = {
  id: string; title: string; meetingDate: string | null; originalName: string;
  byteSize: number; uploadedAt: string;
};
export type MeetingDetail = MeetingSummary & { contentType: string };
export type MeetingPage = {
  items: MeetingSummary[]; page: number; pageSize: number; total: number; totalPages: number;
  uploadEnabled: boolean;
};
export type UploadTicket = { id: string; objectPath: string; mode: "blob" | "local" };
export function meetingPageNumber(value: unknown) {
  const parsed = typeof value === "string" && /^\d{1,7}$/.test(value) ? Number(value) : 1;
  return Math.max(1, parsed);
}
export function visibleMeetingPages(page: number, total: number): (number | "gap")[] {
  const pages = [...new Set([1, total, page - 1, page, page + 1].filter(n => n >= 1 && n <= total))].sort((a, b) => a - b);
  return pages.flatMap((n, i) => i && n - pages[i - 1] > 1 ? ["gap" as const, n] : [n]);
}
export function recordingSize(bytes: number) {
  return bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : bytes >= 1024 ** 2 ? `${(bytes / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
export function titleFromRecording(name: string) {
  return name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim().slice(0, 200);
}

export function recordingDuration(ms:number|null|undefined){if(ms==null||!Number.isFinite(ms)||ms<0)return '시간 확인 중';const seconds=Math.floor(ms/1000);return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(value=>String(value).padStart(2,'0')).join(':');}

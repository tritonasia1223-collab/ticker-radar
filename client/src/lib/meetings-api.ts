export class MeetingApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export async function meetingRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api/meetings${url}`, options);
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new MeetingApiError(response.status, data?.error || "회의 기록을 불러오지 못했습니다.");
  return data as T;
}
export const meetingPost = <T,>(url: string, data?: unknown) => meetingRequest<T>(url, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data ?? {}),
});
export const meetingQueryOptions = { staleTime: 0, gcTime: 0, refetchOnMount: true, retry: false } as const;
export function uploadLocalRecording(id: string, file: File, contentType: string, progress: (n: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", `/api/meetings/${id}/file`);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.onprogress = event => { if (event.lengthComputable) progress(Math.round(event.loaded / event.total * 100)); };
    xhr.onload = () => xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error("파일을 전송하지 못했습니다. 다시 시도하세요."));
    xhr.onerror = () => reject(new Error("연결이 끊겼습니다. 다시 시도하세요."));
    xhr.send(file);
  });
}

export class ArchiveRequestError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
export function checkedArchiveUrl(url: string) {
  const parsed = new URL(url,window.location.origin);
  if (parsed.origin !== window.location.origin || !parsed.pathname.startsWith("/api/v1/")) throw new Error("자료 주소가 현재 아카이브 서버와 다릅니다.");
  return parsed.href;
}
export async function archiveJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(checkedArchiveUrl(url),{signal});
  const data = await response.json();
  if (!response.ok) throw new ArchiveRequestError(response.status,data.code || "REQUEST_FAILED",data.message || "자료를 읽지 못했습니다.");
  return data;
}

import { describe, it, expect } from "vitest";
import { meetingPageNumber, visibleMeetingPages, MAX_RECORDING_BYTES } from "../shared/meetings";
import { meetingUploadSchema, inferRecordingDraft } from "../shared/meeting-upload";

describe("meeting archive input boundaries", () => {
  it("suggests unambiguous filename dates without inventing titles or merging parts", () => {
    expect(inferRecordingDraft("260702_미국경제 2000~2008-1.m4a")).toMatchObject({ date: "2026-07-02", title: "미국경제 2000~2008-1", inferredDate: true });
    expect(inferRecordingDraft("2026-12-29_유로달러.mp3")).toMatchObject({ date: "2026-12-29", title: "유로달러" });
    expect(inferRecordingDraft("260824_171533.m4a")).toMatchObject({ date: "2026-08-24", title: "260824 171533" });
    expect(inferRecordingDraft("0430_회의.m4a")).toMatchObject({ date: "", needsDateReview: true });
    expect(inferRecordingDraft("260230_잘못된 날짜.wav")).toMatchObject({ date: "", needsDateReview: true });
    expect(inferRecordingDraft("날짜 없는 회의.wav")).toMatchObject({ date: "", title: "날짜 없는 회의" });
  });
  it("rejects corrupt dates and files that cannot be archived", () => {
    const base = { id: crypto.randomUUID(), title: "회의", meetingDate: "2026-12-29", originalName: "회의.M4A", byteSize: 42 };
    expect(meetingUploadSchema.safeParse(base).success).toBe(true);
    for (const patch of [{ meetingDate: "2026-02-30" }, { originalName: "회의.html" }, { byteSize: 0 }, { byteSize: MAX_RECORDING_BYTES + 1 }, { title: " " }]) {
      expect(meetingUploadSchema.safeParse({ ...base, ...patch }).success).toBe(false);
    }
  });
  it("bounds page navigation with a large archive", () => {
    for (const input of ["-1", "0", "1.5", "Infinity", "1000000000000", ["2"], undefined]) expect(meetingPageNumber(input)).toBe(1);
    expect(meetingPageNumber("23")).toBe(23);
    expect(visibleMeetingPages(5000, 10000)).toEqual([1, "gap", 4999, 5000, 5001, "gap", 10000]);
    expect(visibleMeetingPages(1, 1)).toEqual([1]);
  });
});

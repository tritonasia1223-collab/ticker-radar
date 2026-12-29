import { describe, it, expect } from "vitest";
import { meetingPageNumber, visibleMeetingPages, MAX_RECORDING_BYTES } from "../shared/meetings";
import { meetingUploadSchema } from "../shared/meeting-upload";

describe("meeting archive input boundaries", () => {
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

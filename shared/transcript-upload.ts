import { z } from "zod";
export const MAX_TRANSCRIPT_BYTES = 1024 * 1024;
export const transcriptUploadSchema = z.object({
  id: z.string().uuid(), baseVersion: z.number().int().min(0),
  text: z.string().max(MAX_TRANSCRIPT_BYTES).refine(text => text.trim().length > 0 && !text.includes("\0") && new TextEncoder().encode(text).length <= MAX_TRANSCRIPT_BYTES && text.split(/\n[ \t]*\n/).length <= 10000, "전사문은 비어 있지 않은 UTF-8 텍스트이며 1MB·1만 문단 이하여야 합니다."),
}).strict();
export type TranscriptUpload = z.infer<typeof transcriptUploadSchema>;
export function plainTranscriptSegments(text: string) {
  const paragraphs = text.replace(/\r\n?/g, "\n").split(/\n[ \t]*\n/).filter(paragraph => paragraph.trim());
  return paragraphs.flatMap(paragraph => {
    const pieces: string[] = [];
    let piece = "";
    for (const character of paragraph) {
      if (piece.length + character.length > 4000) { pieces.push(piece); piece = ""; }
      piece += character;
    }
    if (piece) pieces.push(piece);
    return pieces;
  }).map((text, index) => ({ segment_id: `seg_${index + 1}`, seq: index + 1, speaker: null, start_ms: null, end_ms: null, text }));
}

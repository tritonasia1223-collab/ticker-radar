import type { ChapterParagraph } from './credit/chapter-reading.js';
import october21 from './editorials/2026-10-21.json' with { type: 'json' };
import october28 from './editorials/2026-10-28.json' with { type: 'json' };
import november4 from './editorials/2026-11-04.json' with { type: 'json' };
import november11 from './editorials/2026-11-11.json' with { type: 'json' };
import november18 from './editorials/2026-11-18.json' with { type: 'json' };
import november25 from './editorials/2026-11-25.json' with { type: 'json' };
import december2 from './editorials/2026-12-02.json' with { type: 'json' };
import december9 from './editorials/2026-12-09.json' with { type: 'json' };
import december16 from './editorials/2026-12-16.json' with { type: 'json' };
import december23 from './editorials/2026-12-23.json' with { type: 'json' };
import december30 from './editorials/2026-12-30.json' with { type: 'json' };
import { octoberWeekTwoEditorial, octoberWeekTwoNote } from './october-week-two-editorial.js';

interface EditorialBlock { id: string; paragraphs: string[]; emphasis?: string[]; note?: string; unchangedNote?: boolean }
const editions: Record<string, { blocks: EditorialBlock[] }> = { [october21.asOf]: october21, [october28.asOf]: october28, [november4.asOf]: november4, [november11.asOf]: november11, [november18.asOf]: november18, [november25.asOf]: november25, [december2.asOf]: december2 };
editions[december9.asOf] = december9;
editions[december16.asOf] = december16;
editions[december23.asOf] = december23;
editions[december30.asOf] = december30;
export const hasWeeklyEditorial = (asOf: string) => Object.hasOwn(editions, asOf);
// Read-only archive export; editorial text and publication rules are unchanged.
export const archivedWeeklyEditions = () => Object.entries(editions).map(([asOf, edition]) => ({ asOf, blocks: edition.blocks }));
export function weeklyEditorial(id: string, asOf: string, weeks = 4): ChapterParagraph[] {
  if (!hasWeeklyEditorial(asOf)) return octoberWeekTwoEditorial(id, asOf, weeks);
  if (weeks !== 4) return [];
  const block = editions[asOf].blocks.find(b => b.id === id);
  return (block?.paragraphs ?? []).map(text => ({ kind: 'analysis', text, ...(block?.emphasis ? { emphasis: block.emphasis } : {}) }));
}
export function weeklyEditorialNote(id: string, asOf: string): string | undefined {
  if (!hasWeeklyEditorial(asOf)) return octoberWeekTwoNote(id, asOf);
  const block = editions[asOf].blocks.find(b => b.id === id);
  return block?.note ?? (block?.unchangedNote ? '새 관측이 없어 지난주 해석을 유지합니다.' : undefined);
}

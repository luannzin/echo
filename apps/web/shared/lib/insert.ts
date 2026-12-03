/**
 * Puts a block — a picture, today — in place of the selection, on a line of its own: a picture in
 * the middle of a sentence splits the sentence in the preview, and nobody pasting one means that.
 * The caret lands after it, ready for the next words.
 */
export const insertBlock = (
  text: string,
  start: number,
  end: number,
  block: string,
): { text: string; caret: number } => {
  const before = text.slice(0, start);
  const after = text.slice(end);
  const lead = before.length === 0 || before.endsWith("\n") ? "" : "\n";
  const tail = after.startsWith("\n") ? "" : "\n";
  const placed = `${lead}${block}${tail}`;
  return { text: before + placed + after, caret: before.length + placed.length };
};

/** What a note's highlighter pen writes on either side of the words it marks. */
const PEN = "==";

export type Marked = { text: string; start: number; end: number };

/**
 * The highlighter pen on a selection: on if it is off, off if it is on. Pressed with nothing
 * selected it leaves an empty pair with the caret inside, ready for the words.
 *
 * "On" means the pen sits immediately around the selection, which is where this puts it — so
 * pressing twice is a no-op, the way every editor's Ctrl B is.
 */
export const toggleMark = (text: string, from: number, to: number): Marked => {
  const picked = text.slice(from, to);
  // A highlight is one line: across a line break the preview would show the pen, not the colour.
  if (picked.includes("\n")) return { text, start: from, end: to };
  // Dragging over a word usually takes the space after it, and `==word ==` is not a highlight.
  const start = from + (picked.length - picked.trimStart().length);
  const end = Math.max(start, to - (picked.length - picked.trimEnd().length));
  const before = text.slice(0, start);
  const words = text.slice(start, end);
  const after = text.slice(end);
  if (before.endsWith(PEN) && after.startsWith(PEN)) {
    return {
      text: before.slice(0, -PEN.length) + words + after.slice(PEN.length),
      start: start - PEN.length,
      end: end - PEN.length,
    };
  }
  return {
    text: before + PEN + words + PEN + after,
    start: start + PEN.length,
    end: end + PEN.length,
  };
};

/** Whether the pen is already on these words: pressing it would take it off, and the text shrink. */
export const isMarked = (text: string, from: number, to: number): boolean =>
  toggleMark(text, from, to).text.length < text.length;

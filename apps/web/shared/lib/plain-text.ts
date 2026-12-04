import { imageIdOf } from "@echo/core";
import type { Token, Tokens } from "marked";
import { copy } from "@/shared/lib/i18n";
import { itemBlocks, lex, textOf } from "@/shared/lib/markdown";

/** Inline markdown as the words it shows: emphasis dropped, a link kept as its text and address. */
const inline = (tokens: readonly Token[]): string =>
  tokens
    .map((token) => {
      switch (token.type) {
        case "link": {
          const words = inline(token.tokens ?? []);
          return words === token.href ? words : `${words} (${token.href})`;
        }
        case "image":
          // A picture in echo has no address a text file can use: it says one was there.
          if (imageIdOf(token.href)) return `[${token.text || copy().editor.picture}]`;
          return token.text ? `${token.text} (${token.href})` : token.href;
        case "br":
          return "\n";
        case "codespan":
        case "escape":
          return token.text;
        default:
          return "tokens" in token && token.tokens ? inline(token.tokens) : textOf(token);
      }
    })
    .join("");

const indent = (text: string, by: string): string =>
  text
    .split("\n")
    .map((line) => (line.length > 0 ? by + line : line))
    .join("\n");

const item = (list: Tokens.List, entry: Tokens.ListItem, at: number): string => {
  const bullet = list.ordered ? `${(list.start === "" ? 1 : list.start) + at}. ` : "- ";
  const box = entry.task ? (entry.checked ? "[x] " : "[ ] ") : "";
  // Continuation lines line up under the first word, the way a list is typed by hand.
  const [first = "", ...rest] = blocks(itemBlocks(entry), entry.loose ? "\n\n" : "\n").split("\n");
  return [bullet + box + first, indent(rest.join("\n"), " ".repeat(bullet.length))]
    .filter((part) => part.length > 0)
    .join("\n");
};

const block = (token: Token): string | null => {
  switch (token.type) {
    case "space":
      return null;
    case "heading":
    case "paragraph":
    case "text":
      return token.tokens ? inline(token.tokens) : token.text;
    case "list": {
      const list = token as Tokens.List;
      return list.items
        .map((entry: Tokens.ListItem, at: number) => item(list, entry, at))
        .join("\n");
    }
    case "blockquote":
      return indent(blocks(token.tokens ?? []), "  ");
    case "code":
      return token.text;
    case "hr":
      return "———";
    case "table":
      return [token.header, ...token.rows]
        .map((row: Tokens.TableCell[]) => row.map((cell) => inline(cell.tokens)).join("\t"))
        .join("\n");
    default:
      return token.raw.trim();
  }
};

const blocks = (tokens: readonly Token[], gap = "\n\n"): string =>
  tokens
    .map(block)
    .filter((text): text is string => text !== null)
    .join(gap);

/**
 * A note as plain text: what it says, without the markdown that dresses it. Headings, lists and
 * paragraphs keep their shape through line breaks and bullets, since a `.txt` has nothing else to
 * show shape with.
 */
export const plainText = (markdown: string): string =>
  `${blocks(lex(markdown)).replace(/^\n+/, "").trimEnd()}\n`;

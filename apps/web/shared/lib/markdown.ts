import { Marked, type Token, type TokenizerExtension, type Tokens, type TokensList } from "marked";

/**
 * `==words==`, the highlighter pen. Not CommonMark, but it is what Obsidian, Typora and Bear write,
 * so a note pasted out of any of them keeps its highlights. One line at most: a stray `==` opening a
 * paragraph should not swallow the rest of the note.
 */
const mark: TokenizerExtension = {
  name: "mark",
  level: "inline",
  start: (src) => {
    const at = src.indexOf("==");
    return at < 0 ? undefined : at;
  },
  tokenizer(src, tokens) {
    // Only where a highlight can start: not glued to a word or to another `=`, so `a==b`, `x === y`
    // and `===` stay as typed.
    const before = tokens.at(-1)?.raw.at(-1) ?? "";
    if (/[\p{L}\p{N}_=]/u.test(before)) return undefined;
    const found = /^==([^\s=](?:[^\n]*?[^\s=])?)==(?![=\p{L}\p{N}_])/u.exec(src);
    if (!found) return undefined;
    const words = found[1] ?? "";
    return { type: "mark", raw: found[0], text: words, tokens: this.lexer.inlineTokens(words) };
  },
};

/**
 * Its own instance rather than `marked.use`, which would change the module-wide parser for anyone
 * else who imports `marked` — the preview and the exports read notes the same way because they
 * share this one, not because they share a global.
 */
const reader = new Marked({ extensions: [mark] });

/** A note's markdown, read into tokens: CommonMark and GFM, plus `==highlights==`. */
export const lex = (markdown: string): TokensList => reader.lexer(markdown);

/** Every token, nested ones included, in document order. */
export const walk = (tokens: TokensList | Token[], visit: (token: Token) => void): void => {
  reader.walkTokens(tokens, visit);
};

/** A token's own words, for the kinds that carry no children of their own. */
export const textOf = (token: Token): string =>
  "text" in token && typeof token.text === "string" ? token.text : token.raw;

/**
 * A list item's own blocks, without the `checkbox` token marked puts first in a task item. The item
 * already says `task` and `checked`; an export that also walked the token would write the box twice.
 */
export const itemBlocks = (item: Tokens.ListItem): Token[] =>
  item.tokens.filter((token) => token.type !== "checkbox");

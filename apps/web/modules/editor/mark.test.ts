import { expect, test } from "bun:test";
import type { Tokens } from "marked";
import { lex } from "@/shared/lib/markdown";
import { isMarked, toggleMark } from "./mark";

test("the pen goes around the selection and keeps it selected", () => {
  expect(toggleMark("buy milk today", 4, 8)).toEqual({
    text: "buy ==milk== today",
    start: 6,
    end: 10,
  });
});

test("pressing it again takes the pen off", () => {
  const on = toggleMark("buy milk today", 4, 8);
  expect(toggleMark(on.text, on.start, on.end)).toEqual({
    text: "buy milk today",
    start: 4,
    end: 8,
  });
});

test("the bar knows a highlight by the pen right around the words", () => {
  expect(isMarked("buy ==milk== today", 6, 10)).toBe(true);
  expect(isMarked("buy milk today", 4, 8)).toBe(false);
  expect(isMarked("==buy==\nmilk", 2, 10)).toBe(false);
});

test("with nothing selected it leaves an empty pair with the caret inside", () => {
  expect(toggleMark("note", 4, 4)).toEqual({ text: "note====", start: 6, end: 6 });
});

test("the preview reads ==words== as a highlight, with markdown inside it", () => {
  const [paragraph] = lex("call ==**mum** back== later");
  const inline = paragraph && "tokens" in paragraph ? (paragraph.tokens ?? []) : [];
  const mark = inline.find((token) => token.type === "mark") as Tokens.Generic | undefined;
  expect(mark?.text).toBe("**mum** back");
  expect(mark?.tokens?.[0]?.type).toBe("strong");
});

test("a lone == or one spanning lines is left as typed", () => {
  const types = (markdown: string) =>
    lex(markdown).flatMap((block) =>
      ("tokens" in block ? (block.tokens ?? []) : []).map((t) => t.type),
    );
  expect(types("a == b")).not.toContain("mark");
  expect(types("==open\nclosed==")).not.toContain("mark");
  expect(types("== spaced ==")).not.toContain("mark");
});

test("the space a drag picks up after a word stays outside the pen", () => {
  expect(toggleMark("buy milk today", 4, 9)).toEqual({
    text: "buy ==milk== today",
    start: 6,
    end: 10,
  });
});

test("a selection across lines is left alone", () => {
  expect(toggleMark("a\nb", 0, 3)).toEqual({ text: "a\nb", start: 0, end: 3 });
});

test("== glued to a word or to more = is not a highlight", () => {
  const types = (markdown: string) =>
    lex(markdown).flatMap((block) =>
      ("tokens" in block ? (block.tokens ?? []) : []).map((t) => t.type),
    );
  expect(types("a==b && c==d")).not.toContain("mark");
  expect(types("===x===")).not.toContain("mark");
  expect(types("so ==this== matters")).toContain("mark");
});

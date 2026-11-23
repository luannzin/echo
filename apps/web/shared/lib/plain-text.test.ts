import { expect, test } from "bun:test";
import { plainText } from "./plain-text";

test("a note reads as its words, with the markdown taken off", () => {
  expect(plainText("# Groceries\n\nBuy **milk** and ==eggs==, see [the list](https://x.y).")).toBe(
    "Groceries\n\nBuy milk and eggs, see the list (https://x.y).\n",
  );
});

test("lists keep their bullets, numbers, boxes and nesting", () => {
  expect(plainText("- [ ] call\n- [x] pay\n  - rent\n\n3. three\n4. four")).toBe(
    "- [ ] call\n- [x] pay\n  - rent\n\n3. three\n4. four\n",
  );
});

test("code stays as written and a table becomes tab-separated rows", () => {
  expect(plainText("```\nlet x = 1 **not bold**\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |")).toBe(
    "let x = 1 **not bold**\n\na\tb\n1\t2\n",
  );
});

test("a list may start at zero, and a quote opening the note keeps its indent", () => {
  expect(plainText("0. a\n1. b")).toBe("0. a\n1. b\n");
  expect(plainText("> - q\n> - r")).toBe("  - q\n  - r\n");
});

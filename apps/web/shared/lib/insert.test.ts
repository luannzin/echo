import { expect, test } from "bun:test";
import { insertBlock } from "./insert";

test("a picture pasted mid-line goes on a line of its own", () => {
  expect(insertBlock("see this here", 9, 9, "![](img:a)")).toEqual({
    text: "see this \n![](img:a)\nhere",
    caret: 21,
  });
});

test("at the start of a line, or replacing a selection, no extra break is added", () => {
  expect(insertBlock("one\ntwo", 4, 7, "![](img:a)")).toEqual({
    text: "one\n![](img:a)\n",
    caret: 15,
  });
  expect(insertBlock("", 0, 0, "![](img:a)")).toEqual({ text: "![](img:a)\n", caret: 11 });
});

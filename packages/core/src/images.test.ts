import { expect, test } from "bun:test";
import { imageIdOf, imageIdsIn, imageMarkdown, withoutImages } from "./images";

const ID = "0b9c2f4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f";

test("a picture's reference is plain markdown that names it", () => {
  expect(imageMarkdown(ID)).toBe(`![](img:${ID})`);
  expect(imageIdOf(`img:${ID}`)).toBe(ID);
  expect(imageIdOf("https://example.com/cat.png")).toBeNull();
});

test("words without pictures keep the alt text and every other image", () => {
  expect(withoutImages(`before ![](img:${ID}) after`)).toBe("before  after");
  expect(withoutImages(`![the receipt](img:${ID})`)).toBe("the receipt");
  expect(withoutImages("![cat](https://example.com/cat.png)")).toBe(
    "![cat](https://example.com/cat.png)",
  );
});

test("each picture a note refers to is listed once", () => {
  expect(imageIdsIn(`${imageMarkdown(ID)} and again ${imageMarkdown(ID)}`)).toEqual([ID]);
});

test("only an id shaped like one is a picture", () => {
  expect(imageIdOf("img:beef")).toBeNull();
  expect(imageIdsIn("![](img:beef)")).toEqual([]);
  expect(withoutImages("![](img:beef)")).toBe("![](img:beef)");
});

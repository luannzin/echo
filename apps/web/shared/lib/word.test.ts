import { expect, test } from "bun:test";
import { inflateRawSync } from "node:zlib";
import { wordDocument } from "./word";

/** One file out of a zip, read through its central directory — enough to look inside a `.docx`. */
const unzip = (zip: Uint8Array, name: string): string => {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.byteLength - 22;
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0; left -= 1) {
    const length = view.getUint16(at + 28, true);
    const entry = new TextDecoder().decode(zip.subarray(at + 46, at + 46 + length));
    if (entry === name) {
      const local = view.getUint32(at + 42, true);
      const start =
        local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const data = zip.subarray(start, start + view.getUint32(at + 20, true));
      const method = view.getUint16(at + 10, true);
      return new TextDecoder().decode(method === 8 ? inflateRawSync(data) : data);
    }
    at += 46 + length + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  throw new Error(`${name} is not in the zip`);
};

test("a note becomes a Word document with its headings, emphasis and highlights", async () => {
  const docx = await wordDocument("# Plan\n\nShip **today**, ==not later==.\n\n- one\n- two");
  // A zip, which is what a .docx is.
  expect(String.fromCharCode(docx[0] ?? 0, docx[1] ?? 0)).toBe("PK");
  const xml = unzip(docx, "word/document.xml");
  expect(xml).toContain('w:val="Heading1"');
  expect(xml).toContain("<w:b/>");
  expect(xml).toContain('w:highlight w:val="yellow"');
  expect(xml).toContain(">not later<");
  expect(xml).toContain("<w:numPr>");
});

test("code inside a list item is kept, and deep nesting does not fail", async () => {
  const code = unzip(await wordDocument("- a\n\n  ```\n  inside\n  ```"), "word/document.xml");
  expect(code).toContain(">inside<");
  const deep = Array.from({ length: 12 }, (_, at) => `${"  ".repeat(at)}- level ${at}`).join("\n");
  expect(unzip(await wordDocument(deep), "word/document.xml")).toContain(">level 11<");
});

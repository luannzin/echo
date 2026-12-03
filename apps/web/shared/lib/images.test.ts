import { expect, test } from "bun:test";
import { type Pictures, pictureHandlers, pictureTypeIn, pictureTypeOf } from "./images";

const png = new File([new Uint8Array([1])], "shot.png", { type: "image/png" });
const svg = new File(["<svg/>"], "logo.svg", { type: "image/svg+xml" });
const pdf = new File([new Uint8Array([1])], "bill.pdf", { type: "application/pdf" });

/** The handlers on a box, and what each one was handed. */
const box = () => {
  const taken: Pictures[] = [];
  return { handlers: pictureHandlers((files) => taken.push(files)), taken };
};

/** An event with only what the handlers read, and a record of whether it was cancelled. */
const event = <T>(fields: object) => {
  const record = { prevented: false };
  const shaped = { ...fields, preventDefault: () => (record.prevented = true) } as T;
  return { shaped, record };
};

const paste = (text: string, files: File[]) =>
  event<React.ClipboardEvent<HTMLTextAreaElement>>({
    clipboardData: { getData: (type: string) => (type === "text/plain" ? text : ""), files },
  });

const drop = (files: File[]) =>
  event<React.DragEvent<HTMLTextAreaElement>>({
    dataTransfer: { types: files.length > 0 ? ["Files"] : ["text/plain"], files },
  });

test("a pasted picture is taken, and the browser is kept from pasting it too", () => {
  const { handlers, taken } = box();
  const { shaped, record } = paste("", [png]);
  handlers.onPaste(shaped);
  expect(taken).toEqual([[png]]);
  expect(record.prevented).toBe(true);
});

test("a paste that carries words as well pastes the words", () => {
  const { handlers, taken } = box();
  const { shaped, record } = paste("Q3 total", [png]);
  handlers.onPaste(shaped);
  expect(taken).toHaveLength(0);
  expect(record.prevented).toBe(false);
});

test("an SVG is not taken: it is a document, not a picture", () => {
  const { handlers, taken } = box();
  handlers.onDrop(drop([svg]).shaped);
  expect(taken).toHaveLength(0);
});

test("a drop keeps the pictures and leaves the rest", () => {
  const { handlers, taken } = box();
  const { shaped, record } = drop([pdf, png]);
  handlers.onDrop(shaped);
  expect(taken).toEqual([[png]]);
  expect(record.prevented).toBe(true);
});

test("dragging words over the box is left to the browser", () => {
  const { handlers } = box();
  const words = drop([]);
  handlers.onDragOver(words.shaped);
  expect(words.record.prevented).toBe(false);
  const files = drop([png]);
  handlers.onDragOver(files.shaped);
  expect(files.record.prevented).toBe(true);
});

test("a dropped file is a picture by its name, in any case and on any system", () => {
  expect(pictureTypeOf("/home/ana/Pictures/receipt.JPG")).toBe("image/jpeg");
  expect(pictureTypeOf("C:\\Users\\ana\\shot.png")).toBe("image/png");
  expect(pictureTypeOf("/home/ana/bill.pdf")).toBeNull();
  expect(pictureTypeOf("/home/ana/logo.svg")).toBeNull();
  expect(pictureTypeOf("/home/ana/png")).toBeNull();
});

test("a pasted picture's type is read from its first bytes", () => {
  const bytes = (...head: (number | string)[]) =>
    Uint8Array.from(
      head.flatMap((part) =>
        typeof part === "string" ? [...part].map((c) => c.charCodeAt(0)) : [part],
      ),
    );
  expect(pictureTypeIn(bytes(0x89, "PNG\r\n"))).toBe("image/png");
  expect(pictureTypeIn(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
  expect(pictureTypeIn(bytes("RIFF", 0, 0, 0, 0, "WEBPVP8 "))).toBe("image/webp");
  expect(pictureTypeIn(bytes("<svg xmlns"))).toBeNull();
  expect(pictureTypeIn(new Uint8Array())).toBeNull();
});

test("in a browser, a paste with neither words nor a picture is left to the browser", () => {
  const { handlers, taken } = box();
  const { shaped, record } = paste("", []);
  handlers.onPaste(shaped);
  expect(taken).toHaveLength(0);
  expect(record.prevented).toBe(false);
});

test("on the desktop, a paste read natively is handed over before the clipboard answers", async () => {
  const shot = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
  Object.assign(globalThis, {
    window: { __TAURI_INTERNALS__: { invoke: async () => shot.buffer } },
  });
  try {
    const { handlers, taken } = box();
    const { shaped, record } = paste("", []);
    handlers.onPaste(shaped);
    // Already handed over, so the composer holds an Enter pressed while the clipboard is read.
    expect(taken).toHaveLength(1);
    expect(record.prevented).toBe(true);
    expect((await taken[0])?.map((file) => file.type)).toEqual(["image/png"]);
  } finally {
    Reflect.deleteProperty(globalThis, "window");
  }
});

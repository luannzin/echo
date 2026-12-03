import { imageIdsIn, imageMarkdown, mapImages } from "@echo/core";
import { getEcho } from "@/shared/lib/echo";
import { insertBlock } from "@/shared/lib/insert";
import { encode, picturesIn, shrinkImage } from "@/shared/lib/shrink";
import { isDesktopApp } from "@/shared/lib/tauri";

/** Shrinks and stores a picture, and returns the markdown that puts it in a note. */
export const putImage = async (file: File): Promise<string> => {
  const [echo, image] = await Promise.all([getEcho(), shrinkImage(file)]);
  const stored = await echo.images.add(image);
  return imageMarkdown(stored.id);
};

/**
 * Pictures for a text box, or the promise of them. A paste on the Linux desktop is read on the
 * native side first, and it is handed over at once all the same: a box that holds its note while
 * pictures are on their way has to count this one from the paste, not from when its bytes arrive.
 */
export type Pictures = File[] | Promise<File[]>;

/**
 * Pictures pasted or dropped into a text box: each one shrunk, stored, and its reference written
 * where the caret is *when it is ready* — read from the element then, not when the picture arrived,
 * because the writer may have kept typing while it was being shrunk.
 */
export const placePictures = async (
  files: Pictures,
  box: { readonly current: HTMLTextAreaElement | null },
  place: (text: string, caret: number) => void,
  fail: () => void,
): Promise<void> => {
  for (const file of await files) {
    try {
      const reference = await putImage(file);
      const element = box.current;
      // The box went away while the picture was being shrunk: say so, rather than drop it.
      if (!element) return fail();
      const next = insertBlock(
        element.value,
        element.selectionStart,
        element.selectionEnd,
        reference,
      );
      place(next.text, next.caret);
    } catch {
      fail();
    }
  }
};

/** What a picture's first bytes say it is, or null when it is not a picture echo takes. */
export const pictureTypeIn = (bytes: Uint8Array): string | null => {
  const at = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (at(0, 4) === "\x89PNG") return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (at(0, 4) === "GIF8") return "image/gif";
  if (at(0, 4) === "RIFF" && at(8, 12) === "WEBP") return "image/webp";
  if (at(4, 12) === "ftypavif") return "image/avif";
  if (at(0, 2) === "BM") return "image/bmp";
  return null;
};

/**
 * The picture on the clipboard, read by the desktop side. WebKitGTK hands a page's `paste` event no
 * picture: measured on 2.52, a screenshot arrives with no types, a browser's "copy image" as
 * `text/html` alone and a copied file as its path. Null when there is none to paste, and on hosts
 * whose webview hands the picture over itself, where the Rust side answers with nothing.
 */
const pastedPicture = async (): Promise<File | null> => {
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    const bytes = new Uint8Array(await invoke<ArrayBuffer>("pasted_picture"));
    const type = pictureTypeIn(bytes);
    return type === null ? null : new File([bytes], "pasted", { type });
  } catch (cause) {
    console.error("[echo] the clipboard could not be read:", cause);
    return null;
  }
};

/**
 * What a text box needs to take pictures, handed to `<textarea>` as they are. The data attribute is
 * how a drop on the desktop window finds the box it landed on.
 */
export const pictureHandlers = (take: (files: Pictures) => void) => ({
  "data-pictures": "",
  onPaste: (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    // A cell copied from a spreadsheet or a stretch of a web page carries a picture of itself
    // beside the words. The words are what was meant.
    if (event.clipboardData.getData("text/plain")) return;
    const pictures = picturesIn(event.clipboardData);
    if (pictures.length > 0) {
      event.preventDefault();
      take(pictures);
      return;
    }
    // The desktop window's own webview may have hidden the picture (`pastedPicture`), so a paste
    // with no words and no picture in it is asked of the native side instead.
    if (!isDesktopApp()) return;
    event.preventDefault();
    take(pastedPicture().then((picture) => (picture ? [picture] : [])));
  },
  // Allowing the drop is what lets it happen at all; without it the browser opens the file.
  onDragOver: (event: React.DragEvent<HTMLTextAreaElement>) => {
    if (event.dataTransfer.types.includes("Files")) event.preventDefault();
  },
  onDrop: (event: React.DragEvent<HTMLTextAreaElement>) => {
    const pictures = picturesIn(event.dataTransfer);
    if (pictures.length === 0) return;
    event.preventDefault();
    take(pictures);
  },
});

/** The pictures a canvas can read in every engine echo runs in, by what their names end in. */
const PICTURE_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  avif: "image/avif",
};

/** The type a dropped file's name says it is, or null when it is not a picture echo takes. */
export const pictureTypeOf = (path: string): string | null =>
  PICTURE_TYPES[path.split(".").pop()?.toLowerCase() ?? ""] ?? null;

/**
 * Whether a drop on the desktop window is this box's: the box under it, or, when it landed on no
 * box, the one with the caret. Tauri hands over the platform's own units, typed physical on all of
 * them: client pixels on Windows, logical pixels on macOS and Linux.
 *
 * ponytail: page zoom is not taken out on macOS and Linux, so in a zoomed window the point can miss
 * the box under the cursor; it then lands on no box, and the box with the caret takes the picture.
 */
const isDropFor = (element: HTMLTextAreaElement, { x, y }: { x: number; y: number }): boolean => {
  const scale = /windows/i.test(navigator.userAgent) ? window.devicePixelRatio : 1;
  const under = document.elementFromPoint(x / scale, y / scale)?.closest("[data-pictures]");
  return under ? under === element : document.activeElement === element;
};

/**
 * Pictures dropped on this box in the desktop window. Tauri takes every file drop there for itself
 * and hands the page the paths, which is the only way one reaches a note at all: WebKitGTK gives a
 * page neither the file nor its path. `src-tauri/src/lib.rs` allows reading exactly those paths.
 * Returns the way to stop listening.
 */
export const takeDroppedPictures = (
  box: { readonly current: HTMLTextAreaElement | null },
  take: (files: File[]) => void,
  fail: () => void,
): (() => void) => {
  if (!isDesktopApp()) return () => {};
  let stop: (() => void) | undefined;
  let stopped = false;
  // Imported here rather than at the top so the web build never loads a bridge to a Rust side that
  // is not there.
  void Promise.all([import("@tauri-apps/api/webview"), import("@tauri-apps/plugin-fs")])
    .then(([{ getCurrentWebview }, { readFile }]) =>
      getCurrentWebview().onDragDropEvent(async ({ payload }) => {
        const element = box.current;
        if (payload.type !== "drop" || !element || !isDropFor(element, payload.position)) return;
        const pictures = payload.paths.flatMap((path) => {
          const type = pictureTypeOf(path);
          return type === null ? [] : [{ path, type }];
        });
        if (pictures.length === 0) return;
        try {
          const files = await Promise.all(
            pictures.map(
              async ({ path, type }) =>
                new File([(await readFile(path)) as BlobPart], path.split(/[\\/]/).pop() ?? "", {
                  type,
                }),
            ),
          );
          take(files);
        } catch {
          fail();
        }
      }),
    )
    .then((unlisten) => {
      if (stopped) unlisten();
      else stop = unlisten;
    })
    .catch((cause) => console.error("[echo] dropped pictures cannot be heard:", cause));
  return () => {
    stopped = true;
    stop?.();
  };
};

export type ShownImage = { url: string; width: number; height: number };

/**
 * Object URLs, one per picture, for as long as the window is open. The preview re-renders on every
 * keystroke and a fresh URL each time would re-decode the picture each time.
 *
 * ponytail: never revoked. A session holds what it has shown, a few hundred KB a picture; a reader
 * scrolling through thousands of them in one sitting is when this wants an LRU.
 */
const shown = new Map<string, Promise<ShownImage | null>>();

/** A stored picture, ready for `<img>`. Null when no picture has that id any more. */
export const imageUrl = (id: string): Promise<ShownImage | null> => {
  let found = shown.get(id);
  if (!found) {
    found = getEcho()
      .then((echo) => echo.images.get(id))
      .then((image) =>
        image === null
          ? null
          : {
              url: URL.createObjectURL(new Blob([image.bytes as BlobPart], { type: image.type })),
              width: image.width,
              height: image.height,
            },
      )
      .catch(() => {
        // Not remembered: a database that failed to open once may open on the next look.
        shown.delete(id);
        return null;
      });
    shown.set(id, found);
  }
  return found;
};

/** A stored picture in a form a Word document can hold: Word reads JPEG, PNG and GIF, not WebP. */
export type Picture = {
  type: "jpg" | "png" | "gif";
  data: Uint8Array;
  width: number;
  height: number;
};

const WORD_TYPES: Record<string, Picture["type"]> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
};

const asJpeg = async (bytes: Uint8Array, type: string): Promise<Uint8Array> => {
  const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type }));
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No canvas to convert the picture on");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  return new Uint8Array(await (await encode(canvas, "image/jpeg")).arrayBuffer());
};

/** Every picture a note refers to, ready to go into a copy of it. A missing one is left out. */
export const picturesFor = async (content: string): Promise<Map<string, Picture>> => {
  const ids = imageIdsIn(content);
  const pictures = new Map<string, Picture>();
  if (ids.length === 0) return pictures;
  const echo = await getEcho();
  for (const id of ids) {
    const image = await echo.images.get(id);
    if (image === null) continue;
    const type = WORD_TYPES[image.type];
    pictures.set(id, {
      type: type ?? "jpg",
      data: type ? image.bytes : await asJpeg(image.bytes, image.type),
      width: image.width,
      height: image.height,
    });
  }
  return pictures;
};

const MIME: Record<Picture["type"], string> = {
  jpg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
};

/**
 * The note with its pictures written into it as data URLs, so a markdown copy shows them wherever it
 * is opened. Heavier than the note, by exactly the pictures — which is what a copy of it is.
 */
export const withPicturesInline = async (
  content: string,
  pictures: Map<string, Picture>,
): Promise<string> => {
  const urls = new Map<string, string>();
  for (const [id, picture] of pictures) urls.set(id, await dataUrl(picture));
  return mapImages(content, (id, alt) => {
    const url = urls.get(id);
    return url === undefined ? imageMarkdown(id, alt) : `![${alt}](${url})`;
  });
};

/** FileReader rather than `Uint8Array.toBase64`, which older WebKit — the Linux window — lacks. */
const dataUrl = (picture: Picture): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(new Blob([picture.data as BlobPart], { type: MIME[picture.type] }));
  });

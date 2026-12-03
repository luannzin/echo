import { imageIdsIn, imageMarkdown, mapImages } from "@echo/core";
import { getEcho } from "@/shared/lib/echo";
import { insertBlock } from "@/shared/lib/insert";
import { encode, picturesIn, shrinkImage } from "@/shared/lib/shrink";

/** Shrinks and stores a picture, and returns the markdown that puts it in a note. */
export const putImage = async (file: File): Promise<string> => {
  const [echo, image] = await Promise.all([getEcho(), shrinkImage(file)]);
  const stored = await echo.images.add(image);
  return imageMarkdown(stored.id);
};

/**
 * Pictures pasted or dropped into a text box: each one shrunk, stored, and its reference written
 * where the caret is *when it is ready* — read from the element then, not when the picture arrived,
 * because the writer may have kept typing while it was being shrunk.
 */
export const placePictures = async (
  files: File[],
  box: { readonly current: HTMLTextAreaElement | null },
  place: (text: string, caret: number) => void,
  fail: () => void,
): Promise<void> => {
  for (const file of files) {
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

/** What a text box needs to take pictures, handed to `<textarea>` as they are. */
export const pictureHandlers = (take: (files: File[]) => void) => ({
  onPaste: (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    // A cell copied from a spreadsheet or a stretch of a web page carries a picture of itself
    // beside the words. The words are what was meant.
    if (event.clipboardData.getData("text/plain")) return;
    const pictures = picturesIn(event.clipboardData);
    if (pictures.length === 0) return;
    event.preventDefault();
    take(pictures);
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

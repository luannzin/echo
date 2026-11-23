import type { NoteImageCreate } from "@echo/types";

/**
 * The longest side a stored picture keeps. Wider than any column a note is read in, and small
 * enough that a phone photo of 3–5MB lands at a few hundred KB: a reader pasting a hundred of them
 * should not find echo's database has grown by half a gigabyte.
 */
const MAX_SIDE = 1600;
const QUALITY = 0.8;

/** SVG is left out: it is a document, not a picture, and canvas cannot read it everywhere. */
export const isPicture = (file: File): boolean =>
  file.type.startsWith("image/") && file.type !== "image/svg+xml";

/** The pictures among whatever was pasted or dropped. */
export const picturesIn = (transfer: DataTransfer | null): File[] =>
  [...(transfer?.files ?? [])].filter(isPicture);

export const encode = (canvas: HTMLCanvasElement, type: string): Promise<Blob> =>
  new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("The picture could not be encoded"))),
      type,
      QUALITY,
    ),
  );

/**
 * A picture at the size echo keeps it: no side over `MAX_SIDE`, as WebP. WebKit — Safari, and the
 * Linux desktop window — cannot write WebP and quietly hands back a PNG instead, so there it is
 * JPEG on white, since JPEG has no transparency to keep.
 *
 * A picture that needed no shrinking and is already smaller than what re-encoding makes (an icon,
 * a crisp screenshot, a GIF that would lose its animation) is kept as it came.
 */
export const shrinkImage = async (file: Blob): Promise<NoteImageCreate> => {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No canvas to shrink the picture on");

  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  let encoded = await encode(canvas, "image/webp");
  if (encoded.type !== "image/webp") {
    context.globalCompositeOperation = "destination-over";
    context.fillStyle = "#fff";
    context.fillRect(0, 0, width, height);
    encoded = await encode(canvas, "image/jpeg");
  }

  const kept = scale === 1 && file.size <= encoded.size ? file : encoded;
  return { type: kept.type, width, height, bytes: new Uint8Array(await kept.arrayBuffer()) };
};

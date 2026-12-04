import { imageIdsIn } from "@echo/core";
import { plainText } from "@/shared/lib/plain-text";
import { isDesktopApp } from "@/shared/lib/tauri";
import { wordDocument } from "@/shared/lib/word";

/** What a copy can be: the note as written, as plain text, or as a Word document. */
export type CopyFormat = "md" | "txt" | "docx";

export const COPY_FORMATS: readonly CopyFormat[] = ["md", "txt", "docx"];

const KINDS: Record<CopyFormat, { name: string; type: string }> = {
  md: { name: "Markdown", type: "text/markdown;charset=utf-8" },
  txt: { name: "Text", type: "text/plain;charset=utf-8" },
  docx: {
    name: "Word",
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  },
};

/**
 * A filename from the note's own title — the same title the list shows, so the file on disk is
 * recognisable as the note it came from. Everything a filesystem objects to is replaced rather than
 * dropped, so two notes never collapse onto one name by losing their punctuation.
 */
export const filenameFor = (title: string, format: CopyFormat = "md"): string => {
  const cleaned = title
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60)
    .trim();
  return `${cleaned.length > 0 ? cleaned : "note"}.${format}`;
};

const bodyOf = async (content: string, format: CopyFormat): Promise<string | Uint8Array> => {
  if (format === "txt") return plainText(content);
  // Pictures are read from the database only for a copy that carries them, and the module that
  // reads them is loaded only then: most notes have none.
  const pictures =
    imageIdsIn(content).length === 0
      ? null
      : await import("@/shared/lib/images").then(async ({ picturesFor, withPicturesInline }) => {
          const found = await picturesFor(content);
          return { found, inline: () => withPicturesInline(content, found) };
        });
  if (format === "docx") return wordDocument(content, pictures?.found);
  return pictures ? pictures.inline() : content;
};

/**
 * Writes the note out as a file, one way. It is a copy and stays a copy: the note goes on living in
 * the database, and nothing here remembers where the file went, so editing one never touches the
 * other.
 *
 * Two paths, because the two hosts hand a file over differently. The desktop opens a real save
 * dialog and writes where it is told; the browser hands the file to the download it already knows
 * how to do. Resolves false when the writer cancelled, which is not a failure.
 */
export const saveCopy = async (
  title: string,
  content: string,
  format: CopyFormat = "md",
): Promise<boolean> => {
  const name = filenameFor(title, format);
  const kind = KINDS[format];

  if (isDesktopApp()) {
    // Imported here rather than at the top so the web build never loads a bridge to a Rust side
    // that is not there.
    const [{ save }, { writeFile, writeTextFile }] = await Promise.all([
      import("@tauri-apps/plugin-dialog"),
      import("@tauri-apps/plugin-fs"),
    ]);
    const path = await save({
      defaultPath: name,
      filters: [{ name: kind.name, extensions: [format] }],
    });
    if (path === null) return false;
    const body = await bodyOf(content, format);
    if (typeof body === "string") await writeTextFile(path, body);
    else await writeFile(path, body);
    return true;
  }

  const body = await bodyOf(content, format);
  // `BlobPart` wants an ArrayBuffer-backed view; `docx` hands back exactly that, typed loosely.
  const url = URL.createObjectURL(new Blob([body as BlobPart], { type: kind.type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
  return true;
};

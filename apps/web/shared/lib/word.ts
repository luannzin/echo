import { imageIdOf } from "@echo/core";
import type { ExternalHyperlink, ImageRun, IRunOptions, Paragraph, Table, TextRun } from "docx";
import type { Token, Tokens } from "marked";
import { copy } from "@/shared/lib/i18n";
import type { Picture } from "@/shared/lib/images";
import { itemBlocks, lex, textOf, walk } from "@/shared/lib/markdown";

/** The `docx` module, loaded on the first export rather than with the app: most notes never go to Word. */
type Docx = typeof import("docx");
type Run = TextRun | ExternalHyperlink | ImageRun;
type Style = Omit<IRunOptions, "text" | "children">;

const MONO = "Courier New";
/** A Letter or A4 page's text width at Word's default margins, in the pixels `ImageRun` counts in. */
const PAGE_WIDTH = 600;
/** Word's left indent is in twentieths of a point: 720 is half an inch, its own default list step. */
const STEP = 720;

const runs = (docx: Docx, tokens: readonly Token[], style: Style = {}): Run[] =>
  tokens.flatMap((token): Run[] => {
    switch (token.type) {
      case "strong":
        return runs(docx, token.tokens ?? [], { ...style, bold: true });
      case "em":
        return runs(docx, token.tokens ?? [], { ...style, italics: true });
      case "del":
        return runs(docx, token.tokens ?? [], { ...style, strike: true });
      case "mark":
        return runs(docx, token.tokens ?? [], { ...style, highlight: "yellow" });
      case "codespan":
        return [new docx.TextRun({ ...style, text: token.text, font: MONO })];
      case "link":
        return [
          new docx.ExternalHyperlink({
            link: token.href,
            children: runs(docx, token.tokens ?? [], { ...style, style: "Hyperlink" }).filter(
              (run): run is TextRun => run instanceof docx.TextRun,
            ),
          }),
        ];
      case "image": {
        const picture = (token as Tokens.Generic).picture as Picture | undefined;
        if (picture) {
          const scale = Math.min(1, PAGE_WIDTH / picture.width);
          return [
            new docx.ImageRun({
              type: picture.type,
              data: picture.data,
              transformation: {
                width: Math.round(picture.width * scale),
                height: Math.round(picture.height * scale),
              },
            }),
          ];
        }
        // A picture echo no longer has, or one that lives on the web: the document says where.
        return [
          new docx.TextRun({
            ...style,
            text: imageIdOf(token.href)
              ? `[${token.text || copy().editor.picture}]`
              : `${token.text || token.href} (${token.href})`,
          }),
        ];
      }
      case "br":
        return [new docx.TextRun({ ...style, break: 1 })];
      default:
        return "tokens" in token && token.tokens
          ? runs(docx, token.tokens, style)
          : [new docx.TextRun({ ...style, text: textOf(token) })];
    }
  });

const HEADINGS = [
  "HEADING_1",
  "HEADING_2",
  "HEADING_3",
  "HEADING_4",
  "HEADING_5",
  "HEADING_6",
] as const;

const list = (docx: Docx, token: Tokens.List, depth: number): (Paragraph | Table)[] =>
  token.items.flatMap((entry, at) => {
    const box = entry.task ? (entry.checked ? "☑ " : "☐ ") : "";
    const number = token.ordered ? `${(token.start === "" ? 1 : token.start) + at}. ` : "";
    return itemBlocks(entry).flatMap((child, nth) => {
      if (child.type === "list") return list(docx, child as Tokens.List, depth + 1);
      const lead = nth === 0 ? [new docx.TextRun(number + box)] : [];
      // Code, a table or a quote inside an item is a block of its own, written as one.
      if (child.type !== "text" && child.type !== "paragraph") {
        const own = blocks(docx, [child]);
        return lead.length > 0 ? [new docx.Paragraph({ children: lead }), ...own] : own;
      }
      return [
        new docx.Paragraph({
          children: [...lead, ...runs(docx, child.tokens ?? [])],
          // Numbered items carry their number as text: Word's own numbering needs a definition
          // per list, and a copy of a note does not need to renumber itself. Word's bullets stop
          // at level 8, so anything nested deeper sits at the deepest one rather than failing.
          ...(token.ordered || nth > 0
            ? { indent: { left: STEP * (depth + 1) } }
            : { bullet: { level: Math.min(depth, 8) } }),
        }),
      ];
    });
  });

const blocks = (docx: Docx, tokens: readonly Token[], quoted = false): (Paragraph | Table)[] =>
  tokens.flatMap((token): (Paragraph | Table)[] => {
    const indent = quoted ? { indent: { left: STEP } } : {};
    switch (token.type) {
      case "space":
        return [];
      case "heading":
        return [
          new docx.Paragraph({
            heading: docx.HeadingLevel[HEADINGS[Math.min(token.depth, 6) - 1] ?? "HEADING_6"],
            children: runs(docx, token.tokens ?? []),
          }),
        ];
      case "paragraph":
      case "text":
        return [
          new docx.Paragraph({
            ...indent,
            children: runs(docx, token.tokens ?? [], quoted ? { italics: true } : {}),
          }),
        ];
      case "list":
        return list(docx, token as Tokens.List, 0);
      case "blockquote":
        return blocks(docx, token.tokens ?? [], true);
      case "code":
        return token.text.split("\n").map(
          (line: string) =>
            new docx.Paragraph({
              ...indent,
              children: [new docx.TextRun({ text: line, font: MONO })],
            }),
        );
      case "hr":
        return [new docx.Paragraph({ thematicBreak: true, children: [] })];
      case "table": {
        const row = (cells: Tokens.TableCell[], header: boolean) =>
          new docx.TableRow({
            tableHeader: header,
            children: cells.map(
              (cell) =>
                new docx.TableCell({
                  children: [
                    new docx.Paragraph({
                      children: runs(docx, cell.tokens, header ? { bold: true } : {}),
                    }),
                  ],
                }),
            ),
          });
        return [
          new docx.Table({
            width: { size: 100, type: docx.WidthType.PERCENTAGE },
            rows: [
              row(token.header, true),
              ...token.rows.map((cells: Tokens.TableCell[]) => row(cells, false)),
            ],
          }),
        ];
      }
      default:
        return [new docx.Paragraph({ ...indent, children: [new docx.TextRun(token.raw.trim())] })];
    }
  });

/**
 * A note as a Word document: headings as Word headings, emphasis, highlights, links, lists, quotes,
 * code and tables kept as Word's own, so the copy can be edited in Word or Google Docs as a document
 * rather than as text with asterisks in it.
 */
export const wordDocument = async (
  markdown: string,
  pictures: ReadonlyMap<string, Picture> = new Map(),
): Promise<Uint8Array> => {
  const docx = await import("docx");
  const tokens = lex(markdown);
  // Each stored picture is hung on its own token, so the walk that builds the document finds it
  // where it is drawn rather than having to be handed the map at every level.
  walk(tokens, (token) => {
    const id = token.type === "image" ? imageIdOf(token.href) : null;
    if (id !== null) (token as Tokens.Generic).picture = pictures.get(id);
  });
  const document = new docx.Document({ sections: [{ children: blocks(docx, tokens) }] });
  return docx.Packer.pack(document, "uint8array");
};

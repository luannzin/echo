import { DEFAULT_WORKSPACE_ID, type NoteImage, type NoteImageCreate } from "@echo/types";
import type { Clock, IdFactory } from "./clock";
import type { ImageRepository } from "./ports";

/**
 * How a note points at one of its pictures: an ordinary markdown image whose address is `img:` and
 * the picture's id. Plain markdown, so the note stays readable anywhere it is copied to — a reader
 * outside echo sees an image that does not load, not a format they cannot parse.
 */
export const IMAGE_SCHEME = "img:";

export const imageMarkdown = (id: string, alt = ""): string => `![${alt}](${IMAGE_SCHEME}${id})`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The id a markdown image points at, or null when it points anywhere else. */
export const imageIdOf = (href: string): string | null => {
  const id = href.startsWith(IMAGE_SCHEME) ? href.slice(IMAGE_SCHEME.length) : "";
  return UUID.test(id) ? id : null;
};

/**
 * `![alt](img:id)`: the alt text first, the id second. Only an id shaped like one counts — an
 * `img:beef` typed by hand is a broken link, not a picture to look up.
 */
const REFERENCE =
  /!\[([^\]\n]*)\]\(img:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\)/g;

/** Every picture reference in a note, rewritten: `swap` gets the id and the alt text. */
export const mapImages = (content: string, swap: (id: string, alt: string) => string): string =>
  content.includes("](img:")
    ? content.replace(REFERENCE, (_whole, alt: string, id: string) => swap(id, alt))
    : content;

/** Every picture a note refers to, in order, each once. */
export const imageIdsIn = (content: string): string[] => [
  ...new Set([...content.matchAll(REFERENCE)].map((match) => match[2] ?? "")),
];

/**
 * The note's words without its pictures: each reference becomes its alt text, which is usually
 * nothing. A title, an excerpt, the search model and the vocabulary all read words, and an id is not
 * one — left in, `img:3f2a…` would be a title, a "word" the reader uses, and a meaning to embed.
 */
export const withoutImages = (content: string): string => mapImages(content, (_id, alt) => alt);

/**
 * How old a picture must be before nothing pointing at it means it is unused. A second tab open on
 * the same database reads a snapshot that may not have the note another tab just wrote, and
 * would otherwise sweep the picture that was pasted into it a moment ago.
 */
const SWEEP_MARGIN_MS = 24 * 60 * 60 * 1000;

export type ImageService = ReturnType<typeof createImageService>;

/** Pictures for notes: kept apart from the words, and let go once no note points at them. */
export const createImageService = ({
  repository,
  now,
  newId,
}: {
  repository: ImageRepository;
  now: Clock;
  newId: IdFactory;
}) => ({
  async add(image: NoteImageCreate): Promise<NoteImage> {
    const stored: NoteImage = {
      ...image,
      id: newId(),
      workspaceId: DEFAULT_WORKSPACE_ID,
      createdAt: now(),
    };
    await repository.insert(stored);
    return stored;
  },
  get: (id: string): Promise<NoteImage | null> => repository.get(id),
  /**
   * Lets go of pictures no note refers to. Run when the app opens and never while it is in use: a
   * picture pasted into a note whose words have not been saved yet, or one in a note that Ctrl Z is
   * about to bring back, is referred to by nothing in the database for a moment.
   */
  sweep: (): Promise<number> => repository.sweep(new Date(now().getTime() - SWEEP_MARGIN_MS)),
});

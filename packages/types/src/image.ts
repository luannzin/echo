/**
 * A picture put into a note. The note holds only a reference to it (`![](img:<id>)`); the bytes live
 * here, apart from the words, so search, titles and learning never have to read past them.
 *
 * Already shrunk by the time it is stored — `type` is whatever the interface encoded it as, and
 * `width` and `height` are of the stored picture, not of the file that was dropped.
 */
export type NoteImage = {
  id: string;
  workspaceId: string;
  type: string;
  width: number;
  height: number;
  bytes: Uint8Array;
  createdAt: Date;
};

export type NoteImageCreate = Pick<NoteImage, "type" | "width" | "height" | "bytes">;

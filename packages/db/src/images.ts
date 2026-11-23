import type { ImageRepository } from "@echo/core";
import { and, eq, lt, sql } from "drizzle-orm";
import type { Database } from "./client";
import { images, notes } from "./schema";

export const createImageRepository = (db: Database): ImageRepository => ({
  async insert(image) {
    await db.insert(images).values(image);
  },

  async get(id) {
    const [row] = await db.select().from(images).where(eq(images.id, id)).limit(1);
    return row ?? null;
  },

  // A text search over every note, run once when the app opens. `strpos` rather than a parsed
  // reference list: the reference is the id in the note's own words, so the words are the record.
  async sweep(before) {
    const gone = await db
      .delete(images)
      .where(
        and(
          lt(images.createdAt, before),
          sql`not exists (select 1 from ${notes} where strpos(${notes.content}, ${images.id}::text) > 0)`,
        ),
      )
      .returning({ id: images.id });
    return gone.length;
  },
});

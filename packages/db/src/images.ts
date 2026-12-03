import type { ImageRepository } from "@echo/core";
import { and, eq, lt, sql } from "drizzle-orm";
import type { Database } from "./client";
import { images, notes } from "./schema";

/** `img:` and a picture's id, as `imageMarkdown` in `@echo/core` writes it, in Postgres' regex. */
const REFERENCE = "img:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})";

export const createImageRepository = (db: Database): ImageRepository => ({
  async insert(image) {
    await db.insert(images).values(image);
  },

  async get(id) {
    const [row] = await db.select().from(images).where(eq(images.id, id)).limit(1);
    return row ?? null;
  },

  // Run once when the app opens, and every query after it waits. One pass over the notes collects
  // the ids they point at, so it costs the notes once rather than once per picture: a scan per
  // picture took 3.3s for 1,000 pictures over 10,000 notes. The notes' words stay the record.
  async sweep(before) {
    const gone = await db
      .delete(images)
      .where(
        and(
          lt(images.createdAt, before),
          sql`${images.id} not in (select (regexp_matches(${notes.content}, ${REFERENCE}, 'g'))[1]::uuid from ${notes})`,
        ),
      )
      .returning({ id: images.id });
    return gone.length;
  },
});

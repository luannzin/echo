import type { Repositories } from "@echo/core";
import type { PGliteInterface } from "@electric-sql/pglite";
import { createCategoryRepository } from "./categories";
import { createDatabase, type Database } from "./client";
import { createEmbeddingRepository } from "./embeddings";
import { createFolderRepository } from "./folders";
import { createImageRepository } from "./images";
import { createLearningRepository } from "./learning";
import { migrate } from "./migrate";
import { createNoteRepository } from "./notes";
import { createObservationRepository } from "./observations";
import { createLexicalSearch } from "./search";
import { createTaskRepository } from "./tasks";
import { createTemporalRepository } from "./temporal";

export * as schema from "./schema";
export type { Database };
export { createDatabase, migrate };

/**
 * Opens the database, brings the schema up to date, and returns the repository set.
 *
 * `source` is a PGlite data directory, or a client that is already running — which is how the web
 * app hands over the one living in its worker.
 */
export const openRepositories = async (
  source?: string | PGliteInterface,
): Promise<{
  db: Database;
  repositories: Repositories;
  lexical: ReturnType<typeof createLexicalSearch>;
}> => {
  const db = createDatabase(source);
  await migrate(db);
  return {
    db,
    repositories: {
      notes: createNoteRepository(db),
      folders: createFolderRepository(db),
      categories: createCategoryRepository(db),
      tasks: createTaskRepository(db),
      embeddings: createEmbeddingRepository(db),
      learning: createLearningRepository(db),
      temporal: createTemporalRepository(db),
      observations: createObservationRepository(db),
      images: createImageRepository(db),
    },
    lexical: createLexicalSearch(db),
  };
};

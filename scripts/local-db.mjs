import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

// Exercise the production Worker queries locally without a Cloudflare connection.
export function openVotes(path) {
  const db = new DatabaseSync(path);
  db.exec(readFileSync(new URL("../workers/votes/schema.sql", import.meta.url), "utf8"));
  const DB = {
    prepare(sql) {
      const statement = db.prepare(sql);
      return {
        bind(...args) {
          return {
            all: () => ({ results: statement.all(...args) }),
            first: () => statement.get(...args) ?? null,
            run: () => statement.run(...args),
          };
        },
      };
    },
  };
  return { DB, close: () => db.close() };
}

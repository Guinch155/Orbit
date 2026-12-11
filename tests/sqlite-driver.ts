import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { SqlDriver } from "../src/database/repositories";
import { MIGRATIONS } from "../src/database/migrations";

/** Driver node:sqlite pour les tests — mêmes fichiers de migration que l'app. */
export function memoryDb(): SqlDriver & { raw: DatabaseSync } {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys = ON");
  for (const m of MIGRATIONS) {
    raw.exec(readFileSync(join(import.meta.dirname, "../src/database/migrations", m.file), "utf8"));
  }
  // wallets de test référencés par les fixtures
  raw.exec(`INSERT INTO wallets (id, name, network, address, is_owned, created_at) VALUES
    ('w1','Test 1','manual',NULL,1,'2026-01-01'), ('w2','Test 2','manual',NULL,1,'2026-01-01')`);
  const norm = (p: unknown[]) => p.map((v) => (v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v)) as never[];
  return {
    raw,
    async execute(sql, params = []) {
      const r = raw.prepare(sql).run(...norm(params));
      return { rowsAffected: Number(r.changes) };
    },
    async select<T>(sql: string, params: unknown[] = []) {
      return raw.prepare(sql).all(...norm(params)) as T[];
    },
  };
}

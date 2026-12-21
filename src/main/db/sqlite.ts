import fs from 'node:fs';
import path from 'node:path';

export interface RunResult {
  changes: number | bigint;
  lastInsertRowid: number | bigint;
}

export interface StatementLike {
  run(...params: unknown[]): RunResult;
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
}

export interface DatabaseLike {
  engine: 'better-sqlite3' | 'node:sqlite';
  exec(sql: string): void;
  prepare(sql: string): StatementLike;
  pragma(pragmaSql: string): unknown;
  transaction<T>(fn: () => T): () => T;
  backupTo(destFilePath: string): Promise<void>;
  close(): void;
}

function wrapBetterSqlite3(dbPath: string): DatabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const BetterSqlite3 = require('better-sqlite3');
  const db = new BetterSqlite3(dbPath);
  return {
    engine: 'better-sqlite3',
    exec: (sql: string) => db.exec(sql),
    prepare: (sql: string) => db.prepare(sql),
    pragma: (pragmaSql: string) => db.pragma(pragmaSql),
    transaction: <T>(fn: () => T) => db.transaction(fn),
    backupTo: async (destFilePath: string) => {
      await db.backup(destFilePath);
    },
    close: () => db.close(),
  };
}

function wrapNodeSqlite(dbPath: string): DatabaseLike {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(dbPath);
  let txDepth = 0;
  return {
    engine: 'node:sqlite',
    exec: (sql: string) => db.exec(sql),
    prepare: (sql: string) => {
      const stmt = db.prepare(sql);
      return {
        run: (...params: unknown[]) => stmt.run(...params),
        get: (...params: unknown[]) => stmt.get(...params),
        all: (...params: unknown[]) => stmt.all(...params),
      };
    },
    pragma: (pragmaSql: string) => {
      const trimmed = pragmaSql.trim();
      if (trimmed.includes('=')) {
        db.exec(`PRAGMA ${trimmed};`);
        return undefined;
      }
      return db.prepare(`PRAGMA ${trimmed};`).all();
    },
    transaction: <T>(fn: () => T) => {
      return () => {
        const depth = txDepth++;
        const spName = `sp_${depth}`;
        db.exec(depth === 0 ? 'BEGIN IMMEDIATE;' : `SAVEPOINT ${spName};`);
        try {
          const result = fn();
          db.exec(depth === 0 ? 'COMMIT;' : `RELEASE SAVEPOINT ${spName};`);
          txDepth--;
          return result;
        } catch (err) {
          txDepth--;
          try {
            db.exec(depth === 0 ? 'ROLLBACK;' : `ROLLBACK TO SAVEPOINT ${spName};`);
          } catch {
            // ignore rollback error
          }
          throw err;
        }
      };
    },
    backupTo: async (destFilePath: string) => {
      if (fs.existsSync(destFilePath)) {
        fs.unlinkSync(destFilePath);
      }
      const escaped = destFilePath.replace(/'/g, "''");
      db.exec(`VACUUM INTO '${escaped}';`);
    },
    close: () => db.close(),
  };
}

export function openDatabase(dbPath: string): DatabaseLike {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  let db: DatabaseLike;
  try {
    db = wrapBetterSqlite3(dbPath);
  } catch (err) {
    console.warn(
      '[DESKSPACE DB] better-sqlite3 unavailable in current runtime, using node:sqlite:',
      err instanceof Error ? err.message : String(err)
    );
    db = wrapNodeSqlite(dbPath);
  }

  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('synchronous = NORMAL');
  return db;
}

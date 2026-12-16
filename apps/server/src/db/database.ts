// SPDX-License-Identifier: GPL-3.0-or-later
import { DatabaseSync, type StatementSync, type SQLInputValue } from 'node:sqlite';
import { MIGRATIONS } from './migrations.ts';

export type Row = Record<string, any>;
export type Param = SQLInputValue | boolean | undefined;

function norm(params: Param[]): SQLInputValue[] {
  return params.map((p) => (p === undefined ? null : typeof p === 'boolean' ? (p ? 1 : 0) : p));
}

/** Bọc node:sqlite: cache prepared statement, transaction lồng nhau an toàn, migrate. */
export class Db {
  readonly raw: DatabaseSync;
  private cache = new Map<string, StatementSync>();
  private depth = 0;

  constructor(
    readonly path: string,
    opts: { readOnly?: boolean } = {},
  ) {
    this.raw = new DatabaseSync(path, { readOnly: opts.readOnly ?? false, enableForeignKeyConstraints: true });
    this.raw.exec('PRAGMA foreign_keys = ON');
    if (path !== ':memory:') {
      this.raw.exec('PRAGMA journal_mode = WAL');
    }
    this.raw.exec('PRAGMA busy_timeout = 5000');
    this.raw.exec('PRAGMA synchronous = FULL');
  }

  private stmt(sql: string): StatementSync {
    let s = this.cache.get(sql);
    if (!s) {
      s = this.raw.prepare(sql);
      this.cache.set(sql, s);
    }
    return s;
  }

  all<T = Row>(sql: string, ...params: Param[]): T[] {
    return this.stmt(sql).all(...norm(params)) as T[];
  }
  get<T = Row>(sql: string, ...params: Param[]): T | undefined {
    return this.stmt(sql).get(...norm(params)) as T | undefined;
  }
  run(sql: string, ...params: Param[]): { changes: number } {
    const r = this.stmt(sql).run(...norm(params));
    return { changes: Number(r.changes) };
  }
  exec(sql: string): void {
    this.raw.exec(sql);
  }

  /** Transaction ghi: BEGIN IMMEDIATE; lồng nhau dùng SAVEPOINT. */
  tx<T>(fn: () => T): T {
    if (this.depth > 0) {
      const sp = `sp${this.depth}`;
      this.raw.exec(`SAVEPOINT ${sp}`);
      this.depth++;
      try {
        const r = fn();
        this.raw.exec(`RELEASE ${sp}`);
        return r;
      } catch (e) {
        this.raw.exec(`ROLLBACK TO ${sp}`);
        this.raw.exec(`RELEASE ${sp}`);
        throw e;
      } finally {
        this.depth--;
      }
    }
    this.raw.exec('BEGIN IMMEDIATE');
    this.depth++;
    try {
      const r = fn();
      if (r instanceof Promise) throw new Error('Transaction callback không được async');
      this.raw.exec('COMMIT');
      return r;
    } catch (e) {
      try {
        this.raw.exec('ROLLBACK');
      } catch {
        /* đã rollback */
      }
      throw e;
    } finally {
      this.depth--;
    }
  }

  get inTransaction(): boolean {
    return this.depth > 0;
  }

  migrate(): string[] {
    this.raw.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)');
    const done = new Set(this.all<{ name: string }>('SELECT name FROM schema_migrations').map((r) => r.name));
    const applied: string[] = [];
    for (const m of MIGRATIONS) {
      if (done.has(m.name)) continue;
      this.tx(() => {
        this.raw.exec(m.sql);
        this.run('INSERT INTO schema_migrations(name, applied_at) VALUES (?, ?)', m.name, Date.now());
      });
      applied.push(m.name);
    }
    return applied;
  }

  schemaVersion(): string {
    const r = this.get<{ name: string }>('SELECT name FROM schema_migrations ORDER BY name DESC LIMIT 1');
    return r?.name ?? '';
  }

  quickCheck(full = false): string {
    const r = this.get<Row>(full ? 'PRAGMA integrity_check' : 'PRAGMA quick_check');
    return r ? String(Object.values(r)[0]) : 'unknown';
  }

  close(): void {
    this.cache.clear();
    try {
      this.raw.close();
    } catch {
      /* đã đóng */
    }
  }
}

export const LATEST_SCHEMA = MIGRATIONS[MIGRATIONS.length - 1]!.name;

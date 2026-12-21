import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Summary } from '../engine/types';

/** Finished pitches, so a result can be shared by link. */
export class Store {
  private db: DatabaseSync;

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec('create table if not exists pitches (id text primary key, at integer not null, body text not null)');
  }

  save(s: Summary): string {
    const id = randomBytes(6).toString('base64url');
    this.db.prepare('insert into pitches values (?, ?, ?)').run(id, Date.now(), JSON.stringify({ ...s, id }));
    // Links live for 90 days.
    this.db.prepare('delete from pitches where at < ?').run(Date.now() - 90 * 864e5);
    return id;
  }

  get(id: string): Summary | undefined {
    const row = this.db.prepare('select body from pitches where id = ?').get(id) as { body: string } | undefined;
    return row && JSON.parse(row.body);
  }
}

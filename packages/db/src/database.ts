import { drizzle, type NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgAsyncDatabase } from "drizzle-orm/pg-core/async";
import type { EmptyRelations } from "drizzle-orm/relations";
import pg from "pg";

export interface DatabaseOptions {
  connectionString: string;
  // The pool's size. Small: the server runs two of them on a db.t4g.micro
  // during a blue/green deploy (#34).
  maxConnections?: number;
}

// A Drizzle database over its own bounded `pg` pool. Queries import their
// tables from `schema`; Drizzle v1's `relations` config is added when the
// first related tables arrive.
export function createDatabase({ connectionString, maxConnections = 10 }: DatabaseOptions) {
  const pool = new pg.Pool({ connectionString, max: maxConnections });
  const db = drizzle({ client: pool });
  return { db, pool, close: () => pool.end() };
}

// What every query takes: the app's database or a transaction on it, so a
// write can commit together with the caller's other writes and enqueues.
export type Database = PgAsyncDatabase<NodePgQueryResultHKT, EmptyRelations>;

// The Compose Postgres (compose.yaml): host port 54320, so it never clashes
// with a Postgres installed on the host.
export function localDatabaseUrl(database: string): string {
  return `postgres://prayerteam:prayerteam@127.0.0.1:54320/${database}`;
}

// A Drizzle transaction on a Database, for queries that must run inside the
// caller's transaction (an enqueue or another write commits with them).
export type Transaction = Parameters<Parameters<ReturnType<typeof createDatabase>["db"]["transaction"]>[0]>[0];

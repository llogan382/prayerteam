import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createDatabase } from "../src/database.ts";
import { rotatingConnection } from "../src/rotating-connection.ts";
import { createTestDatabase } from "../src/testing.ts";

const database = await createTestDatabase();
afterAll(() => database.close());

// A login of its own, so the test can change its password the way RDS's
// managed rotation does (#34).
async function rotatingLogin() {
  const username = `rotation_${randomUUID().replaceAll("-", "")}`;
  await database.db.execute(sql.raw(`create role ${username} login password 'first-password'`));
  const secret = { username, password: "first-password" };
  let reads = 0;
  const readSecret = () => {
    reads++;
    return Promise.resolve({ ...secret });
  };
  return {
    secret,
    readSecret,
    reads: () => reads,
    async rotate(password: string) {
      await database.db.execute(sql.raw(`alter role ${username} password '${password}'`));
      secret.password = password;
      // Connections already open keep working after a rotation; only new
      // ones see the new password.
      await database.db.execute(
        sql`select pg_terminate_backend(pid) from pg_stat_activity where usename = ${username}`,
      );
    },
  };
}

describe("a rotating connection", () => {
  it("reads the secret once, and again only after a login fails", async () => {
    const login = await rotatingLogin();
    const url = new URL(database.connectionString);
    const connection = await rotatingConnection(
      { host: url.hostname, port: Number(url.port), database: url.pathname.slice(1) },
      login.readSecret,
    );
    const rotating = createDatabase({ connection, maxConnections: 1 });
    const currentUser = async () =>
      (await rotating.db.execute<{ name: string }>(sql`select current_user as name`)).rows[0]!.name;
    try {
      expect(await currentUser()).toBe(login.secret.username);
      expect(await currentUser()).toBe(login.secret.username);
      expect(login.reads()).toBe(1);

      await login.rotate("second-password");
      await vi.waitFor(() => expect(rotating.pool.totalCount).toBe(0));
      // The first new connection still uses the old password and fails...
      await expect(currentUser()).rejects.toMatchObject({ cause: { code: "28P01" } });
      // ...which makes the next one read the secret again.
      expect(await currentUser()).toBe(login.secret.username);
      expect(login.reads()).toBe(2);
    } finally {
      await rotating.close();
    }
  });
});

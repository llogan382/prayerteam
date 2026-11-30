import pg from "pg";

// The database login from a secret that is rotated in place, such as the
// RDS-managed master secret (#34). Only the password changes on rotation.
export interface SecretLogin {
  username: string;
  password: string;
}

export interface ConnectionTarget {
  host: string;
  port: number;
  database: string;
  ssl?: pg.PoolConfig["ssl"];
}

// Postgres's invalid_password: the login was refused.
const invalidPassword = "28P01";

// Pool settings for `createDatabase` and the job runner whose password comes
// from `readSecret`. It reads the secret once, then again only after a new
// connection's login fails, so a rotation needs no restart: one connection
// attempt fails with the old password, and the next one uses the new one.
// Every pool given these settings shares the cached password.
export async function rotatingConnection(
  target: ConnectionTarget,
  readSecret: () => Promise<SecretLogin>,
): Promise<pg.PoolConfig> {
  let login = await readSecret();
  let stale = false;
  const markStale = (error: unknown) => {
    if ((error as { code?: string } | null)?.code === invalidPassword) stale = true;
  };

  // pg-pool builds its connections from `Client`; this one notices a refused
  // login. pg-pool connects with a callback, other callers with a promise.
  class RotatingClient extends pg.Client {
    override connect(): Promise<pg.Client>;
    override connect(callback: (error: Error | null, client?: pg.Client) => void): void;
    override connect(callback?: (error: Error | null, client?: pg.Client) => void): Promise<pg.Client> | void {
      if (!callback) {
        return super.connect().catch((error: unknown) => {
          markStale(error);
          throw error;
        });
      }
      super.connect((error: Error | null) => {
        markStale(error);
        callback(error, this);
      });
    }
  }

  return {
    ...target,
    user: login.username,
    async password() {
      if (stale) {
        login = await readSecret();
        stale = false;
      }
      return login.password;
    },
    Client: RotatingClient,
  };
}

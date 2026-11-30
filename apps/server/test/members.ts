import type { LightMyRequestResponse } from "fastify";
import type { App } from "../src/app.ts";
import type { ChurchSpec } from "../src/fixture-church.ts";
import { fixtures, signIn } from "./app.ts";

// A signed-in client: one Member's (or Account's) session, making requests
// the way the web app does.
export interface Client {
  get(url: string): Promise<LightMyRequestResponse>;
  post(url: string, payload?: object): Promise<LightMyRequestResponse>;
  put(url: string, payload?: object): Promise<LightMyRequestResponse>;
  delete(url: string): Promise<LightMyRequestResponse>;
}

export async function signedIn(app: App, who: { email: string; password: string }): Promise<Client> {
  const { cookie } = await signIn(app, who.email, who.password);
  if (!cookie) throw new Error(`Could not sign in as ${who.email}`);
  const send = (method: "GET" | "POST" | "PUT" | "DELETE", url: string, payload?: object) =>
    app.inject({ method, url, headers: { cookie }, ...(payload && { payload }) });
  return {
    get: (url) => send("GET", url),
    post: (url, payload) => send("POST", url, payload ?? {}),
    put: (url, payload) => send("PUT", url, payload),
    delete: (url) => send("DELETE", url),
  };
}

// A Church built for one test, with a signed-in client for each Member.
export async function testChurch<Keys extends string>(app: App, spec: ChurchSpec & { members: Record<Keys, object> }) {
  const church = await fixtures(app).church(spec);
  const clients = {} as Record<Keys, Client>;
  for (const key of Object.keys(spec.members) as Keys[]) clients[key] = await signedIn(app, church.members[key]!);
  return { ...church, members: church.members as Record<Keys, (typeof church.members)[string]>, as: clients };
}

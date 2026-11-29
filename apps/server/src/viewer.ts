import { type Database, loadViewer, type MemberViewer, type Viewer } from "@prayerteam/db";
import type { FastifyRequest } from "fastify";
import { ProblemError } from "./problems.ts";

declare module "fastify" {
  interface FastifyContextConfig {
    // The route is for Members: an Account with no Church gets 403
    // not_a_member before the handler runs (#33).
    member?: boolean;
  }
  interface FastifyRequest {
    // Who is asking, on every non-public route (ADR 0004).
    viewer: Viewer;
  }
}

function notAMember(): ProblemError {
  return new ProblemError("not_a_member", "Join a Church through an invitation to continue.");
}

// Runs after authentication (accounts.mount), still on onRequest, so an
// Account with no Church learns nothing from a 400 either. Loads the viewer
// fresh every time: no cache, so changes apply on the next request.
export function viewerHook(db: Database) {
  return async (request: FastifyRequest) => {
    const { config } = request.routeOptions;
    if (config.public) return;
    request.viewer = await loadViewer(db, request.account);
    if (config.member && !request.viewer.member) throw notAMember();
  };
}

// The viewer on a `member: true` route, typed as a Member, for the
// viewer-scoped queries.
export function memberViewer(request: FastifyRequest): MemberViewer {
  if (!request.viewer.member) throw notAMember();
  return request.viewer as MemberViewer;
}

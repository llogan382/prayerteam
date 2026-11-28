# REST + OpenAPI, code-first from Zod, on Fastify

The app talks to the API over REST. Request and response shapes are Zod schemas in `packages/domain`. Fastify (`fastify-type-provider-zod` + `@fastify/swagger`) declares its routes with those schemas and generates `openapi.json`, which is committed and checked in CI. The app's typed client is generated from that file with `openapi-typescript` + `openapi-fetch` + `openapi-react-query` and runs inside TanStack Query. App forms import the same Zod schemas, so each shape is defined once.

We chose this over tRPC even though the app is our only client and tRPC would have given type inference with no codegen step. REST gives us a standard HTTP contract that curl, Playwright, and any future client can use. It also gives us a committed `openapi.json` whose diff shows breaking changes, which matters because native apps lag behind the API by app-store release cycles. We picked Fastify over Hono for its maturity and ecosystem, accepting more plugin wiring and a heavier Lambda cold start.

## Considered Options

- **tRPC**: rejected. The most direct type safety, but its RPC-shaped wire format is unfriendly to plain HTTP tooling, and it has no contract file to review.
- **ts-rest**: rejected. A Zod contract with REST routes, but more ceremony and a smaller, slower-moving community.
- **GraphQL**: rejected. Schema, resolvers, and a dataloader layer this app doesn't need.
- **Spec-first (hand-written `openapi.yaml`)**: rejected. Verbose YAML to hand-edit, and code to regenerate on both sides after every change.
- **Hono + `@hono/zod-openapi`**: rejected in favour of Fastify. Less glue and runtime-agnostic, but younger.

## Consequences

- API changes are additive only, with no URL versioning. Every request carries the app version, and the API returns `426` (`code: "upgrade_required"`) below a minimum supported version, which the app shows as a forced-update screen.
- Errors are RFC 9457 problem+json with a stable `code` and per-field `errors`. List endpoints use opaque cursor pagination.
- Fastify's cold start favours Fargate over Lambda, though Lambda still works via `@fastify/aws-lambda`.

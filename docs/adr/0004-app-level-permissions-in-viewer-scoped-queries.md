# App-level permissions in viewer-scoped queries, not row-level security

Church and Team visibility is enforced in the application, not by Postgres row-level security. A Fastify `preHandler` hook only authenticates: it loads `request.viewer` (Member, Church, Teams, Church Admin flag, Blocks) and rejects requests without a valid session. Every permission rule lives in one place, the viewer-scoped query functions in `packages/db` (Drizzle). They require `viewer` as an argument. Reads filter by Team, or by Church for Church Admins, and by Blocks. Writes carry their conditions in the `WHERE` clause. Zero rows affected becomes a 404 or a specific problem `code`, so nobody learns that a hidden Prayer Request exists.

Row-level security would catch a forgotten filter. We decided it wasn't worth the cost for a solo developer:

- Every request would run in a transaction that sets the viewer's identity.
- Policies would live in SQL beside the Drizzle schema, and they are harder to debug.
- Better Auth, migrations and background jobs such as auto-archive would need a role that bypasses the policies.

## Considered Options

- **Row-level security, alone or as a backstop to app checks**: rejected for the reasons above.
- **Pure rule functions in `packages/domain`, checked by handlers over plain queries**: rejected. Each route would have to remember to call the check, and the rules would be duplicated if they also lived in the queries.

## Consequences

- An unscoped read of Team data shouldn't be writable through the query layer. Code review and integration tests against real Postgres (cross-Team access, Blocks, Archived) are the safety net that RLS would otherwise be.
- Adding RLS later stays possible, but every query would then need a transaction that sets the viewer.

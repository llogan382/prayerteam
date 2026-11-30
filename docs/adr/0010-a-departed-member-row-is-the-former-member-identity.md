# A departed Member's row is the former-member identity

ADR 0006 keeps a departing Member's content as "Former member", and #23 asks for one opaque identity per departure, so that Blocks on the person keep hiding their content after they leave. That identity is the Member's own `member` row. The exit clears its `account_id`, sets `departed_at`, ends its Teams and the Church Admin role, and leaves the row in place. It then holds no name, email or Account link. Everything the person wrote still points at it, so the API credits it to Former member: an author with no Account has no name to show and no id to link to. Blocks on the person still point at it too, so the Block filter (ADR 0004) keeps hiding their content with no change.

The Account is free again once `account_id` is cleared. Joining any Church, the one they left included, creates a new Member, so old content is never linked back.

Removal from one Team (#23) creates a fresh departed row in the same Church, moves that Team's content to it, and copies Blocks on the person onto it. Their content in other Teams keeps their name.

## Considered Options

- **A separate `former_member` table**, with a second nullable reference on every content table and on Blocks: rejected. Every author mapping, Block check and count would test two columns, and every new table that names a Member would need both. The departed row gives the same guarantees with one column.
- **Delete the Member row and set references null**: rejected. Blocks on the person would go with it, and the blocker would start seeing their content again.

## Consequences

- `member.account_id` is nullable. A row has an Account exactly when it has no `departed_at`.
- A departed row is never a viewer, has no Teams and can't be the target of a new Block. Queries that list or count Members must only count rows with an Account. Joining through `account` does that already.
- Prayed Marks don't use the identity: on exit they lose their link (`member_id` set null), so counts stay and nothing ties the marks to the person.
- A Block on someone who left drops out of the blocker's list of Blocked Members, which names only people with an Account, but it keeps hiding their content.

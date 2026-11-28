# Archived Prayer Requests are hard-deleted after a Church-set retention period

A Church Admin sets one retention period for the whole Church: 6 months, 1 year (the default), 2 years, or Never. The clock starts each time a Prayer Request becomes Archived. Un-archiving stops it, and re-archiving starts it again from zero. A departing Member's Prayer Requests are Archived immediately (ADR 0006), so their clock starts the day they leave.

A daily pg-boss job (ADR 0005) hard-deletes every Archived Prayer Request whose retention has passed, with its Updates, Comments, Prayed Marks, Following, and notifications. Nothing is left in its place. A Report's snapshot survives the purge and is kept until the Report is resolved, then for 1 year, a fixed platform-wide rule that Church Admins can't change.

The only warning is a "Will be deleted on <date>" line on the Archived Prayer Request. Only the requester and Church Admins see it, and it is hidden when retention is Never. The date is a calendar day in the Church's time zone. No notification is sent, so nobody is nudged to un-archive a request just to keep it.

When a Church Admin changes the period, the new period applies to every Archived Prayer Request, measured from when it was archived. Lengthening the period or choosing Never saves requests that were due for deletion. If shortening it would purge anything, the Church Admin first confirms a count of what will be deleted within a day.

The owner chose a finite default because Prayer Requests often name people and illnesses. Allowing Never respects Churches that want to keep their history, which ADR 0006 also protects.

## Considered Options

- **No "Never" option**: rejected. Some Churches will want to keep their prayer history.
- **One fixed platform-wide period**: rejected. Churches differ in how long they want to keep their history.
- **Clock from posting or last activity**: rejected. Starting from archiving lets the requester keep a request by un-archiving it, and the requester owns it.
- **Soft delete with a tombstone**: rejected. The goal is that the content is gone.
- **Notifying the requester before the purge**: rejected. A visible date is honest enough, and a notification invites un-archiving just to avoid deletion.

## Consequences

- RDS automated backups are kept for 7 days. The privacy policy must say that deleted content may remain in encrypted backups for up to 7 days, and that Report snapshots are kept for 1 year after the Report is resolved.
- Every table that hangs off a Prayer Request must cascade on its deletion, except Report snapshots, which must not depend on the Prayer Request row.
- The retention job runs outside viewer-scoped queries (ADR 0004), like auto-archive.

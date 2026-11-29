# Anonymise a departing Member's content by default

When an Account is deleted, a Member leaves or is removed from their Church, or is removed from a Team, their Prayer Requests and Comments stay with the Team. They are credited to "Former member", and their Prayer Requests become Archived immediately. The exception is Prayer Requests they posted for a Submitter, which stay active because someone outside the app is still counting on that prayer (ADR 0009). The Church's Church Admins then manage them: adding Updates, marking them Answered, and archiving them. Their name, email, Prayed Mark links, Blocks, sessions, push subscriptions and pending Email Invites are erased.

The account-deletion screen offers an opt-in "Also delete all my Prayer Requests and Comments" for a full hard delete. Anonymised content then follows the Church's normal retention for Archived Prayer Requests. Kept content, backups, Report snapshots and removed-Member bars are disclosed in the privacy policy.

The owner chose anonymising so that a Team's prayer history and other Members' Comments survive someone leaving. The cost is that a person's words, which often name people and illnesses, outlive them. The store rules allow kept shared content if it is disclosed, and the opt-in delete gives people a full way out.

## Considered Options

- **Hard delete everything by default**: rejected. It's the cleanest privacy promise, but it tears holes in other Members' threads and erases the Team's history whenever someone leaves.

## Consequences

- "Former member" content is pseudonymous, not anonymous: teammates may recognise it. Privacy policy wording must say that content is kept.
- Every table that references a Member needs a nullable or anonymised author, and every query and UI path has to handle "Former member".

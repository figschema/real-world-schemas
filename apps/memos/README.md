# Memos database schema

> 🚧 **In progress** - captured, being arranged. This banner disappears when the diagram lands.

The database behind the open-source note-taking app: 13 tables covering spaces, sharing, reactions, attachments, SSO and an inbox - where the complexity hides in JSONB payload columns and every entity carries two identities. Captured from the project's own committed `LATEST.sql` at `26.11.3` (the file fresh installations actually load), PostgreSQL dialect.

## At a glance

| | |
|---|---|
| Tables | 13 · 1 foreign key · 8 indexes - counted from the committed schema |
| Engine | PostgreSQL |
| Source | `store/migration/postgres/LATEST.sql` @ `26.11.3` - the file fresh installations load, no replay needed |
| Captured from | Memos 26.11.3, on 2026-11-30 |
| License | MIT |

## What's interesting

- **A whole product in 13 tables.** Notes, spaces and membership, public share links, reactions, attachments, inbox notifications, OAuth identity providers, per-user and instance settings - and the schema never breaks a sweat. The complexity lives in three JSONB columns (`memo.payload`, `space.payload`, `idp.config`), keeping the table set flat while the features grow.
- **Every entity has two identities.** Each user-visible table carries both an integer `SERIAL id` (storage) and a TEXT `uid` under a unique constraint (public API surface) - memo, space, attachment, idp, memo_share, user alike. The integer never leaves the database; the uid never joins an index. One small convention doing silent work in every route handler.
- **The only engine foreign key guards share links.** `memo_share.memo_id` references `memo(id)` `ON DELETE CASCADE` - a deleted memo takes its share links with it, engine-enforced. Everything else (creators, space members, attachment bindings, relations) is application-enforced, with `user_identity` - the SSO binding table - carrying no FK to `user` at all.
- **Two tables ship without primary keys, on purpose.** `user_setting` and `memo_relation` are pure key/value and relation tables keyed by composite UNIQUE constraints - the opposite of accidental scaffolding tables like Laravel's `cache`/`sessions` family seen in BookStack: here the missing PK is the design.
- **Time is a number.** `created_ts` / `updated_ts` are `BIGINT` Unix-epoch seconds with `DEFAULT EXTRACT(EPOCH FROM NOW())` - not TIMESTAMPTZ. Simple to sort, trivial to serialize, no timezone semantics in the store.
- **Relational fan-out, then JSONB retreat.** Memo relations, reactions and user identities each get their own table with composite uniqueness (`memo_id + related_memo_id + type`, `creator_id + memo_id + reaction_type`, `provider + extern_uid`), while opinionated blobs - filter expressions, view options, provider configs - hide in `payload`. The line between "relational" and "just data" is drawn per column.

## Files

- [`provenance.md`](provenance.md) - how this was captured, reproducibly
- Renders, DBML, dictionary and Mermaid land after the layout pass.

## Interactive version

⏳ Public FigJam file - link lands after the Community publish.

---

*Diagram rendered with [FigSchema](https://figschema.com). Memos is copyright the Memos team - this gallery is unaffiliated; the diagram and annotations are CC BY 4.0.*

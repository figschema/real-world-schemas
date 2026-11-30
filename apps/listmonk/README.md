# Listmonk database schema

> 🚧 **In progress** - captured, being arranged. This banner disappears when the diagram lands.

The database behind the open-source newsletter and mailing-list manager: 16 tables where the foreign-key graph is built around deletion - wipe a subscriber and the analytics survive as rows with a null, by design. Captured from the project's committed `schema.sql` at `v6.2.0` (the file `listmonk --install` loads), PostgreSQL dialect.

## At a glance

| | |
|---|---|
| Tables | 16 · 19 foreign keys · 34 indexes - counted from the committed schema |
| Engine | PostgreSQL |
| Source | `schema.sql` @ tag `v6.2.0` (newest stable; the v7 beta series matches) - no replay needed |
| Captured from | Listmonk v6.2.0, on 2026-11-30 |
| License | AGPL-3.0 |

## What's interesting

- **The FK graph is designed for the GDPR wipe button.** Every measurement table carries a nullable `subscriber_id` with `ON DELETE SET NULL` and a comment saying it outright: "Subscribers may be deleted, but the view counts should remain." Wiping a subscriber (the `privacy.allow_wipe` setting) cascades away their subscriptions and bounces but leaves `campaign_views` and `link_clicks` rows standing with a null - privacy compliance as a delete rule, not an application script.
- **Deleted records leave name receipts.** When a list or media item dies, `campaign_lists.list_name` and `campaign_media.filename` keep a copy of the name while the FK itself goes `SET NULL` - old campaign pages stay readable even after the referenced record is gone.
- **19 engine-enforced foreign keys** - the gallery's richest integrity graph since Penpot. Subscriptions, campaigns, views, clicks, bounces, media and the two-role user model (`user_role_id` RESTRICT, `list_role_id` CASCADE) all live in the engine, and `roles.parent_id` references `roles` itself: the permission hierarchy is a tree in the schema.
- **Uniqueness beyond the basics.** `CREATE UNIQUE INDEX ON templates (is_default) WHERE is_default = true` - exactly one default template, enforced by a partial index. `idx_subs_email ON subscribers(LOWER(email))` - case-insensitive email uniqueness via an expression index. Neither shape exists in MySQL-world schemas.
- **The dashboard is precomputed into 3 materialized views** (`mat_dashboard_counts`, `mat_dashboard_charts`, `mat_list_subscriber_stats`) - subscriber totals, 30-day click charts and per-list counts are queried aggregates refreshed on demand, not live joins.
- **Postgres-native modeling throughout**: 14 ENUM types run the status machines (`campaign_status`: draft → running → scheduled → paused → cancelled → finished), tags are real arrays (`VARCHAR(100)[]`), settings live as JSONB key rows - and the whole instance configuration, from SMTP credentials to bounce webhooks, is one `settings` table the app reads as its config store.

## Files

- [`provenance.md`](provenance.md) - how this was captured, reproducibly
- Renders, DBML, dictionary and Mermaid land after the layout pass.

## Interactive version

⏳ Public FigJam file - link lands after the Community publish.

---

*Diagram rendered with [FigSchema](https://figschema.com). Listmonk is copyright the Listmonk team - this gallery is unaffiliated; the diagram and annotations are CC BY 4.0.*

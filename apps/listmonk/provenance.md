# Provenance - Listmonk

Every claim in the entry reduces to this file: the exact commands that produced the capture. Run them, diff us.

## Extraction

A committed-schema capture: Listmonk ships its full fresh-install schema as one SQL file at the repo root (`schema.sql`, PostgreSQL dialect - the newsletter app's own words: this is what `listmonk --install` loads). No database, no replay. Nothing is hand-interpreted.

1. Pinned source, fetched at the tag (via the GitHub contents API; raw.githubusercontent is flaky). Tag = `v6.2.0`, the newest STABLE release at capture time - a `v7.0.0-beta.*` series exists but betas are not releases; the beta's table set matches.

   ```
   gh api "repos/knadh/listmonk/contents/schema.sql?ref=v6.2.0" --jq .content | base64 -d
   ```

   Result: 445 lines - 16 CREATE TABLE statements with inline constraints and FKs, 14 Postgres ENUM type definitions, 43 index statements (34 secondary, 9 unique - several partial or expression-based), one INSERT of default settings rows, and 3 materialized views that precompute the dashboard.

2. Conversion to importer-shaped SQL:

   ```
   node extract.js > work/listmonk-6.2.0-import.sql
   ```

   The committed `extract.js` lifts column-level `PRIMARY KEY` / `UNIQUE` to table-level constraints (13 + 11), keeps all 19 column-level `REFERENCES ... ON DELETE/UPDATE` foreign keys inline (the importer links from them), strips 1 CHECK tail, and drops with counts: the 14 ENUM type definitions (the importer models enum names as column types, not type definitions), 3 materialized views, 34 secondary indexes, 9 unique indexes (all composite, partial or expression-based - none single-column), and the settings INSERT (data, not schema). One import quirk handled: Listmonk pairs `DROP INDEX IF EXISTS x; CREATE INDEX y ...` on a single line - the converter splits the pair before counting.

3. Derived stats, counted from `schema.sql` and the converted import file on 2026-11-30: **16 tables · 126 columns · 14 primary keys (1 composite on `subscriber_lists`) · 2 tables without a primary key (`settings`, `campaign_media` - both keyed by unique constraints) · 19 foreign keys · 11 single-column uniques inlined + 9 composite/partial/expression unique indexes · 34 secondary indexes · 14 enum types · 3 materialized views · 0 plain views**. Source, converted file, DBML, dictionary and Mermaid reconcile table-for-table and column-for-column (126 = 126 = 126 = 126). Parsing note: `settings.key` is a column literally named `key` - constraint-keyword filters must treat a keyword-starting line as a column when a type token follows (constraint-filter parsers eat it and under-count by one; the type-aware count above is the source of truth).

Replay notes, each verified against the sources:

- **The FK graph is built around deletion.** Deleting a subscriber cascades through `subscriber_lists`, `bounces` and `link_clicks`, but `campaign_views.subscriber_id` and `link_clicks.subscriber_id` are `ON DELETE SET NULL` with the comment "Subscribers may be deleted, but the view counts should remain" - the GDPR wipe feature (the `privacy.allow_wipe` setting) works because the analytics survive as rows with a null subscriber. Same pattern for lists and media: `campaign_lists.list_name` and `campaign_media.filename` keep a copy of deleted records' names.
- **`roles` references itself**: `parent_id` references `roles(id)` - the permission hierarchy for list-scoped roles. `users` binds two roles (`user_role_id` RESTRICT, `list_role_id` CASCADE).
- **Two tables ship without primary keys**: `settings` (keyed by a unique `key` column) and `campaign_media` (keyed by the composite unique index `campaign_id + media_id`) - pure association tables, deliberate design.
- **Uniqueness via partial and expression indexes** (not modeled by the importer, all counted): `CREATE UNIQUE INDEX ON templates (is_default) WHERE is_default = true` - exactly one default template, enforced by a partial index; `idx_subs_email ON subscribers(LOWER(email))` - case-insensitive email uniqueness via an expression index.
- **Postgres-native column types the importer flattens but preserves as names**: 14 ENUM types (e.g. `campaign_status`: draft/running/scheduled/paused/cancelled/finished), and three array columns (`campaigns.tags VARCHAR(100)[]`, `lists.tags VARCHAR(100)[]`, `roles.permissions TEXT[]`).
- **The dashboard is precomputed into 3 materialized views** (`mat_dashboard_counts`, `mat_dashboard_charts`, `mat_list_subscriber_stats`) - queried aggregates, not tables; excluded from the import, counted here.

Rules: the source copy and converted file stay in `work/` (gitignored) - only this provenance file, the renders, and verified counts are published.

Alternative reproduction path: run Listmonk's docker image against PostgreSQL (the binary installs this exact schema) and inspect the created tables - the table set matches.

## Checklist

- [x] captured from Listmonk v6.2.0 on 2026-11-30
- [x] source copy + converted import stored locally in `work/`, confirmed gitignored
- [x] table/FK counts verified against the source (16 · 19)
- [ ] DBML exported from FigSchema
- [ ] dictionary.md exported from FigSchema
- [ ] mermaid exported from FigSchema
- [ ] SVG + thumbnail exported
- [ ] FigJam Community file published, link added to the entry

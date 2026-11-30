# Provenance - Umami

Every claim in the entry reduces to this file: the exact commands that produced the capture. Run them, diff us.

## Extraction

A schema replay: Umami ships 27 hand-written PostgreSQL migrations (`prisma/migrations/`), so the capture replays them in order against a local PostgreSQL and dumps the result. Nothing is hand-interpreted.

1. Pinned source, tarball at the tag:

   ```
   curl -LO https://codeload.github.com/umami-software/umami/tar.gz/refs/tags/v3.5.0
   ```

   Result: 27 migration directories in `prisma/migrations/`, each with one `migration.sql`, plus `schema.prisma`.

2. Stand up a portable PostgreSQL 17.5 (EDB binaries zip, no installer, no admin rights). Init a fresh cluster (`initdb -U postgres -A trust -E UTF8 --locale=C`), start it on a nonstandard port (54330 here, so no other capture's stack is touched), then:

   ```
   createdb -E UTF8 umami
   ```

3. Replay in filename order - 01_init through 27_add_error_tracking, each with error-stop on:

   ```
   psql -v ON_ERROR_STOP=1 -d umami -f prisma/migrations/<NN>/migration.sql
   ```

   All 27 run cleanly on the fresh database. (`migration_lock.toml` pins the provider to postgresql; the two files under `db/postgresql/data-migrations/` are data backfills, not schema, and are excluded.)

4. Dump the schema only:

   ```
   pg_dump --schema-only --no-owner --no-privileges umami > work/umami-3.5.0.sql
   ```

5. Derived stats, counted from the dump and the live database on 2026-11-30: **29 tables · 258 columns · 29 primary keys (2 composite) · 1 foreign key · 13 unique guarantees (1 constraint + 12 unique indexes) · 84 secondary indexes · 0 views**. The 29-table count is confirmed from the database itself (`SELECT count(*) FROM pg_tables WHERE schemaname='public'`), not just the dump.

Replay notes, each verified against the sources:

- **Prisma declares 35 relations; the shipped migrations enforce exactly 1 in the engine.** `schema.prisma` carries 35 `@relation` blocks, but the hand-written migration SQL emits a single FOREIGN KEY - `api_key.user_id` referencing `user.user_id` (`ON UPDATE CASCADE ON DELETE CASCADE`). Every other relationship is application-enforced: the deliberate analytics trade-off, same family as WordPress and Matomo.
- **`user` is a reserved word**, so pg_dump quotes it everywhere (`public."user"`). The post-processing step strips the `public.` qualifier and quotes; the importer reads the bare name fine.
- **pg_dump emits constraints as trailing ALTER TABLE statements**, which the importer does not parse. `extract.js` (committed) folds them back into their CREATE TABLE blocks, and additionally inlines Umami's 9 single-column unique INDEXES as UNIQUE constraints - 13 of the schema's uniqueness guarantees ship as indexes rather than constraints, which plain constraint-folding would lose. The result is `work/umami-3.5.0-import.sql`.
- **6 composite keys are skipped by the importer** (it models single-column keys), each with a warning in the import file: composite primary keys on `error_event (website_id, event_id)` and `session_link (website_id, distinct_id, session_id)`, and composite uniqueness on `session_replay_saved (website_id, visit_id)`, `error_issue (website_id, grouping_version, fingerprint)`, `session_data (session_id, data_key)`, `two_factor_otp_used (user_id, otp)`.
- **UUID primary keys carry no database-side default.** `01_init` loads the `pgcrypto` extension, but no column default uses `gen_random_uuid()` - id generation is application-side. `pgcrypto` earns its keep in the migration files themselves, which backfill columns (`visit_id`, share slugs, link/pixel ids) with `gen_random_uuid()`.

Rules: the replay stack (PostgreSQL cluster, Umami source, dump) stays in `work/` (gitignored) - only this provenance file, the renders, and verified counts are published.

Alternative reproduction path: run Umami's docker-compose against PostgreSQL and `pg_dump --schema-only` - the table set matches.

## Checklist

- [ ] captured from Umami v3.5.0 on 2026-11-30
- [ ] replay stack + dump stored locally in `work/`, confirmed gitignored
- [ ] table/FK counts verified against the dump (29 · 1)
- [ ] DBML exported from FigSchema
- [ ] dictionary.md exported from FigSchema
- [ ] mermaid exported from FigSchema
- [ ] SVG + thumbnail exported
- [ ] FigJam Community file published, link added to the entry

# Provenance - Memos

Every claim in the entry reduces to this file: the exact commands that produced the capture. Run them, diff us.

## Extraction

A committed-schema capture - the lightest in the gallery so far: Memos ships its fresh-install schema as one SQL file per driver, and the project's own migration README states that **"Fresh installations use the driver's `LATEST.sql`"**. No database, no replay: the published file IS what a fresh install creates. Nothing is hand-interpreted.

1. Pinned source, fetched at the tag (via the GitHub contents API; raw.githubusercontent is flaky):

   ```
   gh api "repos/usememos/memos/contents/store/migration/postgres/LATEST.sql?ref=26.11.3" --jq .content | base64 -d
   ```

   Result: `store/migration/postgres/LATEST.sql` - 13 CREATE TABLE statements with inline constraints, plus 9 standalone CREATE INDEX statements. Dialect choice: Memos supports SQLite, MySQL and PostgreSQL; this entry captures the PostgreSQL driver (same engine as DocuSeal, Penpot and Umami in this gallery). The driver siblings live at `store/migration/{sqlite,mysql}/LATEST.sql`, and incremental migrations under `store/migration/postgres/26.MM/NN__description.sql` (26.10 and 26.11 exist at this tag).

2. Conversion to importer-shaped SQL:

   ```
   node extract.js > work/memos-26.11.3-import.sql
   ```

   The committed `extract.js` lifts column-level `PRIMARY KEY` / `UNIQUE` to table-level constraint lines (10 primary keys + 6 uniques), inlines Memos' single-column unique INDEX (`idx_user_email` - uniqueness guarantees that ship as indexes survive the import), drops the 8 secondary indexes (not modeled), strips 1 CHECK tail (`space_member.role`), and skips 6 composite keys with warnings (the import models single-column keys). Quoted identifiers are preserved (`"user"` - a reserved word, quoted by the project itself).

3. Derived stats, counted from `LATEST.sql` and the converted import file on 2026-11-30: **13 tables · 82 columns · 11 primary keys (1 composite) · 1 foreign key · 12 unique guarantees (7 single-column, 5 composite) · 8 secondary indexes · 0 views**. Source, converted file, DBML, dictionary and Mermaid reconcile table-for-table and column-for-column (82 = 82 = 82 = 82). Parsing note: `user_setting.key` is a column literally named `key` - constraint-keyword filters must treat a keyword-starting line as a column when a type token follows (the repo verifiers' shared DDL parser eats it, which is why their raw run flags a phantom EXTRA COLUMN; the type-aware count above is the source of truth).

Replay notes, each verified against the sources:

- **Two tables ship without primary keys, on purpose.** `user_setting` and `memo_relation` are pure key/value and relation tables, keyed by composite UNIQUE constraints instead (`user_id + key`, `memo_id + related_memo_id + type`) - unlike Laravel's accidental PK-less scaffolding tables, these are deliberate designs.
- **The only engine foreign key guards share links**: `memo_share.memo_id` references `memo(id)` `ON DELETE CASCADE`. Every other relationship - memo creator, space membership, attachment binding - is application-enforced.
- **The dual-key pattern is everywhere**: every user-visible entity carries both an integer `SERIAL id` (storage) and a TEXT `uid` with a unique constraint (public API surface) - memo, space, attachment, idp, memo_share, user. The integer never leaves the database; the uid never joins an index.
- **Time is a number**: `created_ts` / `updated_ts` are `BIGINT` Unix-epoch seconds with `DEFAULT EXTRACT(EPOCH FROM NOW())`, not TIMESTAMPTZ.
- **`"user"` is a reserved word** and the project itself quotes it; the converter keeps the quotes and the importer reads quoted names.

Rules: the source copy and converted file stay in `work/` (gitignored) - only this provenance file, the renders, and verified counts are published.

Alternative reproduction path: run Memos against PostgreSQL (the binary migrates on first start) and inspect the created schema - the table set matches `LATEST.sql`.

## Checklist

- [x] captured from Memos 26.11.3 on 2026-11-30
- [x] source copy + converted import stored locally in `work/`, confirmed gitignored
- [x] table/FK counts verified against the source (13 · 1)
- [x] DBML exported from FigSchema
- [x] dictionary.md exported from FigSchema
- [x] mermaid exported from FigSchema
- [x] SVG + thumbnail exported
- [x] FigJam Community file published, link added to the entry

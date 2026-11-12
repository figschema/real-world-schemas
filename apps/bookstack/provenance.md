# Provenance - BookStack

Every claim in the entry reduces to this file: the exact commands that produced the capture. Run them, diff us.

## Extraction

A real-install replay: BookStack's own 103 Laravel migrations run through the project's own installer tooling (`artisan migrate`) against a local MySQL, then dumped. Nothing is hand-interpreted.

1. Pinned source, tarball at the tag:

   ```
   curl -LO https://codeload.github.com/BookStackApp/BookStack/tar.gz/refs/tags/v26.09.3
   ```

   Result: 103 PHP migration files in `database/migrations/`.

2. Stand up a portable PHP 8.4 CLI (the WordPress capture's PHP zip, reused via a dedicated `php.ini` loaded with `php -c`, so neither capture's stack touches the other). Enable the extensions BookStack's `composer.json` requires: curl, fileinfo, gd, mbstring, openssl, pdo_mysql, zip (dom/xml are built-in). Composer 2.11.2 (`composer.phar`) runs under the same interpreter.

3. Stand up a portable MySQL 8.4.13 (dev.mysql.com Windows zip, no installer):

   ```
   mysqld --initialize-insecure --datadir=...\work\mysql-data --console
   mysqld --datadir=... --port=33069 --bind-address=127.0.0.1 --console
   mysql -h 127.0.0.1 -P 33069 -u root -e "CREATE DATABASE bookstack CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
   ```

4. Install and migrate in the source tree (`.env` points at the local MySQL; `key:generate` fills `APP_KEY`):

   ```
   composer install
   php artisan key:generate --force
   php artisan migrate --force
   ```

   All 103 migrations run cleanly on the fresh database.

5. Dump the schema only:

   ```
   mysqldump --no-data --skip-comments bookstack > work/bookstack-26.09.3.sql
   ```

6. Derived stats, counted from the dump and the live database on 2026-11-12: **41 tables · 4 foreign keys · 38 primary keys · 7 unique constraints · 280 columns · 0 views**.

Replay notes, each verified against the sources:

- **A fresh install has no `pages`, `chapters`, `books` or `bookshelves` tables.** Migration `2025_09_15_134813_drop_old_entity_tables.php` drops all four; content lives in `entities` (polymorphic, `type` column) + `entity_page_data` + `entity_container_data`. The migration's `down()` recreates them for rollbacks - which is why the old names still appear in the migration tree.
- **The 3 primary-key-less tables are framework scaffolding**: `cache`, `sessions`, `password_resets` - Laravel's own tables, carried in-schema.
- **The 4 engine-enforced FKs are all in the permission junctions**: `permission_role.permission_id → role_permissions.id`, `permission_role.role_id → roles.id`, `role_user.role_id → roles.id`, `role_user.user_id → users.id`.

Rules: the replay stack (portable PHP, MySQL, composer, BookStack source, dump) stays in `work/` (gitignored) - only this provenance file, the renders, and verified counts are published.

Alternative reproduction path: install BookStack from its official script/docker-compose against MySQL 8 and `mysqldump --no-data` - the table set matches.

## Checklist

- [x] captured from BookStack v26.09.3 on 2026-11-12
- [x] replay stack + dump stored locally in `work/`, confirmed gitignored
- [x] table/FK counts verified against the dump (41 · 4)
- [ ] SVG + thumbnail exported
- [ ] DBML exported from FigSchema
- [ ] dictionary.md exported from FigSchema
- [ ] mermaid exported from FigSchema
- [ ] FigJam Community file published, link added to the entry

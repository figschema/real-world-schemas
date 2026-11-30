# BookStack database schema

![BookStack database schema - ER diagram](schema.svg)

The database behind the self-hosted wiki and documentation platform: 41 tables where the four content types - books, chapters, pages, shelves - are no longer tables at all, but rows. Captured from the project's own 103 migrations at tag `v26.09.3`, replayed against MySQL 8.4.

## At a glance

| | |
|---|---|
| Tables | 41 · 4 foreign keys · 0 views - counted from the captured dump |
| Engine | MySQL 8.4 |
| Source | `database/migrations/` - 103 Laravel migration files @ tag `v26.09.3`, replayed via a real install |
| Captured from | BookStack v26.09.3, on 2026-11-12 |
| License | MIT |

## What's interesting

- **The wiki app deleted its most famous tables.** A 2025 migration literally drops `pages`, `chapters`, `books` and `bookshelves` - all four content types now live as rows in one polymorphic `entities` table (`type` = page/chapter/book/bookshelf), with two satellite detail tables carrying the type-specific columns: `entity_page_data` (html, text, markdown, draft, template) and `entity_container_data` (description, priority, default_template_id, image_id). One hierarchy spine, no repeated column sets.
- **Almost no engine integrity, by design.** 4 foreign keys total - all four sitting in the permission junction tables (`permission_role`, `role_user`). Everything else, from page→book to comments→users, is application-enforced: same family as WordPress and Matomo, where the schema is a store and the app is the referee.
- **The permission matrix has three layers.** `roles` + `role_permissions` define what a role can do, `permission_role` + `role_user` wire roles to users (the only engine-enforced edges), and `joint_permissions` precomputes the resolved answers so page loads don't re-derive them.
- **Three tables ship without primary keys.** `cache`, `sessions` and `password_resets` - Laravel's framework scaffolding, carried in-schema like `http_session_v2` in Penpot: the app's framework leaves its own fingerprints on the schema.
- **Ops tables read like modern self-hosted reality.** `webhooks` + `webhook_tracked_events`, `mfa_values`, `social_accounts`, `user_invites`, `failed_jobs`, and `imports`/`slug_history`/`mention_history` - recent BookStack features each leave exactly one new table behind.

## Files

- [`provenance.md`](provenance.md) - how this was captured, reproducibly
- Renders, DBML, dictionary and Mermaid land after the layout pass.

## Interactive version

Explore this schema interactively in FigJam - pan, zoom, and duplicate it:

**[BookStack Database Schema - ER Diagram · Real-World Schemas #7](https://www.figma.com/community/file/1709218319484384062)
---

*Diagram rendered with [FigSchema](https://figschema.com). BookStack is copyright the BookStack team - this gallery is unaffiliated; the diagram and annotations are CC BY 4.0.*

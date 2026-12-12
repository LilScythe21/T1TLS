# THE UNDERGROUND database

## Scope and deployment boundary

The database uses Cloudflare D1 (SQLite). This repository's Astro site remains
static for this stage. No runtime binding, Wrangler configuration, API, admin
interface, or submission workflow is introduced here. The Cloudflare Pages
Preview environment is expected to bind the development database as
`UNDERGROUND_DB`; that dashboard configuration was not inspected or changed.

The migrations are:

1. `migrations/0001_initial_schema.sql` — tables, constraints, indexes, and
   publication/source safeguards.
2. `migrations/0002_seed_categories.sql` — the ten stable hardware categories.

D1 maintains its own migration history. Do not create a second migration
tracking table or edit an already-applied migration; add a new numbered
migration for future schema changes.

## Tables and columns

### Directory entities

| Table        | Columns and purpose                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `brands`     | `id` is the integer primary key; `slug` is a unique URL identifier; `name`, `short_description`, and `full_description` hold profile content; `country_code` and `country_basis` describe verified country metadata; `official_website` is the official HTTPS URL; `publication_status` controls visibility; `verification_status` records editorial confidence; `created_at` and `updated_at` are UTC timestamps. |
| `products`   | `id`; required `brand_id`; `slug` unique within a brand; `name`, `description`, HTTPS `official_product_url`, and non-empty `product_type`; publication and verification statuses; timestamps.                                                                                                                                                                                                                     |
| `categories` | Deterministic integer `id`, unique stable `slug`, unique display `name`, unique positive `sort_order`, and creation timestamp. Seeded rows are canonical.                                                                                                                                                                                                                                                          |
| `creators`   | `id`, unique `slug`, `display_name`, `bio`, optional two-letter uppercase `country_code`, optional HTTPS `website_url` and `portfolio_url`, publication and verification statuses, timestamps.                                                                                                                                                                                                                     |
| `projects`   | `id`, unique `slug`, `title`, `description`, non-empty `project_type`, optional HTTPS `repository_url` and `tutorial_url`, publication and verification statuses, timestamps.                                                                                                                                                                                                                                      |
| `tags`       | `id`, unique stable `slug`, case-insensitive unique `name`, and creation timestamp.                                                                                                                                                                                                                                                                                                                                |

### Relationship tables

Each relationship has a composite primary key to prevent duplicate links.

| Table                | Relationship                                                             |
| -------------------- | ------------------------------------------------------------------------ |
| `brand_categories`   | Brands ↔ categories                                                      |
| `product_categories` | Products ↔ categories                                                    |
| `project_creators`   | Projects ↔ creators                                                      |
| `creator_tags`       | Creators ↔ tags (including specialties)                                  |
| `project_tags`       | Projects ↔ tags                                                          |
| `brand_sources`      | Brands ↔ sources                                                         |
| `product_sources`    | Products ↔ sources                                                       |
| `creator_sources`    | Creators ↔ sources                                                       |
| `project_sources`    | Projects ↔ sources                                                       |
| `brand_images`       | Brands ↔ images, with per-brand display order and primary-image flag     |
| `product_images`     | Products ↔ images, with per-product display order and primary-image flag |
| `creator_images`     | Creators ↔ images, with per-creator display order and primary-image flag |
| `project_images`     | Projects ↔ images, with per-project display order and primary-image flag |

The entity-side foreign key cascades removal of its join rows. Category
references use `ON DELETE RESTRICT` so a category cannot be removed while it is
assigned. Products use `ON DELETE RESTRICT` for their brand so a brand with
products cannot be accidentally removed. Source and image references use
`ON DELETE RESTRICT`; remove their links before deleting a source or image.
Prefer archiving published records over deleting them.

### Evidence and image metadata

| Table     | Columns and purpose                                                                                                                                                                                                                                                                                                                                 |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sources` | `id`; unique HTTPS `canonical_url`; required `title`; controlled `source_type`; required ISO-style `retrieved_at`; optional `editorial_notes`; `created_at`. One source may be linked to multiple entities through the explicit relationship tables.                                                                                                |
| `images`  | `id`; unique `storage_key` (local public path or approved storage key, not a remote URL); required `alt_text`; optional `attribution`, `license_info`, and HTTPS `original_source_url`; controlled `approval_status`; optional paired positive `width_px`/`height_px`; `approved_at`; `created_at`. Image binaries are stored elsewhere, not in D1. |

No submission table is included in this stage.

## Constraints, statuses, and publishing rules

- Entity and tag IDs use SQLite integer primary keys. Category IDs are seeded
  explicitly as `1` through `10`.
- Entity slugs contain lowercase ASCII letters, digits, and hyphens. Brand
  slugs are unique globally; product slugs are unique per brand.
- Optional website, portfolio, product, repository, tutorial, and source URLs
  are restricted to HTTPS by database checks.
- Country codes are optional two-letter uppercase codes. A brand's
  `country_basis` must be `headquarters`, `origin`, or `other` and must be
  present exactly when its country code is present.
- Publication (`draft`, `published`, `archived`) and verification
  (`unverified`, `needs_review`, `verified`) are independent fields. The
  database does not imply one from the other.
- A published brand, product, creator, or project must have at least one
  entity-linked source. Triggers reject direct insertion as published, reject
  promotion without a source, and prevent deletion of the last source link from
  a published record. Create the entity as a draft, attach source records, then
  publish it in one transaction.
- Image approval is `pending`, `approved`, or `rejected`. Approved images
  require an `approved_at` timestamp. Application queries must display approved
  images only; the database does not decide which image URLs are safe to render.
- `updated_at` defaults to the current UTC timestamp on insert. Future
  application update statements must explicitly set it to `CURRENT_TIMESTAMP`.

## Indexes

- Public listing indexes cover publication status plus case-insensitive
  alphabetical entity names/titles.
- Brand and creator country indexes support country-filtered public listings.
- Products have brand-scoped slug uniqueness and indexes for brand listing and
  product type filtering.
- Verification/publication indexes support editorial filtering.
- Join tables have reverse indexes for category, creator, tag, source, and
  image lookups; their composite primary keys cover lookups starting from the
  entity.
- Image tables have approval and display-order indexes. Partial unique indexes
  allow at most one primary image per entity.
- Sources have an index for filtering by source type and retrieval date.

Search-specific full-text indexes are intentionally deferred until query
requirements and D1 compatibility are confirmed. Future API code must use
prepared statements and capped pagination.

## Migration execution

Run commands from the repository root. Do not apply a migration until the
Preview account/database target has been confirmed:

```sh
wrangler d1 migrations list t1tls-underground-dev --remote
wrangler d1 migrations apply t1tls-underground-dev --remote
```

These commands target the named D1 database remotely; `--remote` is required
for the Cloudflare database rather than a local development database. The
database name supplied here is the development database, not a Production
database. This repository intentionally has no Wrangler configuration yet, so
the future runtime/configuration decision must confirm how Wrangler resolves
the account and migration directory before these commands are run. Do not add a
Wrangler file or use a production database as a workaround in this stage.

After applying, verify the migration list and inspect the category rows in the
Cloudflare dashboard or with a read-only D1 query. Never run the commands with
`--local` and assume that validates the remote database.

## Environment separation

- **Preview/development:** `t1tls-underground-dev`, bound as `UNDERGROUND_DB`
  in the Pages Preview environment according to the task-provided setup.
- **Production:** not configured or accessed by these migrations. Production
  binding selection and migration procedure require a separate explicit
  decision and verification.
- Never reuse the Preview database for production. Review migration SQL and
  test it against an isolated SQLite database before applying it remotely.

## Extension strategy

Do not edit an applied migration. Add the next numbered SQL file for future
tables or constraints and let D1 record it. If project types, source types, or
statuses need new values, add a migration that updates the relevant constraint
and document the supported values. Add entity-specific source/image/tag join
tables when needed rather than a polymorphic `entity_type`/`entity_id` pair
that cannot enforce ordinary foreign keys.

Before adding full-text search, submissions, user accounts, or moderation
tables, decide the API/runtime and retention requirements. Those features are
outside this database-foundation stage.

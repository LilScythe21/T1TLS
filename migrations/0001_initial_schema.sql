-- T1TLS THE UNDERGROUND initial schema.
-- IDs are database-assigned integer primary keys; category IDs are seeded
-- deterministically in 0002_seed_categories.sql.

CREATE TABLE brands (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE
    CHECK (
      length(slug) BETWEEN 1 AND 120
      AND slug NOT GLOB '*[^a-z0-9-]*'
      AND substr(slug, 1, 1) <> '-'
      AND substr(slug, -1, 1) <> '-'
    ),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  short_description TEXT,
  full_description TEXT,
  country_code TEXT
    CHECK (
      country_code IS NULL
      OR (
        length(country_code) = 2
        AND country_code = upper(country_code)
        AND country_code NOT GLOB '*[^A-Z]*'
      )
    ),
  country_basis TEXT
    CHECK (country_basis IS NULL OR country_basis IN ('headquarters', 'origin', 'other')),
  official_website TEXT
    CHECK (official_website IS NULL OR substr(official_website, 1, 8) = 'https://'),
  publication_status TEXT NOT NULL DEFAULT 'draft'
    CHECK (publication_status IN ('draft', 'published', 'archived')),
  verification_status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (verification_status IN ('unverified', 'needs_review', 'verified')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ((country_code IS NULL) = (country_basis IS NULL))
);

CREATE TABLE products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  brand_id INTEGER NOT NULL,
  slug TEXT NOT NULL
    CHECK (
      length(slug) BETWEEN 1 AND 120
      AND slug NOT GLOB '*[^a-z0-9-]*'
      AND substr(slug, 1, 1) <> '-'
      AND substr(slug, -1, 1) <> '-'
    ),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  description TEXT,
  official_product_url TEXT
    CHECK (
      official_product_url IS NULL
      OR substr(official_product_url, 1, 8) = 'https://'
    ),
  product_type TEXT NOT NULL CHECK (length(trim(product_type)) > 0),
  publication_status TEXT NOT NULL DEFAULT 'draft'
    CHECK (publication_status IN ('draft', 'published', 'archived')),
  verification_status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (verification_status IN ('unverified', 'needs_review', 'verified')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (brand_id, slug),
  FOREIGN KEY (brand_id) REFERENCES brands(id) ON DELETE RESTRICT
);

CREATE TABLE categories (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE
    CHECK (
      length(slug) BETWEEN 1 AND 120
      AND slug NOT GLOB '*[^a-z0-9-]*'
      AND substr(slug, 1, 1) <> '-'
      AND substr(slug, -1, 1) <> '-'
    ),
  name TEXT NOT NULL UNIQUE CHECK (length(trim(name)) > 0),
  sort_order INTEGER NOT NULL UNIQUE CHECK (sort_order > 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE brand_categories (
  brand_id INTEGER NOT NULL,
  category_id INTEGER NOT NULL,
  PRIMARY KEY (brand_id, category_id),
  FOREIGN KEY (brand_id) REFERENCES brands(id) ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT
);

CREATE TABLE product_categories (
  product_id INTEGER NOT NULL,
  category_id INTEGER NOT NULL,
  PRIMARY KEY (product_id, category_id),
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT
);

CREATE TABLE creators (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE
    CHECK (
      length(slug) BETWEEN 1 AND 120
      AND slug NOT GLOB '*[^a-z0-9-]*'
      AND substr(slug, 1, 1) <> '-'
      AND substr(slug, -1, 1) <> '-'
    ),
  display_name TEXT NOT NULL CHECK (length(trim(display_name)) > 0),
  bio TEXT,
  country_code TEXT
    CHECK (
      country_code IS NULL
      OR (
        length(country_code) = 2
        AND country_code = upper(country_code)
        AND country_code NOT GLOB '*[^A-Z]*'
      )
    ),
  website_url TEXT
    CHECK (website_url IS NULL OR substr(website_url, 1, 8) = 'https://'),
  portfolio_url TEXT
    CHECK (portfolio_url IS NULL OR substr(portfolio_url, 1, 8) = 'https://'),
  publication_status TEXT NOT NULL DEFAULT 'draft'
    CHECK (publication_status IN ('draft', 'published', 'archived')),
  verification_status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (verification_status IN ('unverified', 'needs_review', 'verified')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE
    CHECK (
      length(slug) BETWEEN 1 AND 120
      AND slug NOT GLOB '*[^a-z0-9-]*'
      AND substr(slug, 1, 1) <> '-'
      AND substr(slug, -1, 1) <> '-'
    ),
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  description TEXT,
  project_type TEXT NOT NULL CHECK (length(trim(project_type)) > 0),
  repository_url TEXT
    CHECK (repository_url IS NULL OR substr(repository_url, 1, 8) = 'https://'),
  tutorial_url TEXT
    CHECK (tutorial_url IS NULL OR substr(tutorial_url, 1, 8) = 'https://'),
  publication_status TEXT NOT NULL DEFAULT 'draft'
    CHECK (publication_status IN ('draft', 'published', 'archived')),
  verification_status TEXT NOT NULL DEFAULT 'unverified'
    CHECK (verification_status IN ('unverified', 'needs_review', 'verified')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE project_creators (
  project_id INTEGER NOT NULL,
  creator_id INTEGER NOT NULL,
  PRIMARY KEY (project_id, creator_id),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (creator_id) REFERENCES creators(id) ON DELETE CASCADE
);

CREATE TABLE tags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE
    CHECK (
      length(slug) BETWEEN 1 AND 120
      AND slug NOT GLOB '*[^a-z0-9-]*'
      AND substr(slug, 1, 1) <> '-'
      AND substr(slug, -1, 1) <> '-'
    ),
  name TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK (length(trim(name)) > 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE creator_tags (
  creator_id INTEGER NOT NULL,
  tag_id INTEGER NOT NULL,
  PRIMARY KEY (creator_id, tag_id),
  FOREIGN KEY (creator_id) REFERENCES creators(id) ON DELETE CASCADE,
  FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
);

CREATE TABLE project_tags (
  project_id INTEGER NOT NULL,
  tag_id INTEGER NOT NULL,
  PRIMARY KEY (project_id, tag_id),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
);

CREATE TABLE sources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  canonical_url TEXT NOT NULL UNIQUE
    CHECK (substr(canonical_url, 1, 8) = 'https://'),
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  source_type TEXT NOT NULL
    CHECK (
      source_type IN (
        'official_site',
        'official_social',
        'creator_portfolio',
        'repository',
        'community_forum',
        'editorial',
        'other'
      )
    ),
  retrieved_at TEXT NOT NULL,
  editorial_notes TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE brand_sources (
  brand_id INTEGER NOT NULL,
  source_id INTEGER NOT NULL,
  PRIMARY KEY (brand_id, source_id),
  FOREIGN KEY (brand_id) REFERENCES brands(id) ON DELETE CASCADE,
  FOREIGN KEY (source_id) REFERENCES sources(id) ON DELETE RESTRICT
);

CREATE TABLE product_sources (
  product_id INTEGER NOT NULL,
  source_id INTEGER NOT NULL,
  PRIMARY KEY (product_id, source_id),
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  FOREIGN KEY (source_id) REFERENCES sources(id) ON DELETE RESTRICT
);

CREATE TABLE creator_sources (
  creator_id INTEGER NOT NULL,
  source_id INTEGER NOT NULL,
  PRIMARY KEY (creator_id, source_id),
  FOREIGN KEY (creator_id) REFERENCES creators(id) ON DELETE CASCADE,
  FOREIGN KEY (source_id) REFERENCES sources(id) ON DELETE RESTRICT
);

CREATE TABLE project_sources (
  project_id INTEGER NOT NULL,
  source_id INTEGER NOT NULL,
  PRIMARY KEY (project_id, source_id),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (source_id) REFERENCES sources(id) ON DELETE RESTRICT
);

CREATE TABLE images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  storage_key TEXT NOT NULL UNIQUE
    CHECK (length(trim(storage_key)) > 0 AND instr(storage_key, '://') = 0),
  alt_text TEXT NOT NULL CHECK (length(trim(alt_text)) > 0),
  attribution TEXT,
  license_info TEXT,
  original_source_url TEXT
    CHECK (
      original_source_url IS NULL
      OR substr(original_source_url, 1, 8) = 'https://'
    ),
  approval_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (approval_status IN ('pending', 'approved', 'rejected')),
  width_px INTEGER CHECK (width_px IS NULL OR width_px > 0),
  height_px INTEGER CHECK (height_px IS NULL OR height_px > 0),
  approved_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ((width_px IS NULL) = (height_px IS NULL)),
  CHECK (
    (approval_status = 'approved' AND approved_at IS NOT NULL)
    OR (approval_status <> 'approved' AND approved_at IS NULL)
  )
);

CREATE TABLE brand_images (
  brand_id INTEGER NOT NULL,
  image_id INTEGER NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 0 CHECK (display_order >= 0),
  is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0, 1)),
  PRIMARY KEY (brand_id, image_id),
  FOREIGN KEY (brand_id) REFERENCES brands(id) ON DELETE CASCADE,
  FOREIGN KEY (image_id) REFERENCES images(id) ON DELETE RESTRICT
);

CREATE TABLE product_images (
  product_id INTEGER NOT NULL,
  image_id INTEGER NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 0 CHECK (display_order >= 0),
  is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0, 1)),
  PRIMARY KEY (product_id, image_id),
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  FOREIGN KEY (image_id) REFERENCES images(id) ON DELETE RESTRICT
);

CREATE TABLE creator_images (
  creator_id INTEGER NOT NULL,
  image_id INTEGER NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 0 CHECK (display_order >= 0),
  is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0, 1)),
  PRIMARY KEY (creator_id, image_id),
  FOREIGN KEY (creator_id) REFERENCES creators(id) ON DELETE CASCADE,
  FOREIGN KEY (image_id) REFERENCES images(id) ON DELETE RESTRICT
);

CREATE TABLE project_images (
  project_id INTEGER NOT NULL,
  image_id INTEGER NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 0 CHECK (display_order >= 0),
  is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0, 1)),
  PRIMARY KEY (project_id, image_id),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (image_id) REFERENCES images(id) ON DELETE RESTRICT
);

CREATE INDEX brands_public_listing_idx
  ON brands (publication_status, name COLLATE NOCASE, id);
CREATE INDEX brands_country_listing_idx
  ON brands (country_code, publication_status, name COLLATE NOCASE);
CREATE INDEX brands_verification_status_idx
  ON brands (verification_status, publication_status);

CREATE INDEX products_brand_listing_idx
  ON products (brand_id, publication_status, name COLLATE NOCASE, id);
CREATE INDEX products_type_listing_idx
  ON products (product_type, publication_status);
CREATE INDEX products_verification_status_idx
  ON products (verification_status, publication_status);

CREATE INDEX brand_categories_category_idx
  ON brand_categories (category_id, brand_id);
CREATE INDEX product_categories_category_idx
  ON product_categories (category_id, product_id);

CREATE INDEX creators_public_listing_idx
  ON creators (publication_status, display_name COLLATE NOCASE, id);
CREATE INDEX creators_country_listing_idx
  ON creators (country_code, publication_status, display_name COLLATE NOCASE);
CREATE INDEX creators_verification_status_idx
  ON creators (verification_status, publication_status);
CREATE INDEX projects_public_listing_idx
  ON projects (publication_status, title COLLATE NOCASE, id);
CREATE INDEX projects_type_listing_idx
  ON projects (project_type, publication_status);
CREATE INDEX projects_verification_status_idx
  ON projects (verification_status, publication_status);

CREATE INDEX project_creators_creator_idx
  ON project_creators (creator_id, project_id);
CREATE INDEX creator_tags_tag_idx
  ON creator_tags (tag_id, creator_id);
CREATE INDEX project_tags_tag_idx
  ON project_tags (tag_id, project_id);

CREATE INDEX sources_type_retrieved_idx
  ON sources (source_type, retrieved_at);
CREATE INDEX brand_sources_source_idx ON brand_sources (source_id, brand_id);
CREATE INDEX product_sources_source_idx ON product_sources (source_id, product_id);
CREATE INDEX creator_sources_source_idx ON creator_sources (source_id, creator_id);
CREATE INDEX project_sources_source_idx ON project_sources (source_id, project_id);

CREATE INDEX images_approval_idx ON images (approval_status);
CREATE INDEX brand_images_image_idx ON brand_images (image_id, brand_id);
CREATE INDEX brand_images_order_idx ON brand_images (brand_id, display_order);
CREATE UNIQUE INDEX brand_images_primary_idx
  ON brand_images (brand_id)
  WHERE is_primary = 1;
CREATE INDEX product_images_image_idx ON product_images (image_id, product_id);
CREATE INDEX product_images_order_idx ON product_images (product_id, display_order);
CREATE UNIQUE INDEX product_images_primary_idx
  ON product_images (product_id)
  WHERE is_primary = 1;
CREATE INDEX creator_images_image_idx ON creator_images (image_id, creator_id);
CREATE INDEX creator_images_order_idx ON creator_images (creator_id, display_order);
CREATE UNIQUE INDEX creator_images_primary_idx
  ON creator_images (creator_id)
  WHERE is_primary = 1;
CREATE INDEX project_images_image_idx ON project_images (image_id, project_id);
CREATE INDEX project_images_order_idx ON project_images (project_id, display_order);
CREATE UNIQUE INDEX project_images_primary_idx
  ON project_images (project_id)
  WHERE is_primary = 1;

-- Published records must be created as drafts, linked to at least one source,
-- then published in the same application transaction.
CREATE TRIGGER brands_require_source_on_insert
BEFORE INSERT ON brands
WHEN NEW.publication_status = 'published'
BEGIN
  SELECT RAISE(ABORT, 'create brand as draft and add a source before publishing');
END;

CREATE TRIGGER brands_require_source_on_publish
BEFORE UPDATE OF publication_status ON brands
WHEN NEW.publication_status = 'published'
  AND NOT EXISTS (SELECT 1 FROM brand_sources WHERE brand_id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'published brands require at least one source');
END;

CREATE TRIGGER brands_keep_published_source
BEFORE DELETE ON brand_sources
WHEN (SELECT publication_status FROM brands WHERE id = OLD.brand_id) = 'published'
  AND (SELECT count(*) FROM brand_sources WHERE brand_id = OLD.brand_id) <= 1
BEGIN
  SELECT RAISE(ABORT, 'published brands must retain at least one source');
END;

CREATE TRIGGER products_require_source_on_insert
BEFORE INSERT ON products
WHEN NEW.publication_status = 'published'
BEGIN
  SELECT RAISE(ABORT, 'create product as draft and add a source before publishing');
END;

CREATE TRIGGER products_require_source_on_publish
BEFORE UPDATE OF publication_status ON products
WHEN NEW.publication_status = 'published'
  AND NOT EXISTS (SELECT 1 FROM product_sources WHERE product_id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'published products require at least one source');
END;

CREATE TRIGGER products_keep_published_source
BEFORE DELETE ON product_sources
WHEN (SELECT publication_status FROM products WHERE id = OLD.product_id) = 'published'
  AND (SELECT count(*) FROM product_sources WHERE product_id = OLD.product_id) <= 1
BEGIN
  SELECT RAISE(ABORT, 'published products must retain at least one source');
END;

CREATE TRIGGER creators_require_source_on_insert
BEFORE INSERT ON creators
WHEN NEW.publication_status = 'published'
BEGIN
  SELECT RAISE(ABORT, 'create creator as draft and add a source before publishing');
END;

CREATE TRIGGER creators_require_source_on_publish
BEFORE UPDATE OF publication_status ON creators
WHEN NEW.publication_status = 'published'
  AND NOT EXISTS (SELECT 1 FROM creator_sources WHERE creator_id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'published creators require at least one source');
END;

CREATE TRIGGER creators_keep_published_source
BEFORE DELETE ON creator_sources
WHEN (SELECT publication_status FROM creators WHERE id = OLD.creator_id) = 'published'
  AND (SELECT count(*) FROM creator_sources WHERE creator_id = OLD.creator_id) <= 1
BEGIN
  SELECT RAISE(ABORT, 'published creators must retain at least one source');
END;

CREATE TRIGGER projects_require_source_on_insert
BEFORE INSERT ON projects
WHEN NEW.publication_status = 'published'
BEGIN
  SELECT RAISE(ABORT, 'create project as draft and add a source before publishing');
END;

CREATE TRIGGER projects_require_source_on_publish
BEFORE UPDATE OF publication_status ON projects
WHEN NEW.publication_status = 'published'
  AND NOT EXISTS (SELECT 1 FROM project_sources WHERE project_id = NEW.id)
BEGIN
  SELECT RAISE(ABORT, 'published projects require at least one source');
END;

CREATE TRIGGER projects_keep_published_source
BEFORE DELETE ON project_sources
WHEN (SELECT publication_status FROM projects WHERE id = OLD.project_id) = 'published'
  AND (SELECT count(*) FROM project_sources WHERE project_id = OLD.project_id) <= 1
BEGIN
  SELECT RAISE(ABORT, 'published projects must retain at least one source');
END;

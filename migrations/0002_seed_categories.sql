-- Stable category IDs and slugs. Reapplying this migration leaves these
-- canonical category rows unchanged.
INSERT INTO categories (id, slug, name, sort_order) VALUES
  (1, 'gaming-mice', 'Gaming Mice', 1),
  (2, 'mousepads-surfaces', 'Mousepads & Surfaces', 2),
  (3, 'keyboards', 'Keyboards', 3),
  (4, 'keyboard-components', 'Keyboard Components', 4),
  (5, 'audio', 'Audio', 5),
  (6, 'controllers-input-devices', 'Controllers & Input Devices', 6),
  (7, 'peripheral-accessories', 'Peripheral Accessories', 7),
  (8, 'streaming-capture', 'Streaming & Capture', 8),
  (9, 'displays', 'Displays', 9),
  (10, 'setup-ergonomics', 'Setup & Ergonomics', 10)
ON CONFLICT (id) DO UPDATE SET
  slug = excluded.slug,
  name = excluded.name,
  sort_order = excluded.sort_order;

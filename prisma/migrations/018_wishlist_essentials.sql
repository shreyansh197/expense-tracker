-- 018: Wishlist and the had-to / chose-to split.
--
-- Both live on workspace_settings and travel with the rest of the settings
-- through /api/sync/commit and /api/sync/changes. ensureSyncColumns() runs
-- the same statements at cold start, so applying this by hand is optional.

ALTER TABLE workspace_settings
  ADD COLUMN IF NOT EXISTS wishlist JSONB NOT NULL DEFAULT '[]'::jsonb,
  -- NULL means "use the app's default list of essential categories".
  ADD COLUMN IF NOT EXISTS essential_categories JSONB;

-- A wishlist is a handful of things. Keep a runaway client from storing a
-- catalogue: the API refuses more than 100 entries, this backs it up.
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'workspace_settings_wishlist_size'
  ) THEN
    ALTER TABLE workspace_settings
      ADD CONSTRAINT workspace_settings_wishlist_size
      CHECK (jsonb_typeof(wishlist) = 'array' AND jsonb_array_length(wishlist) <= 100);
  END IF;
END $$;

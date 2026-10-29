-- Reference index only: Plane remains the authority for every work item state.
-- Apply on a disposable database branch first, then during the documented cutover.
BEGIN;
CREATE TABLE IF NOT EXISTS garden_plane_wish_links (
  project_id uuid NOT NULL,
  work_item_id uuid NOT NULL,
  wish_urls jsonb NOT NULL CHECK (jsonb_typeof(wish_urls) = 'array'),
  observed_at timestamptz NOT NULL,
  PRIMARY KEY (project_id, work_item_id)
);
CREATE INDEX IF NOT EXISTS garden_plane_wish_links_urls
  ON garden_plane_wish_links USING gin (wish_urls jsonb_path_ops);
CREATE TABLE IF NOT EXISTS garden_plane_link_index (
  project_id uuid PRIMARY KEY,
  bootstrap_complete boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;

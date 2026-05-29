CREATE TABLE IF NOT EXISTS posts (
  id           BIGSERIAL PRIMARY KEY,
  publication  TEXT NOT NULL,
  guid         TEXT NOT NULL,
  url          TEXT NOT NULL,
  title        TEXT,
  author       TEXT,
  published_at TIMESTAMPTZ,
  content_html TEXT,
  content_text TEXT,
  fetched_at   TIMESTAMPTZ DEFAULT now(),
  UNIQUE (publication, guid)
);

CREATE INDEX IF NOT EXISTS idx_posts_published_at ON posts (published_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_publication ON posts (publication);

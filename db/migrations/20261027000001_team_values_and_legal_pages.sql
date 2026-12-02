-- About page content managed from the admin (team members with an optional photo, company values),
-- and draft Terms / Privacy pages in the CMS so the owner's real policy can be pasted in and published.
CREATE TABLE IF NOT EXISTS team_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(120) NOT NULL,
  role_title VARCHAR(120) NULL,
  bio TEXT NULL,
  photo_key VARCHAR(255) NULL,
  photo_mime VARCHAR(50) NULL,
  is_published BOOLEAN NOT NULL DEFAULT false,
  sort_order INTEGER NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_team_members_public ON team_members(is_published, sort_order);

CREATE TABLE IF NOT EXISTS site_values (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(80) NOT NULL,
  body VARCHAR(400) NOT NULL,
  is_published BOOLEAN NOT NULL DEFAULT false,
  sort_order INTEGER NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_site_values_public ON site_values(is_published, sort_order);

ALTER TABLE team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE site_values ENABLE ROW LEVEL SECURITY;

-- Drafts only. Until a page is published, the website keeps showing its built-in baseline text.
INSERT INTO cms_pages (slug, title, content, status)
VALUES
  ('terms', 'Terms and Conditions', '', 'draft'),
  ('privacy', 'Privacy Notice', '', 'draft')
ON CONFLICT (slug) DO NOTHING;

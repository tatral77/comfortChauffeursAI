-- Customer reviews and headline figures shown on the home page, both managed from the admin.
-- Nothing is shown publicly until staff publish it; a review can only be published once staff confirm it is
-- genuine and that the customer agreed to it being shown (consent_confirmed).
CREATE TABLE IF NOT EXISTS testimonials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_name VARCHAR(120) NOT NULL,
  author_detail VARCHAR(120) NULL,
  body TEXT NOT NULL,
  rating SMALLINT NULL CHECK (rating BETWEEN 1 AND 5),
  source VARCHAR(40) NOT NULL DEFAULT 'direct',
  source_url VARCHAR(300) NULL,
  service_type VARCHAR(50) NULL,
  consent_confirmed BOOLEAN NOT NULL DEFAULT false,
  is_published BOOLEAN NOT NULL DEFAULT false,
  sort_order INTEGER NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT testimonials_publish_needs_consent CHECK (NOT is_published OR consent_confirmed)
);
CREATE INDEX IF NOT EXISTS idx_testimonials_public ON testimonials(is_published, sort_order);

CREATE TABLE IF NOT EXISTS site_stats (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  label VARCHAR(80) NOT NULL,
  value VARCHAR(40) NOT NULL,
  note VARCHAR(160) NULL,
  is_published BOOLEAN NOT NULL DEFAULT false,
  sort_order INTEGER NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_site_stats_public ON site_stats(is_published, sort_order);

ALTER TABLE testimonials ENABLE ROW LEVEL SECURITY;
ALTER TABLE site_stats ENABLE ROW LEVEL SECURITY;

-- The six reviews on the previous website, loaded as DRAFTS. Staff confirm them with the customers, then publish.
INSERT INTO testimonials (author_name, body, source, sort_order)
SELECT v.n, v.b, v.s, v.o FROM (VALUES
  ('Stefanie Rashford', 'I can''t speak highly enough about Comfort Chauffeurs. From the moment I booked their service, everything was seamless. The driver was punctual, professional, and the car was immaculate.', 'previous_website', 10),
  ('Patric Stone', 'Comfort Chauffeurs truly lives up to its name. I used their service for my wedding, and they went above and beyond to ensure everything was perfect.', 'previous_website', 20),
  ('Hugo James', 'I’ve used Comfort Chauffeurs for both airport transfers and corporate events, and they never disappoint. The drivers are always on time, the vehicles are luxurious, and the service is impeccable.', 'previous_website', 30),
  ('Cassie Carleton', 'Comfort Chauffeurs exceeded my expectations in every way. I had a tight schedule, and their punctuality and efficiency were impressive. The ride was smooth, the driver was friendly, and well-appointed.', 'previous_website', 40),
  ('Coby Sue', 'My experience with Comfort Chauffeurs was exceptional. The booking process was straightforward, and the customer service team was very accommodating. The chauffeur arrived exactly on time.', 'previous_website', 50),
  ('Fredrick Yolonda', 'Comfort Chauffeurs made my trip to London absolutely delightful. The driver was not only punctual but also incredibly knowledgeable about the city''s best spots, which made our journey both comfortable.', 'previous_website', 60)
) AS v(n, b, s, o)
WHERE NOT EXISTS (SELECT 1 FROM testimonials);

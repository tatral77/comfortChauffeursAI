-- Gallery photos managed from Admin > Gallery. A photo is either a file shipped with the site (image_path) or an upload kept in
-- private storage (photo_key) and served through /gallery-media/<id>. The photos the site already showed are loaded once, below.
CREATE TABLE IF NOT EXISTS gallery_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category VARCHAR(80) NOT NULL,
  title VARCHAR(160) NOT NULL,
  alt_text VARCHAR(300) NOT NULL DEFAULT '',
  image_path VARCHAR(300) NULL,
  photo_key VARCHAR(300) NULL,
  photo_mime VARCHAR(50) NULL,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT gallery_items_has_image CHECK (image_path IS NOT NULL OR photo_key IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_gallery_items_order ON gallery_items (sort_order, created_at);

INSERT INTO gallery_items (category, title, alt_text, image_path, sort_order)
SELECT * FROM (VALUES
  ('Airport Transfers', 'Heathrow Terminal Chauffeur Arrival', 'Executive Mercedes waiting at London airport arrivals', '/images/gallery/gallery-1.jpg', 10),
  ('Vehicles', 'Mercedes-Benz S-Class Interior', 'Interior luxury leather cabin and legroom', '/images/gallery/gallery-2.jpg', 20),
  ('Chauffeurs', 'Professional Chauffeur in Formal Attire', 'Comfort Chauffeurs professional chauffeur opening a vehicle door', '/images/gallery/gallery-3.jpg', 30),
  ('Airport Transfers', 'Airport Meet & Greet', 'Chauffeur assisting an airport passenger with luggage', '/images/hero/slide-2.jpg', 40),
  ('Chauffeurs', 'London Operations & Chauffeur Team', 'Comfort Chauffeurs London team and vehicle fleet', '/images/about/chauffeurs-1.jpg', 50),
  ('Chauffeurs', 'Executive Chauffeur Standby', 'Professional driver beside a prestige saloon', '/images/about/chauffeurs-2.jpg', 60),
  ('Airport Transfers', 'S-Class Chauffeur on the Airport Tarmac at Sunset', 'S-Class Chauffeur on the Airport Tarmac at Sunset, Comfort Chauffeurs', '/images/gallery/mercedes-s-class-chauffeur-airport-tarmac-sunset.jpg', 70),
  ('Airport Transfers', 'S-Class Fleet at the Private Jet Terminal', 'S-Class Fleet at the Private Jet Terminal, Comfort Chauffeurs', '/images/gallery/mercedes-s-class-chauffeur-fleet-private-jet-terminal.jpg', 80),
  ('Airport Transfers', 'Private Jet Transfer by S-Class', 'Private Jet Transfer by S-Class, Comfort Chauffeurs', '/images/gallery/mercedes-s-class-chauffeur-private-jet-transfer.jpg', 90),
  ('Airport Transfers', 'V-Class Helicopter Transfer', 'V-Class Helicopter Transfer, Comfort Chauffeurs', '/images/gallery/mercedes-v-class-dashboard-helicopter-transfer.jpg', 100),
  ('Vehicles', 'Mercedes E-Class Executive Chauffeur Car', 'Mercedes E-Class Executive Chauffeur Car, Comfort Chauffeurs', '/images/gallery/mercedes-e-class-executive-chauffeur-car-front.jpg', 110),
  ('Vehicles', 'Mercedes E-Class Rear View', 'Mercedes E-Class Rear View, Comfort Chauffeurs', '/images/gallery/mercedes-e-class-executive-chauffeur-rear-view.jpg', 120),
  ('Executive Travel', 'E-Class Chauffeur at a Country Estate', 'E-Class Chauffeur at a Country Estate, Comfort Chauffeurs', '/images/gallery/mercedes-e-class-chauffeur-country-estate.jpg', 130),
  ('Executive Travel', 'E-Class Chauffeur Home Pickup', 'E-Class Chauffeur Home Pickup, Comfort Chauffeurs', '/images/gallery/mercedes-e-class-chauffeur-home-pickup.jpg', 140),
  ('Executive Travel', 'E-Class Chauffeur in the City at Night', 'E-Class Chauffeur in the City at Night, Comfort Chauffeurs', '/images/gallery/mercedes-e-class-chauffeur-night-city.jpg', 150),
  ('Executive Travel', 'E-Class Night Office Pickup', 'E-Class Night Office Pickup, Comfort Chauffeurs', '/images/gallery/mercedes-e-class-chauffeur-night-office-pickup.jpg', 160),
  ('Vehicles', 'Mercedes V-Class Executive MPV, Side Profile', 'Mercedes V-Class Executive MPV, Side Profile, Comfort Chauffeurs', '/images/gallery/mercedes-v-class-executive-mpv-side-profile.jpg', 170),
  ('Vehicles', 'V-Class Executive MPV with Sliding Door', 'V-Class Executive MPV with Sliding Door, Comfort Chauffeurs', '/images/gallery/mercedes-v-class-executive-mpv-sliding-door.jpg', 180),
  ('Vehicles', 'V-Class Front Grille', 'V-Class Front Grille, Comfort Chauffeurs', '/images/gallery/mercedes-v-class-chauffeur-front-grille-closeup.jpg', 190),
  ('Vehicles', 'V-Class and S-Class Chauffeur Fleet', 'V-Class and S-Class Chauffeur Fleet, Comfort Chauffeurs', '/images/gallery/mercedes-v-class-s-class-chauffeur-fleet.jpg', 200),
  ('Executive Travel', 'V-Class Chauffeur in the City', 'V-Class Chauffeur in the City, Comfort Chauffeurs', '/images/gallery/mercedes-v-class-chauffeur-city-street.jpg', 210),
  ('Events & Estates', 'V-Class Convoy, Driver’s View', 'V-Class Convoy, Driver’s View, Comfort Chauffeurs', '/images/gallery/mercedes-v-class-chauffeur-convoy-drivers-view.jpg', 220),
  ('Events & Estates', 'V-Class Cockpit on a Manor Driveway', 'V-Class Cockpit on a Manor Driveway, Comfort Chauffeurs', '/images/gallery/mercedes-v-class-chauffeur-cockpit-manor-driveway.jpg', 230),
  ('Events & Estates', 'V-Class Chauffeur at a Country House Event', 'V-Class Chauffeur at a Country House Event, Comfort Chauffeurs', '/images/gallery/mercedes-v-class-chauffeur-country-house-event.jpg', 240),
  ('Events & Estates', 'Country Manor Arrival by V-Class', 'Country Manor Arrival by V-Class, Comfort Chauffeurs', '/images/gallery/mercedes-v-class-chauffeur-country-manor-arrival.jpg', 250),
  ('Events & Estates', 'V-Class at a Country Manor, Rear View', 'V-Class at a Country Manor, Rear View, Comfort Chauffeurs', '/images/gallery/mercedes-v-class-chauffeur-country-manor-rear-view.jpg', 260),
  ('Events & Estates', 'V-Class Chauffeur at a Countryside Estate', 'V-Class Chauffeur at a Countryside Estate, Comfort Chauffeurs', '/images/gallery/mercedes-v-class-chauffeur-countryside-estate.jpg', 270),
  ('Events & Estates', 'Fleet at the Old Course Hotel, St Andrews', 'Fleet at the Old Course Hotel, St Andrews, Comfort Chauffeurs', '/images/gallery/mercedes-v-class-chauffeur-fleet-old-course-hotel-st-andrews.jpg', 280),
  ('Events & Estates', 'V-Class at the Old Course Hotel, St Andrews', 'V-Class at the Old Course Hotel, St Andrews, Comfort Chauffeurs', '/images/gallery/mercedes-v-class-chauffeur-old-course-hotel-st-andrews.jpg', 290),
  ('Events & Estates', 'Chauffeur Fleet at a Racecourse Event', 'Chauffeur Fleet at a Racecourse Event, Comfort Chauffeurs', '/images/gallery/mercedes-v-class-chauffeur-fleet-racecourse-event.jpg', 300),
  ('Events & Estates', 'V-Class Chauffeur at a Manor House', 'V-Class Chauffeur at a Manor House, Comfort Chauffeurs', '/images/gallery/mercedes-v-class-chauffeur-manor-house.jpg', 310),
  ('Events & Estates', 'V-Class at a Stately Home, Side View', 'V-Class at a Stately Home, Side View, Comfort Chauffeurs', '/images/gallery/mercedes-v-class-chauffeur-side-view-stately-home.jpg', 320),
  ('Events & Estates', 'V-Class Chauffeur at a Stately Home', 'V-Class Chauffeur at a Stately Home, Comfort Chauffeurs', '/images/gallery/mercedes-v-class-chauffeur-stately-home.jpg', 330),
  ('Events & Estates', 'V-Class and Classic Car at a Manor', 'V-Class and Classic Car at a Manor, Comfort Chauffeurs', '/images/gallery/mercedes-v-class-chauffeur-with-classic-car-manor.jpg', 340),
  ('Interiors', 'V-Class Cream Leather Passenger Seats', 'V-Class Cream Leather Passenger Seats, Comfort Chauffeurs', '/images/gallery/mercedes-v-class-cream-leather-passenger-seats.jpg', 350),
  ('Interiors', 'V-Class On-board Amenities', 'V-Class On-board Amenities, Comfort Chauffeurs', '/images/gallery/mercedes-v-class-interior-cup-holder-amenities.jpg', 360),
  ('Interiors', 'V-Class Luxury Leather Interior', 'V-Class Luxury Leather Interior, Comfort Chauffeurs', '/images/gallery/mercedes-v-class-luxury-leather-interior.jpg', 370),
  ('Interiors', 'V-Class Spacious Passenger Cabin', 'V-Class Spacious Passenger Cabin, Comfort Chauffeurs', '/images/gallery/mercedes-v-class-spacious-passenger-cabin.jpg', 380),
  ('Interiors', 'V-Class VIP Interior with Captain Seats', 'V-Class VIP Interior with Captain Seats, Comfort Chauffeurs', '/images/gallery/mercedes-v-class-vip-interior-captain-seats.jpg', 390),
  ('Interiors', 'Executive Minibus Ambient Lighting', 'Executive Minibus Ambient Lighting, Comfort Chauffeurs', '/images/gallery/luxury-executive-minibus-interior-ambient-lighting.jpg', 400),
  ('Interiors', 'Executive Minibus Leather Seats', 'Executive Minibus Leather Seats, Comfort Chauffeurs', '/images/gallery/luxury-executive-minibus-leather-seats.jpg', 410)
) AS v(category, title, alt_text, image_path, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM gallery_items);

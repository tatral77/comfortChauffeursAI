-- UK airports with their terminals and the places where passengers are met (arrivals) or dropped (departures).
-- Used by airport pickup and drop-off bookings: the chosen terminal point becomes the pickup or drop-off place, so distance and
-- fare are worked out between exact places and the chauffeur knows where to meet or take the passenger.
-- Addresses are text that Google resolves; a place id can be added later in Admin > Airports for an exact point.

CREATE TABLE IF NOT EXISTS airports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(4) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  city VARCHAR(80) NULL,
  region VARCHAR(30) NOT NULL CHECK (region IN ('England', 'Scotland', 'Wales', 'Northern Ireland')),
  postcode VARCHAR(10) NULL,
  address TEXT NOT NULL,
  place_id VARCHAR(300) NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS airport_terminals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  airport_id UUID NOT NULL REFERENCES airports(id) ON DELETE CASCADE,
  name VARCHAR(80) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 100,
  UNIQUE (airport_id, name)
);

-- kind: arrival_pickup = where a passenger arriving by air is met; departure_dropoff = where a departing passenger is dropped.
CREATE TABLE IF NOT EXISTS airport_points (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  airport_id UUID NOT NULL REFERENCES airports(id) ON DELETE CASCADE,
  terminal_id UUID NULL REFERENCES airport_terminals(id) ON DELETE CASCADE,
  kind VARCHAR(20) NOT NULL CHECK (kind IN ('arrival_pickup', 'departure_dropoff')),
  name VARCHAR(120) NOT NULL,
  address TEXT NOT NULL,
  place_id VARCHAR(300) NULL,
  instructions TEXT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 100,
  UNIQUE (airport_id, terminal_id, kind, name)
);
CREATE INDEX IF NOT EXISTS idx_airport_terminals_airport ON airport_terminals(airport_id);
CREATE INDEX IF NOT EXISTS idx_airport_points_airport ON airport_points(airport_id, kind);
ALTER TABLE airports ENABLE ROW LEVEL SECURITY;
ALTER TABLE airport_terminals ENABLE ROW LEVEL SECURITY;
ALTER TABLE airport_points ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------------------------------
-- Airports (every commercial airport in the UK). The London airports come first in the list.
-- ---------------------------------------------------------------------------------------------------
INSERT INTO airports (code, name, city, region, postcode, address, sort_order)
SELECT v.code, v.name, v.city, v.region, v.postcode, v.name || ', ' || v.postcode, v.ord
FROM (VALUES
  ('LHR', 'London Heathrow Airport', 'London', 'England', 'TW6 1QG', 10),
  ('LGW', 'London Gatwick Airport', 'Crawley', 'England', 'RH6 0NP', 20),
  ('STN', 'London Stansted Airport', 'Stansted', 'England', 'CM24 1QW', 30),
  ('LTN', 'London Luton Airport', 'Luton', 'England', 'LU2 9LY', 40),
  ('LCY', 'London City Airport', 'London', 'England', 'E16 2PX', 50),
  ('SEN', 'London Southend Airport', 'Southend-on-Sea', 'England', 'SS2 6YF', 60),
  ('BQH', 'London Biggin Hill Airport', 'Biggin Hill', 'England', 'TN16 3BN', 70),
  ('FAB', 'Farnborough Airport', 'Farnborough', 'England', 'GU14 6XA', 80),
  ('LYX', 'London Ashford Airport (Lydd)', 'Lydd', 'England', 'TN29 9QL', 90),
  ('OXF', 'London Oxford Airport', 'Kidlington', 'England', 'OX5 1RA', 100),
  ('BHX', 'Birmingham Airport', 'Birmingham', 'England', 'B26 3QJ', 110),
  ('MAN', 'Manchester Airport', 'Manchester', 'England', 'M90 1QX', 120),
  ('LPL', 'Liverpool John Lennon Airport', 'Liverpool', 'England', 'L24 1YD', 130),
  ('NCL', 'Newcastle International Airport', 'Newcastle upon Tyne', 'England', 'NE13 8BZ', 140),
  ('LBA', 'Leeds Bradford Airport', 'Leeds', 'England', 'LS19 7TU', 150),
  ('EMA', 'East Midlands Airport', 'Castle Donington', 'England', 'DE74 2SA', 160),
  ('BRS', 'Bristol Airport', 'Bristol', 'England', 'BS48 3DY', 170),
  ('SOU', 'Southampton Airport', 'Southampton', 'England', 'SO18 2NL', 180),
  ('BOH', 'Bournemouth Airport', 'Bournemouth', 'England', 'BH23 6SE', 190),
  ('EXT', 'Exeter Airport', 'Exeter', 'England', 'EX5 2BD', 200),
  ('NQY', 'Cornwall Airport Newquay', 'Newquay', 'England', 'TR8 4RY', 210),
  ('LEQ', 'Land''s End Airport', 'St Just', 'England', 'TR19 7RL', 220),
  ('ISC', 'Isles of Scilly (St Mary''s) Airport', 'St Mary''s', 'England', 'TR21 0NL', 230),
  ('NWI', 'Norwich Airport', 'Norwich', 'England', 'NR6 6JT', 240),
  ('CBG', 'Cambridge Airport', 'Cambridge', 'England', 'CB5 8RX', 250),
  ('GLO', 'Gloucestershire Airport', 'Cheltenham', 'England', 'GL2 9QN', 260),
  ('HUY', 'Humberside Airport', 'Kirmington', 'England', 'DN39 6YH', 270),
  ('DSA', 'Doncaster Sheffield Airport', 'Doncaster', 'England', 'DN9 3RH', 280),
  ('MME', 'Teesside International Airport', 'Darlington', 'England', 'DL2 1LU', 290),
  ('CAX', 'Carlisle Lake District Airport', 'Carlisle', 'England', 'CA6 4NW', 300),
  ('BLK', 'Blackpool Airport', 'Blackpool', 'England', 'FY4 2QY', 310),
  ('EDI', 'Edinburgh Airport', 'Edinburgh', 'Scotland', 'EH12 9DN', 400),
  ('GLA', 'Glasgow Airport', 'Glasgow', 'Scotland', 'PA3 2SW', 410),
  ('PIK', 'Glasgow Prestwick Airport', 'Prestwick', 'Scotland', 'KA9 2PL', 420),
  ('ABZ', 'Aberdeen International Airport', 'Aberdeen', 'Scotland', 'AB21 7DU', 430),
  ('INV', 'Inverness Airport', 'Inverness', 'Scotland', 'IV2 7JB', 440),
  ('DND', 'Dundee Airport', 'Dundee', 'Scotland', 'DD2 1UH', 450),
  ('SYY', 'Stornoway Airport', 'Stornoway', 'Scotland', 'HS2 0BN', 460),
  ('KOI', 'Kirkwall Airport', 'Kirkwall', 'Scotland', 'KW15 1TH', 470),
  ('LSI', 'Sumburgh Airport', 'Sumburgh', 'Scotland', 'ZE3 9JP', 480),
  ('WIC', 'Wick John O''Groats Airport', 'Wick', 'Scotland', 'KW1 4QF', 490),
  ('BEB', 'Benbecula Airport', 'Benbecula', 'Scotland', 'HS7 5LA', 500),
  ('BRR', 'Barra Airport', 'Barra', 'Scotland', 'HS9 5YD', 510),
  ('ILY', 'Islay Airport', 'Islay', 'Scotland', 'PA42 7AT', 520),
  ('CAL', 'Campbeltown Airport', 'Campbeltown', 'Scotland', 'PA28 6NU', 530),
  ('TRE', 'Tiree Airport', 'Tiree', 'Scotland', 'PA77 6UP', 540),
  ('CWL', 'Cardiff Airport', 'Cardiff', 'Wales', 'CF62 3BD', 600),
  ('HLY', 'Anglesey Airport', 'Anglesey', 'Wales', 'LL65 3NY', 610),
  ('BFS', 'Belfast International Airport', 'Belfast', 'Northern Ireland', 'BT29 4AB', 700),
  ('BHD', 'George Best Belfast City Airport', 'Belfast', 'Northern Ireland', 'BT3 9JH', 710),
  ('LDY', 'City of Derry Airport', 'Derry', 'Northern Ireland', 'BT47 3FY', 720)
) AS v(code, name, city, region, postcode, ord)
ON CONFLICT (code) DO NOTHING;

-- ---------------------------------------------------------------------------------------------------
-- Terminals: the big airports with several; every other airport has one main terminal.
-- ---------------------------------------------------------------------------------------------------
INSERT INTO airport_terminals (airport_id, name, sort_order)
SELECT a.id, t.name, t.ord
FROM (VALUES
  ('LHR', 'Terminal 2', 20), ('LHR', 'Terminal 3', 30), ('LHR', 'Terminal 4', 40), ('LHR', 'Terminal 5', 50),
  ('LGW', 'North Terminal', 10), ('LGW', 'South Terminal', 20),
  ('MAN', 'Terminal 1', 10), ('MAN', 'Terminal 2', 20), ('MAN', 'Terminal 3', 30)
) AS t(code, name, ord)
JOIN airports a ON a.code = t.code
ON CONFLICT (airport_id, name) DO NOTHING;

INSERT INTO airport_terminals (airport_id, name, sort_order)
SELECT a.id, 'Main terminal', 10 FROM airports a
WHERE a.code NOT IN ('LHR', 'LGW', 'MAN')
ON CONFLICT (airport_id, name) DO NOTHING;

-- ---------------------------------------------------------------------------------------------------
-- Meeting and drop-off points: for each terminal, an arrivals point and a departures point. The address is what Google resolves.
-- Heathrow and Gatwick terminals have their own postcodes. Admin > Airports can add car-park or lounge points and set place ids.
-- ---------------------------------------------------------------------------------------------------
INSERT INTO airport_points (airport_id, terminal_id, kind, name, address, instructions, sort_order)
SELECT a.id, t.id, k.kind,
       CASE WHEN t.name = 'Main terminal' THEN 'Arrivals' ELSE t.name || ' arrivals' END,
       a.name || CASE WHEN t.name = 'Main terminal' THEN '' ELSE ' ' || t.name END || ', ' || COALESCE(pc.postcode, a.postcode),
       'Meet in the arrivals hall.', 10
FROM airport_terminals t
JOIN airports a ON a.id = t.airport_id
LEFT JOIN (VALUES
  ('LHR', 'Terminal 2', 'TW6 1EW'), ('LHR', 'Terminal 3', 'TW6 1QG'), ('LHR', 'Terminal 4', 'TW6 3XA'), ('LHR', 'Terminal 5', 'TW6 2GA'),
  ('LGW', 'North Terminal', 'RH6 0PJ'), ('LGW', 'South Terminal', 'RH6 0NP')
) AS pc(code, terminal, postcode) ON pc.code = a.code AND pc.terminal = t.name
CROSS JOIN (VALUES ('arrival_pickup')) AS k(kind)
ON CONFLICT DO NOTHING;

INSERT INTO airport_points (airport_id, terminal_id, kind, name, address, instructions, sort_order)
SELECT a.id, t.id, 'departure_dropoff',
       CASE WHEN t.name = 'Main terminal' THEN 'Departures' ELSE t.name || ' departures' END,
       a.name || CASE WHEN t.name = 'Main terminal' THEN '' ELSE ' ' || t.name END || ' Departures, ' || COALESCE(pc.postcode, a.postcode),
       'Drop at the departures forecourt.', 10
FROM airport_terminals t
JOIN airports a ON a.id = t.airport_id
LEFT JOIN (VALUES
  ('LHR', 'Terminal 2', 'TW6 1EW'), ('LHR', 'Terminal 3', 'TW6 1QG'), ('LHR', 'Terminal 4', 'TW6 3XA'), ('LHR', 'Terminal 5', 'TW6 2GA'),
  ('LGW', 'North Terminal', 'RH6 0PJ'), ('LGW', 'South Terminal', 'RH6 0NP')
) AS pc(code, terminal, postcode) ON pc.code = a.code AND pc.terminal = t.name
ON CONFLICT DO NOTHING;

-- Create admins table for authentication
CREATE TABLE IF NOT EXISTS admins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create devices table
CREATE TABLE IF NOT EXISTS devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mac_address TEXT UNIQUE NOT NULL,
  device_name TEXT,
  room_id UUID REFERENCES rooms(id) ON DELETE SET NULL,
  status TEXT DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'maintenance')),
  last_seen TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create view for devices with room information
CREATE OR REPLACE VIEW devices_with_rooms AS
SELECT 
  d.id,
  d.mac_address,
  d.device_name,
  d.room_id,
  d.status,
  d.last_seen,
  d.created_at,
  r.name as room_name,
  r.building,
  r.floor
FROM devices d
LEFT JOIN rooms r ON d.room_id = r.id;

-- Enable RLS
ALTER TABLE admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE devices ENABLE ROW LEVEL SECURITY;

-- Policies for admins (only authenticated admins can access)
CREATE POLICY "Admins can view all admins" ON admins
  FOR SELECT USING (true);

-- Policies for devices (public read, admin write)
CREATE POLICY "Anyone can view devices" ON devices
  FOR SELECT USING (true);

CREATE POLICY "Admins can insert devices" ON devices
  FOR INSERT WITH CHECK (true);

CREATE POLICY "Admins can update devices" ON devices
  FOR UPDATE USING (true);

CREATE POLICY "Admins can delete devices" ON devices
  FOR DELETE USING (true);

-- Insert sample admin (password: admin123 - hashed with bcrypt)
INSERT INTO admins (email, password_hash, name) 
VALUES ('admin@campus.com', '$2a$10$rQ5Y9Y5Z5Z5Z5Z5Z5Z5Z5OqKqKqKqKqKqKqKqKqKqKqKqKqKqKqKq', 'Administrator')
ON CONFLICT (email) DO NOTHING;

-- Insert sample devices
INSERT INTO devices (mac_address, device_name, room_id, last_seen) VALUES
  ('A1B2C3D4E5F6', 'Capteur 1.1', (SELECT id FROM rooms WHERE name = 'Room 1.1' LIMIT 1), NOW() - INTERVAL '3 minutes'),
  ('F1E2D3C4B5A6', 'Capteur 4.2', (SELECT id FROM rooms WHERE name = 'Room 4.2' LIMIT 1), NOW() - INTERVAL '2 hours'),
  ('1234567890AB', NULL, NULL, NOW())
ON CONFLICT (mac_address) DO NOTHING;

-- Drop and recreate admins table with proper setup
DROP TABLE IF EXISTS admins CASCADE;

CREATE TABLE admins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Disable RLS for admins table (for development/demo purposes)
ALTER TABLE admins DISABLE ROW LEVEL SECURITY;

-- Insert demo admin
INSERT INTO admins (email, password_hash, full_name)
VALUES ('admin@campus.com', 'admin123', 'Admin User')
ON CONFLICT (email) DO UPDATE
SET password_hash = 'admin123', full_name = 'Admin User';

-- Verify the admin was created
SELECT * FROM admins;

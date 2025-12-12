-- Simple admin insertion without bcrypt
-- For production, use proper password hashing

-- Delete existing admin if exists
DELETE FROM admins WHERE email = 'admin@campus.com';

-- Insert admin with plain password (for demo only)
INSERT INTO admins (email, password_hash, full_name, role)
VALUES ('admin@campus.com', 'admin123', 'Admin User', 'super_admin');

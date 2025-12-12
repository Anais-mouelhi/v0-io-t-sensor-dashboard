-- Insert admin user with plain text password (for demo purposes)
-- In production, you should hash the password
INSERT INTO admins (email, password_hash, name) 
VALUES ('admin@campus.com', 'admin123', 'Administrator')
ON CONFLICT (email) 
DO UPDATE SET password_hash = 'admin123', name = 'Administrator';

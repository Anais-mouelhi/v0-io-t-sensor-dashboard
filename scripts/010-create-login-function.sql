-- Fonction RPC pour vérifier le login admin
CREATE OR REPLACE FUNCTION verify_admin_login(
  email_input TEXT,
  password_input TEXT
)
RETURNS TABLE (
  id UUID,
  email TEXT,
  full_name TEXT
) AS $$
BEGIN
  RETURN QUERY
  SELECT 
    a.id,
    a.email,
    a.full_name
  FROM admins a
  WHERE a.email = email_input
    AND a.password_hash = crypt(password_input, a.password_hash)
    AND a.is_active = true;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

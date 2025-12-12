-- Add columns for confirmation tracking and cancellation
ALTER TABLE bookings 
ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS cancellation_reason TEXT;

-- Function to auto-confirm bookings when CO2 > 600 is detected
CREATE OR REPLACE FUNCTION auto_confirm_booking()
RETURNS TRIGGER AS $$
BEGIN
  -- If CO2 > 600 or is_occupied = true, confirm any pending booking for this room
  IF (NEW.co2 > 600 OR NEW.is_occupied = true) THEN
    UPDATE bookings
    SET confirmed_at = NOW()
    WHERE room_id = NEW.room_id
      AND status = 'CONFIRMED'
      AND confirmed_at IS NULL
      AND start_time <= NOW()
      AND end_time >= NOW();
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger on sensor_data inserts
DROP TRIGGER IF EXISTS trigger_auto_confirm_booking ON sensor_data;
CREATE TRIGGER trigger_auto_confirm_booking
  AFTER INSERT ON sensor_data
  FOR EACH ROW
  EXECUTE FUNCTION auto_confirm_booking();

-- Function to auto-cancel unconfirmed bookings after 10 minutes
CREATE OR REPLACE FUNCTION auto_cancel_unconfirmed_bookings()
RETURNS void AS $$
BEGIN
  UPDATE bookings
  SET 
    status = 'CANCELLED',
    cancellation_reason = 'Auto-cancelled: No occupancy detected within 10 minutes'
  WHERE status = 'CONFIRMED'
    AND confirmed_at IS NULL
    AND start_time < NOW() - INTERVAL '10 minutes'
    AND end_time >= NOW();
END;
$$ LANGUAGE plpgsql;

BEGIN;

-- Thông báo cont rớt tàu (còn tại cảng) kèm lý do cụ thể và bên chịu phí lưu bãi, để chủ hàng tính hướng xử lý.
CREATE OR REPLACE FUNCTION notify_retained_departure() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE b record; payer jsonb; causes text;
BEGIN
 IF NEW.outcome <> 'RETAINED_AT_PORT' THEN RETURN NEW; END IF;
 SELECT eb.line_user_id, eb.shipping_line_id, v.vessel_name, v.voyage_number INTO b
   FROM export_bookings eb JOIN export_voyages v ON v.id = NEW.voyage_id WHERE eb.id = NEW.export_booking_id;
 payer := export_rollover_payer(NEW.export_container_id);
 causes := array_to_string(ARRAY(SELECT jsonb_array_elements_text(payer->'causes')), ', ');
 PERFORM notify_rollover(NEW.carrier_id, b.line_user_id, b.shipping_line_id,
   'Container ' || NEW.container_no || ' rớt tàu ' || b.vessel_name || ' / ' || b.voyage_number,
   'Lý do: ' || COALESCE(NULLIF(causes, ''), 'container đủ điều kiện nhưng không được xếp (hãng tàu/cảng)') || '. '
   || CASE WHEN payer->>'payer' = 'CARRIER' THEN 'Chủ hàng chịu phí lưu bãi phát sinh. ' ELSE 'Không tính phí lưu bãi cho chủ hàng. ' END
   || 'Container còn tại cảng. Chủ hàng chọn đi chuyến sau hoặc lấy hàng về trước '
   || to_char((NEW.recorded_at + interval '3 days') AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM/YYYY') || '.',
   jsonb_build_object('outcomeId', NEW.id, 'containerNo', NEW.container_no, 'payer', payer->>'payer', 'causes', payer->'causes'),
   'rollover-retained:' || NEW.id, true, true);
 RETURN NEW;
EXCEPTION WHEN OTHERS THEN
 RAISE WARNING 'notify_retained_departure %: %', NEW.id, SQLERRM; RETURN NEW;
END $$;

INSERT INTO nexusport_schema_versions(version,description)
VALUES('20261223_118','Retained-at-port notice includes causes and storage fee payer')
ON CONFLICT DO NOTHING;
COMMIT;

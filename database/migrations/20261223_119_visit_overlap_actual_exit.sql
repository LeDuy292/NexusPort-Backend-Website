BEGIN;

-- Kiểm tra chồng lượt lưu bãi của cùng container: lượt đã kết thúc tính đến giờ ra thực tế (completed_at), không tính
-- đến giờ kết thúc lịch hẹn lấy hàng. Trước đây container lấy ra sớm hơn giờ hẹn rồi quay lại (dỡ chuyến khác) bị coi là
-- chồng lượt, nên không tạo được lịch lấy hàng mới (vd. EGHU7701010: ra 22/12 17:25 UTC, hẹn đến 23/12 03:00, vào lại 00:12).
CREATE OR REPLACE FUNCTION public.yard_validate_schedule()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE cid uuid; bad boolean;
BEGIN
 -- A transaction can enqueue several updates. Validate its final committed state.
 SELECT * INTO NEW FROM bookings WHERE id=NEW.id;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF NEW.is_combined AND NEW.status::text NOT IN ('canceled','rejected','expired') AND (
   (SELECT count(*) FROM booking_containers WHERE booking_id=NEW.id)<>2 OR
   (SELECT count(*) FROM booking_operations WHERE booking_id=NEW.id)<>2 OR
   (SELECT count(*) FROM booking_operations WHERE booking_id=NEW.id AND operation_type='Export' AND expected_gate_direction='GateIn' AND sequence_number=1)<>1 OR
   (SELECT count(*) FROM booking_operations WHERE booking_id=NEW.id AND operation_type='Import' AND expected_gate_direction='GateOut' AND sequence_number=2)<>1) THEN
   RAISE EXCEPTION 'Combined booking must contain exactly one Export/GateIn and one Import/GateOut with two distinct linked containers.' USING ERRCODE='23514';
 END IF;
 FOR cid IN SELECT container_id FROM booking_containers WHERE booking_id=NEW.id ORDER BY container_id LOOP
  PERFORM 1 FROM containers WHERE id=cid FOR UPDATE;
  IF EXISTS(SELECT 1 FROM booking_containers bc JOIN bookings b ON b.id=bc.booking_id
   JOIN booking_containers xc ON xc.container_id=bc.container_id AND xc.booking_id<>bc.booking_id
   JOIN bookings x ON x.id=xc.booking_id WHERE bc.container_id=cid
   AND b.status::text NOT IN ('canceled','rejected','expired','completed') AND x.status::text NOT IN ('canceled','rejected','expired','completed')
   AND tstzrange(b.appointment_start,b.appointment_end,'[)') && tstzrange(x.appointment_start,x.appointment_end,'[)')) THEN
   RAISE EXCEPTION 'Container có lịch hẹn chồng nhau.' USING ERRCODE='23514';
  END IF;
  WITH stays AS (
   SELECT v.id,v.container_id,v.started_at,v.visit_status,
    count(*) FILTER(WHERE yard_booking_direction(b.id,bc.container_id)='dropoff') AS ins,
    count(*) FILTER(WHERE yard_booking_direction(b.id,bc.container_id)='pickup') AS outs,
    COALESCE(min(b.appointment_start) FILTER(WHERE yard_booking_direction(b.id,bc.container_id)='dropoff'),v.started_at) AS enter_at,
    max(b.appointment_end) FILTER(WHERE yard_booking_direction(b.id,bc.container_id)='dropoff') AS enter_end,
    min(b.appointment_start) FILTER(WHERE yard_booking_direction(b.id,bc.container_id)='pickup') AS exit_start,
    -- Lượt đã kết thúc: dùng giờ ra thực tế; lượt còn mở: giờ kết thúc lịch hẹn lấy hàng
    CASE WHEN v.visit_status='completed' AND v.completed_at IS NOT NULL THEN v.completed_at
      ELSE COALESCE(max(b.appointment_end) FILTER(WHERE yard_booking_direction(b.id,bc.container_id)='pickup'),v.completed_at) END AS exit_at
   FROM container_visits v LEFT JOIN booking_containers bc ON bc.container_visit_id=v.id
   LEFT JOIN bookings b ON b.id=bc.booking_id AND b.status::text NOT IN ('canceled','rejected','expired')
   WHERE v.container_id=cid AND v.visit_status<>'canceled' GROUP BY v.id
  ) SELECT EXISTS(SELECT 1 FROM stays WHERE ins>1 OR outs>1 OR (outs>0 AND enter_at IS NULL) OR exit_start<COALESCE(enter_end,started_at))
   OR EXISTS(SELECT 1 FROM stays a JOIN stays b ON a.id<b.id WHERE a.enter_at IS NOT NULL AND b.enter_at IS NOT NULL
    AND tstzrange(a.enter_at,COALESCE(a.exit_at,'infinity'),'[)') && tstzrange(b.enter_at,COALESCE(b.exit_at,'infinity'),'[)')) INTO bad;
  IF bad THEN RAISE EXCEPTION 'Thứ tự vào/ra hoặc khoảng lưu bãi không hợp lệ. Kiểm tra các booking liên kết.' USING ERRCODE='23514'; END IF;
 END LOOP;
 IF NEW.driver_id IS NOT NULL THEN PERFORM 1 FROM drivers WHERE id=NEW.driver_id FOR UPDATE; END IF;
 IF NEW.truck_id IS NOT NULL THEN PERFORM 1 FROM trucks WHERE id=NEW.truck_id FOR UPDATE; END IF;
 IF NEW.status::text NOT IN ('canceled','rejected','expired','completed') AND EXISTS(
  SELECT 1 FROM bookings x WHERE x.id<>NEW.id AND x.status::text NOT IN ('canceled','rejected','expired','completed')
  AND (x.driver_id=NEW.driver_id OR x.truck_id=NEW.truck_id)
  AND tstzrange(x.appointment_start,x.appointment_end,'[)') && tstzrange(NEW.appointment_start,NEW.appointment_end,'[)')) THEN
  RAISE EXCEPTION 'Xe hoặc tài xế có lịch hẹn chồng nhau.' USING ERRCODE='23514';
 END IF;
 RETURN NULL;
END $function$;

INSERT INTO nexusport_schema_versions(version,description)
VALUES('20261223_119','Visit overlap check uses actual completion time of finished stays')
ON CONFLICT DO NOTHING;
COMMIT;

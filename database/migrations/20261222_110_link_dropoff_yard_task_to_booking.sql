BEGIN;

-- Xe hạ cont (dropoff) vào cổng: lệnh bãi phải gắn đúng booking, tài xế, xe và ô điều độ đã đặt cho booking.
--  * Trước đây trigger chỉ tìm ô trong persistent_yard_reservations; booking chỉ ghi ô ở bookings.description
--    thì không có lệnh bãi nào gắn booking -> lộ trình tài xế và kiểm tra ra cổng không thấy lệnh.
--  * Lệnh bãi do thuật toán phân bổ tạo trước (vd. TSK-DIS-*, chưa có booking/ContainerId) nằm lơ lửng với ô cũ.
-- Từ nay: ô lấy theo giữ chỗ, nếu không có thì theo ô ghi trên booking; lệnh bãi mở chưa gắn booking của chính
-- container được gắn vào booking (cập nhật tài xế, xe, đích) thay vì tạo lệnh trùng.

-- Ô bãi ghi trên booking (bookings.description dạng KHỐI.bay.row.tier, ví dụ D01.02.04.1)
CREATE OR REPLACE FUNCTION yard_booking_slot(p_booking uuid)
RETURNS TABLE(slot_id uuid, block_code text, bay integer, row_no integer, tier integer, zone text)
LANGUAGE sql STABLE AS $$
  SELECT s.id, yb.code::text, s.bay, s.row_no, s.tier, yb.zone::text
  FROM bookings b
  CROSS JOIN LATERAL regexp_match(btrim(COALESCE(b.description, '')),
    '^([A-Za-z][0-9]{2})[._-]0*([0-9]+)[._-]0*([0-9]+)[._-]0*([0-9]+)$') m
  JOIN yard_blocks yb ON upper(yb.code) = upper(m[1])
  JOIN yard_slots s ON s.block_id = yb.id AND s.bay = m[2]::int AND s.row_no = m[3]::int AND s.tier = m[4]::int
  WHERE b.id = p_booking
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION link_dropoff_yard_tasks(p_booking uuid)
RETURNS integer LANGUAGE plpgsql AS $$
DECLARE r record; dest record; task_id uuid; loc text; linked integer := 0;
BEGIN
  FOR r IN
    SELECT bc.container_id, bc.container_visit_id, c.container_no, b.truck_id, b.driver_id, b.booking_code,
           d.full_name AS driver_name, COALESCE(t.plate_number, b.vehicle_plate) AS plate
    FROM booking_containers bc
    JOIN containers c ON c.id = bc.container_id
    JOIN bookings b ON b.id = bc.booking_id
    LEFT JOIN drivers d ON d.id = b.driver_id
    LEFT JOIN trucks t ON t.id = b.truck_id
    WHERE bc.booking_id = p_booking AND yard_booking_direction(p_booking, bc.container_id) = 'dropoff'
  LOOP
    IF EXISTS (SELECT 1 FROM yard_tasks y WHERE y.booking_id = p_booking AND y."ContainerId" = r.container_id
               AND y."IsDeleted" = false AND lower(y."Status") NOT IN ('cancelled', 'canceled')) THEN CONTINUE; END IF;
    SELECT * INTO dest FROM yard_reservation_slot(r.container_no);
    IF dest.slot_id IS NULL THEN SELECT * INTO dest FROM yard_booking_slot(p_booking); END IF;
    IF dest.slot_id IS NULL THEN CONTINUE; END IF; -- chưa có vị trí đặt: chờ điều độ đặt rồi nhân viên bãi tạo tay
    loc := dest.block_code || '-' || dest.bay || '-' || dest.row_no || '-' || dest.tier;

    task_id := NULL;
    SELECT y."Id" INTO task_id FROM yard_tasks y
     WHERE (y."ContainerId" = r.container_id OR (y."ContainerId" IS NULL AND upper(y."ContainerNo") = upper(r.container_no)))
       AND y.booking_id IS NULL AND y."IsDeleted" = false
       AND lower(y."Status") NOT IN ('completed', 'cancelled', 'canceled')
       AND (y.container_visit_id IS NULL OR y.container_visit_id = r.container_visit_id)
     ORDER BY y."CreatedAt" DESC LIMIT 1
     FOR UPDATE;

    IF task_id IS NOT NULL THEN
      UPDATE yard_tasks SET
        booking_id = p_booking, container_visit_id = r.container_visit_id, "ContainerId" = r.container_id,
        "OperationType" = 'Unload', "VehicleId" = r.truck_id, "VehiclePlate" = r.plate,
        "DriverId" = r.driver_id, "DriverName" = r.driver_name, "FromLocation" = 'GATE-IN',
        "ToLocation" = loc, "BlockCode" = dest.block_code, "UpdatedAt" = now(),
        "Notes" = concat_ws(' | ', NULLIF("Notes", ''),
          'Gắn vào booking ' || r.booking_code || ' khi xe vào cổng; đích theo vị trí bãi của booking: ' || loc || '.')
      WHERE "Id" = task_id;
    ELSE
      task_id := gen_random_uuid();
      INSERT INTO yard_tasks("Id","TaskCode","OperationType","ContainerId","ContainerNo","VehicleId","VehiclePlate","DriverId","DriverName",
          "FromLocation","ToLocation","BlockCode","Priority","Status","DueTime","CreatedAt","CreatedBy","IsDeleted","booking_id","container_visit_id","Notes")
      VALUES(task_id, 'TSK-IN-' || upper(substr(md5(task_id::text), 1, 6)), 'Unload', r.container_id, r.container_no, r.truck_id, r.plate, r.driver_id, r.driver_name,
          'GATE-IN', loc, dest.block_code, 'High', 'Assigned',
          now() + interval '30 minutes', now(), 'system:gate-in', false, p_booking, r.container_visit_id,
          'Tự tạo khi xe hạ bãi qua cổng vào. Điều phối cẩu hạ container vào ô đã đặt rồi xác nhận nhận container kèm ảnh.');
    END IF;

    INSERT INTO yard_slot_reservations(id, slot_id, container_id, reserved_by, reserved_from, reason)
    SELECT gen_random_uuid(), dest.slot_id, r.container_id, NULL, now(), 'NXP-059 operation:' || task_id::text
    WHERE NOT EXISTS (SELECT 1 FROM yard_slot_reservations x WHERE x.container_id = r.container_id AND x.slot_id = dest.slot_id AND x.reserved_to IS NULL);
    linked := linked + 1;
  END LOOP;
  RETURN linked;
END $$;

CREATE OR REPLACE FUNCTION create_yard_task_on_gate_in() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.booking_id IS NULL OR NEW.gate_type IS DISTINCT FROM 'gate_in' OR NEW.status IS DISTINCT FROM 'completed' THEN RETURN NEW; END IF;
  PERFORM link_dropoff_yard_tasks(NEW.booking_id);
  RETURN NEW;
END $$;

-- Xe hạ cont đang ở trong cảng (đã Gate In, chưa Gate Out) mà chưa có lệnh bãi gắn booking: gắn ngay.
DO $$
DECLARE b record;
BEGIN
  FOR b IN
    SELECT DISTINCT bk.id FROM bookings bk
    JOIN gate_transactions gi ON gi.booking_id = bk.id AND gi.gate_type = 'gate_in' AND gi.status = 'completed'
    WHERE bk.status::text = 'checked_in'
      AND NOT EXISTS (SELECT 1 FROM gate_transactions go WHERE go.booking_id = bk.id AND go.gate_type = 'gate_out' AND go.status = 'completed')
  LOOP
    PERFORM link_dropoff_yard_tasks(b.id);
  END LOOP;
END $$;

INSERT INTO nexusport_schema_versions(version,description) VALUES('20261222_110','Link dropoff yard tasks to the gate booking (driver, truck, booking slot) and adopt unlinked open tasks') ON CONFLICT DO NOTHING;
COMMIT;

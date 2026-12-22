BEGIN;

-- Sửa 20261222_110: complete_dropoff_yard_position chỉ nhận lệnh Unload tạo SAU khi lượt bãi bắt đầu
-- (t."CreatedAt" >= container_visits.started_at). Lệnh phân bổ tạo trước khi xe vào cổng (vd. TSK-DIS-*) không được
-- "nhận lại" nữa: tạo lệnh Unload mới gắn booking và hủy lệnh cũ (ghi chú lý do), giữ chỗ ô chuyển sang lệnh mới.
CREATE OR REPLACE FUNCTION link_dropoff_yard_tasks(p_booking uuid)
RETURNS integer LANGUAGE plpgsql AS $$
DECLARE r record; dest record; old_task record; task_id uuid; loc text; linked integer := 0;
BEGIN
  FOR r IN
    SELECT bc.container_id, bc.container_visit_id, c.container_no, b.truck_id, b.driver_id, b.booking_code,
           d.full_name AS driver_name, COALESCE(t.plate_number, b.vehicle_plate) AS plate, cv.started_at AS visit_started_at
    FROM booking_containers bc
    JOIN containers c ON c.id = bc.container_id
    JOIN bookings b ON b.id = bc.booking_id
    LEFT JOIN container_visits cv ON cv.id = bc.container_visit_id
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

    old_task := NULL;
    SELECT y."Id", y."TaskCode", y."CreatedAt" INTO old_task FROM yard_tasks y
     WHERE (y."ContainerId" = r.container_id OR (y."ContainerId" IS NULL AND upper(y."ContainerNo") = upper(r.container_no)))
       AND y.booking_id IS NULL AND y."IsDeleted" = false
       AND lower(y."Status") NOT IN ('completed', 'cancelled', 'canceled')
       AND (y.container_visit_id IS NULL OR y.container_visit_id = r.container_visit_id)
     ORDER BY y."CreatedAt" DESC LIMIT 1
     FOR UPDATE;

    IF old_task."Id" IS NOT NULL AND r.visit_started_at IS NOT NULL AND old_task."CreatedAt" >= r.visit_started_at THEN
      task_id := old_task."Id";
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
      IF old_task."Id" IS NOT NULL THEN
        UPDATE yard_tasks SET "Status" = 'Cancelled', "UpdatedAt" = now(),
          "Notes" = concat_ws(' | ', NULLIF("Notes", ''), 'Thay bằng lệnh hạ bãi gắn booking ' || r.booking_code || ' khi xe vào cổng.')
        WHERE "Id" = old_task."Id";
        UPDATE yard_slot_reservations SET reason = 'NXP-059 operation:' || task_id::text
         WHERE reason = 'NXP-059 operation:' || old_task."Id"::text AND reserved_to IS NULL;
      END IF;
    END IF;

    INSERT INTO yard_slot_reservations(id, slot_id, container_id, reserved_by, reserved_from, reason)
    SELECT gen_random_uuid(), dest.slot_id, r.container_id, NULL, now(), 'NXP-059 operation:' || task_id::text
    WHERE NOT EXISTS (SELECT 1 FROM yard_slot_reservations x WHERE x.container_id = r.container_id AND x.slot_id = dest.slot_id AND x.reserved_to IS NULL);
    linked := linked + 1;
  END LOOP;
  RETURN linked;
END $$;

-- Sửa dữ liệu do 110: lệnh đã được "nhận lại" nhưng tạo trước khi lượt bãi bắt đầu, còn mở -> hủy và tạo lệnh mới.
DO $$
DECLARE t record; new_id uuid;
BEGIN
  FOR t IN
    SELECT y."Id", y.booking_id, b.booking_code FROM yard_tasks y
    JOIN bookings b ON b.id = y.booking_id
    JOIN container_visits cv ON cv.id = y.container_visit_id
    WHERE y."IsDeleted" = false AND y."OperationType" = 'Unload' AND COALESCE(y."CreatedBy", '') <> 'system:gate-in'
      AND lower(y."Status") NOT IN ('completed', 'cancelled', 'canceled')
      AND y."CreatedAt" < cv.started_at AND y."Notes" LIKE '%khi xe vào cổng; đích theo vị trí bãi của booking%'
  LOOP
    UPDATE yard_tasks SET "Status" = 'Cancelled', "UpdatedAt" = now(),
      "Notes" = concat_ws(' | ', NULLIF("Notes", ''), 'Thay bằng lệnh hạ bãi tạo sau khi xe vào cổng (booking ' || t.booking_code || ').')
    WHERE "Id" = t."Id";
    PERFORM link_dropoff_yard_tasks(t.booking_id);
    SELECT y."Id" INTO new_id FROM yard_tasks y WHERE y.booking_id = t.booking_id AND y."IsDeleted" = false
      AND lower(y."Status") NOT IN ('cancelled', 'canceled') ORDER BY y."CreatedAt" DESC LIMIT 1;
    IF new_id IS NOT NULL THEN
      UPDATE yard_slot_reservations SET reason = 'NXP-059 operation:' || new_id::text
       WHERE reason = 'NXP-059 operation:' || t."Id"::text AND reserved_to IS NULL;
    END IF;
  END LOOP;
END $$;

INSERT INTO nexusport_schema_versions(version,description) VALUES('20261222_112','Dropoff unload task must be created after the yard visit starts; replace adopted pre-gate tasks') ON CONFLICT DO NOTHING;
COMMIT;

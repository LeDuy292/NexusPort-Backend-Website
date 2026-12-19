BEGIN;
CREATE OR REPLACE FUNCTION pickup_yard_block_reason(p_booking uuid) RETURNS text LANGUAGE plpgsql AS $$
DECLARE b record; item record; m record; cargo jsonb; box jsonb; found_source boolean; arrived boolean; source_count integer;
BEGIN
 SELECT id,booking_code,booking_type::text AS kind INTO b FROM bookings WHERE id=p_booking;
 IF NOT FOUND OR b.kind <> 'pickup' THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT 1 FROM booking_containers WHERE booking_id=p_booking) THEN
   RETURN 'Chưa có container hợp lệ cho lệnh lấy hàng.';
 END IF;
 FOR item IN SELECT c.id,c.container_no,c.status::text AS physical_status,
   v.id AS visit_id,v.visit_status,v.started_at,v.source_type,v.source_reference,v.vessel_call_id,v.bl_booking_no
   FROM booking_containers bc JOIN containers c ON c.id=bc.container_id
   LEFT JOIN container_visits v ON v.id=bc.container_visit_id AND v.container_id=c.id
   WHERE bc.booking_id=p_booking ORDER BY c.id
 LOOP
   found_source:=false;
   -- Only the booked stay identifies its cargo source. A generated booking can
   -- have been copied into another manifest and is not proof of a new discharge.
   SELECT count(*) INTO source_count FROM shipping_manifests sm
     WHERE upper(COALESCE(payload->>'direction','IMPORT')) NOT IN ('EXPORT','XUẤT KHẨU')
       AND ((NULLIF(item.source_reference,'') IS NOT NULL AND item.source_reference IN (sm.id::text,payload->>'manifestNumber'))
         OR (NULLIF(item.source_reference,'') IS NULL AND NULLIF(item.bl_booking_no,'') IS NOT NULL
           AND EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(payload->'bills','[]')) bill
             CROSS JOIN LATERAL jsonb_array_elements(COALESCE(bill->'containers','[]')) c
             WHERE upper(trim(bill->>'blNumber'))=upper(trim(item.bl_booking_no))
               AND upper(COALESCE(c->>'containerNumber',c->>'containerNo'))=upper(item.container_no))));
   IF source_count>1 THEN RETURN item.container_no||': Có nhiều hồ sơ nhập cho lượt lưu bãi này; cần điều độ đối soát B/L.'; END IF;
   FOR m IN SELECT id,payload FROM shipping_manifests sm
     WHERE upper(COALESCE(payload->>'direction','IMPORT')) NOT IN ('EXPORT','XUẤT KHẨU')
       AND ((NULLIF(item.source_reference,'') IS NOT NULL AND item.source_reference IN (sm.id::text,payload->>'manifestNumber'))
         OR (NULLIF(item.source_reference,'') IS NULL AND NULLIF(item.bl_booking_no,'') IS NOT NULL
           AND EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(payload->'bills','[]')) bill
             CROSS JOIN LATERAL jsonb_array_elements(COALESCE(bill->'containers','[]')) c
             WHERE upper(trim(bill->>'blNumber'))=upper(trim(item.bl_booking_no))
               AND upper(COALESCE(c->>'containerNumber',c->>'containerNo'))=upper(item.container_no))))
   LOOP
     found_source:=true;
     SELECT EXISTS(SELECT 1 FROM terminal_vessel_calls t WHERE t.arrived_at<=now() AND (
       t.call_key='manifest:'||m.id::text OR
       EXISTS(SELECT 1 FROM shipping_line_documents d WHERE d.kind='VOYAGE'
         AND upper(trim(d.data->>'vesselName'))=upper(trim(m.payload->>'vesselName'))
         AND upper(trim(d.data->>'voyageNumber'))=upper(trim(m.payload->>'voyageNumber'))
         AND t.call_key='voyage:'||d.doc_key) OR
       EXISTS(SELECT 1 FROM export_voyages e WHERE upper(trim(e.vessel_name))=upper(trim(m.payload->>'vesselName'))
         AND upper(trim(e.voyage_number))=upper(trim(m.payload->>'voyageNumber')) AND t.call_key='export:'||e.id::text)
     )) INTO arrived;
     IF NOT arrived THEN RETURN item.container_no||': Chưa xác nhận tàu cập cảng.'; END IF;
     IF jsonb_array_length(COALESCE(m.payload->'bills','[]'))>0 THEN
       SELECT COALESCE(jsonb_agg(c),'[]'::jsonb) INTO cargo FROM jsonb_array_elements(m.payload->'bills') bill
         CROSS JOIN LATERAL jsonb_array_elements(COALESCE(bill->'containers','[]')) c;
     ELSE cargo:=COALESCE(m.payload->'containers',m.payload->'records','[]'); END IF;
     SELECT c INTO box FROM jsonb_array_elements(cargo) c
       WHERE upper(COALESCE(c->>'containerNumber',c->>'containerNo'))=upper(item.container_no) LIMIT 1;
     IF box IS NULL OR COALESCE(box->>'dischargeStatus','')<>'IN_YARD' THEN
       RETURN item.container_no||': Chưa xác nhận hạ bãi.';
     END IF;
   END LOOP;
   IF item.vessel_call_id IS NOT NULL THEN
     found_source:=true;
     IF NOT EXISTS(SELECT 1 FROM vessel_calls WHERE id=item.vessel_call_id AND ata<=now()) THEN
       RETURN item.container_no||': Chưa xác nhận tàu cập cảng.';
     END IF;
   END IF;
   IF item.source_type='port_vessel' AND NOT found_source THEN
     RETURN item.container_no||': Chưa xác định chuyến tàu của lượt nhập bãi.';
   END IF;
   IF item.visit_id IS NULL OR item.visit_status<>'active' OR item.started_at IS NULL OR item.started_at>now()
      OR item.physical_status NOT IN ('in_yard','stored') THEN
     RETURN item.container_no||': Container chưa có trong bãi ở lượt lấy hàng này.';
   END IF;
   IF NOT EXISTS(SELECT 1 FROM container_positions p JOIN yard_slots s ON s.id=p.slot_id
     WHERE p.container_id=item.id AND p.is_current AND p.removed_at IS NULL
       AND p.placed_at>=item.started_at AND p.placed_at<=now()) THEN
     RETURN item.container_no||': Chưa có vị trí thực tế trong bãi. Chưa thể gọi xe lấy hàng.';
   END IF;
 END LOOP;
 RETURN NULL;
END $$;


-- Background call failures are visible without changing dispatch versions or
-- claiming a physical arrival. A later successful call removes the diagnostic.
CREATE TABLE IF NOT EXISTS booking_admission_blocks (
  booking_id uuid PRIMARY KEY REFERENCES bookings(id) ON DELETE CASCADE,
  dispatch_version integer NOT NULL,
  reason text NOT NULL,
  checked_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;

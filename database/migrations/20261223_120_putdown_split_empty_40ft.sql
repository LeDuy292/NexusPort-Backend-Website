BEGIN;

-- Hạ bãi cont nhập 20' vào nửa của một ô 40' còn trống hoàn toàn: tự tách ô 40' thành hai ô 20' rồi hạ bãi,
-- thay vì báo 'Ô hạ bãi không tồn tại… hoặc chồng lên ô khác' (vd. EGHU7701031 20GP -> C10.05.01.1 nằm trong ô 40' bay 06).
CREATE OR REPLACE FUNCTION public.confirm_import_putdown(p_manifest uuid, p_number text, p_location text)
 RETURNS uuid
 LANGUAGE plpgsql
AS $function$
DECLARE blk record; m record; c record; s record; v uuid; candidates uuid[]; box jsonb; bill_no text;
 parts text[]; positions integer; actual_slot uuid; size_ft integer; arrived boolean;
 big record; other_module integer; split_done boolean := false;
BEGIN
 SELECT id,payload INTO m FROM shipping_manifests WHERE id=p_manifest FOR UPDATE;
 IF NOT FOUND OR upper(COALESCE(m.payload->>'direction','IMPORT')) IN ('EXPORT','XUẤT KHẨU') THEN
   RAISE EXCEPTION 'Không tìm thấy bản khai nhập hợp lệ.' USING ERRCODE='23514';
 END IF;
 SELECT b->>'blNumber',x INTO bill_no,box
 FROM jsonb_array_elements(COALESCE(m.payload->'bills','[]')) b
 CROSS JOIN LATERAL jsonb_array_elements(COALESCE(b->'containers','[]')) x
 WHERE upper(trim(COALESCE(x->>'containerNumber',x->>'containerNo')))=upper(trim(p_number));
 IF box IS NULL THEN RAISE EXCEPTION 'Container không thuộc bản khai nhập.' USING ERRCODE='23514'; END IF;
 SELECT EXISTS(SELECT 1 FROM terminal_vessel_calls t WHERE t.arrived_at<=now() AND (
   t.call_key='manifest:'||m.id::text OR
   EXISTS(SELECT 1 FROM shipping_line_documents d WHERE d.kind='VOYAGE'
     AND upper(trim(d.data->>'vesselName'))=upper(trim(m.payload->>'vesselName'))
     AND upper(trim(d.data->>'voyageNumber'))=upper(trim(m.payload->>'voyageNumber')) AND t.call_key='voyage:'||d.doc_key) OR
   EXISTS(SELECT 1 FROM export_voyages e WHERE upper(trim(e.vessel_name))=upper(trim(m.payload->>'vesselName'))
     AND upper(trim(e.voyage_number))=upper(trim(m.payload->>'voyageNumber')) AND t.call_key='export:'||e.id::text)
 )) INTO arrived;
 IF NOT arrived THEN RAISE EXCEPTION 'Chưa xác nhận tàu cập cảng; chưa thể xác nhận hạ bãi.' USING ERRCODE='23514'; END IF;
 SELECT * INTO c FROM containers WHERE upper(container_no)=upper(trim(p_number)) FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Container chưa có hồ sơ thiết bị hợp lệ.' USING ERRCODE='23514'; END IF;
 parts:=regexp_match(upper(trim(p_location)),'^([A-Z][A-Z0-9]*)[.]([0-9]+)[.]([0-9]+)[.]([0-9]+)$');
 IF parts IS NULL THEN RAISE EXCEPTION 'Vị trí hạ bãi không hợp lệ.' USING ERRCODE='23514'; END IF;
 SELECT ys.* INTO s FROM yard_slots ys JOIN yard_blocks bl ON bl.id=ys.block_id
 WHERE bl.code=parts[1] AND ys.bay=parts[2]::int AND ys.row_no=parts[3]::int AND ys.tier=parts[4]::int
 AND bl.is_active FOR UPDATE OF ys;
 IF NOT FOUND THEN
   -- Ô hợp lệ trên mặt bằng nhưng chưa tách thành dòng riêng (vd. bay lẻ 20ft giữa các ô 40ft): tạo đúng khuôn ô.
   -- trg_tien_sa_slot_footprint kiểm tra giới hạn block và chặn chồng lấn với ô đã có.
   SELECT * INTO blk FROM yard_blocks WHERE code=parts[1] AND is_active;
   IF NOT FOUND OR blk.bay_modules IS NULL THEN
     RAISE EXCEPTION 'Ô hạ bãi không tồn tại trong sơ đồ hiện tại.' USING ERRCODE='23514';
   END IF;
   BEGIN
     INSERT INTO yard_slots(id,block_id,bay,row_no,tier,status,module_start,module_span,container_length_ft,has_reefer_plug)
     VALUES(gen_random_uuid(),blk.id,parts[2]::int,parts[3]::int,parts[4]::int,'empty',
       CASE WHEN parts[2]::int%2=1 THEN (parts[2]::int+1)/2 ELSE parts[2]::int/2 END,
       CASE WHEN parts[2]::int%2=1 THEN 1 ELSE 2 END,
       CASE WHEN parts[2]::int%2=1 THEN 20 ELSE 40 END,
       blk.zone::text='D')
     RETURNING * INTO s;
   EXCEPTION WHEN check_violation OR exclusion_violation OR unique_violation THEN
     -- Ô 20' (bay lẻ) nằm trong nửa của một ô 40' còn TRỐNG HOÀN TOÀN (không có container, không giữ chỗ):
     -- tách ô 40' thành hai ô 20' (ô cũ thành nửa còn lại, rồi tạo nửa được yêu cầu). Còn lại thì báo lỗi như cũ.
     IF parts[2]::int % 2 = 1 THEN
       SELECT ys.* INTO big FROM yard_slots ys
        WHERE ys.block_id=blk.id AND ys.row_no=parts[3]::int AND ys.tier=parts[4]::int
          AND ys.container_length_ft=40 AND ys.module_span=2
          AND (parts[2]::int+1)/2 BETWEEN ys.module_start AND ys.module_start+1
          AND ys.status::text='empty'
          AND NOT EXISTS(SELECT 1 FROM container_positions p WHERE p.slot_id=ys.id AND p.is_current AND p.removed_at IS NULL)
          AND NOT EXISTS(SELECT 1 FROM yard_slot_reservations r WHERE r.slot_id=ys.id AND (r.reserved_to IS NULL OR r.reserved_to>now()))
          AND NOT EXISTS(SELECT 1 FROM persistent_yard_reservations r WHERE upper(r.block_code)=upper(blk.code)
               AND r.row_no=ys.row_no AND r.tier=ys.tier AND r.bay IN (ys.bay, ys.bay-1, ys.bay+1)
               AND upper(COALESCE(r.container_no,''))<>upper(trim(p_number))
               AND lower(COALESCE(r.status,'')) NOT IN ('released','cancelled','canceled','completed'))
        FOR UPDATE OF ys;
       IF FOUND THEN
         other_module := CASE WHEN (parts[2]::int+1)/2 = big.module_start THEN big.module_start+1 ELSE big.module_start END;
         UPDATE yard_slots SET bay=2*other_module-1, module_start=other_module, module_span=1, container_length_ft=20
          WHERE id=big.id;
         INSERT INTO yard_slots(id,block_id,bay,row_no,tier,status,module_start,module_span,container_length_ft,has_reefer_plug)
         VALUES(gen_random_uuid(),blk.id,parts[2]::int,parts[3]::int,parts[4]::int,'empty',
           (parts[2]::int+1)/2,1,20,blk.zone::text='D')
         RETURNING * INTO s;
         split_done := true;
       END IF;
     END IF;
     IF NOT split_done THEN
       RAISE EXCEPTION 'Ô hạ bãi không tồn tại trong sơ đồ hiện tại hoặc chồng lên ô khác.' USING ERRCODE='23514';
     END IF;
   END;
   -- Khu D là khu cont lạnh: ô mới cũng có ổ cắm (như 20261222_111)
   IF blk.zone::text='D' THEN
     INSERT INTO reefer_plugs(slot_id,plug_code)
     VALUES(s.id,'PLG-'||upper(blk.code)||'-'||lpad(s.bay::text,2,'0')||'-'||lpad(s.row_no::text,2,'0')||'-'||s.tier)
     ON CONFLICT DO NOTHING;
   END IF;
 END IF;
 -- Same footprint lock as slot geometry changes, so a concurrent allocation cannot overlap.
 PERFORM pg_advisory_xact_lock(hashtext(s.block_id::text||':'||s.row_no||':'||s.tier));
 size_ft:=CASE WHEN COALESCE(box->>'isoType','') LIKE '20%' THEN 20
   WHEN COALESCE(box->>'isoType','') LIKE '45%' THEN 45
   WHEN COALESCE(box->>'isoType','') LIKE '40%' THEN 40
   WHEN COALESCE(box->>'isoSizeType','') LIKE '2%' THEN 20
   WHEN COALESCE(box->>'isoSizeType','') LIKE '4%' THEN 40
   WHEN COALESCE(box->>'isoSizeType','') LIKE 'L%' THEN 45 END;
 IF size_ft IS NULL OR s.container_length_ft IS DISTINCT FROM size_ft THEN
   RAISE EXCEPTION 'Kích cỡ container không khớp ô hạ bãi.' USING ERRCODE='23514';
 END IF;
 IF (COALESCE(box->>'isReefer','false')='true') AND NOT s.has_reefer_plug THEN
   RAISE EXCEPTION 'Container lạnh cần ô có ổ cắm điện.' USING ERRCODE='23514';
 END IF;
 IF s.max_weight_kg IS NOT NULL AND NULLIF(box->>'grossWeightKg','')::numeric>s.max_weight_kg THEN
   RAISE EXCEPTION 'Container vượt tải trọng ô bãi.' USING ERRCODE='23514';
 END IF;
 IF EXISTS(SELECT 1 FROM container_positions p WHERE p.slot_id=s.id AND p.is_current AND p.removed_at IS NULL AND p.container_id<>c.id)
 OR EXISTS(SELECT 1 FROM yard_slot_reservations r WHERE r.slot_id=s.id AND r.container_id IS DISTINCT FROM c.id
   AND (r.reserved_to IS NULL OR r.reserved_to>now()))
 OR EXISTS(SELECT 1 FROM persistent_yard_reservations r WHERE r.block_code=parts[1] AND r.bay=s.bay
   AND r.row_no=s.row_no AND r.tier=s.tier AND upper(r.container_no)<>upper(c.container_no)
   AND lower(COALESCE(r.status,'')) NOT IN ('released','cancelled','canceled','completed')) THEN
   RAISE EXCEPTION 'Ô hạ bãi đã có container hoặc được giữ cho container khác.' USING ERRCODE='23514';
 END IF;
 IF s.tier>1 AND NOT EXISTS(SELECT 1 FROM yard_slots lower_s JOIN container_positions p ON p.slot_id=lower_s.id
   WHERE lower_s.block_id=s.block_id AND lower_s.row_no=s.row_no AND lower_s.tier=s.tier-1
     AND lower_s.module_start<=s.module_start AND lower_s.module_start+lower_s.module_span>=s.module_start+s.module_span
     AND p.is_current AND p.removed_at IS NULL) THEN
   RAISE EXCEPTION 'Chưa có container đỡ ở tầng dưới.' USING ERRCODE='23514';
 END IF;
 SELECT count(*),(array_agg(p.slot_id))[1] INTO positions,actual_slot FROM container_positions p
 WHERE p.container_id=c.id AND p.is_current AND p.removed_at IS NULL;
 IF positions>1 OR (positions=1 AND actual_slot<>s.id) THEN
   RAISE EXCEPTION 'Container đã có vị trí thực tế khác; cần nghiệp vụ chuyển bãi.' USING ERRCODE='23514';
 END IF;
 IF s.status::text NOT IN ('empty','reserved') AND positions=0 THEN
   RAISE EXCEPTION 'Ô hạ bãi chưa sẵn sàng.' USING ERRCODE='23514';
 END IF;
 -- Resolve this occurrence only; never activate the latest unrelated planned stay.
 SELECT array_agg(cv.id ORDER BY cv.id) INTO candidates FROM container_visits cv
 WHERE cv.container_id=c.id AND cv.visit_status IN ('planned','active') AND (
   cv.source_reference IN (m.id::text,m.payload->>'manifestNumber') OR EXISTS(
     SELECT 1 FROM booking_containers bc JOIN bookings b ON b.id=bc.booking_id
     CROSS JOIN LATERAL jsonb_array_elements(COALESCE(m.payload->'generatedBookings','[]')) g
     WHERE bc.container_visit_id=cv.id AND bc.container_id=c.id
       AND COALESCE(g->>'id',g->>'bookingCode') IN (b.booking_code,b.id::text)));
 IF COALESCE(cardinality(candidates),0)>1 THEN
   RAISE EXCEPTION 'Có nhiều lượt lưu bãi cho bản khai; cần đối soát.' USING ERRCODE='23514';
 END IF;
 v:=candidates[1];
 IF EXISTS(SELECT 1 FROM container_visits cv WHERE cv.container_id=c.id AND cv.visit_status='active' AND cv.id IS DISTINCT FROM v)
 OR (v IS NULL AND EXISTS(SELECT 1 FROM container_visits cv WHERE cv.container_id=c.id AND cv.visit_status='planned')) THEN
   RAISE EXCEPTION 'Lượt lưu bãi hiện có chưa khớp bản khai; cần đối soát.' USING ERRCODE='23514';
 END IF;
 IF v IS NULL THEN
   INSERT INTO container_visits(visit_reference,container_id,visit_status,started_at,source_type,source_reference,
     movement_type,data_status,bl_booking_no,load_status,gross_weight_kg,seal_number)
   VALUES('DISCHARGE-'||gen_random_uuid()::text,c.id,'active',now(),'port_vessel',m.id::text,
     'vessel_discharge','verified',bill_no,'unknown',NULLIF(box->>'grossWeightKg','')::numeric,box->>'sealNumber') RETURNING id INTO v;
 ELSE
   PERFORM id FROM container_visits WHERE id=v FOR UPDATE;
   UPDATE container_visits SET visit_status='active',started_at=COALESCE(started_at,now()),source_type='port_vessel',
     source_reference=m.id::text,movement_type='vessel_discharge',data_status='verified',bl_booking_no=bill_no,updated_at=now() WHERE id=v;
 END IF;
 UPDATE containers SET status='in_yard',updated_at=now() WHERE id=c.id;
 IF positions=0 THEN
   INSERT INTO container_positions(container_id,slot_id,placed_at,is_current) VALUES(c.id,s.id,now(),true);
 END IF;
 UPDATE yard_slots SET status='occupied' WHERE id=s.id;
 UPDATE yard_tasks SET "ContainerId"=c.id,container_visit_id=v WHERE "Id"=(
   SELECT "Id" FROM yard_tasks WHERE upper("ContainerNo")=upper(c.container_no)
   AND "OperationType"='Dỡ Tàu Nhập' AND NOT "IsDeleted" AND "ToLocation"=p_location
   ORDER BY "CreatedAt" DESC LIMIT 1);
 RETURN v;
END $function$;

INSERT INTO nexusport_schema_versions(version,description)
VALUES('20261223_120','Import putdown splits an empty 40ft slot when a 20ft container targets one half')
ON CONFLICT DO NOTHING;
COMMIT;

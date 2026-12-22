BEGIN;

-- Hư hỏng container xuất từ mức Vừa trở lên (MEDIUM/HIGH/CRITICAL) giữ cont không xếp tàu; nếu cont rớt tàu vì vậy
-- thì là lỗi phía chủ hàng (bên chịu phí lưu bãi). Mức Nhẹ chỉ báo Dispatcher.
CREATE OR REPLACE FUNCTION export_rollover_payer(p_export_container uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
DECLARE e record; causes jsonb := '[]'::jsonb;
BEGIN
 SELECT ec.*, b.port_status, v.cy_cutoff INTO e
   FROM export_booking_containers ec JOIN export_bookings b ON b.id = ec.export_booking_id JOIN export_voyages v ON v.id = b.voyage_id
  WHERE ec.id = p_export_container;
 IF NOT FOUND THEN RETURN jsonb_build_object('payer','LINE','causes',causes); END IF;
 IF NOT e.customs_cleared THEN causes := causes || to_jsonb('Chưa thông quan'::text); END IF;
 IF e.vgm_kg IS NULL OR e.vgm_kg <= 0 OR NULLIF(btrim(e.seal_number),'') IS NULL THEN causes := causes || to_jsonb('Thiếu VGM hoặc số seal'::text); END IF;
 IF e.port_status IS DISTINCT FROM 'Accepted' THEN causes := causes || to_jsonb('Hồ sơ chưa được cảng chấp nhận'::text); END IF;
 IF e.gate_in_at IS NOT NULL AND e.gate_in_at > e.cy_cutoff THEN causes := causes || to_jsonb('Vào cảng sau giờ cắt máng'::text); END IF;
 IF EXISTS (SELECT 1 FROM yard_incident_reports r WHERE upper(r.container_no) = upper(e.container_no)
     AND r.severity IN ('MEDIUM','HIGH','CRITICAL') AND (r.details->>'kind' = 'CONTAINER_DAMAGE' OR r.incident_type ILIKE 'Hư hỏng container%')
     AND (e.gate_in_at IS NULL OR r.reported_at >= e.gate_in_at)
     AND (r.status <> 'RESOLVED' OR r.resolved_at > e.departure_recorded_at)) THEN
   causes := causes || to_jsonb('Container hư hỏng bị cảng giữ'::text);
 END IF;
 RETURN jsonb_build_object('payer', CASE WHEN jsonb_array_length(causes) > 0 THEN 'CARRIER' ELSE 'LINE' END, 'causes', causes);
END $$;

INSERT INTO nexusport_schema_versions(version,description)
VALUES('20261223_117','Damage hold from MEDIUM severity for export loading and roll-over payer')
ON CONFLICT DO NOTHING;
COMMIT;

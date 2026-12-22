BEGIN;

-- Cont rớt tàu được hãng tàu duyệt "đi chuyến sau" sẽ thuộc hồ sơ xuất mới (<booking>-R<n>), nhưng lượt cổng,
-- đơn ePort và tờ khai hải quan vẫn là của hồ sơ gốc. Trước đây quyết định hải quan chỉ được đồng bộ khi hồ sơ
-- nguồn của đơn ePort trùng đúng hồ sơ hiện tại của container, nên cont đã chuyển chuyến không bao giờ được
-- ghi nhận thông quan. Nay chấp nhận cả các hồ sơ thuộc chuỗi chuyển chuyến ĐÃ DUYỆT dẫn tới container này.

-- Các hồ sơ xuất mà container xuất p_export kế thừa (chính nó và các hồ sơ trước đó qua chuyển chuyến đã duyệt).
CREATE OR REPLACE FUNCTION export_container_booking_lineage(p_export uuid)
RETURNS TABLE(export_booking_id uuid) LANGUAGE sql STABLE AS $$
  WITH RECURSIVE chain(export_container_id, depth) AS (
    SELECT p_export, 0
    UNION ALL
    SELECT r.export_container_id, c.depth + 1
    FROM chain c
    JOIN export_rollover_requests r ON r.new_export_container_id = c.export_container_id
      AND r.status = 'APPROVED' AND r.decision = 'NEXT_VOYAGE'
    WHERE c.depth < 20
  )
  SELECT DISTINCT e.export_booking_id
  FROM chain c JOIN export_booking_containers e ON e.id = c.export_container_id
$$;

CREATE OR REPLACE FUNCTION sync_export_customs_verification(p_export uuid)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
DECLARE evidence record; target record; granted boolean;
BEGIN
 SELECT e.id,e.export_booking_id,e.customs_cleared,b.voyage_id INTO target
 FROM export_booking_containers e JOIN export_bookings b ON b.id=e.export_booking_id
 JOIN export_voyages v ON v.id=b.voyage_id
 WHERE e.id=p_export AND e.active AND e.status IN ('Expected','GateIn')
 AND b.port_status='Accepted' AND b.status IN ('ContainersDeclared','GateIn')
 AND v.departed_at IS NULL AND v.status<>'Departed' FOR UPDATE OF b,e;
 IF NOT FOUND THEN RETURN; END IF;
 SELECT cv.* INTO evidence FROM export_transport_links a
 JOIN eport_service_registrations r ON r.id=a.registration_id
 JOIN eport_customs_verifications cv ON cv.draft_id=r.draft_id AND cv.flow='EXPORT'
 JOIN bookings g ON g.id=a.gate_booking_id AND g.carrier_id=r.carrier_id
 JOIN booking_containers bc ON bc.booking_id=g.id AND bc.container_visit_id=a.container_visit_id
 JOIN export_booking_containers e ON e.id=a.export_container_id AND e.container_id=bc.container_id
 JOIN export_bookings b ON b.id=e.export_booking_id AND b.carrier_id=g.carrier_id
 WHERE a.export_container_id=p_export
 -- Hồ sơ nguồn của đơn ePort phải là hồ sơ hiện tại HOẶC một hồ sơ gốc trong chuỗi chuyển chuyến đã duyệt.
 AND COALESCE(NULLIF(r.snapshot#>>'{content,source,bookingId}',''),r.snapshot#>>'{sourceSnapshot,id}')
     IN (SELECT l.export_booking_id::text FROM export_container_booking_lineage(p_export) l)
 ORDER BY cv.verified_at DESC NULLS LAST,cv.id LIMIT 1;
 IF NOT FOUND THEN RETURN; END IF;
 -- A rescan or OCR verdict is not a new customs decision.
 IF evidence.customs_status NOT IN ('CUSTOMS_APPROVED','CUSTOMS_REJECTED') THEN RETURN; END IF;
 granted:=evidence.customs_status='CUSTOMS_APPROVED' AND upper(COALESCE(evidence.clearance_status,''))='CLEARED'
   AND evidence.verified_by IS NOT NULL AND evidence.verified_at IS NOT NULL;
 IF NOT granted AND NOT EXISTS(SELECT 1 FROM export_customs_verification_links WHERE export_container_id=p_export) THEN RETURN; END IF;
 INSERT INTO export_customs_verification_links(export_container_id,verification_id)
 VALUES(p_export,evidence.id) ON CONFLICT(export_container_id) DO UPDATE SET verification_id=EXCLUDED.verification_id,updated_at=now();
 IF target.customs_cleared IS NOT DISTINCT FROM granted THEN RETURN; END IF;
 UPDATE export_booking_containers SET customs_cleared=granted WHERE id=p_export;
 UPDATE export_bookings SET version=version+1,updated_at=now() WHERE id=target.export_booking_id;
 UPDATE terminal_vessel_calls SET version=version+1 WHERE call_key='export:'||target.voyage_id::text;
 INSERT INTO export_history(id,export_booking_id,voyage_id,event,actor_id,description)
 VALUES(gen_random_uuid(),target.export_booking_id,target.voyage_id,'CustomsVerificationSynced',evidence.verified_by,
   'Đồng bộ quyết định hải quan ePort '||evidence.id||' cho container xuất '||p_export||': customs_cleared='||granted||'.');
 INSERT INTO export_outbox(id,export_booking_id,voyage_id,version,event,payload,delivered_at)
 SELECT gen_random_uuid(),b.id,b.voyage_id,b.version,'CustomsVerificationSynced',
   jsonb_build_object('exportContainerId',p_export,'verificationId',evidence.id,'customsCleared',granted),now()
 FROM export_bookings b WHERE b.id=target.export_booking_id;
END $function$;

-- Đồng bộ lại các cont đã chuyển chuyến trước bản sửa này (quyết định hải quan đã có thì nay được áp dụng).
DO $$
DECLARE x record;
BEGIN
  FOR x IN SELECT DISTINCT r.new_export_container_id AS id FROM export_rollover_requests r
           WHERE r.status='APPROVED' AND r.decision='NEXT_VOYAGE' AND r.new_export_container_id IS NOT NULL LOOP
    PERFORM sync_export_customs_verification(x.id);
  END LOOP;
END $$;

INSERT INTO nexusport_schema_versions(version,description)
VALUES('20261223_115','Customs decision follows approved roll-over lineage to the new export booking')
ON CONFLICT DO NOTHING;
COMMIT;

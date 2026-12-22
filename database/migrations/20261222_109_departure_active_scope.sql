BEGIN;
-- Reconcile only the plan presented for confirmation. Older rejected/canceled
-- bookings keep their historical settlement and are not charged again.
CREATE OR REPLACE FUNCTION reconcile_export_departure(p_voyage uuid,p_actor uuid)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE item record; links uuid[]; visits uuid[]; at_port boolean; result_id uuid; resolution text;
 location text; why text; canceled integer:=0; retained integer:=0; reg record; affected_bookings uuid[]:='{}';
BEGIN
 PERFORM id FROM export_bookings WHERE voyage_id=p_voyage ORDER BY id FOR UPDATE;
 PERFORM id FROM export_voyages WHERE id=p_voyage FOR UPDATE;
 FOR item IN SELECT e.*,b.carrier_id,b.booking_no FROM export_booking_containers e
   JOIN export_bookings b ON b.id=e.export_booking_id
   WHERE b.voyage_id=p_voyage AND b.status NOT IN ('Cancelled','Rejected') AND e.status<>'Loaded'
     AND NOT EXISTS(SELECT 1 FROM terminal_departure_outcomes o WHERE o.export_container_id=e.id)
   ORDER BY e.id FOR UPDATE OF e
 LOOP
   PERFORM id FROM containers WHERE id=item.container_id FOR UPDATE;
   SELECT COALESCE(array_agg(DISTINCT x.gate_booking_id),'{}') INTO links FROM (
     SELECT gate_booking_id FROM export_transport_links WHERE export_container_id=item.id
     UNION SELECT gate_booking_id FROM export_gate_links WHERE export_container_id=item.id
   ) x;
   PERFORM id FROM bookings WHERE id=ANY(links) ORDER BY id FOR UPDATE;
   SELECT COALESCE(array_agg(DISTINCT bc.container_visit_id) FILTER(WHERE bc.container_visit_id IS NOT NULL),'{}') INTO visits
     FROM booking_containers bc WHERE bc.booking_id=ANY(links) AND bc.container_id=item.container_id;
   PERFORM id FROM container_visits WHERE id=ANY(visits) ORDER BY id FOR UPDATE;
   at_port:=item.gate_in_at IS NOT NULL OR EXISTS(SELECT 1 FROM gate_transactions g
     WHERE g.booking_id=ANY(links) AND g.gate_type='gate_in' AND g.status='completed')
     OR EXISTS(SELECT 1 FROM container_visits v WHERE v.id=ANY(visits) AND v.started_at IS NOT NULL
       AND v.visit_status IN ('active','completed'));
   SELECT concat_ws('.',bl.code,lpad(s.bay::text,2,'0'),lpad(s.row_no::text,2,'0'),s.tier) INTO location
     FROM container_positions cp JOIN yard_slots s ON s.id=cp.slot_id JOIN yard_blocks bl ON bl.id=s.block_id
     WHERE cp.container_id=item.container_id AND cp.is_current AND cp.removed_at IS NULL
       AND EXISTS(SELECT 1 FROM container_visits v WHERE v.id=ANY(visits) AND v.visit_status='active' AND cp.placed_at>=v.started_at)
     ORDER BY cp.placed_at DESC LIMIT 1;
   at_port:=at_port OR location IS NOT NULL;
   resolution:=CASE WHEN at_port THEN 'RETAINED_AT_PORT' ELSE 'CANCELLED_NO_ARRIVAL' END;
   why:=CASE WHEN at_port THEN 'Tàu đã rời cảng nhưng container chưa được xếp tàu; hàng còn tại cảng, chưa có chuyến thay thế.'
     ELSE 'Tàu đã rời cảng khi container chưa vào cảng; hủy tiếp nhận của chuyến này, không cho vào muộn.' END;
   INSERT INTO terminal_departure_outcomes(export_container_id,export_booking_id,voyage_id,carrier_id,container_id,container_no,
     outcome,reason,visit_ids,gate_booking_ids,yard_location,actor_id)
   VALUES(item.id,item.export_booking_id,p_voyage,item.carrier_id,item.container_id,item.container_no,
     resolution,why,visits,links,location,p_actor) RETURNING id INTO result_id;
   affected_bookings:=array_append(affected_bookings,item.export_booking_id);
   UPDATE export_booking_containers SET status=CASE WHEN at_port THEN 'Rolled' ELSE 'Excluded' END,
     active=false,exclusion_reason=why,departure_outcome=resolution,departure_recorded_at=now() WHERE id=item.id;
   UPDATE export_source_reservations SET active=false WHERE export_booking_id=item.export_booking_id AND container_id=item.container_id;
   -- Keep physical inventory, the current visit and storage aging unchanged for
   -- cargo already received, including a truck still finishing its yard exchange.
   IF NOT at_port THEN
     UPDATE bookings SET status='canceled',trip_status='Cancelled',canceled_at=COALESCE(canceled_at,now()),updated_at=now()
       WHERE id=ANY(links) AND status::text NOT IN ('completed','canceled','rejected','expired');
     UPDATE transport_trips SET status='Cancelled',updated_at=now()
       WHERE booking_id=ANY(links) AND status NOT IN ('Completed','Cancelled','Gate Out Completed','Vehicle Returned');
     UPDATE gate_entry_orders SET status='revoked'
       WHERE booking_id=ANY(links) AND status IN ('active','pending_ack');
     UPDATE booking_dispatch_state SET status='withdrawn',action='withdrawn',message=why,version=version+1,updated_at=now()
       WHERE booking_id=ANY(links) AND status<>'withdrawn';
     UPDATE container_visits SET visit_status='canceled',updated_at=now() WHERE id=ANY(visits) AND visit_status='planned';
     UPDATE yard_tasks SET "Status"='Cancelled',"UpdatedAt"=now()
       WHERE (booking_id=ANY(links) OR container_visit_id=ANY(visits))
       AND NOT "IsDeleted" AND lower("Status") NOT IN ('completed','cancelled','canceled');
     canceled:=canceled+1;
   ELSE retained:=retained+1;
   END IF;
   FOR reg IN SELECT DISTINCT r.* FROM eport_service_registrations r
     JOIN export_transport_links a ON a.registration_id=r.id WHERE a.export_container_id=item.id
   LOOP
     INSERT INTO terminal_departure_fee_obligations(draft_id,registration_id,carrier_id,assessed_total,pricing_snapshot)
       SELECT reg.draft_id,reg.id,reg.carrier_id,COALESCE(bill.total,reg.total),
         jsonb_build_object('registrationTotal',reg.total,'billTotal',bill.total,'billId',bill.id,'fees',bill.fees,
           'registrationSnapshot',reg.snapshot,'policy','FULL_REGISTERED')
       FROM (SELECT 1) one LEFT JOIN LATERAL(SELECT * FROM eport_service_bills WHERE draft_id=reg.draft_id ORDER BY created_at DESC LIMIT 1) bill ON true
       ON CONFLICT(draft_id) DO NOTHING;
   END LOOP;
   INSERT INTO export_history(id,export_booking_id,voyage_id,event,actor_id,description)
     VALUES(gen_random_uuid(),item.export_booking_id,p_voyage,resolution,p_actor,item.container_no||': '||why||' Giữ nguyên toàn bộ phí đăng ký.');
   INSERT INTO cargo_notifications(recipient_user_id,recipient_company_id,recipient_role,event_type,direction,priority,
     title,message,data,action_type,action_label,action_url,document_type,document_id,dedup_key)
   SELECT cu.user_id,item.carrier_id,u.role,'ContainerDepartureUnloaded','export','urgent',
     item.container_no||CASE WHEN at_port THEN ' chưa được xếp tàu — còn tại cảng' ELSE ' đã hủy tiếp nhận — chưa vào cảng' END,
     why||' Toàn bộ phí dịch vụ đã đăng ký vẫn phải thanh toán; không tự động hoàn phí.',
     jsonb_build_object('outcomeId',result_id,'exportBookingId',item.export_booking_id,'containerNumber',item.container_no,'outcome',resolution,'feePolicy','FULL_REGISTERED'),
     'view_details','Xem chi tiết','/departure-outcomes/'||result_id,'DEPARTURE_OUTCOME',result_id::text,
     'departure-outcome:'||result_id||':'||cu.user_id
   FROM carrier_users cu JOIN users u ON u.id=cu.user_id AND u.is_active WHERE cu.carrier_id=item.carrier_id ON CONFLICT DO NOTHING;
 END LOOP;
 UPDATE export_bookings b SET status=CASE
   WHEN EXISTS(SELECT 1 FROM export_booking_containers e WHERE e.export_booking_id=b.id AND e.status='Loaded') THEN 'Loaded'
   WHEN NOT EXISTS(SELECT 1 FROM export_booking_containers e WHERE e.export_booking_id=b.id AND e.departure_outcome IS DISTINCT FROM 'CANCELLED_NO_ARRIVAL') THEN 'Cancelled'
   ELSE status END,version=version+1,updated_at=now() WHERE id=ANY(affected_bookings);
 -- Only cancel a whole service order if every container in its source export
 -- booking was canceled. Mixed orders retain per-container outcomes and fees.
 UPDATE eport_service_order_states st SET status='CANCELLED',version=version+1,updated_at=now()
 FROM terminal_departure_fee_obligations f JOIN eport_service_registrations r ON r.id=f.registration_id
 WHERE st.draft_id=f.draft_id AND EXISTS(SELECT 1 FROM export_transport_links a
   JOIN export_booking_containers e ON e.id=a.export_container_id JOIN export_bookings b ON b.id=e.export_booking_id
   WHERE a.registration_id=r.id AND b.voyage_id=p_voyage AND b.status='Cancelled')
 AND NOT EXISTS(SELECT 1 FROM export_transport_links a JOIN export_booking_containers e ON e.id=a.export_container_id
   WHERE a.registration_id=r.id AND e.departure_outcome IS DISTINCT FROM 'CANCELLED_NO_ARRIVAL');
 RETURN jsonb_build_object('cancelled',canceled,'retained',retained);
END $$;

CREATE OR REPLACE FUNCTION apply_departure_outcomes(node jsonb,p_voyage uuid) RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
DECLARE result jsonb; k text; value jsonb; number text; outcome terminal_departure_outcomes;
BEGIN
 IF jsonb_typeof(node)='array' THEN
   SELECT COALESCE(jsonb_agg(apply_departure_outcomes(x,p_voyage) ORDER BY ord),'[]'::jsonb) INTO result
     FROM jsonb_array_elements(node) WITH ORDINALITY a(x,ord); RETURN result;
 END IF;
 IF jsonb_typeof(node)<>'object' THEN RETURN node; END IF;
 result:='{}';
 FOR k,value IN SELECT * FROM jsonb_each(node) LOOP
   IF k IN ('history','documents','eportDocuments','portBill','plannedYardSlot','plannedAutoYardSlot') THEN result:=result||jsonb_build_object(k,value);
   ELSE result:=result||jsonb_build_object(k,apply_departure_outcomes(value,p_voyage)); END IF;
 END LOOP;
 number:=upper(trim(COALESCE(node->>'containerNumber',node->>'containerNo',node->>'containerId','')));
 SELECT * INTO outcome FROM terminal_departure_outcomes o WHERE o.voyage_id=p_voyage
   AND (upper(o.container_no)=number OR o.container_id::text=lower(number)) LIMIT 1;
 IF FOUND THEN
   result:=result||jsonb_build_object('departureOutcome',outcome.outcome,'departureOutcomeId',outcome.id,
     'departureReason',outcome.reason,'feePolicy','FULL_REGISTERED','departureRecordedAt',outcome.recorded_at);
   IF outcome.outcome='CANCELLED_NO_ARRIVAL' THEN
     result:=result||jsonb_build_object('status','Cancelled','syncDisabled',true,'cancelledAt',outcome.recorded_at);
   END IF;
 END IF;
 RETURN result;
END $$;

INSERT INTO nexusport_schema_versions(version,description) VALUES('20261222_109','Limit departure reconciliation to the current plan and preserve preexisting canceled/rejected settlements') ON CONFLICT DO NOTHING;
COMMIT;

BEGIN;
UPDATE carrier_billing_mail SET enabled=false;
CREATE OR REPLACE FUNCTION notify_vehicle_dwell_payment(target uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO cargo_notifications(recipient_user_id,recipient_company_id,recipient_role,event_type,direction,priority,title,message,data,action_type,action_label,action_url,document_type,document_id,dedup_key)
 SELECT u.id,b.carrier_id,u.role,'VehicleDwellPaymentDue','general','urgent',
  'Phí quá giờ cần thanh toán · '||COALESCE(d.vehicle_plate,b.vehicle_plate,b.booking_code),
  'Booking '||b.booking_code||': '||COALESCE(d.adjusted_fee_vnd,d.calculated_fee_vnd)::text||' đ. Cảng đã xác nhận khoản phí; vui lòng kiểm tra phiếu và thanh toán.',
  jsonb_build_object('gateInId',d.gate_in_id,'bookingCode',b.booking_code,'amount',COALESCE(d.adjusted_fee_vnd,d.calculated_fee_vnd)),
  'pay_fee','Xem phiếu & thanh toán','/carrier-billing?tab=extra&chargeId='||d.gate_in_id,
  'vehicle_dwell',d.gate_in_id::text,'dwell-payment:'||d.gate_in_id||':'||u.id
 FROM vehicle_dwell_visits d JOIN bookings b ON b.id=d.booking_id
 JOIN carrier_users cu ON cu.carrier_id=b.carrier_id JOIN users u ON u.id=cu.user_id
 LEFT JOIN carrier_dwell_payments p ON p.gate_in_id=d.gate_in_id
 WHERE d.gate_in_id=target AND d.revision>0 AND d.exited_at IS NOT NULL
 AND COALESCE(d.adjusted_fee_vnd,d.calculated_fee_vnd)>0 AND p.status IS DISTINCT FROM 'PAID'
 AND u.is_active AND u.role IN ('Transport Company','Carrier Staff')
 ON CONFLICT DO NOTHING;
END; $$;
CREATE OR REPLACE FUNCTION notify_vehicle_dwell_review() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN PERFORM notify_vehicle_dwell_payment(NEW.gate_in_id); RETURN NEW; END; $$;
DROP TRIGGER IF EXISTS trg_notify_vehicle_dwell_review ON vehicle_dwell_reviews;
CREATE TRIGGER trg_notify_vehicle_dwell_review AFTER INSERT ON vehicle_dwell_reviews FOR EACH ROW EXECUTE FUNCTION notify_vehicle_dwell_review();
CREATE OR REPLACE FUNCTION resolve_vehicle_dwell_notification() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.status='PAID' THEN
  UPDATE cargo_notifications SET is_read=true,read_at=COALESCE(read_at,now()),priority='normal',
   title='Đã thanh toán phí quá giờ',action_label='Xem phiếu thanh toán',updated_at=now()
  WHERE document_type='vehicle_dwell' AND document_id=NEW.gate_in_id::text;
 END IF;
 RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS trg_resolve_vehicle_dwell_notification ON carrier_dwell_payments;
CREATE TRIGGER trg_resolve_vehicle_dwell_notification AFTER INSERT OR UPDATE OF status ON carrier_dwell_payments FOR EACH ROW EXECUTE FUNCTION resolve_vehicle_dwell_notification();
SELECT notify_vehicle_dwell_payment(gate_in_id) FROM vehicle_dwell_visits WHERE revision>0 AND calculated_fee_vnd>0;
INSERT INTO nexusport_schema_versions(version,description) VALUES('20261206_083','Disable billing emails; notify company users of confirmed per-visit dwell fees') ON CONFLICT DO NOTHING;
COMMIT;

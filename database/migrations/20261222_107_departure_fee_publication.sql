BEGIN;
-- A registration may still be waiting for Dispatcher pricing when the vessel
-- departs. Capture the first published bill as the full obligation as well.
CREATE OR REPLACE FUNCTION capture_departure_published_fee() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE terminal_departure_fee_obligations SET assessed_total=NEW.total,
   pricing_snapshot=pricing_snapshot||jsonb_build_object('publishedBillId',NEW.id,'publishedBillTotal',NEW.total,'publishedAt',now())
 WHERE draft_id=NEW.draft_id AND assessed_total IS NULL;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_capture_departure_bill ON eport_service_bills;
CREATE TRIGGER trg_capture_departure_bill AFTER INSERT ON eport_service_bills FOR EACH ROW EXECUTE FUNCTION capture_departure_published_fee();
CREATE OR REPLACE FUNCTION reject_departure_fee_rejection() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.status='REJECTED' AND departure_full_fee_due(NEW.draft_id) THEN
   RAISE EXCEPTION 'Container lỡ chuyến giữ nguyên phí đăng ký; không được xóa nghĩa vụ thanh toán bằng từ chối hồ sơ.' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_departure_fee_rejection ON eport_service_order_states;
CREATE TRIGGER trg_departure_fee_rejection BEFORE UPDATE OF status ON eport_service_order_states FOR EACH ROW EXECUTE FUNCTION reject_departure_fee_rejection();
INSERT INTO nexusport_schema_versions(version,description) VALUES('20261222_107','Capture subsequently published full departure fees and prevent rejection from erasing retained obligations') ON CONFLICT DO NOTHING;
COMMIT;

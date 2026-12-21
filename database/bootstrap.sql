--
-- PostgreSQL database dump
--

\restrict pnSZqGgM82Jj70I26FrZkIEtSJ4fzYZKjJ49SdAY4cZY1mOIsTucB5EFj14K00Z

-- Dumped from database version 18.7 (Debian 18.7-1.pgdg13+5)
-- Dumped by pg_dump version 18.4

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

-- *not* creating schema, since initdb creates it


--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS '';


--
-- Name: pgcrypto; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;


--
-- Name: EXTENSION pgcrypto; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION pgcrypto IS 'cryptographic functions';


--
-- Name: actual_power_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.actual_power_status AS ENUM (
    'UNKNOWN',
    'POWERED_ON',
    'POWER_LOST',
    'POWERED_OFF'
);


--
-- Name: alert_severity; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.alert_severity AS ENUM (
    'INFO',
    'WARNING',
    'CRITICAL'
);


--
-- Name: alert_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.alert_status AS ENUM (
    'open',
    'acknowledged',
    'resolved'
);


--
-- Name: berth_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.berth_status AS ENUM (
    'available',
    'occupied',
    'maintenance'
);


--
-- Name: booking_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.booking_status AS ENUM (
    'pending',
    'approved',
    'rejected',
    'canceled',
    'checked_in',
    'completed',
    'expired',
    'ready'
);


--
-- Name: booking_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.booking_type AS ENUM (
    'pickup',
    'dropoff'
);


--
-- Name: cargo_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.cargo_type AS ENUM (
    'general',
    'reefer',
    'dangerous',
    'perishable',
    'oversized',
    'overweight'
);


--
-- Name: company_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.company_status AS ENUM (
    'active',
    'suspended',
    'inactive'
);


--
-- Name: container_category; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.container_category AS ENUM (
    'dry',
    'reefer',
    'tank',
    'open_top',
    'flat_rack'
);


--
-- Name: container_size; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.container_size AS ENUM (
    'ft20',
    'ft40',
    'ft45'
);


--
-- Name: container_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.container_status AS ENUM (
    'expected',
    'discharged',
    'in_yard',
    'reserved',
    'moving',
    'gate_in',
    'gate_out',
    'loaded',
    'damaged',
    'canceled'
);


--
-- Name: driver_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.driver_status AS ENUM (
    'active',
    'inactive',
    'banned',
    'waiting_confirmation',
    'receiving_vehicle',
    'vehicle_received',
    'booking_confirmed',
    'transporting',
    'transport_completed'
);


--
-- Name: enum_bills_of_lading_bl_release_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.enum_bills_of_lading_bl_release_type AS ENUM (
    'default',
    'pending',
    'active',
    'completed',
    'cancelled'
);


--
-- Name: enum_export_bookings_allocation_mode; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.enum_export_bookings_allocation_mode AS ENUM (
    'AUTO',
    'MANUAL',
    'BY_NUMBER',
    'SPECIFIC',
    'POOL',
    'YARD_PICK'
);


--
-- Name: enum_export_bookings_equipment_size_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.enum_export_bookings_equipment_size_type AS ENUM (
    '20DC',
    '40DC',
    '40HC',
    '45HC',
    '20RF',
    '40RF',
    '20OT',
    '40OT',
    '20FR',
    '40FR',
    '20TK'
);


--
-- Name: enum_export_bookings_required_grade; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.enum_export_bookings_required_grade AS ENUM (
    'A',
    'B',
    'C',
    'FOOD_GRADE',
    'CARGO_WORTHY',
    'IICL',
    'STANDARD'
);


--
-- Name: enum_yard_gate_out_requests_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.enum_yard_gate_out_requests_status AS ENUM (
    'pending',
    'approved',
    'in_progress',
    'completed',
    'rejected',
    'cancelled'
);


--
-- Name: equipment_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.equipment_status AS ENUM (
    'available',
    'working',
    'maintenance',
    'inactive'
);


--
-- Name: equipment_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.equipment_type AS ENUM (
    'crane',
    'rtg',
    'reach_stacker',
    'truck',
    'forklift'
);


--
-- Name: gate_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.gate_status AS ENUM (
    'pending',
    'allowed',
    'blocked',
    'completed'
);


--
-- Name: gate_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.gate_type AS ENUM (
    'gate_in',
    'gate_out'
);


--
-- Name: gate_verification_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.gate_verification_status AS ENUM (
    'pass',
    'fail',
    'manual_review'
);


--
-- Name: incident_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.incident_status AS ENUM (
    'open',
    'processing',
    'resolved',
    'canceled'
);


--
-- Name: invoice_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.invoice_status AS ENUM (
    'draft',
    'issued',
    'partially_paid',
    'paid',
    'overdue',
    'canceled'
);


--
-- Name: movement_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.movement_type AS ENUM (
    'discharge_to_yard',
    'yard_to_yard',
    'yard_to_gate',
    'gate_to_yard',
    'yard_to_vessel',
    'reshuffle'
);


--
-- Name: notification_channel; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.notification_channel AS ENUM (
    'app',
    'email',
    'sms'
);


--
-- Name: payment_method; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.payment_method AS ENUM (
    'vietqr',
    'bank_transfer',
    'e_wallet',
    'card',
    'cash'
);


--
-- Name: payment_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.payment_status AS ENUM (
    'pending',
    'success',
    'failed',
    'refunded'
);


--
-- Name: power_session_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.power_session_status AS ENUM (
    'AWAITING_POWER',
    'ACTIVE',
    'SUSPENDED',
    'COMPLETED',
    'TRANSFERRED',
    'CANCELLED'
);


--
-- Name: priority_level; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.priority_level AS ENUM (
    'low',
    'normal',
    'high',
    'urgent'
);


--
-- Name: reefer_alert_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.reefer_alert_status AS ENUM (
    'TRIGGERED',
    'ACKNOWLEDGED',
    'IN_PROGRESS',
    'RESOLVED',
    'DISMISSED'
);


--
-- Name: reefer_request_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.reefer_request_status AS ENUM (
    'PENDING_ASSIGNMENT',
    'ASSIGNED',
    'IN_PROGRESS',
    'COMPLETED',
    'CANCELLED',
    'REJECTED'
);


--
-- Name: severity_level; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.severity_level AS ENUM (
    'low',
    'medium',
    'high',
    'critical'
);


--
-- Name: socket_technical_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.socket_technical_status AS ENUM (
    'HEALTHY',
    'FAULTY',
    'UNDER_MAINTENANCE',
    'DECOMMISSIONED'
);


--
-- Name: socket_usage_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.socket_usage_status AS ENUM (
    'AVAILABLE',
    'RESERVED',
    'OCCUPIED'
);


--
-- Name: staff_department; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.staff_department AS ENUM (
    'admin',
    'gate',
    'yard',
    'berth',
    'operation',
    'system'
);


--
-- Name: temp_data_source; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.temp_data_source AS ENUM (
    'MANUAL_INSPECTION',
    'IOT_TELEMATICS',
    'PLC_GATEWAY'
);


--
-- Name: truck_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.truck_status AS ENUM (
    'active',
    'inactive',
    'maintenance'
);


--
-- Name: user_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.user_status AS ENUM (
    'active',
    'disabled',
    'deleted'
);


--
-- Name: vessel_call_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.vessel_call_status AS ENUM (
    'scheduled',
    'berthed',
    'unloading',
    'loading',
    'completed',
    'departed',
    'canceled'
);


--
-- Name: yard_slot_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.yard_slot_status AS ENUM (
    'empty',
    'reserved',
    'occupied',
    'maintenance'
);


--
-- Name: booking_dispatch_changed(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.booking_dispatch_changed() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE recipient uuid; heading text; code text;
BEGIN
  INSERT INTO booking_dispatch_outbox(booking_id,driver_id,version,kind)
  VALUES(NEW.booking_id,NEW.driver_id,NEW.version,NEW.action) ON CONFLICT DO NOTHING;
  SELECT user_id INTO recipient FROM drivers WHERE id=NEW.driver_id;
  SELECT booking_code INTO code FROM bookings WHERE id=NEW.booking_id;
  heading := CASE NEW.action
    WHEN 'called' THEN 'Điều độ đã gọi bạn'
    WHEN 'delayed' THEN 'Điều độ thông báo chờ thêm'
    WHEN 'released' THEN 'Điều độ đã thu hồi lệnh gọi'
    WHEN 'call_expired' THEN 'Lệnh gọi đã hết thời gian phản hồi'
    WHEN 'withdrawn' THEN 'Điều phối booking đã thay đổi'
    ELSE NULL END;
  IF recipient IS NOT NULL AND heading IS NOT NULL THEN
    INSERT INTO driver_booking_notifications(user_id,booking_id,event_key,title,message)
    VALUES(recipient,NEW.booking_id,'dispatch:'||NEW.version,heading,
      'Booking '||code||'. '||COALESCE(NEW.message,heading))
    ON CONFLICT DO NOTHING;
  END IF;
  PERFORM pg_notify('booking_dispatch_changed',NEW.booking_id::text);
  RETURN NEW;
END $$;


--
-- Name: create_yard_task_on_gate_in(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_yard_task_on_gate_in() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE r record; dest record; task_id uuid;
BEGIN
  IF NEW.booking_id IS NULL OR NEW.gate_type IS DISTINCT FROM 'gate_in' OR NEW.status IS DISTINCT FROM 'completed' THEN RETURN NEW; END IF;
  FOR r IN
    SELECT bc.container_id, bc.container_visit_id, c.container_no, b.truck_id, b.driver_id, d.full_name AS driver_name,
           COALESCE(t.plate_number, b.vehicle_plate) AS plate
    FROM booking_containers bc
    JOIN containers c ON c.id = bc.container_id
    JOIN bookings b ON b.id = bc.booking_id
    LEFT JOIN drivers d ON d.id = b.driver_id
    LEFT JOIN trucks t ON t.id = b.truck_id
    WHERE bc.booking_id = NEW.booking_id AND yard_booking_direction(NEW.booking_id, bc.container_id) = 'dropoff'
  LOOP
    IF EXISTS (SELECT 1 FROM yard_tasks y WHERE y.booking_id = NEW.booking_id AND y."ContainerId" = r.container_id
               AND y."IsDeleted" = false AND lower(y."Status") NOT IN ('cancelled', 'canceled')) THEN CONTINUE; END IF;
    SELECT * INTO dest FROM yard_reservation_slot(r.container_no);
    IF dest.slot_id IS NULL THEN CONTINUE; END IF; -- chưa có vị trí đặt: chờ điều độ đặt rồi nhân viên bãi tạo tay
    task_id := gen_random_uuid();
    INSERT INTO yard_tasks("Id","TaskCode","OperationType","ContainerId","ContainerNo","VehicleId","VehiclePlate","DriverId","DriverName",
        "FromLocation","ToLocation","BlockCode","Priority","Status","DueTime","CreatedAt","CreatedBy","IsDeleted","booking_id","container_visit_id","Notes")
    VALUES(task_id, 'TSK-IN-' || upper(substr(md5(task_id::text), 1, 6)), 'Unload', r.container_id, r.container_no, r.truck_id, r.plate, r.driver_id, r.driver_name,
        'GATE-IN', dest.block_code || '-' || dest.bay || '-' || dest.row_no || '-' || dest.tier, dest.block_code, 'High', 'Assigned',
        now() + interval '30 minutes', now(), 'system:gate-in', false, NEW.booking_id, r.container_visit_id,
        'Tự tạo khi xe hạ bãi qua cổng vào. Điều phối cẩu hạ container vào ô đã đặt rồi xác nhận nhận container kèm ảnh.');
    INSERT INTO yard_slot_reservations(id, slot_id, container_id, reserved_by, reserved_from, reason)
    SELECT gen_random_uuid(), dest.slot_id, r.container_id, NULL, now(), 'NXP-059 operation:' || task_id::text
    WHERE NOT EXISTS (SELECT 1 FROM yard_slot_reservations x WHERE x.container_id = r.container_id AND x.slot_id = dest.slot_id AND x.reserved_to IS NULL);
  END LOOP;
  RETURN NEW;
END $$;


--
-- Name: driver_booking_changed(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.driver_booking_changed() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE recipient uuid;
BEGIN
  SELECT user_id INTO recipient FROM drivers WHERE id=NEW.driver_id;
  IF recipient IS NULL THEN RETURN NEW; END IF;

  IF TG_OP='INSERT' OR NEW.driver_id IS DISTINCT FROM OLD.driver_id THEN
    INSERT INTO driver_booking_notifications(user_id,booking_id,event_key,title,message)
    VALUES(recipient,NEW.id,'assigned','Bạn được giao booking mới',
      'Booking ' || NEW.booking_code || ' đã được công ty vận tải phân công cho bạn.')
    ON CONFLICT DO NOTHING;
  END IF;
  IF NEW.approved_at IS NOT NULL AND NEW.status::text IN ('approved','ready') THEN
    INSERT INTO driver_booking_notifications(user_id,booking_id,event_key,title,message)
    VALUES(recipient,NEW.id,'approved','Booking đã được duyệt',
      'Booking ' || NEW.booking_code || ' đã được duyệt. Xem lịch hẹn và thông tin xe, hàng hóa trước khi khởi hành.')
    ON CONFLICT DO NOTHING;
  END IF;
  IF NEW.status::text IN ('rejected','canceled','expired') THEN
    INSERT INTO driver_booking_notifications(user_id,booking_id,event_key,title,message)
    VALUES(recipient,NEW.id,NEW.status::text,'Booking đã thay đổi trạng thái',
      'Booking ' || NEW.booking_code || ': ' || NEW.status::text || '. Vui lòng kiểm tra lại lịch.')
    ON CONFLICT DO NOTHING;
  END IF;
  IF TG_OP='UPDATE' AND (NEW.appointment_start IS DISTINCT FROM OLD.appointment_start OR NEW.appointment_end IS DISTINCT FROM OLD.appointment_end) THEN
    INSERT INTO driver_booking_notifications(user_id,booking_id,event_key,title,message)
    VALUES(recipient,NEW.id,'schedule:' || NEW.appointment_start::text || ':' || NEW.appointment_end::text,
      'Lịch hẹn booking đã thay đổi','Booking ' || NEW.booking_code || ' có khung giờ mới. Vui lòng xem lại lịch hẹn.')
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$;


--
-- Name: enforce_eport_service_registration_email(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enforce_eport_service_registration_email() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF COALESCE(NEW.snapshot->'content'->>'workflowVersion','0') <> '2' OR NOT EXISTS(
  SELECT 1 FROM eport_service_email_verifications e
  WHERE (e.draft_id = NEW.draft_id OR e.actor_id = NEW.confirmed_by)
   AND e.carrier_id = NEW.carrier_id
   AND e.invalidated_at IS NULL
   AND e.verified_at > now() - interval '120 minutes'
 ) THEN
  RAISE EXCEPTION 'Service registration requires current source-bound email verification'
   USING ERRCODE='23514',CONSTRAINT='eport_service_registration_email_guard';
 END IF;
 RETURN NEW;
END $$;


--
-- Name: guard_account_role(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_account_role() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF NEW.role='Berth Staff' AND (TG_OP='INSERT' OR NEW.role IS DISTINCT FROM OLD.role OR NEW.is_active) THEN
  RAISE EXCEPTION 'This role has been retired';
 END IF;
 IF TG_OP='UPDATE' AND NEW.role='Driver' AND NEW.email IS DISTINCT FROM OLD.email THEN
  NEW.email_verified_at=NULL; NEW.invitation_pending=true; NEW.is_active=false; NEW.session_id=NULL;
 END IF;
 IF NEW.invitation_pending AND NEW.is_active THEN RAISE EXCEPTION 'Accept account invitation first'; END IF;
 IF NEW.role='Driver' AND NEW.is_active AND NEW.email_verified_at IS NULL THEN
  RAISE EXCEPTION 'Driver email must be verified before account activation';
 END IF;
 RETURN NEW;
END $$;


--
-- Name: guard_eport_bill_immutable(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_eport_bill_immutable() RETURNS trigger
    LANGUAGE plpgsql
    AS $$ BEGIN
 RAISE EXCEPTION 'Published service bills are immutable' USING ERRCODE='23514';
END $$;


--
-- Name: guard_eport_dispatcher_submission(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_eport_dispatcher_submission() RETURNS trigger
    LANGUAGE plpgsql
    AS $$ BEGIN
 IF NEW.snapshot->>'pricingMode' IS DISTINCT FROM 'DISPATCHER' OR NEW.total IS NOT NULL OR NEW.status<>'PENDING_APPROVAL'
   OR NEW.payment_status<>'UNPAID' OR jsonb_array_length(COALESCE(NEW.snapshot->'fees','[]'::jsonb))<>0
 THEN RAISE EXCEPTION 'New service submissions must await Dispatcher pricing.' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;


--
-- Name: guard_eport_service_order_event_immutable(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_eport_service_order_event_immutable() RETURNS trigger
    LANGUAGE plpgsql
    AS $$ BEGIN
 RAISE EXCEPTION 'Service order history is append-only.' USING ERRCODE='23514';
END $$;


--
-- Name: guard_eport_service_payment_identity(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_eport_service_payment_identity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Service payment history cannot be deleted.' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' THEN
  IF ROW(NEW.id,NEW.draft_id,NEW.request_id,NEW.number,NEW.method,NEW.order_code,NEW.amount,NEW.currency,NEW.created_by,NEW.created_at)
   IS DISTINCT FROM ROW(OLD.id,OLD.draft_id,OLD.request_id,OLD.number,OLD.method,OLD.order_code,OLD.amount,OLD.currency,OLD.created_by,OLD.created_at)
   THEN RAISE EXCEPTION 'Service payment identity and confirmed amount are immutable.' USING ERRCODE='23514'; END IF;
  IF NEW.transfer_amount IS DISTINCT FROM OLD.transfer_amount AND NOT (OLD.transfer_amount IS NULL AND OLD.status='PENDING' AND NEW.transfer_amount>0)
   THEN RAISE EXCEPTION 'PayOS transfer amount is immutable.' USING ERRCODE='23514'; END IF;
  IF OLD.status IN ('SUCCEEDED','FAILED','CANCELLED') AND NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'Settled service payment history is immutable.' USING ERRCODE='23514'; END IF;
  IF OLD.payment_link_id IS NOT NULL AND NEW.payment_link_id IS DISTINCT FROM OLD.payment_link_id THEN RAISE EXCEPTION 'PayOS payment link identity is immutable.' USING ERRCODE='23514'; END IF;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM eport_service_registrations r JOIN eport_service_order_states o ON o.draft_id=r.draft_id
  LEFT JOIN eport_service_bills b ON b.draft_id=r.draft_id
  WHERE r.draft_id=NEW.draft_id AND r.currency=NEW.currency
   AND CASE WHEN r.snapshot->>'pricingMode'='DISPATCHER' THEN b.total=NEW.amount AND o.approval_status='APPROVED' ELSE r.total=NEW.amount END)
 THEN RAISE EXCEPTION 'Payment must match an authorized published service bill.' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;


--
-- Name: guard_eport_service_registration_immutable(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_eport_service_registration_immutable() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 RAISE EXCEPTION 'Confirmed service registration snapshots are immutable.' USING ERRCODE='23514';
END $$;


--
-- Name: guard_export_gate_passage(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_export_gate_passage() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE l export_gate_links; b export_bookings; c export_booking_containers; v export_voyages; occurred timestamptz; event_uuid uuid;
BEGIN
 IF NEW.gate_type<>'gate_in' OR NEW.status<>'completed' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND OLD.status='completed' AND OLD.gate_type='gate_in' THEN RETURN NEW; END IF;
 SELECT * INTO l FROM export_gate_links WHERE gate_booking_id=NEW.booking_id;
 IF NOT FOUND THEN RETURN NEW; END IF;
 SELECT * INTO b FROM export_bookings WHERE id=l.export_booking_id FOR UPDATE;
 SELECT * INTO c FROM export_booking_containers WHERE id=l.export_container_id FOR UPDATE;
 SELECT * INTO v FROM export_voyages WHERE id=b.voyage_id FOR UPDATE;
 occurred:=COALESCE(NEW.completed_at,now());
 IF b.status NOT IN ('ContainersDeclared','GateIn') OR b.port_status<>'Accepted' OR c.status<>'Expected' OR NOT c.active
 OR v.status<>'Scheduled' OR occurred<v.receive_from OR occurred>v.cy_cutoff
 OR c.vgm_kg<=0 OR NOT c.customs_cleared THEN
  RAISE EXCEPTION 'Export Gate In requires accepted container, valid VGM, customs release and open CY receiving window.' USING ERRCODE='23514';
 END IF;
 IF COALESCE(NEW.container_number,'')<>c.container_no THEN
  RAISE EXCEPTION 'Actual Gate In container does not match export declaration.' USING ERRCODE='23514';
 END IF;
 IF upper(trim(COALESCE(NEW.actual_seal_number,'')))<>upper(trim(c.seal_number)) THEN
  RAISE EXCEPTION 'Observed export seal must match the accepted shipping declaration.' USING ERRCODE='23514';
 END IF;
 UPDATE export_booking_containers SET status='GateIn',gate_in_at=occurred WHERE id=c.id;
 UPDATE export_bookings SET status='GateIn',version=version+1,updated_at=now() WHERE id=b.id RETURNING * INTO b;
 event_uuid:=gen_random_uuid();
 INSERT INTO export_outbox(id,export_booking_id,voyage_id,version,event,payload,delivered_at)
 VALUES(event_uuid,b.id,b.voyage_id,b.version,'GateIn',jsonb_build_object('gateTransactionId',NEW.id,'exportContainerId',c.id,'occurredAt',occurred),now());
 INSERT INTO export_inbox(event_id,export_booking_id,voyage_id,version,event,payload_hash)
 VALUES(event_uuid,b.id,b.voyage_id,b.version,'GateIn',md5(NEW.id::text));
 INSERT INTO export_history(id,export_booking_id,voyage_id,event,description)
 VALUES(gen_random_uuid(),b.id,b.voyage_id,'GateIn','Physical gate passage recorded by existing port workflow.');
 RETURN NEW;
END $$;


--
-- Name: guard_tien_sa_slot_footprint(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.guard_tien_sa_slot_footprint() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE b yard_blocks;
BEGIN
 IF NEW.module_start IS NULL AND NEW.module_span IS NULL AND NEW.container_length_ft IS NULL THEN RETURN NEW; END IF;
 SELECT * INTO b FROM yard_blocks WHERE id=NEW.block_id;
 IF NEW.module_start IS NULL OR NEW.module_span IS NULL OR NEW.container_length_ft IS NULL
  OR NEW.module_start<1 OR NEW.module_span<1 OR b.bay_modules IS NULL
  OR NEW.module_start+NEW.module_span-1>b.bay_modules
  OR NEW.row_no<1 OR NEW.row_no>b.row_count OR NEW.tier<1 OR NEW.tier>b.tier_count
  OR NOT ((NEW.container_length_ft=20 AND NEW.module_span=1 AND NEW.bay=2*NEW.module_start-1)
    OR (NEW.container_length_ft=40 AND NEW.module_span=2 AND NEW.bay=2*NEW.module_start)
    OR (NEW.container_length_ft=45 AND NEW.module_span=4 AND NEW.bay=2*NEW.module_start+2))
 THEN RAISE EXCEPTION 'Invalid Tiên Sa slot footprint' USING ERRCODE='23514'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext(NEW.block_id::text||':'||NEW.row_no||':'||NEW.tier));
 IF EXISTS(SELECT 1 FROM yard_slots s WHERE s.id<>NEW.id AND s.block_id=NEW.block_id
  AND s.row_no=NEW.row_no AND s.tier=NEW.tier AND s.module_start IS NOT NULL
  AND s.module_start<NEW.module_start+NEW.module_span AND NEW.module_start<s.module_start+s.module_span)
 THEN RAISE EXCEPTION 'Overlapping Tiên Sa slot footprints' USING ERRCODE='23P01'; END IF;
 RETURN NEW;
END $$;


--
-- Name: invalidate_booking_dispatch(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.invalidate_booking_dispatch() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.driver_id IS DISTINCT FROM OLD.driver_id
     OR NEW.appointment_start IS DISTINCT FROM OLD.appointment_start
     OR NEW.appointment_end IS DISTINCT FROM OLD.appointment_end
     OR NEW.status::text NOT IN ('approved','ready') THEN
    UPDATE booking_dispatch_state SET status='withdrawn',action='withdrawn',
      called_at=NULL,call_expires_at=NULL,acknowledged_at=NULL,hold_until=NULL,
      message='Booking đổi lịch, đổi tài xế hoặc không còn chờ điều phối. Vui lòng kiểm tra lại.',
      version=version+1,updated_at=now(),updated_by=NULL
    WHERE booking_id=NEW.id AND status<>'withdrawn';
  END IF;
  RETURN NEW;
END $$;


--
-- Name: invalidate_booking_dispatch_vehicle(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.invalidate_booking_dispatch_vehicle() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.truck_id IS DISTINCT FROM OLD.truck_id OR NEW.vehicle_plate IS DISTINCT FROM OLD.vehicle_plate THEN
    UPDATE booking_dispatch_state SET status='withdrawn',action='withdrawn',
      called_at=NULL,call_expires_at=NULL,acknowledged_at=NULL,hold_until=NULL,
      message='Xe được phân công cho booking đã thay đổi. Kiểm tra lại xe và xác nhận đến khu chờ.',
      version=version+1,updated_at=now(),updated_by=NULL
    WHERE booking_id=NEW.id AND status<>'withdrawn';
  END IF;
  RETURN NEW;
END $$;


--
-- Name: is_valid_container_iso6346(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_valid_container_iso6346(number text) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE STRICT
    AS $_$
DECLARE total integer:=0; n integer; ch text; i integer;
BEGIN
  IF number !~ '^[A-Z]{3}[UJZ][0-9]{7}$' THEN RETURN false; END IF;
  FOR i IN 1..10 LOOP
    ch:=substring(number FROM i FOR 1);
    n:=CASE WHEN ch BETWEEN '0' AND '9' THEN ascii(ch)-48 ELSE ascii(ch)-55+(ascii(ch)-56)/10 END;
    total:=total+n*(1 << (i-1));
  END LOOP;
  RETURN (total%11)%10=substring(number FROM 11 FOR 1)::integer;
END $_$;


--
-- Name: np_fill_company_ids(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.np_fill_company_ids() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_TABLE_NAME = 'bills_of_lading' THEN
    IF NEW.shipper_tax_code IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.shipper_tax_code IS DISTINCT FROM OLD.shipper_tax_code OR NEW.shipper_company_id IS NULL) THEN
      SELECT id INTO NEW.shipper_company_id FROM carriers WHERE btrim(tax_code) = btrim(NEW.shipper_tax_code) LIMIT 1;
    END IF;
  END IF;
  IF NEW.consignee_tax_code IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.consignee_tax_code IS DISTINCT FROM OLD.consignee_tax_code OR NEW.consignee_company_id IS NULL) THEN
    SELECT id INTO NEW.consignee_company_id FROM carriers WHERE btrim(tax_code) = btrim(NEW.consignee_tax_code) LIMIT 1;
  END IF;
  RETURN NEW;
END $$;


--
-- Name: np_fill_shipping_line_id(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.np_fill_shipping_line_id() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.shipping_line_id IS NULL AND NEW.line_user_id IS NOT NULL THEN
    SELECT a.shipping_line_id INTO NEW.shipping_line_id FROM shipping_line_accounts a WHERE a.user_id = NEW.line_user_id LIMIT 1;
  END IF;
  RETURN NEW;
END $$;


--
-- Name: np_fill_vessel_id(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.np_fill_vessel_id() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.vessel_name IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.vessel_name IS DISTINCT FROM OLD.vessel_name OR NEW.vessel_id IS NULL) THEN
    NEW.vessel_id := np_resolve_vessel(NEW.vessel_name);
  END IF;
  RETURN NEW;
END $$;


--
-- Name: np_resolve_vessel(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.np_resolve_vessel(p_name text) RETURNS uuid
    LANGUAGE plpgsql
    AS $$
DECLARE v uuid;
BEGIN
  IF p_name IS NULL OR btrim(p_name) = '' THEN RETURN NULL; END IF;
  SELECT id INTO v FROM vessels WHERE upper(btrim(name)) = upper(btrim(p_name));
  IF v IS NULL THEN
    INSERT INTO vessels (id, name) VALUES (gen_random_uuid(), btrim(p_name)) ON CONFLICT DO NOTHING;
    SELECT id INTO v FROM vessels WHERE upper(btrim(name)) = upper(btrim(p_name));
  END IF;
  RETURN v;
END $$;


--
-- Name: np_sync_bl_containers(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.np_sync_bl_containers() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  DELETE FROM bl_containers WHERE bl_id = NEW.id;
  INSERT INTO bl_containers (bl_id, container_no, seal_no, container_type, tare_weight_kg, gross_weight_kg, vgm_kg, direction, active)
  SELECT DISTINCT ON (upper(e ->> 'containerNo')) NEW.id, upper(e ->> 'containerNo'), e ->> 'sealNo', e ->> 'type',
         NULLIF(e ->> 'tareWeight', '')::numeric, NULLIF(e ->> 'grossWeight', '')::numeric, NULLIF(e ->> 'vgm', '')::numeric,
         lower(coalesce(NEW.direction, 'export')), upper(coalesce(NEW.status, '')) NOT IN ('CANCELLED', 'VOID')
    FROM jsonb_array_elements(coalesce(NEW.containers, '[]'::jsonb)) e
   WHERE coalesce(e ->> 'containerNo', '') <> '';
  RETURN NULL;
END $$;


--
-- Name: np_sync_delivery_order_containers(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.np_sync_delivery_order_containers() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  DELETE FROM delivery_order_containers WHERE delivery_order_id = NEW.id;
  INSERT INTO delivery_order_containers (delivery_order_id, container_no, container_type, seal_no, tare_weight_kg, gross_weight_kg, cargo_weight_kg, temperature_c, cargo_description)
  SELECT DISTINCT ON (upper(coalesce(e ->> 'containerNo', e ->> 'containerNumber'))) NEW.id, upper(coalesce(e ->> 'containerNo', e ->> 'containerNumber')),
         e ->> 'type', coalesce(e ->> 'sealNo', e ->> 'sealNumber'), NULLIF(e ->> 'tareWeight', '')::numeric, NULLIF(e ->> 'grossWeight', '')::numeric,
         NULLIF(e ->> 'cargoWeight', '')::numeric, NULLIF(e ->> 'temperature', '')::numeric, e ->> 'cargoDescription'
    FROM jsonb_array_elements(coalesce(NEW.containers, '[]'::jsonb)) e
   WHERE coalesce(e ->> 'containerNo', e ->> 'containerNumber', '') <> '';
  RETURN NULL;
END $$;


--
-- Name: np_sync_import_shipment_containers(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.np_sync_import_shipment_containers() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  DELETE FROM import_shipment_containers WHERE shipment_id = NEW.id;
  INSERT INTO import_shipment_containers (shipment_id, container_no, iso_type, seal_no, gross_weight_kg)
  SELECT DISTINCT ON (upper(coalesce(e ->> 'containerNumber', e ->> 'containerNo'))) NEW.id, upper(coalesce(e ->> 'containerNumber', e ->> 'containerNo')),
         coalesce(e ->> 'isoType', e ->> 'type'), coalesce(e ->> 'sealNumber', e ->> 'sealNo'), NULLIF(coalesce(e ->> 'grossWeightKg', e ->> 'grossWeight'), '')::numeric
    FROM jsonb_array_elements(coalesce(NEW.containers, '[]'::jsonb)) e
   WHERE coalesce(e ->> 'containerNumber', e ->> 'containerNo', '') <> '';
  RETURN NULL;
END $$;


--
-- Name: np_sync_pre_alert_containers(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.np_sync_pre_alert_containers() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  DELETE FROM pre_alert_containers WHERE pre_alert_id = NEW.id;
  INSERT INTO pre_alert_containers (pre_alert_id, container_no, iso_type, seal_no, vgm_kg)
  SELECT DISTINCT ON (upper(coalesce(e ->> 'containerNumber', e ->> 'containerNo'))) NEW.id, upper(coalesce(e ->> 'containerNumber', e ->> 'containerNo')),
         coalesce(e ->> 'isoType', e ->> 'type'), coalesce(e ->> 'sealNumber', e ->> 'sealNo'), NULLIF(coalesce(e ->> 'vgmKg', e ->> 'vgm'), '')::numeric
    FROM jsonb_array_elements(coalesce(NEW.containers, '[]'::jsonb)) e
   WHERE coalesce(e ->> 'containerNumber', e ->> 'containerNo', '') <> '';
  RETURN NULL;
END $$;


--
-- Name: set_eir_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_eir_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;


--
-- Name: set_transport_trip_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_transport_trip_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;


--
-- Name: shipment_document_events_immutable(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.shipment_document_events_immutable() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'shipment_document_events là bảng chỉ ghi thêm, không được sửa hoặc xóa';
END;
$$;


--
-- Name: smart_route_validate_progress(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.smart_route_validate_progress() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM gate_transactions gt JOIN booking_containers bc ON bc.booking_id=gt.booking_id
   WHERE gt.id=NEW.gate_transaction_id AND bc.container_id=NEW.container_id
   AND gt.gate_type::text='gate_in' AND gt.status::text='completed') THEN
  RAISE EXCEPTION 'Route progress requires a completed Gate In for this booking/container.' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;


--
-- Name: sync_dispatch_gate_entry_order(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sync_dispatch_gate_entry_order() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE b bookings%ROWTYPE; plate text;
BEGIN
  IF (NEW.status='called' AND NEW.action='called') OR NEW.action='gate_admitted' THEN
    SELECT * INTO b FROM bookings WHERE id=NEW.booking_id;
    SELECT COALESCE(t.plate_number,b.vehicle_plate) INTO plate FROM trucks t WHERE t.id=b.truck_id;
    plate:=upper(regexp_replace(COALESCE(plate,b.vehicle_plate,''),'[^a-zA-Z0-9]','','g'));
    IF plate='' THEN RAISE EXCEPTION 'Booking must have an assigned truck plate before admission'; END IF;
    UPDATE gate_entry_orders SET status=CASE WHEN valid_until<=now() THEN 'expired' ELSE 'revoked' END
      WHERE booking_id=NEW.booking_id AND status IN ('pending_ack','active');
    IF NEW.action='gate_admitted' THEN
      INSERT INTO gate_entry_orders(booking_id,driver_id,truck_id,vehicle_plate,status,dispatch_version,issued_at,issued_by,valid_from,valid_until,source)
      VALUES(NEW.booking_id,NEW.driver_id,b.truck_id,plate,'active',NEW.version,NEW.updated_at,NEW.updated_by,
        NEW.updated_at,NEW.updated_at+interval '15 minutes','gate_scan');
    ELSE
      INSERT INTO gate_entry_orders(booking_id,driver_id,truck_id,vehicle_plate,status,dispatch_version,issued_at,issued_by,valid_from,valid_until)
      VALUES(NEW.booking_id,NEW.driver_id,b.truck_id,plate,'pending_ack',NEW.version,NEW.called_at,NEW.updated_by,NEW.called_at,NEW.call_expires_at);
    END IF;
  ELSIF NEW.status='acknowledged' THEN
    UPDATE gate_entry_orders SET status='active',acknowledged_at=NEW.acknowledged_at,
      valid_from=NEW.acknowledged_at,valid_until=NEW.acknowledged_at+interval '15 minutes'
      WHERE booking_id=NEW.booking_id AND source='dispatch' AND status='pending_ack' AND valid_until>now();
  ELSE
    UPDATE gate_entry_orders SET status=CASE WHEN valid_until<=now() THEN 'expired' ELSE 'revoked' END
      WHERE booking_id=NEW.booking_id AND status IN ('pending_ack','active');
    IF NEW.action='entry_expired' THEN
      INSERT INTO driver_booking_notifications(user_id,booking_id,event_key,title,message)
      SELECT user_id,NEW.booking_id,'dispatch:'||NEW.version,'Lệnh vào cổng đã hết hạn',NEW.message
      FROM drivers WHERE id=NEW.driver_id AND user_id IS NOT NULL ON CONFLICT DO NOTHING;
    END IF;
  END IF;
  RETURN NEW;
END $$;


--
-- Name: sync_driver_on_yard_receipt(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sync_driver_on_yard_receipt() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE task record; bk record; cond text; r record;
BEGIN
  SELECT y.* INTO task FROM yard_tasks y
   WHERE upper(y."ContainerNo") = upper(NEW.container_no) AND y.booking_id IS NOT NULL AND y."IsDeleted" = false
     AND lower(y."Status") NOT IN ('cancelled', 'canceled')
   ORDER BY y."CreatedAt" DESC LIMIT 1;
  IF task."Id" IS NULL THEN RETURN NEW; END IF;

  UPDATE yard_tasks SET "Status" = 'Completed', "EndTime" = COALESCE("EndTime", now()),
         "CompletedLocation" = COALESCE("CompletedLocation", "ToLocation"), "ReceivedAt" = COALESCE("ReceivedAt", NEW.received_at),
         "ReceivedBy" = COALESCE("ReceivedBy", NEW.received_by), "Condition" = COALESCE("Condition", NEW.condition), "UpdatedAt" = now()
   WHERE "Id" = task."Id" AND lower("Status") <> 'completed';

  INSERT INTO yard_operation_events("Id", operation_id, container_id, driver_id, operation_status, event_type, delivery_status, occurred_at, published_at, created_at)
  SELECT gen_random_uuid(), task."Id", task."ContainerId", task."DriverId", 'Completed', 'YardOperationCompleted', 'Published', now(), now(), now()
  WHERE task."DriverId" IS NOT NULL AND task."ContainerId" IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM yard_operation_events e WHERE e.operation_id = task."Id" AND e.operation_status = 'Completed');

  cond := CASE WHEN NEW.condition ILIKE 'good' THEN 'OK' WHEN NEW.condition ILIKE 'damaged' THEN 'DAMAGED' ELSE 'ISSUE' END;
  INSERT INTO container_confirmation_audits(id, booking_id, container_id, driver_id, condition, notes, container_status_after, confirmed_at, created_at)
  SELECT gen_random_uuid(), task.booking_id, task."ContainerId", task."DriverId", cond,
         'Nhân viên bãi đã xác nhận nhận container' || COALESCE(' - ' || NEW.notes, ''), 'in_yard', now(), now()
  WHERE task."DriverId" IS NOT NULL AND task."ContainerId" IS NOT NULL
  ON CONFLICT (booking_id, container_id) DO NOTHING;

  UPDATE containers SET status = 'in_yard'::container_status, updated_at = now() WHERE id = task."ContainerId";

  UPDATE bookings b SET status = 'completed', updated_at = now() WHERE b.id = task.booking_id AND b.status = 'checked_in'
    AND NOT EXISTS (SELECT 1 FROM booking_containers bc WHERE bc.booking_id = b.id AND NOT EXISTS (
      SELECT 1 FROM container_confirmation_audits a WHERE a.booking_id = b.id AND a.container_id = bc.container_id));

  FOR r IN SELECT id, status, driver_id FROM transport_trips
            WHERE booking_id = task.booking_id AND status IN ('Gate In', 'In Transit', 'Arrived at Yard') LOOP
    UPDATE transport_trips SET status = 'Container Delivered', updated_at = now() WHERE id = r.id;
    INSERT INTO transport_trip_history(id, trip_id, from_status, to_status, changed_by, note, changed_at)
    VALUES (gen_random_uuid(), r.id, r.status, 'Container Delivered', r.driver_id, 'Nhân viên bãi đã xác nhận nhận container', now());
  END LOOP;

  INSERT INTO driver_booking_notifications(user_id, booking_id, event_key, title, message)
  SELECT d.user_id, task.booking_id, 'yard_received:' || NEW.id::text, 'Bãi đã nhận container',
         'Nhân viên bãi đã xác nhận nhận container ' || NEW.container_no || '. Làm theo hướng dẫn để ra cổng.'
  FROM drivers d WHERE d.id = task."DriverId" AND d.user_id IS NOT NULL
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;


--
-- Name: sync_trip_on_gate_passage(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sync_trip_on_gate_passage() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE r record; target text; note text;
BEGIN
  IF NEW.booking_id IS NULL OR NEW.status IS DISTINCT FROM 'completed' THEN RETURN NEW; END IF;
  IF NEW.gate_type = 'gate_in' THEN
    target := 'Gate In'; note := 'Cổng ghi nhận xe đã qua cổng vào';
  ELSIF NEW.gate_type = 'gate_out' THEN
    target := 'Gate Out Completed'; note := 'Cổng ghi nhận xe đã qua cổng ra';
  ELSE
    RETURN NEW;
  END IF;
  FOR r IN
    SELECT id, status, driver_id FROM transport_trips
     WHERE booking_id = NEW.booking_id
       AND ((target = 'Gate In' AND status IN ('Assigned', 'Acknowledged', 'Vehicle Picked Up', 'Container Picked Up'))
         OR (target = 'Gate Out Completed' AND status IN ('Assigned', 'Acknowledged', 'Vehicle Picked Up', 'Container Picked Up', 'Gate In', 'In Transit', 'Arrived at Yard', 'Container Delivered')))
  LOOP
    UPDATE transport_trips
       SET status = target,
           gate_in_at  = CASE WHEN target = 'Gate In' THEN COALESCE(gate_in_at, NEW.completed_at, now()) ELSE gate_in_at END,
           gate_out_at = CASE WHEN target = 'Gate Out Completed' THEN COALESCE(gate_out_at, NEW.completed_at, now()) ELSE gate_out_at END,
           updated_at = now()
     WHERE id = r.id;
    INSERT INTO transport_trip_history (id, trip_id, from_status, to_status, changed_by, note, changed_at)
    VALUES (gen_random_uuid(), r.id, r.status, target, r.driver_id, note, now());
  END LOOP;
  RETURN NEW;
END $$;


--
-- Name: track_eport_service_draft_workflow(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.track_eport_service_draft_workflow() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE current_status text; event_actor uuid;
BEGIN
 event_actor := NULLIF(current_setting('nexusport.service_actor',true),'')::uuid;
 IF TG_OP='INSERT' THEN
  INSERT INTO eport_service_order_states(draft_id,status,approval_status,payment_status)
   VALUES(NEW.id,'DRAFT','NOT_REQUIRED','NOT_REQUIRED');
  INSERT INTO eport_service_order_events(id,draft_id,actor_id,action,to_status,data)
   VALUES(gen_random_uuid(),NEW.id,COALESCE(event_actor,NEW.created_by),'DRAFT_CREATED','DRAFT',jsonb_build_object('draftVersion',NEW.version));
 ELSE
  SELECT status INTO current_status FROM eport_service_order_states WHERE draft_id=NEW.id FOR UPDATE;
  IF current_status IS DISTINCT FROM 'DRAFT' OR EXISTS(SELECT 1 FROM eport_service_registrations WHERE draft_id=NEW.id) THEN
   RAISE EXCEPTION 'Only active service drafts may be edited.' USING ERRCODE='23514';
  END IF;
  UPDATE eport_service_order_states SET version=version+1,updated_at=now() WHERE draft_id=NEW.id;
  INSERT INTO eport_service_order_events(id,draft_id,actor_id,action,from_status,to_status,data)
   VALUES(gen_random_uuid(),NEW.id,event_actor,'DRAFT_UPDATED','DRAFT','DRAFT',jsonb_build_object('draftVersion',NEW.version));
 END IF;
 RETURN NEW;
END $$;


--
-- Name: track_eport_service_registration_workflow(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.track_eport_service_registration_workflow() RETURNS trigger
    LANGUAGE plpgsql
    AS $$ BEGIN
 UPDATE eport_service_order_states SET status=NEW.status,
  approval_status=CASE WHEN NEW.status='PENDING_APPROVAL' THEN 'PENDING' ELSE 'NOT_REQUIRED' END,
  payment_status=NEW.payment_status,version=version+1,updated_at=now()
  WHERE draft_id=NEW.draft_id AND status='DRAFT';
 IF NOT FOUND THEN
  RAISE EXCEPTION 'Service registration requires an active draft.' USING ERRCODE='23514';
 END IF;
 INSERT INTO eport_service_order_events(id,draft_id,actor_id,action,from_status,to_status,data)
  VALUES(gen_random_uuid(),NEW.draft_id,NEW.confirmed_by,'REGISTERED','DRAFT',NEW.status,
   jsonb_build_object('registrationNumber',NEW.number,'total',NEW.total,'currency',NEW.currency));
 RETURN NEW;
END $$;


--
-- Name: validate_booking_batch_trip(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.validate_booking_batch_trip() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE parent public.booking_batches%ROWTYPE; trip public.bookings%ROWTYPE;
BEGIN
 SELECT * INTO parent FROM public.booking_batches WHERE id=NEW.batch_id;
 SELECT * INTO trip FROM public.bookings WHERE id=NEW.booking_id;
 IF parent.id IS NULL OR trip.id IS NULL OR parent.carrier_id<>trip.carrier_id
   OR parent.booking_type<>trip.booking_type OR trip.is_combined THEN
  RAISE EXCEPTION 'Batch trip must belong to the same carrier and direction and contain one physical journey.' USING ERRCODE='23514';
 END IF;
 IF (SELECT count(*) FROM public.booking_containers WHERE booking_id=trip.id)<>1
   OR (SELECT count(*) FROM public.booking_operations WHERE booking_id=trip.id)<>1
   OR EXISTS(SELECT 1 FROM public.booking_operations WHERE booking_id=trip.id AND cargo_type<>parent.cargo_type) THEN
  RAISE EXCEPTION 'Batch trip needs one container of the shared cargo type.' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;


--
-- Name: yard_booking_direction(uuid, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.yard_booking_direction(p_booking uuid, p_container uuid) RETURNS text
    LANGUAGE sql STABLE
    AS $$
 SELECT CASE WHEN b.is_combined THEN
   (SELECT min(CASE o.operation_type WHEN 'Export' THEN 'dropoff' WHEN 'Import' THEN 'pickup' END)
    FROM booking_operations o WHERE o.booking_id=b.id AND o.container_id=p_container HAVING count(*)=1)
 ELSE b.booking_type::text END FROM bookings b WHERE b.id=p_booking
$$;


--
-- Name: yard_booking_lifecycle(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.yard_booking_lifecycle() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE v record;
BEGIN
 IF OLD.status=NEW.status THEN RETURN NEW; END IF;
 IF NEW.status::text IN ('checked_in','completed') THEN
  FOR v IN SELECT bc.container_visit_id,bc.container_id FROM booking_containers bc WHERE bc.booking_id=NEW.id AND yard_booking_direction(NEW.id,bc.container_id)='dropoff' LOOP
   IF v.container_visit_id IS NULL THEN RAISE EXCEPTION 'Booking cũ chưa xác định lượt bãi; cần đối soát trước khi vào.' USING ERRCODE='23514'; END IF;
   UPDATE container_visits SET visit_status='active',started_at=COALESCE(started_at,now()) WHERE id=v.container_visit_id AND visit_status='planned';
   UPDATE containers SET status=CASE WHEN NEW.status::text='completed' THEN 'in_yard'::container_status ELSE 'gate_in'::container_status END,
    arrived_at=COALESCE(arrived_at,now()),left_at=NULL,updated_at=now() WHERE id=v.container_id;
  END LOOP;
 END IF;
 RETURN NEW;
END $$;


--
-- Name: yard_finish_pickup(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.yard_finish_pickup() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE v record;
BEGIN
 IF NEW.gate_type::text='gate_out' AND NEW.status::text='completed'
 AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
  FOR v IN SELECT bc.container_visit_id,bc.container_id FROM booking_containers bc JOIN bookings b ON b.id=bc.booking_id
   WHERE b.id=NEW.booking_id AND yard_booking_direction(b.id,bc.container_id)='pickup' AND b.status::text IN ('checked_in','completed') LOOP
   IF v.container_visit_id IS NULL THEN RAISE EXCEPTION 'Pickup chưa liên kết lượt bãi.' USING ERRCODE='23514'; END IF;
   UPDATE container_visits SET visit_status='completed',completed_at=COALESCE(NEW.completed_at,NEW.checked_at,now()) WHERE id=v.container_visit_id AND visit_status='active';
   IF NOT FOUND THEN RAISE EXCEPTION 'Không có lượt lưu bãi đang hoạt động để lấy ra.' USING ERRCODE='23514'; END IF;
   UPDATE containers SET status='gate_out',left_at=COALESCE(NEW.completed_at,NEW.checked_at,now()),updated_at=now() WHERE id=v.container_id;
  END LOOP;
 END IF;
 RETURN NEW;
END $$;


--
-- Name: yard_link_booking_container(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.yard_link_booking_container() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE b bookings%ROWTYPE; d container_declarations%ROWTYPE; v container_visits%ROWTYPE;
 inbound_end timestamptz; other_start timestamptz; other_end timestamptz;
 candidate_start timestamptz; candidate_end timestamptz; r record; leg_direction text;
BEGIN
 IF TG_OP='UPDATE' AND NEW IS NOT DISTINCT FROM OLD THEN RETURN NEW; END IF;
 SELECT * INTO b FROM bookings WHERE id=NEW.booking_id;
 leg_direction:=yard_booking_direction(NEW.booking_id,NEW.container_id);
 IF leg_direction IS NULL THEN RAISE EXCEPTION 'Combined booking needs an exact Export or Import operation for each container.' USING ERRCODE='23514'; END IF;
 PERFORM 1 FROM containers WHERE id=NEW.container_id FOR UPDATE;
 IF b.status::text IN ('completed','checked_in') THEN
  RAISE EXCEPTION 'Không thể sửa container của booking đã thực hiện.' USING ERRCODE='23514';
 END IF;
 IF NEW.declaration_id IS NULL THEN
  RAISE EXCEPTION 'Cần chọn bản khai cho lần booking này.' USING ERRCODE='23514';
 END IF;
 SELECT * INTO d FROM container_declarations WHERE id=NEW.declaration_id AND container_id=NEW.container_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Bản khai không khớp container.' USING ERRCODE='23514'; END IF;
 IF d.carrier_id IS DISTINCT FROM b.carrier_id THEN
  RAISE EXCEPTION 'Bản khai không thuộc công ty đang đặt lịch.' USING ERRCODE='23514';
 END IF;
 IF NEW.container_visit_id IS NULL THEN
  IF leg_direction<>'dropoff' THEN
   RAISE EXCEPTION 'Pickup phải chọn đúng lượt bãi được cấp quyền.' USING ERRCODE='23514';
  END IF;
  INSERT INTO container_visits(visit_reference,container_id,declaration_id,load_status,cargo_type,gross_weight_kg,
   required_power_kw,customer_name,seal_number,source_type,declared_by,data_status)
  VALUES('YARD-'||gen_random_uuid(),NEW.container_id,d.id,d.load_status,d.cargo_type,d.gross_weight_kg,
   d.required_power_kw,d.customer_name,d.seal_number,'transport_company',d.declared_by,NULL) RETURNING id INTO NEW.container_visit_id;
  INSERT INTO container_visit_access(container_visit_id,carrier_id) VALUES(NEW.container_visit_id,b.carrier_id) ON CONFLICT DO NOTHING;
 END IF;
 SELECT * INTO v FROM container_visits WHERE id=NEW.container_visit_id AND container_id=NEW.container_id FOR UPDATE;
 IF NOT FOUND OR v.visit_status IN ('completed','canceled') THEN
  RAISE EXCEPTION 'Lượt bãi không hợp lệ hoặc đã kết thúc.' USING ERRCODE='23514';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM container_visit_access WHERE container_visit_id=v.id AND carrier_id=b.carrier_id) THEN
  RAISE EXCEPTION 'Công ty chưa được cấp quyền cho lượt bãi này.' USING ERRCODE='23514';
 END IF;
 IF leg_direction='dropoff' AND (v.declaration_id<>d.id OR v.visit_status<>'planned') THEN
  RAISE EXCEPTION 'Dropoff phải dùng bản khai gốc của lượt bãi chưa vào.' USING ERRCODE='23514';
 END IF;
 IF EXISTS(SELECT 1 FROM booking_containers bc JOIN bookings x ON x.id=bc.booking_id
  WHERE bc.container_visit_id=v.id AND bc.booking_id<>b.id AND yard_booking_direction(x.id,bc.container_id)=leg_direction
  AND x.status::text NOT IN ('canceled','rejected','expired')) THEN
  RAISE EXCEPTION 'Lượt bãi đã có booking cùng chiều.' USING ERRCODE='23514';
 END IF;
 SELECT max(x.appointment_end) INTO inbound_end FROM booking_containers bc JOIN bookings x ON x.id=bc.booking_id
 WHERE bc.container_visit_id=v.id AND yard_booking_direction(x.id,bc.container_id)='dropoff' AND x.status::text NOT IN ('canceled','rejected','expired');
 IF leg_direction='pickup' AND (inbound_end IS NULL AND v.started_at IS NULL OR b.appointment_start<COALESCE(inbound_end,v.started_at)) THEN
  RAISE EXCEPTION 'Pickup phải sau lượt nhập bãi hợp lệ.' USING ERRCODE='23514';
 END IF;
 candidate_start:=CASE WHEN leg_direction='dropoff' THEN b.appointment_start ELSE
  COALESCE((SELECT min(x.appointment_start) FROM booking_containers bc JOIN bookings x ON x.id=bc.booking_id
  WHERE bc.container_visit_id=v.id AND yard_booking_direction(x.id,bc.container_id)='dropoff' AND x.status::text NOT IN ('canceled','rejected','expired')),v.started_at) END;
 candidate_end:=CASE WHEN leg_direction='pickup' THEN b.appointment_end ELSE
  (SELECT max(x.appointment_end) FROM booking_containers bc JOIN bookings x ON x.id=bc.booking_id
  WHERE bc.container_visit_id=v.id AND yard_booking_direction(x.id,bc.container_id)='pickup' AND x.status::text NOT IN ('canceled','rejected','expired')) END;
 FOR r IN SELECT ov.id,ov.started_at FROM container_visits ov WHERE ov.container_id=NEW.container_id AND ov.id<>v.id
  AND ov.visit_status IN ('planned','active') AND (ov.started_at IS NOT NULL OR EXISTS(SELECT 1 FROM booking_containers bc JOIN bookings x ON x.id=bc.booking_id
  WHERE bc.container_visit_id=ov.id AND x.status::text NOT IN ('canceled','rejected','expired'))) LOOP
  SELECT COALESCE(min(x.appointment_start) FILTER(WHERE yard_booking_direction(x.id,bc.container_id)='dropoff'),r.started_at),
   max(x.appointment_end) FILTER(WHERE yard_booking_direction(x.id,bc.container_id)='pickup') INTO other_start,other_end
  FROM booking_containers bc JOIN bookings x ON x.id=bc.booking_id WHERE bc.container_visit_id=r.id AND x.status::text NOT IN ('canceled','rejected','expired');
  IF tstzrange(candidate_start,COALESCE(candidate_end,'infinity'),'[)') && tstzrange(other_start,COALESCE(other_end,'infinity'),'[)') THEN
   RAISE EXCEPTION 'Lịch sử dụng container chồng với một lượt bãi khác; cần hoàn tất kế hoạch lấy ra trước.' USING ERRCODE='23514';
  END IF;
 END LOOP;
 RETURN NEW;
END $$;


--
-- Name: yard_lock_declaration(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.yard_lock_declaration() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM booking_containers WHERE declaration_id=OLD.id)
 OR EXISTS(SELECT 1 FROM container_visits WHERE declaration_id=OLD.id AND visit_status IN ('active','completed')) THEN
  RAISE EXCEPTION 'Bản khai đã gắn với booking/lịch sử; hãy tạo bản khai mới.' USING ERRCODE='23514';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;


--
-- Name: yard_new_pickup_code(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.yard_new_pickup_code() RETURNS text
    LANGUAGE sql
    AS $$
 SELECT 'TC-' || upper(substr(h,1,4)||'-'||substr(h,5,4)||'-'||substr(h,9,4))
 FROM (SELECT replace(gen_random_uuid()::text,'-','') AS h) s
$$;


--
-- Name: yard_prepare_pickup(uuid, text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.yard_prepare_pickup(p_container uuid, p_code text, p_carrier uuid) RETURNS TABLE("DeclarationId" uuid, "ContainerVisitId" uuid)
    LANGUAGE plpgsql
    AS $$
DECLARE v container_visits%ROWTYPE; new_declaration uuid;
BEGIN
 -- Same lock order as reservation validation; all writes roll back with booking.
 PERFORM 1 FROM containers WHERE id=p_container FOR UPDATE;
 SELECT * INTO v FROM container_visits WHERE container_id=p_container
  AND pickup_code=upper(trim(p_code)) AND visit_status IN ('planned','active') FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM booking_containers bc JOIN bookings b ON b.id=bc.booking_id
  WHERE bc.container_visit_id=v.id AND yard_booking_direction(b.id,bc.container_id)='dropoff'
   AND b.status::text NOT IN ('canceled','rejected','expired')) THEN
  RAISE EXCEPTION 'Mã lượt bãi không hợp lệ với container hoặc lượt đã kết thúc.' USING ERRCODE='23514';
 END IF;
 -- Preserve the inbound cargo snapshot; never ask the receiving company to
 -- guess/redeclare another company's cargo or overwrite the physical master.
 INSERT INTO container_declarations(container_id,carrier_id,load_status,cargo_type,
  gross_weight_kg,required_power_kw,customer_name,seal_number)
 SELECT p_container,p_carrier,d.load_status,d.cargo_type,d.gross_weight_kg,
  d.required_power_kw,d.customer_name,d.seal_number FROM container_declarations d WHERE d.id=v.declaration_id
 RETURNING id INTO new_declaration;
 IF new_declaration IS NULL THEN
  RAISE EXCEPTION 'Lượt bãi thiếu thông tin giao nhận gốc.' USING ERRCODE='23514';
 END IF;
 INSERT INTO container_visit_access(container_visit_id,carrier_id) VALUES(v.id,p_carrier) ON CONFLICT DO NOTHING;
 RETURN QUERY SELECT new_declaration,v.id;
END $$;


--
-- Name: yard_protect_receipt(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.yard_protect_receipt() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF OLD.eir_status<>'draft' THEN RAISE EXCEPTION 'EIR đã phát hành là lịch sử bất biến.' USING ERRCODE='23514'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;


--
-- Name: yard_protect_receipt_child(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.yard_protect_receipt_child() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE receipt_id uuid;
BEGIN
 receipt_id:=CASE WHEN TG_OP='DELETE' THEN OLD.eir_transaction_id ELSE NEW.eir_transaction_id END;
 IF EXISTS(SELECT 1 FROM eir_transactions WHERE id=receipt_id AND eir_status<>'draft')
 OR (TG_OP='UPDATE' AND EXISTS(SELECT 1 FROM eir_transactions WHERE id=OLD.eir_transaction_id AND eir_status<>'draft')) THEN
  RAISE EXCEPTION 'Không thể sửa dữ liệu EIR đã phát hành.' USING ERRCODE='23514';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;


--
-- Name: yard_protect_visit(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.yard_protect_visit() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='DELETE' AND (OLD.visit_status IN ('active','completed') OR EXISTS(SELECT 1 FROM booking_containers WHERE container_visit_id=OLD.id)) THEN
  RAISE EXCEPTION 'Không thể xóa lượt bãi có giao dịch.' USING ERRCODE='23514';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF OLD.visit_status='completed' AND (to_jsonb(OLD)-'updated_at') IS DISTINCT FROM (to_jsonb(NEW)-'updated_at') THEN
  RAISE EXCEPTION 'Lượt bãi đã kết thúc là lịch sử bất biến.' USING ERRCODE='23514';
 END IF;
 IF (OLD.container_id,OLD.declaration_id,OLD.customer_name,OLD.seal_number,OLD.cargo_type,OLD.load_status,OLD.gross_weight_kg,OLD.required_power_kw)
 IS DISTINCT FROM (NEW.container_id,NEW.declaration_id,NEW.customer_name,NEW.seal_number,NEW.cargo_type,NEW.load_status,NEW.gross_weight_kg,NEW.required_power_kw)
 AND (OLD.visit_status='active' OR EXISTS(SELECT 1 FROM booking_containers WHERE container_visit_id=OLD.id)) THEN
  RAISE EXCEPTION 'Không sửa thông tin gốc của lượt bãi đã gắn booking.' USING ERRCODE='23514';
 END IF;
 IF NEW.visit_status='active' THEN
  PERFORM 1 FROM containers WHERE id=NEW.container_id FOR UPDATE;
  IF EXISTS(SELECT 1 FROM container_visits WHERE container_id=NEW.container_id AND id<>NEW.id AND visit_status='active') THEN
   RAISE EXCEPTION 'Container đã có lượt đang lưu bãi.' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END $$;


--
-- Name: yard_reservation_slot(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.yard_reservation_slot(p_container_no text) RETURNS TABLE(slot_id uuid, block_code text, bay integer, row_no integer, tier integer, zone text)
    LANGUAGE sql STABLE
    AS $$
  SELECT s.id, b.code::text, s.bay, s.row_no, s.tier, b.zone::text
  FROM persistent_yard_reservations r
  JOIN yard_blocks b ON upper(b.code) = upper(r.block_code)
  JOIN yard_slots s ON s.block_id = b.id AND s.row_no = r.row_no AND s.tier = r.tier
    AND (
      s.bay = r.bay
      OR (
        r.bay % 2 = 1
        AND s.bay % 2 = 0
        AND ((r.bay + 1) / 2) >= s.module_start
        AND ((r.bay + 1) / 2) < s.module_start + COALESCE(s.module_span, 1)
      )
    )
  WHERE upper(r.container_no) = upper(p_container_no) AND r.status IN ('reserved', 'occupied')
  ORDER BY (s.bay = r.bay) DESC, r.updated_at DESC LIMIT 1
$$;


--
-- Name: yard_snapshot_visit(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.yard_snapshot_visit() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE link record; receipt uuid; direction text; happened timestamptz;
BEGIN
 IF OLD.visit_status=NEW.visit_status OR NEW.visit_status NOT IN ('active','completed') THEN RETURN NEW; END IF;
 direction:=CASE WHEN NEW.visit_status='active' THEN 'in' ELSE 'out' END;
 happened:=CASE WHEN direction='in' THEN NEW.started_at ELSE NEW.completed_at END;
 IF happened IS NULL THEN RAISE EXCEPTION 'Thiếu thời điểm giao nhận thực tế.' USING ERRCODE='23514'; END IF;
 SELECT b.id,b.carrier_id,COALESCE(b.vehicle_plate,t.plate_number) AS plate_number,b.truck_id,car.company_name,
  d.id AS declaration_id,d.customer_name,d.load_status,d.cargo_type,d.gross_weight_kg,d.required_power_kw,d.seal_number,
  ct.code,ct.description,ct.size INTO link
 FROM booking_containers bc JOIN bookings b ON b.id=bc.booking_id
 JOIN container_declarations d ON d.id=bc.declaration_id JOIN containers c ON c.id=bc.container_id
 JOIN container_types ct ON ct.id=c.container_type_id JOIN carriers car ON car.id=b.carrier_id LEFT JOIN trucks t ON t.id=b.truck_id
 WHERE bc.container_visit_id=NEW.id AND yard_booking_direction(b.id,bc.container_id)=CASE WHEN direction='in' THEN 'dropoff' ELSE 'pickup' END
  AND b.status::text NOT IN ('canceled','rejected','expired') ORDER BY b.appointment_start DESC LIMIT 1;
 IF NOT FOUND THEN RETURN NEW; END IF; -- Preserve unlinked legacy operations without invented provenance.
 INSERT INTO eir_transactions(reference_no,container_visit_id,booking_id,declaration_id,activity,eir_status,
  terminal_code,terminal_name,check_in_at,check_out_at,customer_name,load_status,iso_code,container_type_description,size_feet,
  cargo_type_description,gross_weight_kg,required_power_kw,transport_company_name,truck_id,plate_number,source_system)
 VALUES('EIR-'||gen_random_uuid(),NEW.id,link.id,link.declaration_id,direction,'draft','NEXUS_YARD','NexusPort Yard',happened,happened,
  link.customer_name,link.load_status,link.code,link.description,substring(link.size::text from 3)::smallint,
  (SELECT name_vi FROM container_cargo_types WHERE code=link.cargo_type),link.gross_weight_kg,link.required_power_kw,
  link.company_name,link.truck_id,link.plate_number,'nexusport_yard')
 ON CONFLICT DO NOTHING RETURNING id INTO receipt;
 IF receipt IS NOT NULL THEN
  IF link.seal_number IS NOT NULL THEN INSERT INTO eir_seals(eir_transaction_id,sequence_no,seal_number) VALUES(receipt,1,link.seal_number); END IF;
  UPDATE eir_transactions SET eir_status='issued' WHERE id=receipt;
 END IF;
 RETURN NEW;
END $$;


--
-- Name: yard_validate_changed_link(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.yard_validate_changed_link() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF TG_OP='DELETE' THEN
  IF EXISTS(SELECT 1 FROM bookings WHERE id=OLD.booking_id AND status::text IN ('checked_in','completed')) THEN
   RAISE EXCEPTION 'Không xóa liên kết booking đã thực hiện.' USING ERRCODE='23514';
  END IF;
  UPDATE bookings SET appointment_start=appointment_start WHERE id=OLD.booking_id;
  RETURN OLD;
 END IF;
 UPDATE bookings SET appointment_start=appointment_start WHERE id=NEW.booking_id;
 RETURN NEW;
END $$;


--
-- Name: yard_validate_schedule(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.yard_validate_schedule() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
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
    COALESCE(max(b.appointment_end) FILTER(WHERE yard_booking_direction(b.id,bc.container_id)='pickup'),v.completed_at) AS exit_at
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
END $$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: Containers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Containers" (
    "Id" uuid NOT NULL,
    "CarrierId" uuid,
    "ContainerNumber" character varying(100) NOT NULL,
    "SealNumber" character varying(100),
    "Status" character varying(50) DEFAULT 'in_yard'::character varying NOT NULL,
    "CargoType" character varying(100),
    "Description" character varying(500),
    "CreatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    "CreatedBy" character varying(150),
    "UpdatedAt" timestamp with time zone,
    "UpdatedBy" character varying(150),
    "IsDeleted" boolean DEFAULT false NOT NULL
);
ALTER TABLE ONLY public."Containers" ALTER COLUMN "Id" SET (pg_attver=30407560);
ALTER TABLE ONLY public."Containers" ALTER COLUMN "CarrierId" SET (pg_attver=30407560);
ALTER TABLE ONLY public."Containers" ALTER COLUMN "ContainerNumber" SET (pg_attver=30407560);
ALTER TABLE ONLY public."Containers" ALTER COLUMN "SealNumber" SET (pg_attver=30407560);
ALTER TABLE ONLY public."Containers" ALTER COLUMN "Status" SET (pg_attver=30407560);
ALTER TABLE ONLY public."Containers" ALTER COLUMN "CargoType" SET (pg_attver=30407560);
ALTER TABLE ONLY public."Containers" ALTER COLUMN "Description" SET (pg_attver=30407560);
ALTER TABLE ONLY public."Containers" ALTER COLUMN "CreatedAt" SET (pg_attver=30407560);
ALTER TABLE ONLY public."Containers" ALTER COLUMN "CreatedBy" SET (pg_attver=30407560);
ALTER TABLE ONLY public."Containers" ALTER COLUMN "UpdatedAt" SET (pg_attver=30407560);
ALTER TABLE ONLY public."Containers" ALTER COLUMN "UpdatedBy" SET (pg_attver=30407560);
ALTER TABLE ONLY public."Containers" ALTER COLUMN "IsDeleted" SET (pg_attver=30407560);


--
-- Name: Equipments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Equipments" (
    "Id" uuid NOT NULL,
    "EquipmentCode" character varying(100) NOT NULL,
    "Name" character varying(150),
    "EquipmentType" character varying(50),
    "BlockCode" character varying(50),
    "Status" character varying(50) DEFAULT 'available'::character varying NOT NULL,
    "OperatorId" uuid,
    "OperatorName" character varying(150),
    "Description" character varying(500),
    "CreatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    "CreatedBy" character varying(150),
    "UpdatedAt" timestamp with time zone,
    "UpdatedBy" character varying(150),
    "IsDeleted" boolean DEFAULT false NOT NULL
);
ALTER TABLE ONLY public."Equipments" ALTER COLUMN "Id" SET (pg_attver=30476968);
ALTER TABLE ONLY public."Equipments" ALTER COLUMN "EquipmentCode" SET (pg_attver=30476968);
ALTER TABLE ONLY public."Equipments" ALTER COLUMN "Name" SET (pg_attver=30476968);
ALTER TABLE ONLY public."Equipments" ALTER COLUMN "EquipmentType" SET (pg_attver=30476968);
ALTER TABLE ONLY public."Equipments" ALTER COLUMN "BlockCode" SET (pg_attver=30476968);
ALTER TABLE ONLY public."Equipments" ALTER COLUMN "Status" SET (pg_attver=30476968);
ALTER TABLE ONLY public."Equipments" ALTER COLUMN "OperatorId" SET (pg_attver=30476968);
ALTER TABLE ONLY public."Equipments" ALTER COLUMN "OperatorName" SET (pg_attver=30476968);
ALTER TABLE ONLY public."Equipments" ALTER COLUMN "Description" SET (pg_attver=30476968);
ALTER TABLE ONLY public."Equipments" ALTER COLUMN "CreatedAt" SET (pg_attver=30476968);
ALTER TABLE ONLY public."Equipments" ALTER COLUMN "CreatedBy" SET (pg_attver=30476968);
ALTER TABLE ONLY public."Equipments" ALTER COLUMN "UpdatedAt" SET (pg_attver=30476968);
ALTER TABLE ONLY public."Equipments" ALTER COLUMN "UpdatedBy" SET (pg_attver=30476968);
ALTER TABLE ONLY public."Equipments" ALTER COLUMN "IsDeleted" SET (pg_attver=30476968);


--
-- Name: account_invitations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.account_invitations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    request_id uuid,
    token_hash character(1),
    expires_at timestamp with time zone,
    used_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now()
);
ALTER TABLE ONLY public.account_invitations ALTER COLUMN id SET (pg_attver=40737576);
ALTER TABLE ONLY public.account_invitations ALTER COLUMN user_id SET (pg_attver=40737576);
ALTER TABLE ONLY public.account_invitations ALTER COLUMN request_id SET (pg_attver=40737576);
ALTER TABLE ONLY public.account_invitations ALTER COLUMN token_hash SET (pg_attver=40737576);
ALTER TABLE ONLY public.account_invitations ALTER COLUMN expires_at SET (pg_attver=40737576);
ALTER TABLE ONLY public.account_invitations ALTER COLUMN used_at SET (pg_attver=40737576);
ALTER TABLE ONLY public.account_invitations ALTER COLUMN created_at SET (pg_attver=40737576);


--
-- Name: account_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.account_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    role character varying,
    carrier_id uuid,
    driver_id uuid,
    requested_by uuid,
    username character varying,
    email character varying,
    profile jsonb DEFAULT '{}'::jsonb,
    status character varying,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    user_id uuid,
    created_at timestamp with time zone DEFAULT now()
);
ALTER TABLE ONLY public.account_requests ALTER COLUMN id SET (pg_attver=40754136);
ALTER TABLE ONLY public.account_requests ALTER COLUMN role SET (pg_attver=40754136);
ALTER TABLE ONLY public.account_requests ALTER COLUMN carrier_id SET (pg_attver=40754136);
ALTER TABLE ONLY public.account_requests ALTER COLUMN driver_id SET (pg_attver=40754136);
ALTER TABLE ONLY public.account_requests ALTER COLUMN requested_by SET (pg_attver=40754136);
ALTER TABLE ONLY public.account_requests ALTER COLUMN username SET (pg_attver=40754136);
ALTER TABLE ONLY public.account_requests ALTER COLUMN email SET (pg_attver=40754136);
ALTER TABLE ONLY public.account_requests ALTER COLUMN profile SET (pg_attver=40754136);
ALTER TABLE ONLY public.account_requests ALTER COLUMN status SET (pg_attver=40754136);
ALTER TABLE ONLY public.account_requests ALTER COLUMN reviewed_by SET (pg_attver=40754136);
ALTER TABLE ONLY public.account_requests ALTER COLUMN reviewed_at SET (pg_attver=40754136);
ALTER TABLE ONLY public.account_requests ALTER COLUMN user_id SET (pg_attver=40754136);
ALTER TABLE ONLY public.account_requests ALTER COLUMN created_at SET (pg_attver=40754136);


--
-- Name: app_shared_state; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_shared_state (
    key text NOT NULL,
    value jsonb DEFAULT '{}'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.app_shared_state ALTER COLUMN key SET (pg_attver=50118984);
ALTER TABLE ONLY public.app_shared_state ALTER COLUMN value SET (pg_attver=50118984);
ALTER TABLE ONLY public.app_shared_state ALTER COLUMN updated_at SET (pg_attver=50118984);


--
-- Name: audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_logs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid,
    action character varying(150) NOT NULL,
    module character varying(80) NOT NULL,
    target_table character varying(80),
    target_id uuid,
    old_data jsonb,
    new_data jsonb,
    ip_address character varying(50),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.audit_logs ALTER COLUMN id SET (pg_attver=30498880);
ALTER TABLE ONLY public.audit_logs ALTER COLUMN user_id SET (pg_attver=30498880);
ALTER TABLE ONLY public.audit_logs ALTER COLUMN action SET (pg_attver=30498880);
ALTER TABLE ONLY public.audit_logs ALTER COLUMN module SET (pg_attver=30498880);
ALTER TABLE ONLY public.audit_logs ALTER COLUMN target_table SET (pg_attver=30498880);
ALTER TABLE ONLY public.audit_logs ALTER COLUMN target_id SET (pg_attver=30498880);
ALTER TABLE ONLY public.audit_logs ALTER COLUMN old_data SET (pg_attver=30498880);
ALTER TABLE ONLY public.audit_logs ALTER COLUMN new_data SET (pg_attver=30498880);
ALTER TABLE ONLY public.audit_logs ALTER COLUMN ip_address SET (pg_attver=30498880);
ALTER TABLE ONLY public.audit_logs ALTER COLUMN created_at SET (pg_attver=30498880);


--
-- Name: berth_assignments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.berth_assignments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    vessel_call_id uuid NOT NULL,
    berth_id uuid NOT NULL,
    assigned_by uuid,
    assigned_at timestamp with time zone DEFAULT now() NOT NULL,
    start_at timestamp with time zone,
    end_at timestamp with time zone
);
ALTER TABLE ONLY public.berth_assignments ALTER COLUMN id SET (pg_attver=30517312);
ALTER TABLE ONLY public.berth_assignments ALTER COLUMN vessel_call_id SET (pg_attver=30517312);
ALTER TABLE ONLY public.berth_assignments ALTER COLUMN berth_id SET (pg_attver=30517312);
ALTER TABLE ONLY public.berth_assignments ALTER COLUMN assigned_by SET (pg_attver=30517312);
ALTER TABLE ONLY public.berth_assignments ALTER COLUMN assigned_at SET (pg_attver=30517312);
ALTER TABLE ONLY public.berth_assignments ALTER COLUMN start_at SET (pg_attver=30517312);
ALTER TABLE ONLY public.berth_assignments ALTER COLUMN end_at SET (pg_attver=30517312);


--
-- Name: berth_performance_snapshots; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.berth_performance_snapshots (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    berth_id uuid NOT NULL,
    vessel_call_id uuid,
    snapshot_date date NOT NULL,
    total_containers_handled integer DEFAULT 0 NOT NULL,
    working_hours numeric(8,2),
    productivity_per_hour numeric(8,2)
);
ALTER TABLE ONLY public.berth_performance_snapshots ALTER COLUMN id SET (pg_attver=30528600);
ALTER TABLE ONLY public.berth_performance_snapshots ALTER COLUMN berth_id SET (pg_attver=30528600);
ALTER TABLE ONLY public.berth_performance_snapshots ALTER COLUMN vessel_call_id SET (pg_attver=30528600);
ALTER TABLE ONLY public.berth_performance_snapshots ALTER COLUMN snapshot_date SET (pg_attver=30528600);
ALTER TABLE ONLY public.berth_performance_snapshots ALTER COLUMN total_containers_handled SET (pg_attver=30528600);
ALTER TABLE ONLY public.berth_performance_snapshots ALTER COLUMN working_hours SET (pg_attver=30528600);
ALTER TABLE ONLY public.berth_performance_snapshots ALTER COLUMN productivity_per_hour SET (pg_attver=30528600);


--
-- Name: berths; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.berths (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(50) NOT NULL,
    name character varying(150) NOT NULL,
    length_meter numeric(10,2),
    max_draft_meter numeric(10,2),
    status public.berth_status DEFAULT 'available'::public.berth_status NOT NULL
);
ALTER TABLE ONLY public.berths ALTER COLUMN id SET (pg_attver=30544128);
ALTER TABLE ONLY public.berths ALTER COLUMN code SET (pg_attver=30544128);
ALTER TABLE ONLY public.berths ALTER COLUMN name SET (pg_attver=30544128);
ALTER TABLE ONLY public.berths ALTER COLUMN length_meter SET (pg_attver=30544128);
ALTER TABLE ONLY public.berths ALTER COLUMN max_draft_meter SET (pg_attver=30544128);
ALTER TABLE ONLY public.berths ALTER COLUMN status SET (pg_attver=30544128);


--
-- Name: bills_of_lading; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bills_of_lading (
    id character varying NOT NULL,
    bl_number character varying,
    shipping_line_id uuid,
    voyage_id character varying,
    shipper_name character varying,
    consignee_name character varying,
    consignee_customer_id character varying,
    port_of_loading character varying,
    port_of_discharge character varying,
    delivery_term character varying,
    bl_release_type public.enum_bills_of_lading_bl_release_type,
    local_charges_amount numeric,
    local_charges_paid boolean,
    payment_transaction_ref character varying,
    is_customs_cleared boolean,
    liner_hold boolean,
    liner_hold_reason character varying,
    package_count integer,
    total_gross_weight numeric,
    cargo_description character varying,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    booking_no character varying,
    carrier_id uuid,
    direction character varying,
    shipper_tax_code character varying,
    consignee_tax_code character varying,
    notify_party character varying,
    vessel_name character varying,
    voyage_number character varying,
    pol character varying,
    pod character varying,
    shipped_on_board_date timestamp with time zone,
    confirmation_deadline timestamp with time zone,
    freight_status character varying,
    status character varying,
    containers jsonb,
    draft_version integer,
    qr_data text,
    bl_type character varying,
    package_unit character varying,
    measurement_cbm numeric,
    freight_amount_usd numeric,
    freight_paid boolean DEFAULT false,
    freight_payment_status character varying,
    local_charges_status character varying,
    source_type character varying,
    source_reference character varying,
    issue_date timestamp with time zone,
    attached_files jsonb DEFAULT '{}'::jsonb,
    consignee_hold boolean DEFAULT false,
    consignee_hold_reason text,
    is_customs_hold boolean DEFAULT false,
    is_carrier_hold boolean DEFAULT false,
    in_manifest boolean DEFAULT false,
    vessel_id uuid,
    shipper_company_id uuid,
    consignee_company_id uuid
);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN id SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN bl_number SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN shipping_line_id SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN voyage_id SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN shipper_name SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN consignee_name SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN consignee_customer_id SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN port_of_loading SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN port_of_discharge SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN delivery_term SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN bl_release_type SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN local_charges_amount SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN local_charges_paid SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN payment_transaction_ref SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN is_customs_cleared SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN liner_hold SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN liner_hold_reason SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN package_count SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN total_gross_weight SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN cargo_description SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN created_at SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN updated_at SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN booking_no SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN carrier_id SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN direction SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN shipper_tax_code SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN consignee_tax_code SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN notify_party SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN vessel_name SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN voyage_number SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN pol SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN pod SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN shipped_on_board_date SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN confirmation_deadline SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN freight_status SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN status SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN containers SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN draft_version SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN qr_data SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN bl_type SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN package_unit SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN measurement_cbm SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN freight_amount_usd SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN freight_paid SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN freight_payment_status SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN local_charges_status SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN source_type SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN source_reference SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN issue_date SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN attached_files SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN consignee_hold SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN consignee_hold_reason SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN is_customs_hold SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN is_carrier_hold SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN in_manifest SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN vessel_id SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN shipper_company_id SET (pg_attver=40782832);
ALTER TABLE ONLY public.bills_of_lading ALTER COLUMN consignee_company_id SET (pg_attver=40782832);


--
-- Name: bl_containers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bl_containers (
    bl_id character varying NOT NULL,
    container_no character varying NOT NULL,
    seal_no character varying,
    container_type character varying,
    tare_weight_kg numeric,
    gross_weight_kg numeric,
    vgm_kg numeric,
    direction character varying,
    active boolean DEFAULT false
);
ALTER TABLE ONLY public.bl_containers ALTER COLUMN bl_id SET (pg_attver=40841872);
ALTER TABLE ONLY public.bl_containers ALTER COLUMN container_no SET (pg_attver=40841872);
ALTER TABLE ONLY public.bl_containers ALTER COLUMN seal_no SET (pg_attver=40841872);
ALTER TABLE ONLY public.bl_containers ALTER COLUMN container_type SET (pg_attver=40841872);
ALTER TABLE ONLY public.bl_containers ALTER COLUMN tare_weight_kg SET (pg_attver=40841872);
ALTER TABLE ONLY public.bl_containers ALTER COLUMN gross_weight_kg SET (pg_attver=40841872);
ALTER TABLE ONLY public.bl_containers ALTER COLUMN vgm_kg SET (pg_attver=40841872);
ALTER TABLE ONLY public.bl_containers ALTER COLUMN direction SET (pg_attver=40841872);
ALTER TABLE ONLY public.bl_containers ALTER COLUMN active SET (pg_attver=40841872);


--
-- Name: bl_import_batches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bl_import_batches (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_by uuid NOT NULL,
    created_by_name character varying(100),
    bl_file_name character varying(255),
    container_file_name character varying(255),
    bl_file_hash character varying(64) NOT NULL,
    total_rows integer DEFAULT 0 NOT NULL,
    created_count integer DEFAULT 0 NOT NULL,
    updated_count integer DEFAULT 0 NOT NULL,
    skipped_count integer DEFAULT 0 NOT NULL,
    result jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.bl_import_batches ALTER COLUMN id SET (pg_attver=39273464);
ALTER TABLE ONLY public.bl_import_batches ALTER COLUMN created_by SET (pg_attver=39273464);
ALTER TABLE ONLY public.bl_import_batches ALTER COLUMN created_by_name SET (pg_attver=39273464);
ALTER TABLE ONLY public.bl_import_batches ALTER COLUMN bl_file_name SET (pg_attver=39273464);
ALTER TABLE ONLY public.bl_import_batches ALTER COLUMN container_file_name SET (pg_attver=39273464);
ALTER TABLE ONLY public.bl_import_batches ALTER COLUMN bl_file_hash SET (pg_attver=39273464);
ALTER TABLE ONLY public.bl_import_batches ALTER COLUMN total_rows SET (pg_attver=39273464);
ALTER TABLE ONLY public.bl_import_batches ALTER COLUMN created_count SET (pg_attver=39273464);
ALTER TABLE ONLY public.bl_import_batches ALTER COLUMN updated_count SET (pg_attver=39273464);
ALTER TABLE ONLY public.bl_import_batches ALTER COLUMN skipped_count SET (pg_attver=39273464);
ALTER TABLE ONLY public.bl_import_batches ALTER COLUMN result SET (pg_attver=39273464);
ALTER TABLE ONLY public.bl_import_batches ALTER COLUMN created_at SET (pg_attver=39273464);


--
-- Name: bl_post_issuance_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bl_post_issuance_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    import_shipment_id uuid NOT NULL,
    bl_number character varying(100) NOT NULL,
    request_type character varying(30) NOT NULL,
    status character varying(20) DEFAULT 'PENDING'::character varying NOT NULL,
    initiated_by character varying(20) NOT NULL,
    requested_by uuid,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    fee_vnd numeric(14,2) DEFAULT 0 NOT NULL,
    fee_paid boolean DEFAULT false NOT NULL,
    resolution_note text,
    resolved_by uuid,
    resolved_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    original_due_at timestamp with time zone,
    original_returned_at timestamp with time zone,
    reminder_sent_at timestamp with time zone,
    overdue_notified_at timestamp with time zone,
    CONSTRAINT bl_post_issuance_requests_initiated_by_check CHECK (((initiated_by)::text = ANY ((ARRAY['COMPANY'::character varying, 'LINE'::character varying])::text[]))),
    CONSTRAINT bl_post_issuance_requests_request_type_check CHECK (((request_type)::text = ANY ((ARRAY['LOI_RELEASE'::character varying, 'CHANGE_CONSIGNEE'::character varying, 'CHANGE_POD'::character varying, 'SCHEDULE_CHANGE'::character varying])::text[]))),
    CONSTRAINT bl_post_issuance_requests_status_check CHECK (((status)::text = ANY ((ARRAY['PENDING'::character varying, 'APPROVED'::character varying, 'REJECTED'::character varying, 'CANCELLED'::character varying])::text[])))
);
ALTER TABLE ONLY public.bl_post_issuance_requests ALTER COLUMN id SET (pg_attver=39176208);
ALTER TABLE ONLY public.bl_post_issuance_requests ALTER COLUMN import_shipment_id SET (pg_attver=39176208);
ALTER TABLE ONLY public.bl_post_issuance_requests ALTER COLUMN bl_number SET (pg_attver=39176208);
ALTER TABLE ONLY public.bl_post_issuance_requests ALTER COLUMN request_type SET (pg_attver=39176208);
ALTER TABLE ONLY public.bl_post_issuance_requests ALTER COLUMN status SET (pg_attver=39176208);
ALTER TABLE ONLY public.bl_post_issuance_requests ALTER COLUMN initiated_by SET (pg_attver=39176208);
ALTER TABLE ONLY public.bl_post_issuance_requests ALTER COLUMN requested_by SET (pg_attver=39176208);
ALTER TABLE ONLY public.bl_post_issuance_requests ALTER COLUMN payload SET (pg_attver=39176208);
ALTER TABLE ONLY public.bl_post_issuance_requests ALTER COLUMN fee_vnd SET (pg_attver=39176208);
ALTER TABLE ONLY public.bl_post_issuance_requests ALTER COLUMN fee_paid SET (pg_attver=39176208);
ALTER TABLE ONLY public.bl_post_issuance_requests ALTER COLUMN resolution_note SET (pg_attver=39176208);
ALTER TABLE ONLY public.bl_post_issuance_requests ALTER COLUMN resolved_by SET (pg_attver=39176208);
ALTER TABLE ONLY public.bl_post_issuance_requests ALTER COLUMN resolved_at SET (pg_attver=39176208);
ALTER TABLE ONLY public.bl_post_issuance_requests ALTER COLUMN created_at SET (pg_attver=39176208);
ALTER TABLE ONLY public.bl_post_issuance_requests ALTER COLUMN updated_at SET (pg_attver=39176208);
ALTER TABLE ONLY public.bl_post_issuance_requests ALTER COLUMN original_due_at SET (pg_attver=39261168);
ALTER TABLE ONLY public.bl_post_issuance_requests ALTER COLUMN original_returned_at SET (pg_attver=39261608);
ALTER TABLE ONLY public.bl_post_issuance_requests ALTER COLUMN reminder_sent_at SET (pg_attver=39262056);
ALTER TABLE ONLY public.bl_post_issuance_requests ALTER COLUMN overdue_notified_at SET (pg_attver=39262920);


--
-- Name: booking_batch_trips; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.booking_batch_trips (
    batch_id uuid NOT NULL,
    booking_id uuid NOT NULL,
    sequence_number integer NOT NULL,
    CONSTRAINT booking_batch_trips_sequence_number_check CHECK (((sequence_number >= 1) AND (sequence_number <= 50)))
);
ALTER TABLE ONLY public.booking_batch_trips ALTER COLUMN batch_id SET (pg_attver=36764280);
ALTER TABLE ONLY public.booking_batch_trips ALTER COLUMN booking_id SET (pg_attver=36764280);
ALTER TABLE ONLY public.booking_batch_trips ALTER COLUMN sequence_number SET (pg_attver=36764280);


--
-- Name: booking_batches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.booking_batches (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    carrier_id uuid NOT NULL,
    batch_code character varying(80) NOT NULL,
    request_id uuid NOT NULL,
    request_hash character varying(64) NOT NULL,
    booking_type public.booking_type NOT NULL,
    cargo_type character varying(50) NOT NULL,
    description character varying(1000),
    shared_documents jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_by uuid,
    documents_confirmed_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT booking_batches_shared_documents_check CHECK ((jsonb_typeof(shared_documents) = 'array'::text))
);
ALTER TABLE ONLY public.booking_batches ALTER COLUMN id SET (pg_attver=36720208);
ALTER TABLE ONLY public.booking_batches ALTER COLUMN carrier_id SET (pg_attver=36720208);
ALTER TABLE ONLY public.booking_batches ALTER COLUMN batch_code SET (pg_attver=36720208);
ALTER TABLE ONLY public.booking_batches ALTER COLUMN request_id SET (pg_attver=36720208);
ALTER TABLE ONLY public.booking_batches ALTER COLUMN request_hash SET (pg_attver=36720208);
ALTER TABLE ONLY public.booking_batches ALTER COLUMN booking_type SET (pg_attver=36720208);
ALTER TABLE ONLY public.booking_batches ALTER COLUMN cargo_type SET (pg_attver=36720208);
ALTER TABLE ONLY public.booking_batches ALTER COLUMN description SET (pg_attver=36720208);
ALTER TABLE ONLY public.booking_batches ALTER COLUMN shared_documents SET (pg_attver=36720208);
ALTER TABLE ONLY public.booking_batches ALTER COLUMN created_by SET (pg_attver=36720208);
ALTER TABLE ONLY public.booking_batches ALTER COLUMN documents_confirmed_at SET (pg_attver=36720208);
ALTER TABLE ONLY public.booking_batches ALTER COLUMN created_at SET (pg_attver=36720208);


--
-- Name: booking_containers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.booking_containers (
    booking_id uuid NOT NULL,
    container_id uuid NOT NULL,
    declaration_id uuid,
    container_visit_id uuid
);
ALTER TABLE ONLY public.booking_containers ALTER COLUMN booking_id SET (pg_attver=30559096);
ALTER TABLE ONLY public.booking_containers ALTER COLUMN container_id SET (pg_attver=30559096);
ALTER TABLE ONLY public.booking_containers ALTER COLUMN declaration_id SET (pg_attver=35224656);
ALTER TABLE ONLY public.booking_containers ALTER COLUMN container_visit_id SET (pg_attver=35254128);


--
-- Name: booking_dispatch_outbox; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.booking_dispatch_outbox (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    booking_id uuid NOT NULL,
    driver_id uuid NOT NULL,
    version integer NOT NULL,
    kind text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    published_at timestamp with time zone
);
ALTER TABLE ONLY public.booking_dispatch_outbox ALTER COLUMN id SET (pg_attver=36122608);
ALTER TABLE ONLY public.booking_dispatch_outbox ALTER COLUMN booking_id SET (pg_attver=36122608);
ALTER TABLE ONLY public.booking_dispatch_outbox ALTER COLUMN driver_id SET (pg_attver=36122608);
ALTER TABLE ONLY public.booking_dispatch_outbox ALTER COLUMN version SET (pg_attver=36122608);
ALTER TABLE ONLY public.booking_dispatch_outbox ALTER COLUMN kind SET (pg_attver=36122608);
ALTER TABLE ONLY public.booking_dispatch_outbox ALTER COLUMN created_at SET (pg_attver=36122608);
ALTER TABLE ONLY public.booking_dispatch_outbox ALTER COLUMN published_at SET (pg_attver=36122608);


--
-- Name: booking_dispatch_state; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.booking_dispatch_state (
    booking_id uuid NOT NULL,
    driver_id uuid NOT NULL,
    status text NOT NULL,
    action text NOT NULL,
    arrived_at timestamp with time zone DEFAULT now() NOT NULL,
    ready_at timestamp with time zone,
    called_at timestamp with time zone,
    call_expires_at timestamp with time zone,
    acknowledged_at timestamp with time zone,
    hold_until timestamp with time zone,
    message text,
    version integer DEFAULT 1 NOT NULL,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT booking_dispatch_state_status_check CHECK ((status = ANY (ARRAY['arrived'::text, 'ready'::text, 'called'::text, 'acknowledged'::text, 'withdrawn'::text]))),
    CONSTRAINT booking_dispatch_state_version_check CHECK ((version > 0))
);
ALTER TABLE ONLY public.booking_dispatch_state ALTER COLUMN booking_id SET (pg_attver=36071864);
ALTER TABLE ONLY public.booking_dispatch_state ALTER COLUMN driver_id SET (pg_attver=36071864);
ALTER TABLE ONLY public.booking_dispatch_state ALTER COLUMN status SET (pg_attver=36071864);
ALTER TABLE ONLY public.booking_dispatch_state ALTER COLUMN action SET (pg_attver=36071864);
ALTER TABLE ONLY public.booking_dispatch_state ALTER COLUMN arrived_at SET (pg_attver=36071864);
ALTER TABLE ONLY public.booking_dispatch_state ALTER COLUMN ready_at SET (pg_attver=36071864);
ALTER TABLE ONLY public.booking_dispatch_state ALTER COLUMN called_at SET (pg_attver=36071864);
ALTER TABLE ONLY public.booking_dispatch_state ALTER COLUMN call_expires_at SET (pg_attver=36071864);
ALTER TABLE ONLY public.booking_dispatch_state ALTER COLUMN acknowledged_at SET (pg_attver=36071864);
ALTER TABLE ONLY public.booking_dispatch_state ALTER COLUMN hold_until SET (pg_attver=36071864);
ALTER TABLE ONLY public.booking_dispatch_state ALTER COLUMN message SET (pg_attver=36071864);
ALTER TABLE ONLY public.booking_dispatch_state ALTER COLUMN version SET (pg_attver=36071864);
ALTER TABLE ONLY public.booking_dispatch_state ALTER COLUMN updated_by SET (pg_attver=36071864);
ALTER TABLE ONLY public.booking_dispatch_state ALTER COLUMN updated_at SET (pg_attver=36071864);


--
-- Name: booking_documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.booking_documents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    booking_id uuid NOT NULL,
    booking_operation_id uuid,
    document_type character varying(80) NOT NULL,
    document_number character varying(100),
    file_url character varying(500),
    file_name character varying(255),
    file_size_bytes bigint,
    issuer character varying(100),
    verification_status character varying(50) DEFAULT 'Uploaded'::character varying NOT NULL,
    verified_by uuid,
    verified_at timestamp with time zone,
    rejection_reason text,
    expiry_date timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.booking_documents ALTER COLUMN id SET (pg_attver=36627664);
ALTER TABLE ONLY public.booking_documents ALTER COLUMN booking_id SET (pg_attver=36627664);
ALTER TABLE ONLY public.booking_documents ALTER COLUMN booking_operation_id SET (pg_attver=36627664);
ALTER TABLE ONLY public.booking_documents ALTER COLUMN document_type SET (pg_attver=36627664);
ALTER TABLE ONLY public.booking_documents ALTER COLUMN document_number SET (pg_attver=36627664);
ALTER TABLE ONLY public.booking_documents ALTER COLUMN file_url SET (pg_attver=36627664);
ALTER TABLE ONLY public.booking_documents ALTER COLUMN file_name SET (pg_attver=36627664);
ALTER TABLE ONLY public.booking_documents ALTER COLUMN file_size_bytes SET (pg_attver=36627664);
ALTER TABLE ONLY public.booking_documents ALTER COLUMN issuer SET (pg_attver=36627664);
ALTER TABLE ONLY public.booking_documents ALTER COLUMN verification_status SET (pg_attver=36627664);
ALTER TABLE ONLY public.booking_documents ALTER COLUMN verified_by SET (pg_attver=36627664);
ALTER TABLE ONLY public.booking_documents ALTER COLUMN verified_at SET (pg_attver=36627664);
ALTER TABLE ONLY public.booking_documents ALTER COLUMN rejection_reason SET (pg_attver=36627664);
ALTER TABLE ONLY public.booking_documents ALTER COLUMN expiry_date SET (pg_attver=36627664);
ALTER TABLE ONLY public.booking_documents ALTER COLUMN created_at SET (pg_attver=36627664);
ALTER TABLE ONLY public.booking_documents ALTER COLUMN updated_at SET (pg_attver=36627664);


--
-- Name: booking_operations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.booking_operations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    booking_id uuid NOT NULL,
    operation_type character varying(50) NOT NULL,
    sequence_number integer DEFAULT 1 NOT NULL,
    expected_gate_direction character varying(20) NOT NULL,
    status character varying(50) DEFAULT 'PendingVerification'::character varying NOT NULL,
    container_id uuid,
    container_number character varying(20) NOT NULL,
    container_iso_size character varying(10) DEFAULT '20GP'::character varying,
    cargo_status character varying(20) DEFAULT 'Loaded'::character varying NOT NULL,
    cargo_type character varying(50) DEFAULT 'General'::character varying NOT NULL,
    carrier_booking_number character varying(100),
    bill_of_lading_number character varying(100),
    delivery_order_number character varying(100),
    customs_declaration_number character varying(100),
    seal_number character varying(50),
    gross_weight_kg numeric(12,2),
    temperature_setpoint numeric(5,2),
    temperature_unit character varying(5) DEFAULT 'C'::character varying,
    un_number character varying(20),
    dg_class character varying(20),
    special_handling_requirements text,
    verification_status character varying(50) DEFAULT 'Pending'::character varying NOT NULL,
    verified_by uuid,
    verified_at timestamp with time zone,
    verification_notes text,
    eir_number character varying(100),
    eir_issued_at timestamp with time zone,
    container_condition character varying(100) DEFAULT 'Good'::character varying,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN id SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN booking_id SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN operation_type SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN sequence_number SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN expected_gate_direction SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN status SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN container_id SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN container_number SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN container_iso_size SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN cargo_status SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN cargo_type SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN carrier_booking_number SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN bill_of_lading_number SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN delivery_order_number SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN customs_declaration_number SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN seal_number SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN gross_weight_kg SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN temperature_setpoint SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN temperature_unit SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN un_number SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN dg_class SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN special_handling_requirements SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN verification_status SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN verified_by SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN verified_at SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN verification_notes SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN eir_number SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN eir_issued_at SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN container_condition SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN created_at SET (pg_attver=36566816);
ALTER TABLE ONLY public.booking_operations ALTER COLUMN updated_at SET (pg_attver=36566816);


--
-- Name: booking_storage_notice_deliveries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.booking_storage_notice_deliveries (
    booking_id uuid NOT NULL,
    container_visit_id uuid NOT NULL,
    user_id uuid NOT NULL,
    notice_key character varying(32) NOT NULL,
    booking_date date NOT NULL,
    sent_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT booking_storage_notice_deliveries_notice_key_check CHECK (((notice_key)::text = ANY ((ARRAY['EXPIRING'::character varying, 'OVERDUE'::character varying, 'NO_RESPONSE_1D'::character varying, 'ESCALATED_3D'::character varying])::text[])))
);
ALTER TABLE ONLY public.booking_storage_notice_deliveries ALTER COLUMN booking_id SET (pg_attver=38966776);
ALTER TABLE ONLY public.booking_storage_notice_deliveries ALTER COLUMN container_visit_id SET (pg_attver=38966776);
ALTER TABLE ONLY public.booking_storage_notice_deliveries ALTER COLUMN user_id SET (pg_attver=38966776);
ALTER TABLE ONLY public.booking_storage_notice_deliveries ALTER COLUMN notice_key SET (pg_attver=38966776);
ALTER TABLE ONLY public.booking_storage_notice_deliveries ALTER COLUMN booking_date SET (pg_attver=38966776);
ALTER TABLE ONLY public.booking_storage_notice_deliveries ALTER COLUMN sent_at SET (pg_attver=38966776);


--
-- Name: bookings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bookings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    carrier_id uuid NOT NULL,
    driver_id uuid,
    truck_id uuid,
    booking_code character varying(80) NOT NULL,
    booking_type public.booking_type NOT NULL,
    status public.booking_status DEFAULT 'pending'::public.booking_status NOT NULL,
    appointment_start timestamp with time zone NOT NULL,
    appointment_end timestamp with time zone NOT NULL,
    approved_by uuid,
    approved_at timestamp with time zone,
    rejected_reason text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    canceled_at timestamp with time zone,
    vehicle_plate character varying(50),
    vehicle_id uuid,
    driver_name character varying(250),
    valid_from timestamp with time zone,
    valid_to timestamp with time zone,
    gate_type character varying(30),
    description text,
    is_combined boolean DEFAULT false NOT NULL,
    trip_status character varying(50) DEFAULT 'Scheduled'::character varying NOT NULL,
    customer_id uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    vehicle_snapshot jsonb,
    driver_snapshot jsonb,
    trailer_number text,
    is_reefer_power_required boolean DEFAULT false NOT NULL,
    target_temperature numeric,
    temperature_unit character varying,
    temp_tolerance numeric,
    reefer_plug_id uuid,
    reefer_plug_code character varying,
    reefer_power_status character varying,
    required_power_kw numeric
);
ALTER TABLE ONLY public.bookings ALTER COLUMN id SET (pg_attver=30566440);
ALTER TABLE ONLY public.bookings ALTER COLUMN carrier_id SET (pg_attver=30566440);
ALTER TABLE ONLY public.bookings ALTER COLUMN driver_id SET (pg_attver=30566440);
ALTER TABLE ONLY public.bookings ALTER COLUMN truck_id SET (pg_attver=30566440);
ALTER TABLE ONLY public.bookings ALTER COLUMN booking_code SET (pg_attver=30566440);
ALTER TABLE ONLY public.bookings ALTER COLUMN booking_type SET (pg_attver=30566440);
ALTER TABLE ONLY public.bookings ALTER COLUMN status SET (pg_attver=30566440);
ALTER TABLE ONLY public.bookings ALTER COLUMN appointment_start SET (pg_attver=30566440);
ALTER TABLE ONLY public.bookings ALTER COLUMN appointment_end SET (pg_attver=30566440);
ALTER TABLE ONLY public.bookings ALTER COLUMN approved_by SET (pg_attver=30566440);
ALTER TABLE ONLY public.bookings ALTER COLUMN approved_at SET (pg_attver=30566440);
ALTER TABLE ONLY public.bookings ALTER COLUMN rejected_reason SET (pg_attver=30566440);
ALTER TABLE ONLY public.bookings ALTER COLUMN created_by SET (pg_attver=30566440);
ALTER TABLE ONLY public.bookings ALTER COLUMN created_at SET (pg_attver=30566440);
ALTER TABLE ONLY public.bookings ALTER COLUMN canceled_at SET (pg_attver=30566440);
ALTER TABLE ONLY public.bookings ALTER COLUMN vehicle_plate SET (pg_attver=35332200);
ALTER TABLE ONLY public.bookings ALTER COLUMN vehicle_id SET (pg_attver=35340416);
ALTER TABLE ONLY public.bookings ALTER COLUMN driver_name SET (pg_attver=35340848);
ALTER TABLE ONLY public.bookings ALTER COLUMN valid_from SET (pg_attver=35341280);
ALTER TABLE ONLY public.bookings ALTER COLUMN valid_to SET (pg_attver=35341712);
ALTER TABLE ONLY public.bookings ALTER COLUMN gate_type SET (pg_attver=35342144);
ALTER TABLE ONLY public.bookings ALTER COLUMN description SET (pg_attver=35342576);
ALTER TABLE ONLY public.bookings ALTER COLUMN is_combined SET (pg_attver=36557888);
ALTER TABLE ONLY public.bookings ALTER COLUMN trip_status SET (pg_attver=36559144);
ALTER TABLE ONLY public.bookings ALTER COLUMN customer_id SET (pg_attver=36560920);
ALTER TABLE ONLY public.bookings ALTER COLUMN updated_at SET (pg_attver=36561352);
ALTER TABLE ONLY public.bookings ALTER COLUMN vehicle_snapshot SET (pg_attver=36691928);
ALTER TABLE ONLY public.bookings ALTER COLUMN driver_snapshot SET (pg_attver=36692392);
ALTER TABLE ONLY public.bookings ALTER COLUMN trailer_number SET (pg_attver=36692832);
ALTER TABLE ONLY public.bookings ALTER COLUMN is_reefer_power_required SET (pg_attver=40859704);
ALTER TABLE ONLY public.bookings ALTER COLUMN target_temperature SET (pg_attver=40883096);
ALTER TABLE ONLY public.bookings ALTER COLUMN temperature_unit SET (pg_attver=40883720);
ALTER TABLE ONLY public.bookings ALTER COLUMN temp_tolerance SET (pg_attver=40884344);
ALTER TABLE ONLY public.bookings ALTER COLUMN reefer_plug_id SET (pg_attver=40884968);
ALTER TABLE ONLY public.bookings ALTER COLUMN reefer_plug_code SET (pg_attver=40885664);
ALTER TABLE ONLY public.bookings ALTER COLUMN reefer_power_status SET (pg_attver=40886312);
ALTER TABLE ONLY public.bookings ALTER COLUMN required_power_kw SET (pg_attver=40886936);


--
-- Name: COLUMN bookings.vehicle_snapshot; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.bookings.vehicle_snapshot IS 'Server-captured vehicle profile at assignment time, excluding payload. NULL for legacy bookings without a captured profile.';


--
-- Name: COLUMN bookings.driver_snapshot; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.bookings.driver_snapshot IS 'Server-captured assigned driver profile; original document keys, never expiring signed URLs.';


--
-- Name: cargo_notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cargo_notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    recipient_user_id uuid,
    recipient_company_id uuid,
    company_tax_code character varying,
    recipient_role character varying,
    event_type character varying,
    direction character varying,
    priority character varying,
    title character varying,
    message text,
    data jsonb,
    action_type character varying,
    action_label character varying,
    action_url text,
    document_type character varying,
    document_id character varying,
    dedup_key character varying,
    is_read boolean DEFAULT false,
    read_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);
ALTER TABLE ONLY public.cargo_notifications ALTER COLUMN id SET (pg_attver=40900296);
ALTER TABLE ONLY public.cargo_notifications ALTER COLUMN recipient_user_id SET (pg_attver=40900296);
ALTER TABLE ONLY public.cargo_notifications ALTER COLUMN recipient_company_id SET (pg_attver=40900296);
ALTER TABLE ONLY public.cargo_notifications ALTER COLUMN company_tax_code SET (pg_attver=40900296);
ALTER TABLE ONLY public.cargo_notifications ALTER COLUMN recipient_role SET (pg_attver=40900296);
ALTER TABLE ONLY public.cargo_notifications ALTER COLUMN event_type SET (pg_attver=40900296);
ALTER TABLE ONLY public.cargo_notifications ALTER COLUMN direction SET (pg_attver=40900296);
ALTER TABLE ONLY public.cargo_notifications ALTER COLUMN priority SET (pg_attver=40900296);
ALTER TABLE ONLY public.cargo_notifications ALTER COLUMN title SET (pg_attver=40900296);
ALTER TABLE ONLY public.cargo_notifications ALTER COLUMN message SET (pg_attver=40900296);
ALTER TABLE ONLY public.cargo_notifications ALTER COLUMN data SET (pg_attver=40900296);
ALTER TABLE ONLY public.cargo_notifications ALTER COLUMN action_type SET (pg_attver=40900296);
ALTER TABLE ONLY public.cargo_notifications ALTER COLUMN action_label SET (pg_attver=40900296);
ALTER TABLE ONLY public.cargo_notifications ALTER COLUMN action_url SET (pg_attver=40900296);
ALTER TABLE ONLY public.cargo_notifications ALTER COLUMN document_type SET (pg_attver=40900296);
ALTER TABLE ONLY public.cargo_notifications ALTER COLUMN document_id SET (pg_attver=40900296);
ALTER TABLE ONLY public.cargo_notifications ALTER COLUMN dedup_key SET (pg_attver=40900296);
ALTER TABLE ONLY public.cargo_notifications ALTER COLUMN is_read SET (pg_attver=40900296);
ALTER TABLE ONLY public.cargo_notifications ALTER COLUMN read_at SET (pg_attver=40900296);
ALTER TABLE ONLY public.cargo_notifications ALTER COLUMN created_at SET (pg_attver=40900296);
ALTER TABLE ONLY public.cargo_notifications ALTER COLUMN updated_at SET (pg_attver=40900296);


--
-- Name: cargo_reminders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cargo_reminders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    recipient_company_id uuid,
    company_tax_code character varying,
    target_type character varying,
    target_id character varying,
    milestone character varying,
    due_at timestamp with time zone,
    remind_at timestamp with time zone,
    status character varying,
    title character varying,
    message text,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);
ALTER TABLE ONLY public.cargo_reminders ALTER COLUMN id SET (pg_attver=40937400);
ALTER TABLE ONLY public.cargo_reminders ALTER COLUMN recipient_company_id SET (pg_attver=40937400);
ALTER TABLE ONLY public.cargo_reminders ALTER COLUMN company_tax_code SET (pg_attver=40937400);
ALTER TABLE ONLY public.cargo_reminders ALTER COLUMN target_type SET (pg_attver=40937400);
ALTER TABLE ONLY public.cargo_reminders ALTER COLUMN target_id SET (pg_attver=40937400);
ALTER TABLE ONLY public.cargo_reminders ALTER COLUMN milestone SET (pg_attver=40937400);
ALTER TABLE ONLY public.cargo_reminders ALTER COLUMN due_at SET (pg_attver=40937400);
ALTER TABLE ONLY public.cargo_reminders ALTER COLUMN remind_at SET (pg_attver=40937400);
ALTER TABLE ONLY public.cargo_reminders ALTER COLUMN status SET (pg_attver=40937400);
ALTER TABLE ONLY public.cargo_reminders ALTER COLUMN title SET (pg_attver=40937400);
ALTER TABLE ONLY public.cargo_reminders ALTER COLUMN message SET (pg_attver=40937400);
ALTER TABLE ONLY public.cargo_reminders ALTER COLUMN created_at SET (pg_attver=40937400);
ALTER TABLE ONLY public.cargo_reminders ALTER COLUMN updated_at SET (pg_attver=40937400);


--
-- Name: carrier_users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.carrier_users (
    carrier_id uuid NOT NULL,
    user_id uuid NOT NULL
);
ALTER TABLE ONLY public.carrier_users ALTER COLUMN carrier_id SET (pg_attver=30631368);
ALTER TABLE ONLY public.carrier_users ALTER COLUMN user_id SET (pg_attver=30631368);


--
-- Name: carriers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.carriers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_name character varying(200) NOT NULL,
    tax_code character varying(50),
    address text,
    phone character varying(30),
    email character varying(150),
    contact_person character varying(150),
    status public.company_status DEFAULT 'active'::public.company_status NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.carriers ALTER COLUMN id SET (pg_attver=30643528);
ALTER TABLE ONLY public.carriers ALTER COLUMN company_name SET (pg_attver=30643528);
ALTER TABLE ONLY public.carriers ALTER COLUMN tax_code SET (pg_attver=30643528);
ALTER TABLE ONLY public.carriers ALTER COLUMN address SET (pg_attver=30643528);
ALTER TABLE ONLY public.carriers ALTER COLUMN phone SET (pg_attver=30643528);
ALTER TABLE ONLY public.carriers ALTER COLUMN email SET (pg_attver=30643528);
ALTER TABLE ONLY public.carriers ALTER COLUMN contact_person SET (pg_attver=30643528);
ALTER TABLE ONLY public.carriers ALTER COLUMN status SET (pg_attver=30643528);
ALTER TABLE ONLY public.carriers ALTER COLUMN created_at SET (pg_attver=30643528);


--
-- Name: charge_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.charge_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    carrier_id uuid NOT NULL,
    container_id uuid,
    booking_id uuid,
    service_price_id uuid,
    surcharge_id uuid,
    lift_operation_id uuid,
    description text NOT NULL,
    quantity numeric(12,2) DEFAULT 1 NOT NULL,
    unit_price numeric(12,2) NOT NULL,
    amount numeric(12,2) NOT NULL,
    charged_at timestamp with time zone DEFAULT now() NOT NULL,
    invoice_id uuid
);
ALTER TABLE ONLY public.charge_items ALTER COLUMN id SET (pg_attver=30662832);
ALTER TABLE ONLY public.charge_items ALTER COLUMN carrier_id SET (pg_attver=30662832);
ALTER TABLE ONLY public.charge_items ALTER COLUMN container_id SET (pg_attver=30662832);
ALTER TABLE ONLY public.charge_items ALTER COLUMN booking_id SET (pg_attver=30662832);
ALTER TABLE ONLY public.charge_items ALTER COLUMN service_price_id SET (pg_attver=30662832);
ALTER TABLE ONLY public.charge_items ALTER COLUMN surcharge_id SET (pg_attver=30662832);
ALTER TABLE ONLY public.charge_items ALTER COLUMN lift_operation_id SET (pg_attver=30662832);
ALTER TABLE ONLY public.charge_items ALTER COLUMN description SET (pg_attver=30662832);
ALTER TABLE ONLY public.charge_items ALTER COLUMN quantity SET (pg_attver=30662832);
ALTER TABLE ONLY public.charge_items ALTER COLUMN unit_price SET (pg_attver=30662832);
ALTER TABLE ONLY public.charge_items ALTER COLUMN amount SET (pg_attver=30662832);
ALTER TABLE ONLY public.charge_items ALTER COLUMN charged_at SET (pg_attver=30662832);
ALTER TABLE ONLY public.charge_items ALTER COLUMN invoice_id SET (pg_attver=30662832);


--
-- Name: container_cargo_types; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.container_cargo_types (
    code public.cargo_type NOT NULL,
    name_vi character varying(100) NOT NULL,
    requires_power boolean DEFAULT false NOT NULL,
    sort_order integer NOT NULL
);
ALTER TABLE ONLY public.container_cargo_types ALTER COLUMN code SET (pg_attver=34812608);
ALTER TABLE ONLY public.container_cargo_types ALTER COLUMN name_vi SET (pg_attver=34812608);
ALTER TABLE ONLY public.container_cargo_types ALTER COLUMN requires_power SET (pg_attver=34812608);
ALTER TABLE ONLY public.container_cargo_types ALTER COLUMN sort_order SET (pg_attver=34812608);


--
-- Name: container_confirmation_audits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.container_confirmation_audits (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    booking_id uuid NOT NULL,
    container_id uuid NOT NULL,
    driver_id uuid NOT NULL,
    condition character varying(30) NOT NULL,
    notes character varying(1000),
    container_status_after character varying(50) NOT NULL,
    confirmed_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.container_confirmation_audits ALTER COLUMN id SET (pg_attver=36338264);
ALTER TABLE ONLY public.container_confirmation_audits ALTER COLUMN booking_id SET (pg_attver=36338264);
ALTER TABLE ONLY public.container_confirmation_audits ALTER COLUMN container_id SET (pg_attver=36338264);
ALTER TABLE ONLY public.container_confirmation_audits ALTER COLUMN driver_id SET (pg_attver=36338264);
ALTER TABLE ONLY public.container_confirmation_audits ALTER COLUMN condition SET (pg_attver=36338264);
ALTER TABLE ONLY public.container_confirmation_audits ALTER COLUMN notes SET (pg_attver=36338264);
ALTER TABLE ONLY public.container_confirmation_audits ALTER COLUMN container_status_after SET (pg_attver=36338264);
ALTER TABLE ONLY public.container_confirmation_audits ALTER COLUMN confirmed_at SET (pg_attver=36338264);
ALTER TABLE ONLY public.container_confirmation_audits ALTER COLUMN created_at SET (pg_attver=36338264);


--
-- Name: container_damage_reports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.container_damage_reports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    container_id uuid NOT NULL,
    reported_by uuid,
    description text NOT NULL,
    image_url text,
    severity public.severity_level DEFAULT 'medium'::public.severity_level NOT NULL,
    reported_at timestamp with time zone DEFAULT now() NOT NULL,
    container_visit_id uuid,
    eir_transaction_id uuid,
    component_code character varying(50),
    damage_type character varying(80),
    length_cm numeric(10,2),
    width_cm numeric(10,2),
    height_cm numeric(10,2)
);
ALTER TABLE ONLY public.container_damage_reports ALTER COLUMN id SET (pg_attver=30688384);
ALTER TABLE ONLY public.container_damage_reports ALTER COLUMN container_id SET (pg_attver=30688384);
ALTER TABLE ONLY public.container_damage_reports ALTER COLUMN reported_by SET (pg_attver=30688384);
ALTER TABLE ONLY public.container_damage_reports ALTER COLUMN description SET (pg_attver=30688384);
ALTER TABLE ONLY public.container_damage_reports ALTER COLUMN image_url SET (pg_attver=30688384);
ALTER TABLE ONLY public.container_damage_reports ALTER COLUMN severity SET (pg_attver=30688384);
ALTER TABLE ONLY public.container_damage_reports ALTER COLUMN reported_at SET (pg_attver=30688384);
ALTER TABLE ONLY public.container_damage_reports ALTER COLUMN container_visit_id SET (pg_attver=30688384);
ALTER TABLE ONLY public.container_damage_reports ALTER COLUMN eir_transaction_id SET (pg_attver=30688384);
ALTER TABLE ONLY public.container_damage_reports ALTER COLUMN component_code SET (pg_attver=30688384);
ALTER TABLE ONLY public.container_damage_reports ALTER COLUMN damage_type SET (pg_attver=30688384);
ALTER TABLE ONLY public.container_damage_reports ALTER COLUMN length_cm SET (pg_attver=30688384);
ALTER TABLE ONLY public.container_damage_reports ALTER COLUMN width_cm SET (pg_attver=30688384);
ALTER TABLE ONLY public.container_damage_reports ALTER COLUMN height_cm SET (pg_attver=30688384);


--
-- Name: container_declarations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.container_declarations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    container_id uuid NOT NULL,
    declared_by uuid,
    carrier_id uuid,
    load_status character varying(20) NOT NULL,
    cargo_type public.cargo_type,
    gross_weight_kg numeric(12,2),
    required_power_kw numeric(12,2),
    customer_name character varying(250),
    seal_number character varying(100),
    import_batch_id uuid,
    source_row_number integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT container_declarations_check CHECK (((required_power_kw IS NULL) OR ((cargo_type = 'reefer'::public.cargo_type) AND (required_power_kw > (0)::numeric)))),
    CONSTRAINT container_declarations_gross_weight_kg_check CHECK ((gross_weight_kg >= (0)::numeric)),
    CONSTRAINT container_declarations_load_status_check CHECK (((load_status)::text = ANY ((ARRAY['full'::character varying, 'empty'::character varying, 'unknown'::character varying])::text[])))
);
ALTER TABLE ONLY public.container_declarations ALTER COLUMN id SET (pg_attver=34939592);
ALTER TABLE ONLY public.container_declarations ALTER COLUMN container_id SET (pg_attver=34939592);
ALTER TABLE ONLY public.container_declarations ALTER COLUMN declared_by SET (pg_attver=34939592);
ALTER TABLE ONLY public.container_declarations ALTER COLUMN carrier_id SET (pg_attver=34939592);
ALTER TABLE ONLY public.container_declarations ALTER COLUMN load_status SET (pg_attver=34939592);
ALTER TABLE ONLY public.container_declarations ALTER COLUMN cargo_type SET (pg_attver=34939592);
ALTER TABLE ONLY public.container_declarations ALTER COLUMN gross_weight_kg SET (pg_attver=34939592);
ALTER TABLE ONLY public.container_declarations ALTER COLUMN required_power_kw SET (pg_attver=34939592);
ALTER TABLE ONLY public.container_declarations ALTER COLUMN customer_name SET (pg_attver=34939592);
ALTER TABLE ONLY public.container_declarations ALTER COLUMN seal_number SET (pg_attver=34939592);
ALTER TABLE ONLY public.container_declarations ALTER COLUMN import_batch_id SET (pg_attver=34939592);
ALTER TABLE ONLY public.container_declarations ALTER COLUMN source_row_number SET (pg_attver=34939592);
ALTER TABLE ONLY public.container_declarations ALTER COLUMN created_at SET (pg_attver=34939592);
ALTER TABLE ONLY public.container_declarations ALTER COLUMN updated_at SET (pg_attver=34939592);


--
-- Name: TABLE container_declarations; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.container_declarations IS 'Private per-movement cargo input. Immutable once linked to a booking. Carrier is access scope, not container ownership.';


--
-- Name: container_identity_repairs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.container_identity_repairs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    container_id uuid,
    old_number text NOT NULL,
    new_number text,
    action text NOT NULL,
    reason text NOT NULL,
    before_snapshot jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT container_identity_repairs_action_check CHECK ((action = ANY (ARRAY['checksum_correction'::text, 'quarantine'::text])))
);
ALTER TABLE ONLY public.container_identity_repairs ALTER COLUMN id SET (pg_attver=38808872);
ALTER TABLE ONLY public.container_identity_repairs ALTER COLUMN container_id SET (pg_attver=38808872);
ALTER TABLE ONLY public.container_identity_repairs ALTER COLUMN old_number SET (pg_attver=38808872);
ALTER TABLE ONLY public.container_identity_repairs ALTER COLUMN new_number SET (pg_attver=38808872);
ALTER TABLE ONLY public.container_identity_repairs ALTER COLUMN action SET (pg_attver=38808872);
ALTER TABLE ONLY public.container_identity_repairs ALTER COLUMN reason SET (pg_attver=38808872);
ALTER TABLE ONLY public.container_identity_repairs ALTER COLUMN before_snapshot SET (pg_attver=38808872);
ALTER TABLE ONLY public.container_identity_repairs ALTER COLUMN created_at SET (pg_attver=38808872);


--
-- Name: container_import_batches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.container_import_batches (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    source_type character varying(30) NOT NULL,
    file_name character varying(500) NOT NULL,
    file_size_bytes bigint DEFAULT 0 NOT NULL,
    import_status character varying(20) DEFAULT 'processing'::character varying NOT NULL,
    total_rows integer DEFAULT 0 NOT NULL,
    success_rows integer DEFAULT 0 NOT NULL,
    duplicate_rows integer DEFAULT 0 NOT NULL,
    failed_rows integer DEFAULT 0 NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    CONSTRAINT container_import_batches_import_status_check CHECK (((import_status)::text = ANY (ARRAY[('processing'::character varying)::text, ('completed'::character varying)::text, ('partial'::character varying)::text, ('failed'::character varying)::text]))),
    CONSTRAINT container_import_batches_source_type_check CHECK (((source_type)::text = ANY (ARRAY[('port_vessel'::character varying)::text, ('transport_company'::character varying)::text])))
);
ALTER TABLE ONLY public.container_import_batches ALTER COLUMN id SET (pg_attver=30710864);
ALTER TABLE ONLY public.container_import_batches ALTER COLUMN source_type SET (pg_attver=30710864);
ALTER TABLE ONLY public.container_import_batches ALTER COLUMN file_name SET (pg_attver=30710864);
ALTER TABLE ONLY public.container_import_batches ALTER COLUMN file_size_bytes SET (pg_attver=30710864);
ALTER TABLE ONLY public.container_import_batches ALTER COLUMN import_status SET (pg_attver=30710864);
ALTER TABLE ONLY public.container_import_batches ALTER COLUMN total_rows SET (pg_attver=30710864);
ALTER TABLE ONLY public.container_import_batches ALTER COLUMN success_rows SET (pg_attver=30710864);
ALTER TABLE ONLY public.container_import_batches ALTER COLUMN duplicate_rows SET (pg_attver=30710864);
ALTER TABLE ONLY public.container_import_batches ALTER COLUMN failed_rows SET (pg_attver=30710864);
ALTER TABLE ONLY public.container_import_batches ALTER COLUMN created_by SET (pg_attver=30710864);
ALTER TABLE ONLY public.container_import_batches ALTER COLUMN created_at SET (pg_attver=30710864);
ALTER TABLE ONLY public.container_import_batches ALTER COLUMN completed_at SET (pg_attver=30710864);


--
-- Name: container_import_rows; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.container_import_rows (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    import_batch_id uuid NOT NULL,
    row_number integer NOT NULL,
    normalized_container_no character varying(30),
    result_status character varying(30) NOT NULL,
    container_id uuid,
    container_visit_id uuid,
    raw_data jsonb DEFAULT '{}'::jsonb NOT NULL,
    errors jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT container_import_rows_result_status_check CHECK (((result_status)::text = ANY (ARRAY[('created_master'::character varying)::text, ('created_visit'::character varying)::text, ('updated_visit'::character varying)::text, ('duplicate'::character varying)::text, ('rejected'::character varying)::text])))
);
ALTER TABLE ONLY public.container_import_rows ALTER COLUMN id SET (pg_attver=30753592);
ALTER TABLE ONLY public.container_import_rows ALTER COLUMN import_batch_id SET (pg_attver=30753592);
ALTER TABLE ONLY public.container_import_rows ALTER COLUMN row_number SET (pg_attver=30753592);
ALTER TABLE ONLY public.container_import_rows ALTER COLUMN normalized_container_no SET (pg_attver=30753592);
ALTER TABLE ONLY public.container_import_rows ALTER COLUMN result_status SET (pg_attver=30753592);
ALTER TABLE ONLY public.container_import_rows ALTER COLUMN container_id SET (pg_attver=30753592);
ALTER TABLE ONLY public.container_import_rows ALTER COLUMN container_visit_id SET (pg_attver=30753592);
ALTER TABLE ONLY public.container_import_rows ALTER COLUMN raw_data SET (pg_attver=30753592);
ALTER TABLE ONLY public.container_import_rows ALTER COLUMN errors SET (pg_attver=30753592);
ALTER TABLE ONLY public.container_import_rows ALTER COLUMN created_at SET (pg_attver=30753592);


--
-- Name: container_movements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.container_movements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    container_id uuid NOT NULL,
    movement_type public.movement_type NOT NULL,
    from_slot_id uuid,
    to_slot_id uuid,
    from_area character varying(100),
    to_area character varying(100),
    equipment_id uuid,
    requested_by uuid,
    performed_by uuid,
    started_at timestamp with time zone,
    completed_at timestamp with time zone,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    container_no character varying,
    moved_at timestamp with time zone,
    work_order_id uuid
);
ALTER TABLE ONLY public.container_movements ALTER COLUMN id SET (pg_attver=30786552);
ALTER TABLE ONLY public.container_movements ALTER COLUMN container_id SET (pg_attver=30786552);
ALTER TABLE ONLY public.container_movements ALTER COLUMN movement_type SET (pg_attver=30786552);
ALTER TABLE ONLY public.container_movements ALTER COLUMN from_slot_id SET (pg_attver=30786552);
ALTER TABLE ONLY public.container_movements ALTER COLUMN to_slot_id SET (pg_attver=30786552);
ALTER TABLE ONLY public.container_movements ALTER COLUMN from_area SET (pg_attver=30786552);
ALTER TABLE ONLY public.container_movements ALTER COLUMN to_area SET (pg_attver=30786552);
ALTER TABLE ONLY public.container_movements ALTER COLUMN equipment_id SET (pg_attver=30786552);
ALTER TABLE ONLY public.container_movements ALTER COLUMN requested_by SET (pg_attver=30786552);
ALTER TABLE ONLY public.container_movements ALTER COLUMN performed_by SET (pg_attver=30786552);
ALTER TABLE ONLY public.container_movements ALTER COLUMN started_at SET (pg_attver=30786552);
ALTER TABLE ONLY public.container_movements ALTER COLUMN completed_at SET (pg_attver=30786552);
ALTER TABLE ONLY public.container_movements ALTER COLUMN note SET (pg_attver=30786552);
ALTER TABLE ONLY public.container_movements ALTER COLUMN created_at SET (pg_attver=30786552);
ALTER TABLE ONLY public.container_movements ALTER COLUMN container_no SET (pg_attver=40956504);
ALTER TABLE ONLY public.container_movements ALTER COLUMN moved_at SET (pg_attver=40964664);
ALTER TABLE ONLY public.container_movements ALTER COLUMN work_order_id SET (pg_attver=40965344);


--
-- Name: container_positions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.container_positions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    container_id uuid NOT NULL,
    slot_id uuid NOT NULL,
    placed_by uuid,
    placed_at timestamp with time zone DEFAULT now() NOT NULL,
    removed_at timestamp with time zone,
    is_current boolean DEFAULT true NOT NULL
);
ALTER TABLE ONLY public.container_positions ALTER COLUMN id SET (pg_attver=30806760);
ALTER TABLE ONLY public.container_positions ALTER COLUMN container_id SET (pg_attver=30806760);
ALTER TABLE ONLY public.container_positions ALTER COLUMN slot_id SET (pg_attver=30806760);
ALTER TABLE ONLY public.container_positions ALTER COLUMN placed_by SET (pg_attver=30806760);
ALTER TABLE ONLY public.container_positions ALTER COLUMN placed_at SET (pg_attver=30806760);
ALTER TABLE ONLY public.container_positions ALTER COLUMN removed_at SET (pg_attver=30806760);
ALTER TABLE ONLY public.container_positions ALTER COLUMN is_current SET (pg_attver=30806760);


--
-- Name: container_types; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.container_types (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(50) NOT NULL,
    size public.container_size NOT NULL,
    category public.container_category NOT NULL,
    description text,
    tare_weight_kg numeric(12,2),
    max_gross_weight_kg numeric(12,2),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.container_types ALTER COLUMN id SET (pg_attver=30819448);
ALTER TABLE ONLY public.container_types ALTER COLUMN code SET (pg_attver=30819448);
ALTER TABLE ONLY public.container_types ALTER COLUMN size SET (pg_attver=30819448);
ALTER TABLE ONLY public.container_types ALTER COLUMN category SET (pg_attver=30819448);
ALTER TABLE ONLY public.container_types ALTER COLUMN description SET (pg_attver=30819448);
ALTER TABLE ONLY public.container_types ALTER COLUMN tare_weight_kg SET (pg_attver=30819448);
ALTER TABLE ONLY public.container_types ALTER COLUMN max_gross_weight_kg SET (pg_attver=30819448);
ALTER TABLE ONLY public.container_types ALTER COLUMN created_at SET (pg_attver=30819448);


--
-- Name: container_visit_access; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.container_visit_access (
    container_visit_id uuid NOT NULL,
    carrier_id uuid NOT NULL,
    granted_by uuid,
    granted_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.container_visit_access ALTER COLUMN container_visit_id SET (pg_attver=35281544);
ALTER TABLE ONLY public.container_visit_access ALTER COLUMN carrier_id SET (pg_attver=35281544);
ALTER TABLE ONLY public.container_visit_access ALTER COLUMN granted_by SET (pg_attver=35281544);
ALTER TABLE ONLY public.container_visit_access ALTER COLUMN granted_at SET (pg_attver=35281544);


--
-- Name: container_visits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.container_visits (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    visit_reference character varying(100) NOT NULL,
    container_id uuid NOT NULL,
    booking_id uuid,
    vessel_call_id uuid,
    visit_status character varying(30) DEFAULT 'planned'::character varying NOT NULL,
    load_status character varying(20) DEFAULT 'unknown'::character varying NOT NULL,
    cargo_type public.cargo_type,
    gross_weight_kg numeric(12,2),
    bl_booking_no character varying(150),
    customer_name character varying(250),
    transport_company_name character varying(250),
    valid_to timestamp with time zone,
    started_at timestamp with time zone,
    completed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    source_type character varying(30),
    movement_type character varying(30),
    data_status character varying(30),
    source_reference character varying(150),
    seal_number character varying(100),
    expected_arrival_at timestamp with time zone,
    expected_available_at timestamp with time zone,
    requested_pickup_date date,
    declared_by uuid,
    import_batch_id uuid,
    source_row_number integer,
    requested_service_date date,
    required_power_kw numeric(10,2),
    declaration_id uuid,
    pickup_code text DEFAULT public.yard_new_pickup_code() NOT NULL,
    CONSTRAINT ck_container_visits_data_status CHECK (((data_status)::text = ANY (ARRAY[('pending_verification'::character varying)::text, ('verified'::character varying)::text, ('rejected'::character varying)::text]))),
    CONSTRAINT ck_container_visits_movement_type CHECK (((movement_type IS NULL) OR ((movement_type)::text = ANY (ARRAY[('vessel_discharge'::character varying)::text, ('truck_dropoff'::character varying)::text, ('pickup_request'::character varying)::text])))),
    CONSTRAINT ck_container_visits_source_type CHECK (((source_type IS NULL) OR ((source_type)::text = ANY (ARRAY[('port_vessel'::character varying)::text, ('transport_company'::character varying)::text])))),
    CONSTRAINT ck_visit_required_power CHECK (((required_power_kw IS NULL) OR ((cargo_type = 'reefer'::public.cargo_type) AND (required_power_kw > (0)::numeric)))),
    CONSTRAINT container_visits_check CHECK (((completed_at IS NULL) OR (started_at IS NULL) OR (completed_at >= started_at))),
    CONSTRAINT container_visits_gross_weight_kg_check CHECK (((gross_weight_kg IS NULL) OR (gross_weight_kg >= (0)::numeric))),
    CONSTRAINT container_visits_load_status_check CHECK (((load_status)::text = ANY (ARRAY[('full'::character varying)::text, ('empty'::character varying)::text, ('unknown'::character varying)::text]))),
    CONSTRAINT container_visits_visit_status_check CHECK (((visit_status)::text = ANY (ARRAY[('planned'::character varying)::text, ('active'::character varying)::text, ('completed'::character varying)::text, ('canceled'::character varying)::text])))
);
ALTER TABLE ONLY public.container_visits ALTER COLUMN id SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN visit_reference SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN container_id SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN booking_id SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN vessel_call_id SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN visit_status SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN load_status SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN cargo_type SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN gross_weight_kg SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN bl_booking_no SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN customer_name SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN transport_company_name SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN valid_to SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN started_at SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN completed_at SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN created_at SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN updated_at SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN source_type SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN movement_type SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN data_status SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN source_reference SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN seal_number SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN expected_arrival_at SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN expected_available_at SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN requested_pickup_date SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN declared_by SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN import_batch_id SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN source_row_number SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN requested_service_date SET (pg_attver=30838672);
ALTER TABLE ONLY public.container_visits ALTER COLUMN required_power_kw SET (pg_attver=34828368);
ALTER TABLE ONLY public.container_visits ALTER COLUMN declaration_id SET (pg_attver=35193512);
ALTER TABLE ONLY public.container_visits ALTER COLUMN pickup_code SET (pg_attver=35812056);


--
-- Name: COLUMN container_visits.bl_booking_no; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.container_visits.bl_booking_no IS 'Operational/legacy B/L; no longer collected by declaration API.';


--
-- Name: COLUMN container_visits.movement_type; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.container_visits.movement_type IS 'Legacy operational history. New declarations leave NULL; direction belongs to bookings.booking_type.';


--
-- Name: COLUMN container_visits.source_reference; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.container_visits.source_reference IS 'Legacy reference; no longer accepted by carrier declaration API.';


--
-- Name: COLUMN container_visits.seal_number; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.container_visits.seal_number IS 'Optional carrier-declared seal number for this yard visit; NULL when not supplied. Physical verification and seal changes belong to later operational workflows.';


--
-- Name: COLUMN container_visits.requested_service_date; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.container_visits.requested_service_date IS 'Legacy declaration date. New appointment times belong to bookings.';


--
-- Name: COLUMN container_visits.required_power_kw; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.container_visits.required_power_kw IS 'Công suất điện yêu cầu (kW) cho hàng đông lạnh; NULL nếu chưa khai báo';


--
-- Name: COLUMN container_visits.pickup_code; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.container_visits.pickup_code IS 'Private transferable pickup capability. Never project through shared container lookup. Historical visit_reference stays unchanged.';


--
-- Name: containers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.containers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    carrier_id uuid,
    container_type_id uuid NOT NULL,
    vessel_call_id uuid,
    container_no character varying(30) NOT NULL,
    seal_no character varying(50),
    cargo_type public.cargo_type DEFAULT 'general'::public.cargo_type NOT NULL,
    status public.container_status DEFAULT 'expected'::public.container_status NOT NULL,
    gross_weight_kg numeric(12,2),
    is_reefer boolean DEFAULT false NOT NULL,
    is_dangerous boolean DEFAULT false NOT NULL,
    is_perishable boolean DEFAULT false NOT NULL,
    is_oversized boolean DEFAULT false NOT NULL,
    expected_gate_out_at timestamp with time zone,
    arrived_at timestamp with time zone,
    left_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    required_power_kw numeric(10,2),
    shipping_line_id uuid,
    iso_size_type character varying(4),
    equipment_description character varying(250),
    external_length_mm integer,
    external_width_mm integer,
    external_height_mm integer,
    tare_weight_kg numeric(8,2),
    max_gross_mass_kg numeric(8,2),
    capacity_m3 numeric(7,3),
    manufacturer character varying(150),
    identity_quarantined boolean DEFAULT false NOT NULL,
    CONSTRAINT ck_container_required_power CHECK (((required_power_kw IS NULL) OR ((cargo_type = 'reefer'::public.cargo_type) AND (required_power_kw > (0)::numeric)))),
    CONSTRAINT containers_capacity_m3_check CHECK ((capacity_m3 > (0)::numeric)),
    CONSTRAINT containers_check CHECK ((max_gross_mass_kg > tare_weight_kg)),
    CONSTRAINT containers_external_height_mm_check CHECK (((external_height_mm >= 1) AND (external_height_mm <= 99999))),
    CONSTRAINT containers_external_length_mm_check CHECK (((external_length_mm >= 1) AND (external_length_mm <= 99999))),
    CONSTRAINT containers_external_width_mm_check CHECK (((external_width_mm >= 1) AND (external_width_mm <= 99999))),
    CONSTRAINT containers_iso_size_type_check CHECK (((iso_size_type)::text ~ '^[A-Z0-9]{2}[A-Z][A-Z0-9]$'::text)),
    CONSTRAINT containers_tare_weight_kg_check CHECK ((tare_weight_kg > (0)::numeric))
);
ALTER TABLE ONLY public.containers ALTER COLUMN id SET (pg_attver=30888672);
ALTER TABLE ONLY public.containers ALTER COLUMN carrier_id SET (pg_attver=30888672);
ALTER TABLE ONLY public.containers ALTER COLUMN container_type_id SET (pg_attver=30888672);
ALTER TABLE ONLY public.containers ALTER COLUMN vessel_call_id SET (pg_attver=30888672);
ALTER TABLE ONLY public.containers ALTER COLUMN container_no SET (pg_attver=30888672);
ALTER TABLE ONLY public.containers ALTER COLUMN seal_no SET (pg_attver=30888672);
ALTER TABLE ONLY public.containers ALTER COLUMN cargo_type SET (pg_attver=30888672);
ALTER TABLE ONLY public.containers ALTER COLUMN status SET (pg_attver=30888672);
ALTER TABLE ONLY public.containers ALTER COLUMN gross_weight_kg SET (pg_attver=30888672);
ALTER TABLE ONLY public.containers ALTER COLUMN is_reefer SET (pg_attver=30888672);
ALTER TABLE ONLY public.containers ALTER COLUMN is_dangerous SET (pg_attver=30888672);
ALTER TABLE ONLY public.containers ALTER COLUMN is_perishable SET (pg_attver=30888672);
ALTER TABLE ONLY public.containers ALTER COLUMN is_oversized SET (pg_attver=30888672);
ALTER TABLE ONLY public.containers ALTER COLUMN expected_gate_out_at SET (pg_attver=30888672);
ALTER TABLE ONLY public.containers ALTER COLUMN arrived_at SET (pg_attver=30888672);
ALTER TABLE ONLY public.containers ALTER COLUMN left_at SET (pg_attver=30888672);
ALTER TABLE ONLY public.containers ALTER COLUMN created_at SET (pg_attver=30888672);
ALTER TABLE ONLY public.containers ALTER COLUMN updated_at SET (pg_attver=30888672);
ALTER TABLE ONLY public.containers ALTER COLUMN required_power_kw SET (pg_attver=34828984);
ALTER TABLE ONLY public.containers ALTER COLUMN shipping_line_id SET (pg_attver=37580352);
ALTER TABLE ONLY public.containers ALTER COLUMN iso_size_type SET (pg_attver=37580864);
ALTER TABLE ONLY public.containers ALTER COLUMN equipment_description SET (pg_attver=37581304);
ALTER TABLE ONLY public.containers ALTER COLUMN external_length_mm SET (pg_attver=37581752);
ALTER TABLE ONLY public.containers ALTER COLUMN external_width_mm SET (pg_attver=37582192);
ALTER TABLE ONLY public.containers ALTER COLUMN external_height_mm SET (pg_attver=37582632);
ALTER TABLE ONLY public.containers ALTER COLUMN tare_weight_kg SET (pg_attver=37583072);
ALTER TABLE ONLY public.containers ALTER COLUMN max_gross_mass_kg SET (pg_attver=37583512);
ALTER TABLE ONLY public.containers ALTER COLUMN capacity_m3 SET (pg_attver=37583952);
ALTER TABLE ONLY public.containers ALTER COLUMN manufacturer SET (pg_attver=37584792);
ALTER TABLE ONLY public.containers ALTER COLUMN identity_quarantined SET (pg_attver=38802552);


--
-- Name: TABLE containers; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.containers IS 'Shared physical identity and actual operational state. Legacy cargo columns are retired; use declarations/visits/EIR.';


--
-- Name: COLUMN containers.vessel_call_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.containers.vessel_call_id IS 'LEGACY current-value cache. Visit vessel call is stored in container_visits.';


--
-- Name: COLUMN containers.seal_no; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.containers.seal_no IS 'Current seal projection from the latest declaration; optional, NULL when unknown. Historical seals are retained per visit/EIR.';


--
-- Name: COLUMN containers.gross_weight_kg; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.containers.gross_weight_kg IS 'LEGACY current-value cache. Transaction weight is stored in container_visits/eir_transactions.';


--
-- Name: COLUMN containers.arrived_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.containers.arrived_at IS 'LEGACY current-value cache. Use EIR check-in and container visit timestamps for history.';


--
-- Name: COLUMN containers.left_at; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.containers.left_at IS 'LEGACY current-value cache. Use EIR check-out and container visit timestamps for history.';


--
-- Name: dangerous_goods; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dangerous_goods (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    container_id uuid NOT NULL,
    imo_class character varying(20) NOT NULL,
    un_number character varying(30),
    hazard_level public.severity_level DEFAULT 'medium'::public.severity_level NOT NULL,
    description text
);
ALTER TABLE ONLY public.dangerous_goods ALTER COLUMN id SET (pg_attver=30916928);
ALTER TABLE ONLY public.dangerous_goods ALTER COLUMN container_id SET (pg_attver=30916928);
ALTER TABLE ONLY public.dangerous_goods ALTER COLUMN imo_class SET (pg_attver=30916928);
ALTER TABLE ONLY public.dangerous_goods ALTER COLUMN un_number SET (pg_attver=30916928);
ALTER TABLE ONLY public.dangerous_goods ALTER COLUMN hazard_level SET (pg_attver=30916928);
ALTER TABLE ONLY public.dangerous_goods ALTER COLUMN description SET (pg_attver=30916928);


--
-- Name: delivery_order_containers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.delivery_order_containers (
    delivery_order_id uuid NOT NULL,
    container_no character varying NOT NULL,
    container_type character varying,
    seal_no character varying,
    tare_weight_kg numeric,
    gross_weight_kg numeric,
    cargo_weight_kg numeric,
    temperature_c numeric,
    cargo_description text
);
ALTER TABLE ONLY public.delivery_order_containers ALTER COLUMN delivery_order_id SET (pg_attver=40967768);
ALTER TABLE ONLY public.delivery_order_containers ALTER COLUMN container_no SET (pg_attver=40967768);
ALTER TABLE ONLY public.delivery_order_containers ALTER COLUMN container_type SET (pg_attver=40967768);
ALTER TABLE ONLY public.delivery_order_containers ALTER COLUMN seal_no SET (pg_attver=40967768);
ALTER TABLE ONLY public.delivery_order_containers ALTER COLUMN tare_weight_kg SET (pg_attver=40967768);
ALTER TABLE ONLY public.delivery_order_containers ALTER COLUMN gross_weight_kg SET (pg_attver=40967768);
ALTER TABLE ONLY public.delivery_order_containers ALTER COLUMN cargo_weight_kg SET (pg_attver=40967768);
ALTER TABLE ONLY public.delivery_order_containers ALTER COLUMN temperature_c SET (pg_attver=40967768);
ALTER TABLE ONLY public.delivery_order_containers ALTER COLUMN cargo_description SET (pg_attver=40967768);


--
-- Name: delivery_order_number_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.delivery_order_number_seq
    START WITH 1000
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: delivery_orders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.delivery_orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    do_number character varying,
    bl_number character varying,
    carrier_id uuid,
    consignee_name character varying,
    consignee_tax_code character varying,
    vessel_name character varying,
    voyage_no character varying,
    valid_until timestamp with time zone,
    issued_date timestamp with time zone,
    empty_return_depot character varying,
    containers jsonb,
    status character varying,
    hold_reason text,
    qr_data text,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    free_time_days integer,
    pin_code character varying,
    issued_by character varying,
    release_officer character varying,
    notes text,
    cancelled_at timestamp with time zone,
    cancel_reason text,
    cancelled_by character varying,
    vessel_id uuid,
    consignee_company_id uuid
);
ALTER TABLE ONLY public.delivery_orders ALTER COLUMN id SET (pg_attver=40994416);
ALTER TABLE ONLY public.delivery_orders ALTER COLUMN do_number SET (pg_attver=40994416);
ALTER TABLE ONLY public.delivery_orders ALTER COLUMN bl_number SET (pg_attver=40994416);
ALTER TABLE ONLY public.delivery_orders ALTER COLUMN carrier_id SET (pg_attver=40994416);
ALTER TABLE ONLY public.delivery_orders ALTER COLUMN consignee_name SET (pg_attver=40994416);
ALTER TABLE ONLY public.delivery_orders ALTER COLUMN consignee_tax_code SET (pg_attver=40994416);
ALTER TABLE ONLY public.delivery_orders ALTER COLUMN vessel_name SET (pg_attver=40994416);
ALTER TABLE ONLY public.delivery_orders ALTER COLUMN voyage_no SET (pg_attver=40994416);
ALTER TABLE ONLY public.delivery_orders ALTER COLUMN valid_until SET (pg_attver=40994416);
ALTER TABLE ONLY public.delivery_orders ALTER COLUMN issued_date SET (pg_attver=40994416);
ALTER TABLE ONLY public.delivery_orders ALTER COLUMN empty_return_depot SET (pg_attver=40994416);
ALTER TABLE ONLY public.delivery_orders ALTER COLUMN containers SET (pg_attver=40994416);
ALTER TABLE ONLY public.delivery_orders ALTER COLUMN status SET (pg_attver=40994416);
ALTER TABLE ONLY public.delivery_orders ALTER COLUMN hold_reason SET (pg_attver=40994416);
ALTER TABLE ONLY public.delivery_orders ALTER COLUMN qr_data SET (pg_attver=40994416);
ALTER TABLE ONLY public.delivery_orders ALTER COLUMN created_at SET (pg_attver=40994416);
ALTER TABLE ONLY public.delivery_orders ALTER COLUMN updated_at SET (pg_attver=40994416);
ALTER TABLE ONLY public.delivery_orders ALTER COLUMN free_time_days SET (pg_attver=40994416);
ALTER TABLE ONLY public.delivery_orders ALTER COLUMN pin_code SET (pg_attver=40994416);
ALTER TABLE ONLY public.delivery_orders ALTER COLUMN issued_by SET (pg_attver=40994416);
ALTER TABLE ONLY public.delivery_orders ALTER COLUMN release_officer SET (pg_attver=40994416);
ALTER TABLE ONLY public.delivery_orders ALTER COLUMN notes SET (pg_attver=40994416);
ALTER TABLE ONLY public.delivery_orders ALTER COLUMN cancelled_at SET (pg_attver=40994416);
ALTER TABLE ONLY public.delivery_orders ALTER COLUMN cancel_reason SET (pg_attver=40994416);
ALTER TABLE ONLY public.delivery_orders ALTER COLUMN cancelled_by SET (pg_attver=40994416);
ALTER TABLE ONLY public.delivery_orders ALTER COLUMN vessel_id SET (pg_attver=40994416);
ALTER TABLE ONLY public.delivery_orders ALTER COLUMN consignee_company_id SET (pg_attver=40994416);


--
-- Name: driver_booking_notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.driver_booking_notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    booking_id uuid NOT NULL,
    event_key text NOT NULL,
    title text NOT NULL,
    message text NOT NULL,
    is_read boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.driver_booking_notifications ALTER COLUMN id SET (pg_attver=36005496);
ALTER TABLE ONLY public.driver_booking_notifications ALTER COLUMN user_id SET (pg_attver=36005496);
ALTER TABLE ONLY public.driver_booking_notifications ALTER COLUMN booking_id SET (pg_attver=36005496);
ALTER TABLE ONLY public.driver_booking_notifications ALTER COLUMN event_key SET (pg_attver=36005496);
ALTER TABLE ONLY public.driver_booking_notifications ALTER COLUMN title SET (pg_attver=36005496);
ALTER TABLE ONLY public.driver_booking_notifications ALTER COLUMN message SET (pg_attver=36005496);
ALTER TABLE ONLY public.driver_booking_notifications ALTER COLUMN is_read SET (pg_attver=36005496);
ALTER TABLE ONLY public.driver_booking_notifications ALTER COLUMN created_at SET (pg_attver=36005496);


--
-- Name: driver_route_instructions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.driver_route_instructions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    booking_id uuid NOT NULL,
    driver_id uuid,
    from_gate character varying(80),
    to_block_id uuid,
    route_detail text,
    map_data jsonb,
    issued_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.driver_route_instructions ALTER COLUMN id SET (pg_attver=30959632);
ALTER TABLE ONLY public.driver_route_instructions ALTER COLUMN booking_id SET (pg_attver=30959632);
ALTER TABLE ONLY public.driver_route_instructions ALTER COLUMN driver_id SET (pg_attver=30959632);
ALTER TABLE ONLY public.driver_route_instructions ALTER COLUMN from_gate SET (pg_attver=30959632);
ALTER TABLE ONLY public.driver_route_instructions ALTER COLUMN to_block_id SET (pg_attver=30959632);
ALTER TABLE ONLY public.driver_route_instructions ALTER COLUMN route_detail SET (pg_attver=30959632);
ALTER TABLE ONLY public.driver_route_instructions ALTER COLUMN map_data SET (pg_attver=30959632);
ALTER TABLE ONLY public.driver_route_instructions ALTER COLUMN issued_at SET (pg_attver=30959632);


--
-- Name: driver_route_progress; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.driver_route_progress (
    gate_transaction_id uuid NOT NULL,
    container_id uuid NOT NULL,
    arrived_at timestamp with time zone,
    current_node_id character varying(120),
    destination_key text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.driver_route_progress ALTER COLUMN gate_transaction_id SET (pg_attver=36278872);
ALTER TABLE ONLY public.driver_route_progress ALTER COLUMN container_id SET (pg_attver=36278872);
ALTER TABLE ONLY public.driver_route_progress ALTER COLUMN arrived_at SET (pg_attver=36278872);
ALTER TABLE ONLY public.driver_route_progress ALTER COLUMN current_node_id SET (pg_attver=36278872);
ALTER TABLE ONLY public.driver_route_progress ALTER COLUMN destination_key SET (pg_attver=36278872);
ALTER TABLE ONLY public.driver_route_progress ALTER COLUMN updated_at SET (pg_attver=36278872);


--
-- Name: TABLE driver_route_progress; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.driver_route_progress IS 'Driver arrival scoped to an exact completed Gate In and booking container; never physical gate state.';


--
-- Name: drivers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.drivers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    carrier_id uuid NOT NULL,
    full_name character varying(150) NOT NULL,
    phone character varying(30),
    id_card_number character varying(50),
    license_number character varying(80) NOT NULL,
    photo_url character varying(500),
    id_card_front_url character varying(500),
    license_image_url character varying(500),
    status public.driver_status DEFAULT 'active'::public.driver_status NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    id_card_back_url character varying,
    license_back_image_url character varying,
    id_card_expiry_date timestamp without time zone,
    license_expiry_date timestamp without time zone,
    user_id uuid,
    email character varying
);
ALTER TABLE ONLY public.drivers ALTER COLUMN id SET (pg_attver=30977472);
ALTER TABLE ONLY public.drivers ALTER COLUMN carrier_id SET (pg_attver=30977472);
ALTER TABLE ONLY public.drivers ALTER COLUMN full_name SET (pg_attver=30977472);
ALTER TABLE ONLY public.drivers ALTER COLUMN phone SET (pg_attver=30977472);
ALTER TABLE ONLY public.drivers ALTER COLUMN id_card_number SET (pg_attver=30977472);
ALTER TABLE ONLY public.drivers ALTER COLUMN license_number SET (pg_attver=30977472);
ALTER TABLE ONLY public.drivers ALTER COLUMN photo_url SET (pg_attver=30977472);
ALTER TABLE ONLY public.drivers ALTER COLUMN id_card_front_url SET (pg_attver=30977472);
ALTER TABLE ONLY public.drivers ALTER COLUMN license_image_url SET (pg_attver=30977472);
ALTER TABLE ONLY public.drivers ALTER COLUMN status SET (pg_attver=30977472);
ALTER TABLE ONLY public.drivers ALTER COLUMN created_at SET (pg_attver=30977472);
ALTER TABLE ONLY public.drivers ALTER COLUMN id_card_back_url SET (pg_attver=43104304);
ALTER TABLE ONLY public.drivers ALTER COLUMN license_back_image_url SET (pg_attver=43131152);
ALTER TABLE ONLY public.drivers ALTER COLUMN id_card_expiry_date SET (pg_attver=43131664);
ALTER TABLE ONLY public.drivers ALTER COLUMN license_expiry_date SET (pg_attver=43132424);
ALTER TABLE ONLY public.drivers ALTER COLUMN user_id SET (pg_attver=43132424);
ALTER TABLE ONLY public.drivers ALTER COLUMN email SET (pg_attver=43132424);


--
-- Name: edo_records; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.edo_records AS
 SELECT DISTINCT ON ((upper((c.value ->> 'containerNo'::text)))) (md5(((d.id)::text || upper((c.value ->> 'containerNo'::text)))))::uuid AS id,
    upper((c.value ->> 'containerNo'::text)) AS container_no,
    COALESCE((c.value ->> 'sealNo'::text), ''::text) AS seal_no,
        CASE
            WHEN ((d.status)::text = 'CANCELLED'::text) THEN 'Cancelled'::text
            WHEN (d.valid_until < now()) THEN 'Expired'::text
            ELSE 'Valid'::text
        END AS release_status,
        CASE
            WHEN ((d.status)::text = 'HELD'::text) THEN
            CASE
                WHEN (d.hold_reason ~~* 'customs%'::text) THEN 'CustomsHold'::text
                WHEN (d.hold_reason ~~* 'port%'::text) THEN 'PortHold'::text
                ELSE 'LineHold'::text
            END
            ELSE 'None'::text
        END AS hold_flag,
    COALESCE(d.valid_until, now()) AS expires_at,
        CASE
            WHEN (d.free_time_days IS NULL) THEN NULL::timestamp with time zone
            ELSE (COALESCE(d.issued_date, d.created_at) + make_interval(days => d.free_time_days))
        END AS free_time_until,
    COALESCE(d.created_at, now()) AS created_at
   FROM (public.delivery_orders d
     CROSS JOIN LATERAL jsonb_array_elements(COALESCE(d.containers, '[]'::jsonb)) c(value))
  WHERE (((d.status)::text = ANY ((ARRAY['RELEASED'::character varying, 'HELD'::character varying, 'CANCELLED'::character varying])::text[])) AND (COALESCE((c.value ->> 'containerNo'::text), ''::text) <> ''::text))
  ORDER BY (upper((c.value ->> 'containerNo'::text))), COALESCE(d.issued_date, d.created_at) DESC;


--
-- Name: eir_damage_observations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.eir_damage_observations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    eir_transaction_id uuid NOT NULL,
    condition_code character varying(30),
    component_code character varying(50),
    damage_type character varying(80),
    description text NOT NULL,
    length_cm numeric(10,2),
    width_cm numeric(10,2),
    height_cm numeric(10,2),
    severity public.severity_level,
    observed_at timestamp with time zone DEFAULT now() NOT NULL,
    observed_by uuid,
    raw_payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT eir_damage_observations_height_cm_check CHECK (((height_cm IS NULL) OR (height_cm >= (0)::numeric))),
    CONSTRAINT eir_damage_observations_length_cm_check CHECK (((length_cm IS NULL) OR (length_cm >= (0)::numeric))),
    CONSTRAINT eir_damage_observations_width_cm_check CHECK (((width_cm IS NULL) OR (width_cm >= (0)::numeric)))
);
ALTER TABLE ONLY public.eir_damage_observations ALTER COLUMN id SET (pg_attver=31004680);
ALTER TABLE ONLY public.eir_damage_observations ALTER COLUMN eir_transaction_id SET (pg_attver=31004680);
ALTER TABLE ONLY public.eir_damage_observations ALTER COLUMN condition_code SET (pg_attver=31004680);
ALTER TABLE ONLY public.eir_damage_observations ALTER COLUMN component_code SET (pg_attver=31004680);
ALTER TABLE ONLY public.eir_damage_observations ALTER COLUMN damage_type SET (pg_attver=31004680);
ALTER TABLE ONLY public.eir_damage_observations ALTER COLUMN description SET (pg_attver=31004680);
ALTER TABLE ONLY public.eir_damage_observations ALTER COLUMN length_cm SET (pg_attver=31004680);
ALTER TABLE ONLY public.eir_damage_observations ALTER COLUMN width_cm SET (pg_attver=31004680);
ALTER TABLE ONLY public.eir_damage_observations ALTER COLUMN height_cm SET (pg_attver=31004680);
ALTER TABLE ONLY public.eir_damage_observations ALTER COLUMN severity SET (pg_attver=31004680);
ALTER TABLE ONLY public.eir_damage_observations ALTER COLUMN observed_at SET (pg_attver=31004680);
ALTER TABLE ONLY public.eir_damage_observations ALTER COLUMN observed_by SET (pg_attver=31004680);
ALTER TABLE ONLY public.eir_damage_observations ALTER COLUMN raw_payload SET (pg_attver=31004680);


--
-- Name: eir_media; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.eir_media (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    eir_transaction_id uuid NOT NULL,
    container_visit_id uuid,
    gate_transaction_id uuid,
    container_id uuid,
    truck_id uuid,
    subject_type character varying(30) NOT NULL,
    media_kind character varying(20) NOT NULL,
    capture_stage character varying(30) NOT NULL,
    movement_direction character varying(10),
    view_label character varying(50),
    sequence_no integer DEFAULT 1 NOT NULL,
    media_url text,
    storage_provider character varying(50),
    bucket_name character varying(150),
    storage_key text,
    mime_type character varying(150),
    file_size_bytes bigint,
    sha256 character(64),
    camera_id character varying(100),
    captured_at timestamp with time zone NOT NULL,
    captured_by uuid,
    detected_value text,
    recognition_confidence numeric(7,6),
    ai_result jsonb DEFAULT '{}'::jsonb NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    is_primary boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT eir_media_capture_stage_check CHECK (((capture_stage)::text = ANY (ARRAY[('approach'::character varying)::text, ('check_in'::character varying)::text, ('inspection'::character varying)::text, ('yard'::character varying)::text, ('check_out'::character varying)::text, ('departure'::character varying)::text, ('manual'::character varying)::text, ('import'::character varying)::text]))),
    CONSTRAINT eir_media_check CHECK (((media_url IS NOT NULL) OR (storage_key IS NOT NULL))),
    CONSTRAINT eir_media_file_size_bytes_check CHECK (((file_size_bytes IS NULL) OR (file_size_bytes >= 0))),
    CONSTRAINT eir_media_media_kind_check CHECK (((media_kind)::text = ANY (ARRAY[('image'::character varying)::text, ('video'::character varying)::text, ('document'::character varying)::text]))),
    CONSTRAINT eir_media_movement_direction_check CHECK (((movement_direction IS NULL) OR ((movement_direction)::text = ANY (ARRAY[('in'::character varying)::text, ('out'::character varying)::text])))),
    CONSTRAINT eir_media_recognition_confidence_check CHECK (((recognition_confidence IS NULL) OR ((recognition_confidence >= (0)::numeric) AND (recognition_confidence <= (1)::numeric)))),
    CONSTRAINT eir_media_sequence_no_check CHECK ((sequence_no > 0)),
    CONSTRAINT eir_media_subject_type_check CHECK (((subject_type)::text = ANY (ARRAY[('vehicle'::character varying)::text, ('container'::character varying)::text, ('seal'::character varying)::text, ('damage'::character varying)::text, ('document'::character varying)::text, ('overview'::character varying)::text, ('driver'::character varying)::text, ('other'::character varying)::text])))
);
ALTER TABLE ONLY public.eir_media ALTER COLUMN id SET (pg_attver=31048424);
ALTER TABLE ONLY public.eir_media ALTER COLUMN eir_transaction_id SET (pg_attver=31048424);
ALTER TABLE ONLY public.eir_media ALTER COLUMN container_visit_id SET (pg_attver=31048424);
ALTER TABLE ONLY public.eir_media ALTER COLUMN gate_transaction_id SET (pg_attver=31048424);
ALTER TABLE ONLY public.eir_media ALTER COLUMN container_id SET (pg_attver=31048424);
ALTER TABLE ONLY public.eir_media ALTER COLUMN truck_id SET (pg_attver=31048424);
ALTER TABLE ONLY public.eir_media ALTER COLUMN subject_type SET (pg_attver=31048424);
ALTER TABLE ONLY public.eir_media ALTER COLUMN media_kind SET (pg_attver=31048424);
ALTER TABLE ONLY public.eir_media ALTER COLUMN capture_stage SET (pg_attver=31048424);
ALTER TABLE ONLY public.eir_media ALTER COLUMN movement_direction SET (pg_attver=31048424);
ALTER TABLE ONLY public.eir_media ALTER COLUMN view_label SET (pg_attver=31048424);
ALTER TABLE ONLY public.eir_media ALTER COLUMN sequence_no SET (pg_attver=31048424);
ALTER TABLE ONLY public.eir_media ALTER COLUMN media_url SET (pg_attver=31048424);
ALTER TABLE ONLY public.eir_media ALTER COLUMN storage_provider SET (pg_attver=31048424);
ALTER TABLE ONLY public.eir_media ALTER COLUMN bucket_name SET (pg_attver=31048424);
ALTER TABLE ONLY public.eir_media ALTER COLUMN storage_key SET (pg_attver=31048424);
ALTER TABLE ONLY public.eir_media ALTER COLUMN mime_type SET (pg_attver=31048424);
ALTER TABLE ONLY public.eir_media ALTER COLUMN file_size_bytes SET (pg_attver=31048424);
ALTER TABLE ONLY public.eir_media ALTER COLUMN sha256 SET (pg_attver=31048424);
ALTER TABLE ONLY public.eir_media ALTER COLUMN camera_id SET (pg_attver=31048424);
ALTER TABLE ONLY public.eir_media ALTER COLUMN captured_at SET (pg_attver=31048424);
ALTER TABLE ONLY public.eir_media ALTER COLUMN captured_by SET (pg_attver=31048424);
ALTER TABLE ONLY public.eir_media ALTER COLUMN detected_value SET (pg_attver=31048424);
ALTER TABLE ONLY public.eir_media ALTER COLUMN recognition_confidence SET (pg_attver=31048424);
ALTER TABLE ONLY public.eir_media ALTER COLUMN ai_result SET (pg_attver=31048424);
ALTER TABLE ONLY public.eir_media ALTER COLUMN metadata SET (pg_attver=31048424);
ALTER TABLE ONLY public.eir_media ALTER COLUMN is_primary SET (pg_attver=31048424);
ALTER TABLE ONLY public.eir_media ALTER COLUMN created_at SET (pg_attver=31048424);


--
-- Name: eir_seals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.eir_seals (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    eir_transaction_id uuid NOT NULL,
    sequence_no smallint NOT NULL,
    seal_number character varying(100),
    raw_value character varying(150),
    seal_condition character varying(30) DEFAULT 'unknown'::character varying NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT eir_seals_seal_condition_check CHECK (((seal_condition)::text = ANY (ARRAY[('intact'::character varying)::text, ('broken'::character varying)::text, ('missing'::character varying)::text, ('mismatch'::character varying)::text, ('unknown'::character varying)::text]))),
    CONSTRAINT eir_seals_sequence_no_check CHECK ((sequence_no > 0))
);
ALTER TABLE ONLY public.eir_seals ALTER COLUMN id SET (pg_attver=31120128);
ALTER TABLE ONLY public.eir_seals ALTER COLUMN eir_transaction_id SET (pg_attver=31120128);
ALTER TABLE ONLY public.eir_seals ALTER COLUMN sequence_no SET (pg_attver=31120128);
ALTER TABLE ONLY public.eir_seals ALTER COLUMN seal_number SET (pg_attver=31120128);
ALTER TABLE ONLY public.eir_seals ALTER COLUMN raw_value SET (pg_attver=31120128);
ALTER TABLE ONLY public.eir_seals ALTER COLUMN seal_condition SET (pg_attver=31120128);
ALTER TABLE ONLY public.eir_seals ALTER COLUMN notes SET (pg_attver=31120128);
ALTER TABLE ONLY public.eir_seals ALTER COLUMN created_at SET (pg_attver=31120128);


--
-- Name: eir_transactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.eir_transactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    reference_no character varying(100) NOT NULL,
    container_visit_id uuid NOT NULL,
    gate_transaction_id uuid,
    activity character varying(10) NOT NULL,
    eir_status character varying(20) DEFAULT 'issued'::character varying NOT NULL,
    terminal_code character varying(50) DEFAULT 'TIEN_SA'::character varying NOT NULL,
    terminal_name character varying(200) DEFAULT 'TIEN SA CONTAINER TERMINAL'::character varying NOT NULL,
    operator_code character varying(80),
    operator_name character varying(250),
    customer_name character varying(250),
    location_code character varying(100),
    yard_slot_id uuid,
    gate_label character varying(150),
    lane_code character varying(50),
    valid_to timestamp with time zone,
    check_in_at timestamp with time zone NOT NULL,
    check_out_at timestamp with time zone,
    bl_booking_no character varying(150),
    load_status character varying(20) DEFAULT 'unknown'::character varying NOT NULL,
    iso_code character varying(10),
    container_type_description character varying(100),
    size_feet smallint,
    cargo_type_description character varying(100),
    gross_weight_kg numeric(12,2),
    temperature_c numeric(6,2),
    ventilation_description character varying(150),
    imdg_class character varying(30),
    sound_damage_code character varying(30),
    remark text,
    vessel_name character varying(150),
    voyage_in character varying(80),
    voyage_out character varying(80),
    vessel_datetime_1 timestamp with time zone,
    vessel_datetime_2 timestamp with time zone,
    transport_company_name character varying(250),
    truck_id uuid,
    plate_number character varying(30),
    empty_return_place character varying(250),
    terminal_signatory character varying(150),
    transportation_signatory character varying(150),
    source_system character varying(100) DEFAULT 'tien_sa_eir'::character varying NOT NULL,
    source_file_name character varying(500),
    raw_payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    issued_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    booking_id uuid,
    declaration_id uuid,
    required_power_kw numeric(12,2),
    CONSTRAINT eir_transactions_activity_check CHECK (((activity)::text = ANY (ARRAY[('in'::character varying)::text, ('out'::character varying)::text]))),
    CONSTRAINT eir_transactions_check CHECK (((check_out_at IS NULL) OR (check_out_at >= check_in_at))),
    CONSTRAINT eir_transactions_eir_status_check CHECK (((eir_status)::text = ANY (ARRAY[('draft'::character varying)::text, ('issued'::character varying)::text, ('voided'::character varying)::text]))),
    CONSTRAINT eir_transactions_gross_weight_kg_check CHECK (((gross_weight_kg IS NULL) OR (gross_weight_kg >= (0)::numeric))),
    CONSTRAINT eir_transactions_load_status_check CHECK (((load_status)::text = ANY (ARRAY[('full'::character varying)::text, ('empty'::character varying)::text, ('unknown'::character varying)::text]))),
    CONSTRAINT eir_transactions_size_feet_check CHECK (((size_feet IS NULL) OR (size_feet = ANY (ARRAY[20, 40, 45, 48, 53]))))
);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN id SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN reference_no SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN container_visit_id SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN gate_transaction_id SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN activity SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN eir_status SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN terminal_code SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN terminal_name SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN operator_code SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN operator_name SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN customer_name SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN location_code SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN yard_slot_id SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN gate_label SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN lane_code SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN valid_to SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN check_in_at SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN check_out_at SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN bl_booking_no SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN load_status SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN iso_code SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN container_type_description SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN size_feet SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN cargo_type_description SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN gross_weight_kg SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN temperature_c SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN ventilation_description SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN imdg_class SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN sound_damage_code SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN remark SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN vessel_name SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN voyage_in SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN voyage_out SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN vessel_datetime_1 SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN vessel_datetime_2 SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN transport_company_name SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN truck_id SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN plate_number SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN empty_return_place SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN terminal_signatory SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN transportation_signatory SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN source_system SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN source_file_name SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN raw_payload SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN issued_at SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN created_by SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN created_at SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN updated_at SET (pg_attver=31147016);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN booking_id SET (pg_attver=35343056);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN declaration_id SET (pg_attver=35391720);
ALTER TABLE ONLY public.eir_transactions ALTER COLUMN required_power_kw SET (pg_attver=35396512);


--
-- Name: eport_catalog_audit; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.eport_catalog_audit (
    id uuid NOT NULL,
    entity_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    action character varying(40) NOT NULL,
    before_data jsonb,
    after_data jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.eport_catalog_audit ALTER COLUMN id SET (pg_attver=37430440);
ALTER TABLE ONLY public.eport_catalog_audit ALTER COLUMN entity_id SET (pg_attver=37430440);
ALTER TABLE ONLY public.eport_catalog_audit ALTER COLUMN actor_id SET (pg_attver=37430440);
ALTER TABLE ONLY public.eport_catalog_audit ALTER COLUMN action SET (pg_attver=37430440);
ALTER TABLE ONLY public.eport_catalog_audit ALTER COLUMN before_data SET (pg_attver=37430440);
ALTER TABLE ONLY public.eport_catalog_audit ALTER COLUMN after_data SET (pg_attver=37430440);
ALTER TABLE ONLY public.eport_catalog_audit ALTER COLUMN created_at SET (pg_attver=37430440);


--
-- Name: eport_service_bills; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.eport_service_bills (
    id uuid NOT NULL,
    draft_id uuid NOT NULL,
    request_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    external_reference character varying(200) NOT NULL,
    total numeric(24,0) NOT NULL,
    currency character(3) DEFAULT 'VND'::bpchar NOT NULL,
    fees jsonb DEFAULT '[]'::jsonb NOT NULL,
    note character varying(1000) DEFAULT ''::character varying NOT NULL,
    fingerprint character varying(64) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT eport_service_bills_currency_check CHECK ((currency = 'VND'::bpchar)),
    CONSTRAINT eport_service_bills_fees_check CHECK ((jsonb_typeof(fees) = 'array'::text)),
    CONSTRAINT eport_service_bills_total_check CHECK (((total >= (0)::numeric) AND (total <= ('9007199254740991'::bigint)::numeric)))
);
ALTER TABLE ONLY public.eport_service_bills ALTER COLUMN id SET (pg_attver=38644672);
ALTER TABLE ONLY public.eport_service_bills ALTER COLUMN draft_id SET (pg_attver=38644672);
ALTER TABLE ONLY public.eport_service_bills ALTER COLUMN request_id SET (pg_attver=38644672);
ALTER TABLE ONLY public.eport_service_bills ALTER COLUMN actor_id SET (pg_attver=38644672);
ALTER TABLE ONLY public.eport_service_bills ALTER COLUMN external_reference SET (pg_attver=38644672);
ALTER TABLE ONLY public.eport_service_bills ALTER COLUMN total SET (pg_attver=38644672);
ALTER TABLE ONLY public.eport_service_bills ALTER COLUMN currency SET (pg_attver=38644672);
ALTER TABLE ONLY public.eport_service_bills ALTER COLUMN fees SET (pg_attver=38644672);
ALTER TABLE ONLY public.eport_service_bills ALTER COLUMN note SET (pg_attver=38644672);
ALTER TABLE ONLY public.eport_service_bills ALTER COLUMN fingerprint SET (pg_attver=38644672);
ALTER TABLE ONLY public.eport_service_bills ALTER COLUMN created_at SET (pg_attver=38644672);


--
-- Name: eport_service_drafts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.eport_service_drafts (
    id uuid NOT NULL,
    carrier_id uuid NOT NULL,
    created_by uuid NOT NULL,
    number character varying(40) NOT NULL,
    flow character varying(6) NOT NULL,
    main_service_id uuid,
    status character varying(10) DEFAULT 'DRAFT'::character varying NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    content jsonb NOT NULL,
    source_snapshot jsonb DEFAULT '{}'::jsonb NOT NULL,
    container_snapshots jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT eport_service_drafts_container_snapshots_check CHECK ((jsonb_typeof(container_snapshots) = 'array'::text)),
    CONSTRAINT eport_service_drafts_content_check CHECK ((jsonb_typeof(content) = 'object'::text)),
    CONSTRAINT eport_service_drafts_flow_check CHECK (((flow)::text = ANY ((ARRAY['EXPORT'::character varying, 'IMPORT'::character varying])::text[]))),
    CONSTRAINT eport_service_drafts_source_snapshot_check CHECK ((jsonb_typeof(source_snapshot) = 'object'::text)),
    CONSTRAINT eport_service_drafts_status_check CHECK (((status)::text = 'DRAFT'::text)),
    CONSTRAINT eport_service_drafts_version_check CHECK ((version > 0))
);
ALTER TABLE ONLY public.eport_service_drafts ALTER COLUMN id SET (pg_attver=37462768);
ALTER TABLE ONLY public.eport_service_drafts ALTER COLUMN carrier_id SET (pg_attver=37462768);
ALTER TABLE ONLY public.eport_service_drafts ALTER COLUMN created_by SET (pg_attver=37462768);
ALTER TABLE ONLY public.eport_service_drafts ALTER COLUMN number SET (pg_attver=37462768);
ALTER TABLE ONLY public.eport_service_drafts ALTER COLUMN flow SET (pg_attver=37462768);
ALTER TABLE ONLY public.eport_service_drafts ALTER COLUMN main_service_id SET (pg_attver=37462768);
ALTER TABLE ONLY public.eport_service_drafts ALTER COLUMN status SET (pg_attver=37462768);
ALTER TABLE ONLY public.eport_service_drafts ALTER COLUMN version SET (pg_attver=37462768);
ALTER TABLE ONLY public.eport_service_drafts ALTER COLUMN content SET (pg_attver=37462768);
ALTER TABLE ONLY public.eport_service_drafts ALTER COLUMN source_snapshot SET (pg_attver=37462768);
ALTER TABLE ONLY public.eport_service_drafts ALTER COLUMN container_snapshots SET (pg_attver=37462768);
ALTER TABLE ONLY public.eport_service_drafts ALTER COLUMN created_at SET (pg_attver=37462768);
ALTER TABLE ONLY public.eport_service_drafts ALTER COLUMN updated_at SET (pg_attver=37462768);


--
-- Name: eport_service_email_verifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.eport_service_email_verifications (
    id uuid NOT NULL,
    draft_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    carrier_id uuid NOT NULL,
    email character varying(254) NOT NULL,
    source_hash character varying(64) NOT NULL,
    source_payload jsonb NOT NULL,
    code_hash character varying(128) NOT NULL,
    salt character varying(128) NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone DEFAULT (now() + '00:05:00'::interval) NOT NULL,
    verified_at timestamp with time zone,
    invalidated_at timestamp with time zone,
    CONSTRAINT eport_service_email_verifications_attempts_check CHECK (((attempts >= 0) AND (attempts <= 5)))
);
ALTER TABLE ONLY public.eport_service_email_verifications ALTER COLUMN id SET (pg_attver=38590088);
ALTER TABLE ONLY public.eport_service_email_verifications ALTER COLUMN draft_id SET (pg_attver=38590088);
ALTER TABLE ONLY public.eport_service_email_verifications ALTER COLUMN actor_id SET (pg_attver=38590088);
ALTER TABLE ONLY public.eport_service_email_verifications ALTER COLUMN carrier_id SET (pg_attver=38590088);
ALTER TABLE ONLY public.eport_service_email_verifications ALTER COLUMN email SET (pg_attver=38590088);
ALTER TABLE ONLY public.eport_service_email_verifications ALTER COLUMN source_hash SET (pg_attver=38590088);
ALTER TABLE ONLY public.eport_service_email_verifications ALTER COLUMN source_payload SET (pg_attver=38590088);
ALTER TABLE ONLY public.eport_service_email_verifications ALTER COLUMN code_hash SET (pg_attver=38590088);
ALTER TABLE ONLY public.eport_service_email_verifications ALTER COLUMN salt SET (pg_attver=38590088);
ALTER TABLE ONLY public.eport_service_email_verifications ALTER COLUMN attempts SET (pg_attver=38590088);
ALTER TABLE ONLY public.eport_service_email_verifications ALTER COLUMN created_at SET (pg_attver=38590088);
ALTER TABLE ONLY public.eport_service_email_verifications ALTER COLUMN expires_at SET (pg_attver=38590088);
ALTER TABLE ONLY public.eport_service_email_verifications ALTER COLUMN verified_at SET (pg_attver=38590088);
ALTER TABLE ONLY public.eport_service_email_verifications ALTER COLUMN invalidated_at SET (pg_attver=38590088);


--
-- Name: eport_service_mail_queue; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.eport_service_mail_queue (
    id uuid NOT NULL,
    draft_id uuid NOT NULL,
    kind character varying(24) NOT NULL,
    recipient character varying(254) NOT NULL,
    payload jsonb NOT NULL,
    status character varying(16) DEFAULT 'PENDING'::character varying NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    available_at timestamp with time zone DEFAULT now() NOT NULL,
    lease_id uuid,
    last_error character varying(500),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    sent_at timestamp with time zone,
    CONSTRAINT eport_service_mail_queue_attempts_check CHECK ((attempts >= 0)),
    CONSTRAINT eport_service_mail_queue_kind_check CHECK (((kind)::text = ANY ((ARRAY['PAYMENT_NOTICE'::character varying, 'PAYMENT_RECEIPT'::character varying])::text[]))),
    CONSTRAINT eport_service_mail_queue_payload_check CHECK ((jsonb_typeof(payload) = 'object'::text)),
    CONSTRAINT eport_service_mail_queue_status_check CHECK (((status)::text = ANY ((ARRAY['PENDING'::character varying, 'SENDING'::character varying, 'SENT'::character varying, 'FAILED'::character varying])::text[])))
);
ALTER TABLE ONLY public.eport_service_mail_queue ALTER COLUMN id SET (pg_attver=38693464);
ALTER TABLE ONLY public.eport_service_mail_queue ALTER COLUMN draft_id SET (pg_attver=38693464);
ALTER TABLE ONLY public.eport_service_mail_queue ALTER COLUMN kind SET (pg_attver=38693464);
ALTER TABLE ONLY public.eport_service_mail_queue ALTER COLUMN recipient SET (pg_attver=38693464);
ALTER TABLE ONLY public.eport_service_mail_queue ALTER COLUMN payload SET (pg_attver=38693464);
ALTER TABLE ONLY public.eport_service_mail_queue ALTER COLUMN status SET (pg_attver=38693464);
ALTER TABLE ONLY public.eport_service_mail_queue ALTER COLUMN attempts SET (pg_attver=38693464);
ALTER TABLE ONLY public.eport_service_mail_queue ALTER COLUMN available_at SET (pg_attver=38693464);
ALTER TABLE ONLY public.eport_service_mail_queue ALTER COLUMN lease_id SET (pg_attver=38693464);
ALTER TABLE ONLY public.eport_service_mail_queue ALTER COLUMN last_error SET (pg_attver=38693464);
ALTER TABLE ONLY public.eport_service_mail_queue ALTER COLUMN created_at SET (pg_attver=38693464);
ALTER TABLE ONLY public.eport_service_mail_queue ALTER COLUMN sent_at SET (pg_attver=38693464);


--
-- Name: eport_service_order_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.eport_service_order_events (
    id uuid NOT NULL,
    draft_id uuid NOT NULL,
    actor_id uuid,
    action character varying(40) NOT NULL,
    from_status character varying(24),
    to_status character varying(24),
    reason character varying(1000) DEFAULT ''::character varying NOT NULL,
    request_id uuid,
    fingerprint character varying(64),
    data jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT eport_service_order_events_check CHECK ((((request_id IS NULL) AND (fingerprint IS NULL)) OR ((request_id IS NOT NULL) AND (length((fingerprint)::text) = 64)))),
    CONSTRAINT eport_service_order_events_data_check CHECK ((jsonb_typeof(data) = 'object'::text))
);
ALTER TABLE ONLY public.eport_service_order_events ALTER COLUMN id SET (pg_attver=38422456);
ALTER TABLE ONLY public.eport_service_order_events ALTER COLUMN draft_id SET (pg_attver=38422456);
ALTER TABLE ONLY public.eport_service_order_events ALTER COLUMN actor_id SET (pg_attver=38422456);
ALTER TABLE ONLY public.eport_service_order_events ALTER COLUMN action SET (pg_attver=38422456);
ALTER TABLE ONLY public.eport_service_order_events ALTER COLUMN from_status SET (pg_attver=38422456);
ALTER TABLE ONLY public.eport_service_order_events ALTER COLUMN to_status SET (pg_attver=38422456);
ALTER TABLE ONLY public.eport_service_order_events ALTER COLUMN reason SET (pg_attver=38422456);
ALTER TABLE ONLY public.eport_service_order_events ALTER COLUMN request_id SET (pg_attver=38422456);
ALTER TABLE ONLY public.eport_service_order_events ALTER COLUMN fingerprint SET (pg_attver=38422456);
ALTER TABLE ONLY public.eport_service_order_events ALTER COLUMN data SET (pg_attver=38422456);
ALTER TABLE ONLY public.eport_service_order_events ALTER COLUMN created_at SET (pg_attver=38422456);


--
-- Name: eport_service_order_states; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.eport_service_order_states (
    draft_id uuid NOT NULL,
    status character varying(24) NOT NULL,
    approval_status character varying(16) NOT NULL,
    payment_status character varying(16) NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT eport_service_order_states_approval_status_check CHECK (((approval_status)::text = ANY ((ARRAY['NOT_REQUIRED'::character varying, 'PENDING'::character varying, 'APPROVED'::character varying, 'REJECTED'::character varying])::text[]))),
    CONSTRAINT eport_service_order_states_payment_status_check CHECK (((payment_status)::text = ANY ((ARRAY['UNPAID'::character varying, 'NOT_REQUIRED'::character varying, 'PENDING'::character varying, 'PAID'::character varying, 'FAILED'::character varying])::text[]))),
    CONSTRAINT eport_service_order_states_status_check CHECK (((status)::text = ANY ((ARRAY['DRAFT'::character varying, 'CONFIRMED'::character varying, 'PENDING_APPROVAL'::character varying, 'RECEIVED'::character varying, 'APPROVED'::character varying, 'REJECTED'::character varying, 'CANCELLED'::character varying])::text[]))),
    CONSTRAINT eport_service_order_states_version_check CHECK ((version > 0))
);
ALTER TABLE ONLY public.eport_service_order_states ALTER COLUMN draft_id SET (pg_attver=38391000);
ALTER TABLE ONLY public.eport_service_order_states ALTER COLUMN status SET (pg_attver=38391000);
ALTER TABLE ONLY public.eport_service_order_states ALTER COLUMN approval_status SET (pg_attver=38391000);
ALTER TABLE ONLY public.eport_service_order_states ALTER COLUMN payment_status SET (pg_attver=38391000);
ALTER TABLE ONLY public.eport_service_order_states ALTER COLUMN version SET (pg_attver=38391000);
ALTER TABLE ONLY public.eport_service_order_states ALTER COLUMN updated_at SET (pg_attver=38391000);


--
-- Name: eport_service_payos_order_code_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.eport_service_payos_order_code_seq
    START WITH 1000000000
    INCREMENT BY 1
    NO MINVALUE
    MAXVALUE 9007199254740991
    CACHE 1;


--
-- Name: eport_service_payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.eport_service_payments (
    id uuid NOT NULL,
    draft_id uuid NOT NULL,
    request_id uuid NOT NULL,
    number character varying(40) NOT NULL,
    method character varying(24) DEFAULT 'PAYOS'::character varying NOT NULL,
    order_code bigint DEFAULT nextval('public.eport_service_payos_order_code_seq'::regclass) NOT NULL,
    payment_link_id character varying(100),
    checkout_url text,
    qr_code text,
    gateway_status character varying(32),
    gateway_error character varying(1000) DEFAULT ''::character varying NOT NULL,
    status character varying(16) NOT NULL,
    amount numeric(24,0) NOT NULL,
    currency character(3) DEFAULT 'VND'::bpchar NOT NULL,
    customer_reference character varying(200),
    bank_reference character varying(200),
    reason character varying(1000) DEFAULT ''::character varying NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    transfer_amount numeric(24,0),
    CONSTRAINT eport_service_payments_amount_check CHECK (((amount > (0)::numeric) AND (amount <= ('9007199254740991'::bigint)::numeric))),
    CONSTRAINT eport_service_payments_bank_reference_check CHECK (((bank_reference IS NULL) OR (length(TRIM(BOTH FROM bank_reference)) > 0))),
    CONSTRAINT eport_service_payments_check CHECK ((((status)::text <> 'SUCCEEDED'::text) OR (bank_reference IS NOT NULL))),
    CONSTRAINT eport_service_payments_currency_check CHECK ((currency = 'VND'::bpchar)),
    CONSTRAINT eport_service_payments_method_check CHECK (((method)::text = 'PAYOS'::text)),
    CONSTRAINT eport_service_payments_order_code_check CHECK (((order_code > 0) AND (order_code <= '9007199254740991'::bigint))),
    CONSTRAINT eport_service_payments_status_check CHECK (((status)::text = ANY ((ARRAY['PENDING'::character varying, 'SUBMITTED'::character varying, 'SUCCEEDED'::character varying, 'FAILED'::character varying, 'CANCELLED'::character varying])::text[]))),
    CONSTRAINT eport_service_payments_transfer_amount_check CHECK (((transfer_amount IS NULL) OR ((transfer_amount > (0)::numeric) AND (transfer_amount <= ('9007199254740991'::bigint)::numeric))))
);
ALTER TABLE ONLY public.eport_service_payments ALTER COLUMN id SET (pg_attver=38471272);
ALTER TABLE ONLY public.eport_service_payments ALTER COLUMN draft_id SET (pg_attver=38471272);
ALTER TABLE ONLY public.eport_service_payments ALTER COLUMN request_id SET (pg_attver=38471272);
ALTER TABLE ONLY public.eport_service_payments ALTER COLUMN number SET (pg_attver=38471272);
ALTER TABLE ONLY public.eport_service_payments ALTER COLUMN method SET (pg_attver=38471272);
ALTER TABLE ONLY public.eport_service_payments ALTER COLUMN order_code SET (pg_attver=38471272);
ALTER TABLE ONLY public.eport_service_payments ALTER COLUMN payment_link_id SET (pg_attver=38471272);
ALTER TABLE ONLY public.eport_service_payments ALTER COLUMN checkout_url SET (pg_attver=38471272);
ALTER TABLE ONLY public.eport_service_payments ALTER COLUMN qr_code SET (pg_attver=38471272);
ALTER TABLE ONLY public.eport_service_payments ALTER COLUMN gateway_status SET (pg_attver=38471272);
ALTER TABLE ONLY public.eport_service_payments ALTER COLUMN gateway_error SET (pg_attver=38471272);
ALTER TABLE ONLY public.eport_service_payments ALTER COLUMN status SET (pg_attver=38471272);
ALTER TABLE ONLY public.eport_service_payments ALTER COLUMN amount SET (pg_attver=38471272);
ALTER TABLE ONLY public.eport_service_payments ALTER COLUMN currency SET (pg_attver=38471272);
ALTER TABLE ONLY public.eport_service_payments ALTER COLUMN customer_reference SET (pg_attver=38471272);
ALTER TABLE ONLY public.eport_service_payments ALTER COLUMN bank_reference SET (pg_attver=38471272);
ALTER TABLE ONLY public.eport_service_payments ALTER COLUMN reason SET (pg_attver=38471272);
ALTER TABLE ONLY public.eport_service_payments ALTER COLUMN created_by SET (pg_attver=38471272);
ALTER TABLE ONLY public.eport_service_payments ALTER COLUMN created_at SET (pg_attver=38471272);
ALTER TABLE ONLY public.eport_service_payments ALTER COLUMN updated_at SET (pg_attver=38471272);
ALTER TABLE ONLY public.eport_service_payments ALTER COLUMN transfer_amount SET (pg_attver=38959840);


--
-- Name: eport_service_registrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.eport_service_registrations (
    id uuid NOT NULL,
    draft_id uuid NOT NULL,
    carrier_id uuid NOT NULL,
    confirmed_by uuid NOT NULL,
    number character varying(40) NOT NULL,
    draft_version integer NOT NULL,
    quote_token character varying(64) NOT NULL,
    status character varying(24) NOT NULL,
    payment_status character varying(16) NOT NULL,
    currency character(3) DEFAULT 'VND'::bpchar NOT NULL,
    total numeric(24,0),
    snapshot jsonb NOT NULL,
    confirmed_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT eport_service_registrations_currency_check CHECK ((currency = 'VND'::bpchar)),
    CONSTRAINT eport_service_registrations_draft_version_check CHECK ((draft_version > 0)),
    CONSTRAINT eport_service_registrations_payment_status_check CHECK (((payment_status)::text = ANY ((ARRAY['UNPAID'::character varying, 'NOT_REQUIRED'::character varying])::text[]))),
    CONSTRAINT eport_service_registrations_snapshot_check CHECK ((jsonb_typeof(snapshot) = 'object'::text)),
    CONSTRAINT eport_service_registrations_status_check CHECK (((status)::text = ANY ((ARRAY['CONFIRMED'::character varying, 'PENDING_APPROVAL'::character varying])::text[]))),
    CONSTRAINT eport_service_registrations_total_check CHECK ((total >= (0)::numeric))
);
ALTER TABLE ONLY public.eport_service_registrations ALTER COLUMN id SET (pg_attver=38249752);
ALTER TABLE ONLY public.eport_service_registrations ALTER COLUMN draft_id SET (pg_attver=38249752);
ALTER TABLE ONLY public.eport_service_registrations ALTER COLUMN carrier_id SET (pg_attver=38249752);
ALTER TABLE ONLY public.eport_service_registrations ALTER COLUMN confirmed_by SET (pg_attver=38249752);
ALTER TABLE ONLY public.eport_service_registrations ALTER COLUMN number SET (pg_attver=38249752);
ALTER TABLE ONLY public.eport_service_registrations ALTER COLUMN draft_version SET (pg_attver=38249752);
ALTER TABLE ONLY public.eport_service_registrations ALTER COLUMN quote_token SET (pg_attver=38249752);
ALTER TABLE ONLY public.eport_service_registrations ALTER COLUMN status SET (pg_attver=38249752);
ALTER TABLE ONLY public.eport_service_registrations ALTER COLUMN payment_status SET (pg_attver=38249752);
ALTER TABLE ONLY public.eport_service_registrations ALTER COLUMN currency SET (pg_attver=38249752);
ALTER TABLE ONLY public.eport_service_registrations ALTER COLUMN total SET (pg_attver=38249752);
ALTER TABLE ONLY public.eport_service_registrations ALTER COLUMN snapshot SET (pg_attver=38249752);
ALTER TABLE ONLY public.eport_service_registrations ALTER COLUMN confirmed_at SET (pg_attver=38249752);


--
-- Name: eport_services; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.eport_services (
    id uuid NOT NULL,
    code character varying(40) NOT NULL,
    name character varying(100) NOT NULL,
    description character varying(600) NOT NULL,
    direction character varying(6) NOT NULL,
    unit character varying(10) NOT NULL,
    icon character varying(20) NOT NULL,
    conditions jsonb NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    requires_approval boolean DEFAULT false NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT eport_services_conditions_check CHECK (((jsonb_typeof(conditions) = 'array'::text) AND ((jsonb_array_length(conditions) >= 1) AND (jsonb_array_length(conditions) <= 12)))),
    CONSTRAINT eport_services_direction_check CHECK (((direction)::text = ANY ((ARRAY['EXPORT'::character varying, 'IMPORT'::character varying, 'BOTH'::character varying])::text[]))),
    CONSTRAINT eport_services_unit_check CHECK (((unit)::text = ANY ((ARRAY['CONTAINER'::character varying, 'MOVE'::character varying, 'HOUR'::character varying, 'DAY'::character varying, 'WEIGH'::character varying])::text[])))
);
ALTER TABLE ONLY public.eport_services ALTER COLUMN id SET (pg_attver=37336744);
ALTER TABLE ONLY public.eport_services ALTER COLUMN code SET (pg_attver=37336744);
ALTER TABLE ONLY public.eport_services ALTER COLUMN name SET (pg_attver=37336744);
ALTER TABLE ONLY public.eport_services ALTER COLUMN description SET (pg_attver=37336744);
ALTER TABLE ONLY public.eport_services ALTER COLUMN direction SET (pg_attver=37336744);
ALTER TABLE ONLY public.eport_services ALTER COLUMN unit SET (pg_attver=37336744);
ALTER TABLE ONLY public.eport_services ALTER COLUMN icon SET (pg_attver=37336744);
ALTER TABLE ONLY public.eport_services ALTER COLUMN conditions SET (pg_attver=37336744);
ALTER TABLE ONLY public.eport_services ALTER COLUMN is_active SET (pg_attver=37336744);
ALTER TABLE ONLY public.eport_services ALTER COLUMN requires_approval SET (pg_attver=37336744);
ALTER TABLE ONLY public.eport_services ALTER COLUMN version SET (pg_attver=37336744);
ALTER TABLE ONLY public.eport_services ALTER COLUMN created_at SET (pg_attver=37336744);
ALTER TABLE ONLY public.eport_services ALTER COLUMN updated_at SET (pg_attver=37336744);


--
-- Name: eport_tariffs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.eport_tariffs (
    id uuid NOT NULL,
    service_id uuid NOT NULL,
    size character varying(4) NOT NULL,
    equipment character varying(6) NOT NULL,
    amount numeric(14,0) NOT NULL,
    currency character(3) DEFAULT 'VND'::bpchar NOT NULL,
    unit character varying(10) NOT NULL,
    effective_from date NOT NULL,
    effective_to date,
    is_active boolean DEFAULT true NOT NULL,
    note character varying(500) DEFAULT ''::character varying NOT NULL,
    created_by uuid NOT NULL,
    retired_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    retired_at timestamp with time zone,
    CONSTRAINT eport_tariffs_amount_check CHECK (((amount >= (0)::numeric) AND (amount <= ('999999999999'::bigint)::numeric))),
    CONSTRAINT eport_tariffs_check CHECK (((effective_to IS NULL) OR (effective_to >= effective_from))),
    CONSTRAINT eport_tariffs_currency_check CHECK ((currency = 'VND'::bpchar)),
    CONSTRAINT eport_tariffs_equipment_check CHECK (((equipment)::text = ANY ((ARRAY['ALL'::character varying, 'DRY'::character varying, 'REEFER'::character varying, 'DG'::character varying, 'OOG'::character varying])::text[]))),
    CONSTRAINT eport_tariffs_size_check CHECK (((size)::text = ANY ((ARRAY['ALL'::character varying, '20FT'::character varying, '40FT'::character varying, '45FT'::character varying])::text[])))
);
ALTER TABLE ONLY public.eport_tariffs ALTER COLUMN id SET (pg_attver=37377656);
ALTER TABLE ONLY public.eport_tariffs ALTER COLUMN service_id SET (pg_attver=37377656);
ALTER TABLE ONLY public.eport_tariffs ALTER COLUMN size SET (pg_attver=37377656);
ALTER TABLE ONLY public.eport_tariffs ALTER COLUMN equipment SET (pg_attver=37377656);
ALTER TABLE ONLY public.eport_tariffs ALTER COLUMN amount SET (pg_attver=37377656);
ALTER TABLE ONLY public.eport_tariffs ALTER COLUMN currency SET (pg_attver=37377656);
ALTER TABLE ONLY public.eport_tariffs ALTER COLUMN unit SET (pg_attver=37377656);
ALTER TABLE ONLY public.eport_tariffs ALTER COLUMN effective_from SET (pg_attver=37377656);
ALTER TABLE ONLY public.eport_tariffs ALTER COLUMN effective_to SET (pg_attver=37377656);
ALTER TABLE ONLY public.eport_tariffs ALTER COLUMN is_active SET (pg_attver=37377656);
ALTER TABLE ONLY public.eport_tariffs ALTER COLUMN note SET (pg_attver=37377656);
ALTER TABLE ONLY public.eport_tariffs ALTER COLUMN created_by SET (pg_attver=37377656);
ALTER TABLE ONLY public.eport_tariffs ALTER COLUMN retired_by SET (pg_attver=37377656);
ALTER TABLE ONLY public.eport_tariffs ALTER COLUMN created_at SET (pg_attver=37377656);
ALTER TABLE ONLY public.eport_tariffs ALTER COLUMN retired_at SET (pg_attver=37377656);


--
-- Name: equipment; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.equipment (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(50) NOT NULL,
    name character varying(120) NOT NULL,
    type public.equipment_type NOT NULL,
    status public.equipment_status DEFAULT 'available'::public.equipment_status NOT NULL,
    current_block_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.equipment ALTER COLUMN id SET (pg_attver=31215848);
ALTER TABLE ONLY public.equipment ALTER COLUMN code SET (pg_attver=31215848);
ALTER TABLE ONLY public.equipment ALTER COLUMN name SET (pg_attver=31215848);
ALTER TABLE ONLY public.equipment ALTER COLUMN type SET (pg_attver=31215848);
ALTER TABLE ONLY public.equipment ALTER COLUMN status SET (pg_attver=31215848);
ALTER TABLE ONLY public.equipment ALTER COLUMN current_block_id SET (pg_attver=31215848);
ALTER TABLE ONLY public.equipment ALTER COLUMN created_at SET (pg_attver=31215848);


--
-- Name: equipment_tasks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.equipment_tasks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    equipment_id uuid NOT NULL,
    container_id uuid,
    assigned_to uuid,
    assigned_by uuid,
    task_type public.movement_type NOT NULL,
    priority public.priority_level DEFAULT 'normal'::public.priority_level NOT NULL,
    from_slot_id uuid,
    to_slot_id uuid,
    status character varying(50) DEFAULT 'pending'::character varying NOT NULL,
    started_at timestamp with time zone,
    completed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.equipment_tasks ALTER COLUMN id SET (pg_attver=31229920);
ALTER TABLE ONLY public.equipment_tasks ALTER COLUMN equipment_id SET (pg_attver=31229920);
ALTER TABLE ONLY public.equipment_tasks ALTER COLUMN container_id SET (pg_attver=31229920);
ALTER TABLE ONLY public.equipment_tasks ALTER COLUMN assigned_to SET (pg_attver=31229920);
ALTER TABLE ONLY public.equipment_tasks ALTER COLUMN assigned_by SET (pg_attver=31229920);
ALTER TABLE ONLY public.equipment_tasks ALTER COLUMN task_type SET (pg_attver=31229920);
ALTER TABLE ONLY public.equipment_tasks ALTER COLUMN priority SET (pg_attver=31229920);
ALTER TABLE ONLY public.equipment_tasks ALTER COLUMN from_slot_id SET (pg_attver=31229920);
ALTER TABLE ONLY public.equipment_tasks ALTER COLUMN to_slot_id SET (pg_attver=31229920);
ALTER TABLE ONLY public.equipment_tasks ALTER COLUMN status SET (pg_attver=31229920);
ALTER TABLE ONLY public.equipment_tasks ALTER COLUMN started_at SET (pg_attver=31229920);
ALTER TABLE ONLY public.equipment_tasks ALTER COLUMN completed_at SET (pg_attver=31229920);
ALTER TABLE ONLY public.equipment_tasks ALTER COLUMN created_at SET (pg_attver=31229920);


--
-- Name: exception_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.exception_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    category character varying,
    entity_id uuid,
    container_no character varying,
    reason character varying,
    severity character varying,
    status character varying,
    created_at timestamp with time zone DEFAULT now(),
    resolved_at timestamp with time zone,
    notes character varying
);
ALTER TABLE ONLY public.exception_items ALTER COLUMN id SET (pg_attver=41054872);
ALTER TABLE ONLY public.exception_items ALTER COLUMN category SET (pg_attver=41054872);
ALTER TABLE ONLY public.exception_items ALTER COLUMN entity_id SET (pg_attver=41054872);
ALTER TABLE ONLY public.exception_items ALTER COLUMN container_no SET (pg_attver=41054872);
ALTER TABLE ONLY public.exception_items ALTER COLUMN reason SET (pg_attver=41054872);
ALTER TABLE ONLY public.exception_items ALTER COLUMN severity SET (pg_attver=41054872);
ALTER TABLE ONLY public.exception_items ALTER COLUMN status SET (pg_attver=41054872);
ALTER TABLE ONLY public.exception_items ALTER COLUMN created_at SET (pg_attver=41054872);
ALTER TABLE ONLY public.exception_items ALTER COLUMN resolved_at SET (pg_attver=41054872);
ALTER TABLE ONLY public.exception_items ALTER COLUMN notes SET (pg_attver=41054872);


--
-- Name: export_booking_containers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.export_booking_containers (
    id uuid NOT NULL,
    export_booking_id uuid NOT NULL,
    container_id uuid NOT NULL,
    declaration_id uuid NOT NULL,
    container_no character varying(20) NOT NULL,
    type_code character varying(30) NOT NULL,
    seal_number character varying(100) NOT NULL,
    vgm_kg numeric(14,3) NOT NULL,
    cargo_type text NOT NULL,
    target_temperature numeric,
    un_number character varying(30),
    dg_class character varying(30),
    customs_document_url text,
    customs_cleared boolean DEFAULT false NOT NULL,
    status character varying(30) DEFAULT 'Expected'::character varying NOT NULL,
    active boolean DEFAULT true NOT NULL,
    gate_in_at timestamp with time zone,
    loaded_at timestamp with time zone,
    exclusion_reason text,
    CONSTRAINT export_booking_containers_status_check CHECK (((status)::text = ANY ((ARRAY['Expected'::character varying, 'GateIn'::character varying, 'Loaded'::character varying, 'Excluded'::character varying, 'Rolled'::character varying])::text[]))),
    CONSTRAINT export_booking_containers_vgm_kg_check CHECK ((vgm_kg > (0)::numeric))
);
ALTER TABLE ONLY public.export_booking_containers ALTER COLUMN id SET (pg_attver=36965464);
ALTER TABLE ONLY public.export_booking_containers ALTER COLUMN export_booking_id SET (pg_attver=36965464);
ALTER TABLE ONLY public.export_booking_containers ALTER COLUMN container_id SET (pg_attver=36965464);
ALTER TABLE ONLY public.export_booking_containers ALTER COLUMN declaration_id SET (pg_attver=36965464);
ALTER TABLE ONLY public.export_booking_containers ALTER COLUMN container_no SET (pg_attver=36965464);
ALTER TABLE ONLY public.export_booking_containers ALTER COLUMN type_code SET (pg_attver=36965464);
ALTER TABLE ONLY public.export_booking_containers ALTER COLUMN seal_number SET (pg_attver=36965464);
ALTER TABLE ONLY public.export_booking_containers ALTER COLUMN vgm_kg SET (pg_attver=36965464);
ALTER TABLE ONLY public.export_booking_containers ALTER COLUMN cargo_type SET (pg_attver=36965464);
ALTER TABLE ONLY public.export_booking_containers ALTER COLUMN target_temperature SET (pg_attver=36965464);
ALTER TABLE ONLY public.export_booking_containers ALTER COLUMN un_number SET (pg_attver=36965464);
ALTER TABLE ONLY public.export_booking_containers ALTER COLUMN dg_class SET (pg_attver=36965464);
ALTER TABLE ONLY public.export_booking_containers ALTER COLUMN customs_document_url SET (pg_attver=36965464);
ALTER TABLE ONLY public.export_booking_containers ALTER COLUMN customs_cleared SET (pg_attver=36965464);
ALTER TABLE ONLY public.export_booking_containers ALTER COLUMN status SET (pg_attver=36965464);
ALTER TABLE ONLY public.export_booking_containers ALTER COLUMN active SET (pg_attver=36965464);
ALTER TABLE ONLY public.export_booking_containers ALTER COLUMN gate_in_at SET (pg_attver=36965464);
ALTER TABLE ONLY public.export_booking_containers ALTER COLUMN loaded_at SET (pg_attver=36965464);
ALTER TABLE ONLY public.export_booking_containers ALTER COLUMN exclusion_reason SET (pg_attver=36965464);


--
-- Name: export_booking_drafts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.export_booking_drafts (
    id uuid NOT NULL,
    carrier_id uuid NOT NULL,
    created_by uuid NOT NULL,
    updated_by uuid NOT NULL,
    content jsonb NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    last_request_id uuid NOT NULL,
    content_hash text NOT NULL,
    submitted_booking_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT export_booking_drafts_content_check CHECK ((jsonb_typeof(content) = 'object'::text)),
    CONSTRAINT export_booking_drafts_version_check CHECK ((version > 0))
);
ALTER TABLE ONLY public.export_booking_drafts ALTER COLUMN id SET (pg_attver=37205992);
ALTER TABLE ONLY public.export_booking_drafts ALTER COLUMN carrier_id SET (pg_attver=37205992);
ALTER TABLE ONLY public.export_booking_drafts ALTER COLUMN created_by SET (pg_attver=37205992);
ALTER TABLE ONLY public.export_booking_drafts ALTER COLUMN updated_by SET (pg_attver=37205992);
ALTER TABLE ONLY public.export_booking_drafts ALTER COLUMN content SET (pg_attver=37205992);
ALTER TABLE ONLY public.export_booking_drafts ALTER COLUMN version SET (pg_attver=37205992);
ALTER TABLE ONLY public.export_booking_drafts ALTER COLUMN last_request_id SET (pg_attver=37205992);
ALTER TABLE ONLY public.export_booking_drafts ALTER COLUMN content_hash SET (pg_attver=37205992);
ALTER TABLE ONLY public.export_booking_drafts ALTER COLUMN submitted_booking_id SET (pg_attver=37205992);
ALTER TABLE ONLY public.export_booking_drafts ALTER COLUMN created_at SET (pg_attver=37205992);
ALTER TABLE ONLY public.export_booking_drafts ALTER COLUMN updated_at SET (pg_attver=37205992);


--
-- Name: export_bookings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.export_bookings (
    id uuid NOT NULL,
    request_id uuid NOT NULL,
    request_hash text NOT NULL,
    carrier_id uuid NOT NULL,
    line_user_id uuid NOT NULL,
    voyage_id uuid NOT NULL,
    booking_no character varying(80) NOT NULL,
    container_type_code character varying(30) NOT NULL,
    quantity integer NOT NULL,
    commodity_description character varying(2000) NOT NULL,
    status character varying(30) DEFAULT 'Pending'::character varying NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    port_status character varying(30) DEFAULT 'Pending'::character varying NOT NULL,
    si jsonb,
    si_status character varying(20) DEFAULT 'None'::character varying NOT NULL,
    draft jsonb,
    draft_version integer DEFAULT 0 NOT NULL,
    freight_paid boolean DEFAULT false NOT NULL,
    bl_number character varying(100),
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    submission jsonb,
    preparation jsonb,
    draft_deadline timestamp with time zone,
    amendment_request jsonb,
    amendment_fee_vnd numeric(14,0),
    amendment_fee_status character varying(20),
    manifest_id uuid,
    shipping_line_id uuid,
    shipper_name character varying,
    shipper_customer_id character varying,
    port_of_discharge character varying,
    equipment_size_type public.enum_export_bookings_equipment_size_type,
    required_grade public.enum_export_bookings_required_grade,
    allocation_mode public.enum_export_bookings_allocation_mode,
    total_qty integer,
    picked_up_empty_qty integer,
    gated_in_full_qty integer,
    allocated_seal_prefix character varying,
    booking_valid_until timestamp with time zone,
    allow_auto_late_gate_in boolean,
    CONSTRAINT export_bookings_amendment_fee_status_check CHECK (((amendment_fee_status IS NULL) OR ((amendment_fee_status)::text = ANY ((ARRAY['Proposed'::character varying, 'Approved'::character varying, 'Waived'::character varying])::text[])))),
    CONSTRAINT export_bookings_quantity_check CHECK (((quantity >= 1) AND (quantity <= 50))),
    CONSTRAINT export_bookings_status_check CHECK (((status)::text = ANY ((ARRAY['Pending'::character varying, 'Approved'::character varying, 'ContainersDeclared'::character varying, 'GateIn'::character varying, 'Loaded'::character varying, 'BlIssued'::character varying, 'Rejected'::character varying, 'Cancelled'::character varying])::text[])))
);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN id SET (pg_attver=36898544);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN request_id SET (pg_attver=36898544);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN request_hash SET (pg_attver=36898544);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN carrier_id SET (pg_attver=36898544);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN line_user_id SET (pg_attver=36898544);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN voyage_id SET (pg_attver=36898544);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN booking_no SET (pg_attver=36898544);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN container_type_code SET (pg_attver=36898544);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN quantity SET (pg_attver=36898544);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN commodity_description SET (pg_attver=36898544);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN status SET (pg_attver=36898544);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN version SET (pg_attver=36898544);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN port_status SET (pg_attver=36898544);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN si SET (pg_attver=36898544);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN si_status SET (pg_attver=36898544);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN draft SET (pg_attver=36898544);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN draft_version SET (pg_attver=36898544);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN freight_paid SET (pg_attver=36898544);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN bl_number SET (pg_attver=36898544);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN created_by SET (pg_attver=36898544);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN created_at SET (pg_attver=36898544);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN updated_at SET (pg_attver=36898544);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN submission SET (pg_attver=37202928);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN preparation SET (pg_attver=37203840);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN draft_deadline SET (pg_attver=39065816);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN amendment_request SET (pg_attver=39066256);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN amendment_fee_vnd SET (pg_attver=39066696);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN amendment_fee_status SET (pg_attver=39067136);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN manifest_id SET (pg_attver=39897328);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN shipping_line_id SET (pg_attver=41077136);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN shipper_name SET (pg_attver=41099488);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN shipper_customer_id SET (pg_attver=41100112);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN port_of_discharge SET (pg_attver=41100800);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN equipment_size_type SET (pg_attver=41101424);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN required_grade SET (pg_attver=41106496);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN allocation_mode SET (pg_attver=41107368);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN total_qty SET (pg_attver=41108264);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN picked_up_empty_qty SET (pg_attver=41108880);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN gated_in_full_qty SET (pg_attver=41109504);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN allocated_seal_prefix SET (pg_attver=41110128);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN booking_valid_until SET (pg_attver=41110760);
ALTER TABLE ONLY public.export_bookings ALTER COLUMN allow_auto_late_gate_in SET (pg_attver=41111464);


--
-- Name: export_document_files; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.export_document_files (
    id uuid NOT NULL,
    carrier_id uuid NOT NULL,
    uploaded_by uuid NOT NULL,
    object_key text NOT NULL,
    original_name character varying(500) NOT NULL,
    content_type character varying(150) NOT NULL,
    size_bytes bigint NOT NULL,
    sha256 character(64) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT export_document_files_size_bytes_check CHECK (((size_bytes > 0) AND (size_bytes <= 26214400)))
);
ALTER TABLE ONLY public.export_document_files ALTER COLUMN id SET (pg_attver=37286016);
ALTER TABLE ONLY public.export_document_files ALTER COLUMN carrier_id SET (pg_attver=37286016);
ALTER TABLE ONLY public.export_document_files ALTER COLUMN uploaded_by SET (pg_attver=37286016);
ALTER TABLE ONLY public.export_document_files ALTER COLUMN object_key SET (pg_attver=37286016);
ALTER TABLE ONLY public.export_document_files ALTER COLUMN original_name SET (pg_attver=37286016);
ALTER TABLE ONLY public.export_document_files ALTER COLUMN content_type SET (pg_attver=37286016);
ALTER TABLE ONLY public.export_document_files ALTER COLUMN size_bytes SET (pg_attver=37286016);
ALTER TABLE ONLY public.export_document_files ALTER COLUMN sha256 SET (pg_attver=37286016);
ALTER TABLE ONLY public.export_document_files ALTER COLUMN created_at SET (pg_attver=37286016);


--
-- Name: export_gate_links; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.export_gate_links (
    gate_booking_id uuid NOT NULL,
    export_booking_id uuid NOT NULL,
    export_container_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.export_gate_links ALTER COLUMN gate_booking_id SET (pg_attver=37022496);
ALTER TABLE ONLY public.export_gate_links ALTER COLUMN export_booking_id SET (pg_attver=37022496);
ALTER TABLE ONLY public.export_gate_links ALTER COLUMN export_container_id SET (pg_attver=37022496);
ALTER TABLE ONLY public.export_gate_links ALTER COLUMN created_at SET (pg_attver=37022496);


--
-- Name: export_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.export_history (
    id uuid NOT NULL,
    export_booking_id uuid,
    voyage_id uuid,
    event text NOT NULL,
    actor_id uuid,
    description text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.export_history ALTER COLUMN id SET (pg_attver=37057176);
ALTER TABLE ONLY public.export_history ALTER COLUMN export_booking_id SET (pg_attver=37057176);
ALTER TABLE ONLY public.export_history ALTER COLUMN voyage_id SET (pg_attver=37057176);
ALTER TABLE ONLY public.export_history ALTER COLUMN event SET (pg_attver=37057176);
ALTER TABLE ONLY public.export_history ALTER COLUMN actor_id SET (pg_attver=37057176);
ALTER TABLE ONLY public.export_history ALTER COLUMN description SET (pg_attver=37057176);
ALTER TABLE ONLY public.export_history ALTER COLUMN created_at SET (pg_attver=37057176);


--
-- Name: export_inbox; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.export_inbox (
    event_id uuid NOT NULL,
    export_booking_id uuid,
    voyage_id uuid,
    version integer NOT NULL,
    event text NOT NULL,
    payload_hash text NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.export_inbox ALTER COLUMN event_id SET (pg_attver=37120872);
ALTER TABLE ONLY public.export_inbox ALTER COLUMN export_booking_id SET (pg_attver=37120872);
ALTER TABLE ONLY public.export_inbox ALTER COLUMN voyage_id SET (pg_attver=37120872);
ALTER TABLE ONLY public.export_inbox ALTER COLUMN version SET (pg_attver=37120872);
ALTER TABLE ONLY public.export_inbox ALTER COLUMN event SET (pg_attver=37120872);
ALTER TABLE ONLY public.export_inbox ALTER COLUMN payload_hash SET (pg_attver=37120872);
ALTER TABLE ONLY public.export_inbox ALTER COLUMN received_at SET (pg_attver=37120872);


--
-- Name: export_manifests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.export_manifests (
    voyage_id uuid NOT NULL,
    snapshot jsonb NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    status text DEFAULT 'Draft'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    sent_at timestamp with time zone,
    CONSTRAINT export_manifests_status_check CHECK ((status = ANY (ARRAY['Draft'::text, 'Sent'::text])))
);
ALTER TABLE ONLY public.export_manifests ALTER COLUMN voyage_id SET (pg_attver=37148760);
ALTER TABLE ONLY public.export_manifests ALTER COLUMN snapshot SET (pg_attver=37148760);
ALTER TABLE ONLY public.export_manifests ALTER COLUMN version SET (pg_attver=37148760);
ALTER TABLE ONLY public.export_manifests ALTER COLUMN status SET (pg_attver=37148760);
ALTER TABLE ONLY public.export_manifests ALTER COLUMN created_at SET (pg_attver=37148760);
ALTER TABLE ONLY public.export_manifests ALTER COLUMN sent_at SET (pg_attver=37148760);


--
-- Name: export_outbox; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.export_outbox (
    id uuid NOT NULL,
    export_booking_id uuid,
    voyage_id uuid,
    version integer NOT NULL,
    event text NOT NULL,
    payload jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    delivered_at timestamp with time zone
);
ALTER TABLE ONLY public.export_outbox ALTER COLUMN id SET (pg_attver=37088032);
ALTER TABLE ONLY public.export_outbox ALTER COLUMN export_booking_id SET (pg_attver=37088032);
ALTER TABLE ONLY public.export_outbox ALTER COLUMN voyage_id SET (pg_attver=37088032);
ALTER TABLE ONLY public.export_outbox ALTER COLUMN version SET (pg_attver=37088032);
ALTER TABLE ONLY public.export_outbox ALTER COLUMN event SET (pg_attver=37088032);
ALTER TABLE ONLY public.export_outbox ALTER COLUMN payload SET (pg_attver=37088032);
ALTER TABLE ONLY public.export_outbox ALTER COLUMN created_at SET (pg_attver=37088032);
ALTER TABLE ONLY public.export_outbox ALTER COLUMN delivered_at SET (pg_attver=37088032);


--
-- Name: export_source_reservations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.export_source_reservations (
    export_booking_id uuid NOT NULL,
    container_id uuid NOT NULL,
    declaration_id uuid NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.export_source_reservations ALTER COLUMN export_booking_id SET (pg_attver=37257144);
ALTER TABLE ONLY public.export_source_reservations ALTER COLUMN container_id SET (pg_attver=37257144);
ALTER TABLE ONLY public.export_source_reservations ALTER COLUMN declaration_id SET (pg_attver=37257144);
ALTER TABLE ONLY public.export_source_reservations ALTER COLUMN active SET (pg_attver=37257144);
ALTER TABLE ONLY public.export_source_reservations ALTER COLUMN created_at SET (pg_attver=37257144);


--
-- Name: export_voyages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.export_voyages (
    id uuid NOT NULL,
    line_user_id uuid NOT NULL,
    vessel_name character varying(200) NOT NULL,
    voyage_number character varying(100) NOT NULL,
    port_of_loading character varying(200) NOT NULL,
    port_of_discharge character varying(200) NOT NULL,
    etd timestamp with time zone NOT NULL,
    eta timestamp with time zone,
    receive_from timestamp with time zone NOT NULL,
    cy_cutoff timestamp with time zone NOT NULL,
    vgm_cutoff timestamp with time zone NOT NULL,
    si_cutoff timestamp with time zone NOT NULL,
    status character varying(30) DEFAULT 'Scheduled'::character varying NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    departed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    shipping_line_id uuid,
    vessel_id uuid,
    CONSTRAINT export_voyages_check CHECK (((receive_from < cy_cutoff) AND (cy_cutoff < etd) AND (vgm_cutoff <= etd) AND (si_cutoff <= etd) AND ((eta IS NULL) OR (eta > etd)))),
    CONSTRAINT export_voyages_status_check CHECK (((status)::text = ANY ((ARRAY['Scheduled'::character varying, 'Closed'::character varying, 'Loading'::character varying, 'Departed'::character varying])::text[])))
);
ALTER TABLE ONLY public.export_voyages ALTER COLUMN id SET (pg_attver=36845480);
ALTER TABLE ONLY public.export_voyages ALTER COLUMN line_user_id SET (pg_attver=36845480);
ALTER TABLE ONLY public.export_voyages ALTER COLUMN vessel_name SET (pg_attver=36845480);
ALTER TABLE ONLY public.export_voyages ALTER COLUMN voyage_number SET (pg_attver=36845480);
ALTER TABLE ONLY public.export_voyages ALTER COLUMN port_of_loading SET (pg_attver=36845480);
ALTER TABLE ONLY public.export_voyages ALTER COLUMN port_of_discharge SET (pg_attver=36845480);
ALTER TABLE ONLY public.export_voyages ALTER COLUMN etd SET (pg_attver=36845480);
ALTER TABLE ONLY public.export_voyages ALTER COLUMN eta SET (pg_attver=36845480);
ALTER TABLE ONLY public.export_voyages ALTER COLUMN receive_from SET (pg_attver=36845480);
ALTER TABLE ONLY public.export_voyages ALTER COLUMN cy_cutoff SET (pg_attver=36845480);
ALTER TABLE ONLY public.export_voyages ALTER COLUMN vgm_cutoff SET (pg_attver=36845480);
ALTER TABLE ONLY public.export_voyages ALTER COLUMN si_cutoff SET (pg_attver=36845480);
ALTER TABLE ONLY public.export_voyages ALTER COLUMN status SET (pg_attver=36845480);
ALTER TABLE ONLY public.export_voyages ALTER COLUMN version SET (pg_attver=36845480);
ALTER TABLE ONLY public.export_voyages ALTER COLUMN departed_at SET (pg_attver=36845480);
ALTER TABLE ONLY public.export_voyages ALTER COLUMN created_at SET (pg_attver=36845480);
ALTER TABLE ONLY public.export_voyages ALTER COLUMN shipping_line_id SET (pg_attver=41112096);
ALTER TABLE ONLY public.export_voyages ALTER COLUMN vessel_id SET (pg_attver=41112720);


--
-- Name: gate_barrier_commands; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.gate_barrier_commands (
    id uuid NOT NULL,
    gate_id uuid NOT NULL,
    gate_code text NOT NULL,
    action text NOT NULL,
    status text DEFAULT 'simulated'::text NOT NULL,
    source text NOT NULL,
    verification_id uuid,
    entry_order_id uuid,
    requested_by uuid NOT NULL,
    reason text,
    requested_at timestamp with time zone DEFAULT now() NOT NULL,
    actual_seal_number character varying(100),
    hardware_requested_at timestamp with time zone,
    CONSTRAINT gate_barrier_commands_action_check CHECK ((action = ANY (ARRAY['open'::text, 'close'::text]))),
    CONSTRAINT gate_barrier_commands_source_check CHECK ((source = ANY (ARRAY['automatic'::text, 'manual'::text]))),
    CONSTRAINT gate_barrier_commands_status_check CHECK ((status = ANY (ARRAY['requested'::text, 'simulated'::text, 'acknowledged'::text, 'failed'::text])))
);
ALTER TABLE ONLY public.gate_barrier_commands ALTER COLUMN id SET (pg_attver=36496584);
ALTER TABLE ONLY public.gate_barrier_commands ALTER COLUMN gate_id SET (pg_attver=36496584);
ALTER TABLE ONLY public.gate_barrier_commands ALTER COLUMN gate_code SET (pg_attver=36496584);
ALTER TABLE ONLY public.gate_barrier_commands ALTER COLUMN action SET (pg_attver=36496584);
ALTER TABLE ONLY public.gate_barrier_commands ALTER COLUMN status SET (pg_attver=36496584);
ALTER TABLE ONLY public.gate_barrier_commands ALTER COLUMN source SET (pg_attver=36496584);
ALTER TABLE ONLY public.gate_barrier_commands ALTER COLUMN verification_id SET (pg_attver=36496584);
ALTER TABLE ONLY public.gate_barrier_commands ALTER COLUMN entry_order_id SET (pg_attver=36496584);
ALTER TABLE ONLY public.gate_barrier_commands ALTER COLUMN requested_by SET (pg_attver=36496584);
ALTER TABLE ONLY public.gate_barrier_commands ALTER COLUMN reason SET (pg_attver=36496584);
ALTER TABLE ONLY public.gate_barrier_commands ALTER COLUMN requested_at SET (pg_attver=36496584);
ALTER TABLE ONLY public.gate_barrier_commands ALTER COLUMN actual_seal_number SET (pg_attver=37178760);
ALTER TABLE ONLY public.gate_barrier_commands ALTER COLUMN hardware_requested_at SET (pg_attver=39893936);


--
-- Name: gate_entry_orders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.gate_entry_orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    booking_id uuid NOT NULL,
    driver_id uuid NOT NULL,
    truck_id uuid,
    vehicle_plate text NOT NULL,
    status text NOT NULL,
    dispatch_version integer NOT NULL,
    issued_at timestamp with time zone DEFAULT now() NOT NULL,
    issued_by uuid,
    valid_from timestamp with time zone NOT NULL,
    valid_until timestamp with time zone NOT NULL,
    acknowledged_at timestamp with time zone,
    consumed_at timestamp with time zone,
    gate_transaction_id uuid,
    source text DEFAULT 'dispatch'::text NOT NULL,
    CONSTRAINT gate_entry_orders_check CHECK ((valid_until > valid_from)),
    CONSTRAINT gate_entry_orders_source_check CHECK ((source = ANY (ARRAY['dispatch'::text, 'gate_scan'::text]))),
    CONSTRAINT gate_entry_orders_status_check CHECK ((status = ANY (ARRAY['pending_ack'::text, 'active'::text, 'consumed'::text, 'expired'::text, 'revoked'::text])))
);
ALTER TABLE ONLY public.gate_entry_orders ALTER COLUMN id SET (pg_attver=36413816);
ALTER TABLE ONLY public.gate_entry_orders ALTER COLUMN booking_id SET (pg_attver=36413816);
ALTER TABLE ONLY public.gate_entry_orders ALTER COLUMN driver_id SET (pg_attver=36413816);
ALTER TABLE ONLY public.gate_entry_orders ALTER COLUMN truck_id SET (pg_attver=36413816);
ALTER TABLE ONLY public.gate_entry_orders ALTER COLUMN vehicle_plate SET (pg_attver=36413816);
ALTER TABLE ONLY public.gate_entry_orders ALTER COLUMN status SET (pg_attver=36413816);
ALTER TABLE ONLY public.gate_entry_orders ALTER COLUMN dispatch_version SET (pg_attver=36413816);
ALTER TABLE ONLY public.gate_entry_orders ALTER COLUMN issued_at SET (pg_attver=36413816);
ALTER TABLE ONLY public.gate_entry_orders ALTER COLUMN issued_by SET (pg_attver=36413816);
ALTER TABLE ONLY public.gate_entry_orders ALTER COLUMN valid_from SET (pg_attver=36413816);
ALTER TABLE ONLY public.gate_entry_orders ALTER COLUMN valid_until SET (pg_attver=36413816);
ALTER TABLE ONLY public.gate_entry_orders ALTER COLUMN acknowledged_at SET (pg_attver=36413816);
ALTER TABLE ONLY public.gate_entry_orders ALTER COLUMN consumed_at SET (pg_attver=36413816);
ALTER TABLE ONLY public.gate_entry_orders ALTER COLUMN gate_transaction_id SET (pg_attver=36413816);
ALTER TABLE ONLY public.gate_entry_orders ALTER COLUMN source SET (pg_attver=39889872);


--
-- Name: gate_media; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.gate_media (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    gate_transaction_id uuid NOT NULL,
    media_url text NOT NULL,
    media_type character varying(50),
    captured_at timestamp with time zone DEFAULT now() NOT NULL,
    eir_transaction_id uuid,
    subject_type character varying(30),
    capture_stage character varying(30),
    movement_direction character varying(10),
    view_label character varying(50),
    camera_id character varying(100),
    storage_provider character varying(50),
    bucket_name character varying(150),
    storage_key text,
    mime_type character varying(150),
    file_size_bytes bigint,
    sha256 character(64),
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL
);
ALTER TABLE ONLY public.gate_media ALTER COLUMN id SET (pg_attver=31247680);
ALTER TABLE ONLY public.gate_media ALTER COLUMN gate_transaction_id SET (pg_attver=31247680);
ALTER TABLE ONLY public.gate_media ALTER COLUMN media_url SET (pg_attver=31247680);
ALTER TABLE ONLY public.gate_media ALTER COLUMN media_type SET (pg_attver=31247680);
ALTER TABLE ONLY public.gate_media ALTER COLUMN captured_at SET (pg_attver=31247680);
ALTER TABLE ONLY public.gate_media ALTER COLUMN eir_transaction_id SET (pg_attver=31247680);
ALTER TABLE ONLY public.gate_media ALTER COLUMN subject_type SET (pg_attver=31247680);
ALTER TABLE ONLY public.gate_media ALTER COLUMN capture_stage SET (pg_attver=31247680);
ALTER TABLE ONLY public.gate_media ALTER COLUMN movement_direction SET (pg_attver=31247680);
ALTER TABLE ONLY public.gate_media ALTER COLUMN view_label SET (pg_attver=31247680);
ALTER TABLE ONLY public.gate_media ALTER COLUMN camera_id SET (pg_attver=31247680);
ALTER TABLE ONLY public.gate_media ALTER COLUMN storage_provider SET (pg_attver=31247680);
ALTER TABLE ONLY public.gate_media ALTER COLUMN bucket_name SET (pg_attver=31247680);
ALTER TABLE ONLY public.gate_media ALTER COLUMN storage_key SET (pg_attver=31247680);
ALTER TABLE ONLY public.gate_media ALTER COLUMN mime_type SET (pg_attver=31247680);
ALTER TABLE ONLY public.gate_media ALTER COLUMN file_size_bytes SET (pg_attver=31247680);
ALTER TABLE ONLY public.gate_media ALTER COLUMN sha256 SET (pg_attver=31247680);
ALTER TABLE ONLY public.gate_media ALTER COLUMN metadata SET (pg_attver=31247680);


--
-- Name: gate_transaction_containers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.gate_transaction_containers (
    gate_transaction_id uuid NOT NULL,
    container_id uuid NOT NULL
);
ALTER TABLE ONLY public.gate_transaction_containers ALTER COLUMN gate_transaction_id SET (pg_attver=31274512);
ALTER TABLE ONLY public.gate_transaction_containers ALTER COLUMN container_id SET (pg_attver=31274512);


--
-- Name: gate_transactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.gate_transactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    booking_id uuid,
    gate_id uuid NOT NULL,
    lane_code character varying(50),
    driver_id uuid,
    truck_id uuid,
    gate_type public.gate_type NOT NULL,
    status public.gate_status DEFAULT 'pending'::public.gate_status NOT NULL,
    checked_by uuid,
    plate_number_detected character varying(30),
    rfid_tag_detected character varying(100),
    vehicle_detected boolean DEFAULT true NOT NULL,
    verification_status public.gate_verification_status DEFAULT 'pass'::public.gate_verification_status,
    verification_record_id uuid,
    checked_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    block_reason text,
    booking_operation_id uuid,
    container_number character varying(20),
    recognition_result jsonb,
    override_by uuid,
    override_reason text,
    eir_number character varying(100),
    actual_seal_number character varying(100)
);
ALTER TABLE ONLY public.gate_transactions ALTER COLUMN id SET (pg_attver=31281048);
ALTER TABLE ONLY public.gate_transactions ALTER COLUMN booking_id SET (pg_attver=31281048);
ALTER TABLE ONLY public.gate_transactions ALTER COLUMN gate_id SET (pg_attver=31281048);
ALTER TABLE ONLY public.gate_transactions ALTER COLUMN lane_code SET (pg_attver=31281048);
ALTER TABLE ONLY public.gate_transactions ALTER COLUMN driver_id SET (pg_attver=31281048);
ALTER TABLE ONLY public.gate_transactions ALTER COLUMN truck_id SET (pg_attver=31281048);
ALTER TABLE ONLY public.gate_transactions ALTER COLUMN gate_type SET (pg_attver=31281048);
ALTER TABLE ONLY public.gate_transactions ALTER COLUMN status SET (pg_attver=31281048);
ALTER TABLE ONLY public.gate_transactions ALTER COLUMN checked_by SET (pg_attver=31281048);
ALTER TABLE ONLY public.gate_transactions ALTER COLUMN plate_number_detected SET (pg_attver=31281048);
ALTER TABLE ONLY public.gate_transactions ALTER COLUMN rfid_tag_detected SET (pg_attver=31281048);
ALTER TABLE ONLY public.gate_transactions ALTER COLUMN vehicle_detected SET (pg_attver=31281048);
ALTER TABLE ONLY public.gate_transactions ALTER COLUMN verification_status SET (pg_attver=31281048);
ALTER TABLE ONLY public.gate_transactions ALTER COLUMN verification_record_id SET (pg_attver=31281048);
ALTER TABLE ONLY public.gate_transactions ALTER COLUMN checked_at SET (pg_attver=31281048);
ALTER TABLE ONLY public.gate_transactions ALTER COLUMN completed_at SET (pg_attver=31281048);
ALTER TABLE ONLY public.gate_transactions ALTER COLUMN block_reason SET (pg_attver=31281048);
ALTER TABLE ONLY public.gate_transactions ALTER COLUMN booking_operation_id SET (pg_attver=36676360);
ALTER TABLE ONLY public.gate_transactions ALTER COLUMN container_number SET (pg_attver=36676808);
ALTER TABLE ONLY public.gate_transactions ALTER COLUMN recognition_result SET (pg_attver=36677248);
ALTER TABLE ONLY public.gate_transactions ALTER COLUMN override_by SET (pg_attver=36678104);
ALTER TABLE ONLY public.gate_transactions ALTER COLUMN override_reason SET (pg_attver=36678536);
ALTER TABLE ONLY public.gate_transactions ALTER COLUMN eir_number SET (pg_attver=36678976);
ALTER TABLE ONLY public.gate_transactions ALTER COLUMN actual_seal_number SET (pg_attver=37178272);


--
-- Name: gate_verification_records; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.gate_verification_records (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    verification_code character varying(80) NOT NULL,
    gate_id uuid,
    lane_code character varying(50),
    gate_transaction_id uuid,
    booking_id uuid,
    truck_id uuid,
    driver_id uuid,
    detected_plate character varying(30) NOT NULL,
    rfid_tag character varying(100),
    vehicle_detected boolean DEFAULT true NOT NULL,
    plate_confidence double precision,
    camera_id character varying(100),
    verification_type character varying(50) DEFAULT 'gate_in'::public.gate_type NOT NULL,
    status character varying(50) DEFAULT 'pass'::public.gate_verification_status NOT NULL,
    failure_reason character varying(100),
    rule_evaluations jsonb,
    plate_image_url text,
    overview_image_url text,
    notes character varying,
    verified_at timestamp with time zone DEFAULT now() NOT NULL,
    gate_code character varying,
    booking_number text,
    vehicle_plate text,
    driver_name text,
    processed_by text,
    ocr_raw_data text
);
ALTER TABLE ONLY public.gate_verification_records ALTER COLUMN id SET (pg_attver=31308008);
ALTER TABLE ONLY public.gate_verification_records ALTER COLUMN verification_code SET (pg_attver=31308008);
ALTER TABLE ONLY public.gate_verification_records ALTER COLUMN gate_id SET (pg_attver=31308008);
ALTER TABLE ONLY public.gate_verification_records ALTER COLUMN lane_code SET (pg_attver=31308008);
ALTER TABLE ONLY public.gate_verification_records ALTER COLUMN gate_transaction_id SET (pg_attver=31308008);
ALTER TABLE ONLY public.gate_verification_records ALTER COLUMN booking_id SET (pg_attver=31308008);
ALTER TABLE ONLY public.gate_verification_records ALTER COLUMN truck_id SET (pg_attver=31308008);
ALTER TABLE ONLY public.gate_verification_records ALTER COLUMN driver_id SET (pg_attver=31308008);
ALTER TABLE ONLY public.gate_verification_records ALTER COLUMN detected_plate SET (pg_attver=31308008);
ALTER TABLE ONLY public.gate_verification_records ALTER COLUMN rfid_tag SET (pg_attver=31308008);
ALTER TABLE ONLY public.gate_verification_records ALTER COLUMN vehicle_detected SET (pg_attver=31308008);
ALTER TABLE ONLY public.gate_verification_records ALTER COLUMN plate_confidence SET (pg_attver=43132800);
ALTER TABLE ONLY public.gate_verification_records ALTER COLUMN camera_id SET (pg_attver=43132800);
ALTER TABLE ONLY public.gate_verification_records ALTER COLUMN verification_type SET (pg_attver=43132800);
ALTER TABLE ONLY public.gate_verification_records ALTER COLUMN status SET (pg_attver=43132800);
ALTER TABLE ONLY public.gate_verification_records ALTER COLUMN failure_reason SET (pg_attver=43132800);
ALTER TABLE ONLY public.gate_verification_records ALTER COLUMN rule_evaluations SET (pg_attver=43132800);
ALTER TABLE ONLY public.gate_verification_records ALTER COLUMN plate_image_url SET (pg_attver=43132800);
ALTER TABLE ONLY public.gate_verification_records ALTER COLUMN overview_image_url SET (pg_attver=43132800);
ALTER TABLE ONLY public.gate_verification_records ALTER COLUMN notes SET (pg_attver=43148072);
ALTER TABLE ONLY public.gate_verification_records ALTER COLUMN verified_at SET (pg_attver=43148072);
ALTER TABLE ONLY public.gate_verification_records ALTER COLUMN gate_code SET (pg_attver=43148072);
ALTER TABLE ONLY public.gate_verification_records ALTER COLUMN booking_number SET (pg_attver=43148072);
ALTER TABLE ONLY public.gate_verification_records ALTER COLUMN vehicle_plate SET (pg_attver=43148072);
ALTER TABLE ONLY public.gate_verification_records ALTER COLUMN driver_name SET (pg_attver=43148072);
ALTER TABLE ONLY public.gate_verification_records ALTER COLUMN processed_by SET (pg_attver=43148072);
ALTER TABLE ONLY public.gate_verification_records ALTER COLUMN ocr_raw_data SET (pg_attver=43148072);


--
-- Name: gates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.gates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(50) NOT NULL,
    name character varying(100) NOT NULL,
    location text,
    is_active boolean DEFAULT true NOT NULL
);
ALTER TABLE ONLY public.gates ALTER COLUMN id SET (pg_attver=31340712);
ALTER TABLE ONLY public.gates ALTER COLUMN code SET (pg_attver=31340712);
ALTER TABLE ONLY public.gates ALTER COLUMN name SET (pg_attver=31340712);
ALTER TABLE ONLY public.gates ALTER COLUMN location SET (pg_attver=31340712);
ALTER TABLE ONLY public.gates ALTER COLUMN is_active SET (pg_attver=31340712);


--
-- Name: import_shipment_containers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.import_shipment_containers (
    shipment_id uuid NOT NULL,
    container_no character varying NOT NULL,
    iso_type character varying,
    seal_no character varying,
    gross_weight_kg numeric
);
ALTER TABLE ONLY public.import_shipment_containers ALTER COLUMN shipment_id SET (pg_attver=41142936);
ALTER TABLE ONLY public.import_shipment_containers ALTER COLUMN container_no SET (pg_attver=41142936);
ALTER TABLE ONLY public.import_shipment_containers ALTER COLUMN iso_type SET (pg_attver=41142936);
ALTER TABLE ONLY public.import_shipment_containers ALTER COLUMN seal_no SET (pg_attver=41142936);
ALTER TABLE ONLY public.import_shipment_containers ALTER COLUMN gross_weight_kg SET (pg_attver=41142936);


--
-- Name: import_shipments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.import_shipments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    bl_number character varying(100) NOT NULL,
    pre_alert_id uuid,
    line_user_id uuid NOT NULL,
    consignee_company_id uuid,
    status character varying(30) DEFAULT 'RECEIVED'::character varying NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    vessel_name character varying(200),
    voyage_number character varying(100),
    port_of_loading character varying(200),
    port_of_discharge character varying(200),
    etd timestamp with time zone,
    eta timestamp with time zone,
    bl_type character varying(20),
    freight_terms character varying(20),
    shipper text,
    consignee text,
    notify_party text,
    cargo_description text,
    containers jsonb DEFAULT '[]'::jsonb NOT NULL,
    reconciled_at timestamp with time zone,
    mismatch jsonb,
    mismatch_note text,
    notice jsonb,
    notice_version integer DEFAULT 0 NOT NULL,
    notice_deadline timestamp with time zone,
    auto_accepted boolean DEFAULT false NOT NULL,
    invoice_info jsonb,
    contact_info jsonb,
    amendment_request jsonb,
    authorization_file_url text,
    release_check jsonb,
    do_number character varying(100),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    shipping_line_id uuid,
    vessel_id uuid,
    CONSTRAINT import_shipments_status_check CHECK (((status)::text = ANY ((ARRAY['RECEIVED'::character varying, 'MISMATCH'::character varying, 'NOTICE_SENT'::character varying, 'AMENDMENT_REQUESTED'::character varying, 'CONFIRMED'::character varying, 'RELEASE_VERIFIED'::character varying, 'DO_ISSUED'::character varying])::text[])))
);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN id SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN bl_number SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN pre_alert_id SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN line_user_id SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN consignee_company_id SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN status SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN version SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN vessel_name SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN voyage_number SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN port_of_loading SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN port_of_discharge SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN etd SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN eta SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN bl_type SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN freight_terms SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN shipper SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN consignee SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN notify_party SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN cargo_description SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN containers SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN reconciled_at SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN mismatch SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN mismatch_note SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN notice SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN notice_version SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN notice_deadline SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN auto_accepted SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN invoice_info SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN contact_info SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN amendment_request SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN authorization_file_url SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN release_check SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN do_number SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN created_at SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN updated_at SET (pg_attver=39119104);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN shipping_line_id SET (pg_attver=41165848);
ALTER TABLE ONLY public.import_shipments ALTER COLUMN vessel_id SET (pg_attver=41174384);


--
-- Name: incidents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.incidents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    reported_by uuid,
    module character varying(80) NOT NULL,
    title character varying(200) NOT NULL,
    description text,
    severity public.severity_level DEFAULT 'medium'::public.severity_level NOT NULL,
    status public.incident_status DEFAULT 'open'::public.incident_status NOT NULL,
    related_container_id uuid,
    related_vessel_call_id uuid,
    related_gate_transaction_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    resolved_at timestamp with time zone
);
ALTER TABLE ONLY public.incidents ALTER COLUMN id SET (pg_attver=31358288);
ALTER TABLE ONLY public.incidents ALTER COLUMN reported_by SET (pg_attver=31358288);
ALTER TABLE ONLY public.incidents ALTER COLUMN module SET (pg_attver=31358288);
ALTER TABLE ONLY public.incidents ALTER COLUMN title SET (pg_attver=31358288);
ALTER TABLE ONLY public.incidents ALTER COLUMN description SET (pg_attver=31358288);
ALTER TABLE ONLY public.incidents ALTER COLUMN severity SET (pg_attver=31358288);
ALTER TABLE ONLY public.incidents ALTER COLUMN status SET (pg_attver=31358288);
ALTER TABLE ONLY public.incidents ALTER COLUMN related_container_id SET (pg_attver=31358288);
ALTER TABLE ONLY public.incidents ALTER COLUMN related_vessel_call_id SET (pg_attver=31358288);
ALTER TABLE ONLY public.incidents ALTER COLUMN related_gate_transaction_id SET (pg_attver=31358288);
ALTER TABLE ONLY public.incidents ALTER COLUMN created_at SET (pg_attver=31358288);
ALTER TABLE ONLY public.incidents ALTER COLUMN resolved_at SET (pg_attver=31358288);


--
-- Name: invoices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invoices (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    carrier_id uuid NOT NULL,
    invoice_no character varying(80) NOT NULL,
    status public.invoice_status DEFAULT 'draft'::public.invoice_status NOT NULL,
    subtotal numeric(12,2) DEFAULT 0 NOT NULL,
    tax_amount numeric(12,2) DEFAULT 0 NOT NULL,
    total_amount numeric(12,2) DEFAULT 0 NOT NULL,
    paid_amount numeric(12,2) DEFAULT 0 NOT NULL,
    issued_by uuid,
    issued_at timestamp with time zone,
    due_date date,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.invoices ALTER COLUMN id SET (pg_attver=31383256);
ALTER TABLE ONLY public.invoices ALTER COLUMN carrier_id SET (pg_attver=31383256);
ALTER TABLE ONLY public.invoices ALTER COLUMN invoice_no SET (pg_attver=31383256);
ALTER TABLE ONLY public.invoices ALTER COLUMN status SET (pg_attver=31383256);
ALTER TABLE ONLY public.invoices ALTER COLUMN subtotal SET (pg_attver=31383256);
ALTER TABLE ONLY public.invoices ALTER COLUMN tax_amount SET (pg_attver=31383256);
ALTER TABLE ONLY public.invoices ALTER COLUMN total_amount SET (pg_attver=31383256);
ALTER TABLE ONLY public.invoices ALTER COLUMN paid_amount SET (pg_attver=31383256);
ALTER TABLE ONLY public.invoices ALTER COLUMN issued_by SET (pg_attver=31383256);
ALTER TABLE ONLY public.invoices ALTER COLUMN issued_at SET (pg_attver=31383256);
ALTER TABLE ONLY public.invoices ALTER COLUMN due_date SET (pg_attver=31383256);
ALTER TABLE ONLY public.invoices ALTER COLUMN created_at SET (pg_attver=31383256);


--
-- Name: lift_operations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.lift_operations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    equipment_id uuid NOT NULL,
    container_id uuid NOT NULL,
    performed_by uuid,
    block_id uuid,
    operation_type character varying(80) NOT NULL,
    fee_amount numeric(12,2) DEFAULT 0 NOT NULL,
    performed_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.lift_operations ALTER COLUMN id SET (pg_attver=31410736);
ALTER TABLE ONLY public.lift_operations ALTER COLUMN equipment_id SET (pg_attver=31410736);
ALTER TABLE ONLY public.lift_operations ALTER COLUMN container_id SET (pg_attver=31410736);
ALTER TABLE ONLY public.lift_operations ALTER COLUMN performed_by SET (pg_attver=31410736);
ALTER TABLE ONLY public.lift_operations ALTER COLUMN block_id SET (pg_attver=31410736);
ALTER TABLE ONLY public.lift_operations ALTER COLUMN operation_type SET (pg_attver=31410736);
ALTER TABLE ONLY public.lift_operations ALTER COLUMN fee_amount SET (pg_attver=31410736);
ALTER TABLE ONLY public.lift_operations ALTER COLUMN performed_at SET (pg_attver=31410736);


--
-- Name: nexusport_schema_versions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.nexusport_schema_versions (
    version character varying(80) NOT NULL,
    description text NOT NULL,
    applied_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.nexusport_schema_versions ALTER COLUMN version SET (pg_attver=31425080);
ALTER TABLE ONLY public.nexusport_schema_versions ALTER COLUMN description SET (pg_attver=31425080);
ALTER TABLE ONLY public.nexusport_schema_versions ALTER COLUMN applied_at SET (pg_attver=31425080);


--
-- Name: notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    receiver_user_id uuid,
    receiver_carrier_id uuid,
    channel public.notification_channel DEFAULT 'app'::public.notification_channel NOT NULL,
    title character varying(200) NOT NULL,
    message text NOT NULL,
    is_read boolean DEFAULT false NOT NULL,
    read_at timestamp with time zone,
    scheduled_at timestamp with time zone,
    sent_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.notifications ALTER COLUMN id SET (pg_attver=31439912);
ALTER TABLE ONLY public.notifications ALTER COLUMN receiver_user_id SET (pg_attver=31439912);
ALTER TABLE ONLY public.notifications ALTER COLUMN receiver_carrier_id SET (pg_attver=31439912);
ALTER TABLE ONLY public.notifications ALTER COLUMN channel SET (pg_attver=31439912);
ALTER TABLE ONLY public.notifications ALTER COLUMN title SET (pg_attver=31439912);
ALTER TABLE ONLY public.notifications ALTER COLUMN message SET (pg_attver=31439912);
ALTER TABLE ONLY public.notifications ALTER COLUMN is_read SET (pg_attver=31439912);
ALTER TABLE ONLY public.notifications ALTER COLUMN read_at SET (pg_attver=31439912);
ALTER TABLE ONLY public.notifications ALTER COLUMN scheduled_at SET (pg_attver=31439912);
ALTER TABLE ONLY public.notifications ALTER COLUMN sent_at SET (pg_attver=31439912);
ALTER TABLE ONLY public.notifications ALTER COLUMN created_at SET (pg_attver=31439912);


--
-- Name: ocr_results; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ocr_results (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    gate_transaction_id uuid,
    image_url text,
    camera_id character varying(100),
    detected_plate character varying(30),
    confidence numeric(5,2),
    rfid_tag character varying(100),
    vehicle_detected boolean DEFAULT true NOT NULL,
    raw_result jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    eir_transaction_id uuid,
    detected_container_no character varying(30),
    detected_seal_no character varying(100),
    subject_type character varying(30)
);
ALTER TABLE ONLY public.ocr_results ALTER COLUMN id SET (pg_attver=31462928);
ALTER TABLE ONLY public.ocr_results ALTER COLUMN gate_transaction_id SET (pg_attver=31462928);
ALTER TABLE ONLY public.ocr_results ALTER COLUMN image_url SET (pg_attver=31462928);
ALTER TABLE ONLY public.ocr_results ALTER COLUMN camera_id SET (pg_attver=31462928);
ALTER TABLE ONLY public.ocr_results ALTER COLUMN detected_plate SET (pg_attver=31462928);
ALTER TABLE ONLY public.ocr_results ALTER COLUMN confidence SET (pg_attver=31462928);
ALTER TABLE ONLY public.ocr_results ALTER COLUMN rfid_tag SET (pg_attver=31462928);
ALTER TABLE ONLY public.ocr_results ALTER COLUMN vehicle_detected SET (pg_attver=31462928);
ALTER TABLE ONLY public.ocr_results ALTER COLUMN raw_result SET (pg_attver=31462928);
ALTER TABLE ONLY public.ocr_results ALTER COLUMN created_at SET (pg_attver=31462928);
ALTER TABLE ONLY public.ocr_results ALTER COLUMN eir_transaction_id SET (pg_attver=31462928);
ALTER TABLE ONLY public.ocr_results ALTER COLUMN detected_container_no SET (pg_attver=31462928);
ALTER TABLE ONLY public.ocr_results ALTER COLUMN detected_seal_no SET (pg_attver=31462928);
ALTER TABLE ONLY public.ocr_results ALTER COLUMN subject_type SET (pg_attver=31462928);


--
-- Name: operation_plans; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.operation_plans (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    vessel_call_id uuid NOT NULL,
    plan_code character varying(80) NOT NULL,
    description text,
    total_discharge integer DEFAULT 0 NOT NULL,
    total_load integer DEFAULT 0 NOT NULL,
    planned_start_at timestamp with time zone,
    planned_end_at timestamp with time zone,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.operation_plans ALTER COLUMN id SET (pg_attver=31482840);
ALTER TABLE ONLY public.operation_plans ALTER COLUMN vessel_call_id SET (pg_attver=31482840);
ALTER TABLE ONLY public.operation_plans ALTER COLUMN plan_code SET (pg_attver=31482840);
ALTER TABLE ONLY public.operation_plans ALTER COLUMN description SET (pg_attver=31482840);
ALTER TABLE ONLY public.operation_plans ALTER COLUMN total_discharge SET (pg_attver=31482840);
ALTER TABLE ONLY public.operation_plans ALTER COLUMN total_load SET (pg_attver=31482840);
ALTER TABLE ONLY public.operation_plans ALTER COLUMN planned_start_at SET (pg_attver=31482840);
ALTER TABLE ONLY public.operation_plans ALTER COLUMN planned_end_at SET (pg_attver=31482840);
ALTER TABLE ONLY public.operation_plans ALTER COLUMN created_by SET (pg_attver=31482840);
ALTER TABLE ONLY public.operation_plans ALTER COLUMN created_at SET (pg_attver=31482840);


--
-- Name: optimization_suggestions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.optimization_suggestions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    container_id uuid,
    suggested_slot_id uuid,
    suggestion_type character varying(100) NOT NULL,
    reason text,
    score numeric(5,2),
    is_accepted boolean,
    accepted_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.optimization_suggestions ALTER COLUMN id SET (pg_attver=31504520);
ALTER TABLE ONLY public.optimization_suggestions ALTER COLUMN container_id SET (pg_attver=31504520);
ALTER TABLE ONLY public.optimization_suggestions ALTER COLUMN suggested_slot_id SET (pg_attver=31504520);
ALTER TABLE ONLY public.optimization_suggestions ALTER COLUMN suggestion_type SET (pg_attver=31504520);
ALTER TABLE ONLY public.optimization_suggestions ALTER COLUMN reason SET (pg_attver=31504520);
ALTER TABLE ONLY public.optimization_suggestions ALTER COLUMN score SET (pg_attver=31504520);
ALTER TABLE ONLY public.optimization_suggestions ALTER COLUMN is_accepted SET (pg_attver=31504520);
ALTER TABLE ONLY public.optimization_suggestions ALTER COLUMN accepted_by SET (pg_attver=31504520);
ALTER TABLE ONLY public.optimization_suggestions ALTER COLUMN created_at SET (pg_attver=31504520);


--
-- Name: oversized_details; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.oversized_details (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    container_id uuid NOT NULL,
    length_over_cm numeric(10,2) DEFAULT 0 NOT NULL,
    width_over_cm numeric(10,2) DEFAULT 0 NOT NULL,
    height_over_cm numeric(10,2) DEFAULT 0 NOT NULL,
    note text
);
ALTER TABLE ONLY public.oversized_details ALTER COLUMN id SET (pg_attver=31522464);
ALTER TABLE ONLY public.oversized_details ALTER COLUMN container_id SET (pg_attver=31522464);
ALTER TABLE ONLY public.oversized_details ALTER COLUMN length_over_cm SET (pg_attver=31522464);
ALTER TABLE ONLY public.oversized_details ALTER COLUMN width_over_cm SET (pg_attver=31522464);
ALTER TABLE ONLY public.oversized_details ALTER COLUMN height_over_cm SET (pg_attver=31522464);
ALTER TABLE ONLY public.oversized_details ALTER COLUMN note SET (pg_attver=31522464);


--
-- Name: payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    invoice_id uuid NOT NULL,
    method public.payment_method NOT NULL,
    status public.payment_status DEFAULT 'pending'::public.payment_status NOT NULL,
    amount numeric(12,2) NOT NULL,
    transaction_ref character varying(150),
    paid_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.payments ALTER COLUMN id SET (pg_attver=31543544);
ALTER TABLE ONLY public.payments ALTER COLUMN invoice_id SET (pg_attver=31543544);
ALTER TABLE ONLY public.payments ALTER COLUMN method SET (pg_attver=31543544);
ALTER TABLE ONLY public.payments ALTER COLUMN status SET (pg_attver=31543544);
ALTER TABLE ONLY public.payments ALTER COLUMN amount SET (pg_attver=31543544);
ALTER TABLE ONLY public.payments ALTER COLUMN transaction_ref SET (pg_attver=31543544);
ALTER TABLE ONLY public.payments ALTER COLUMN paid_at SET (pg_attver=31543544);
ALTER TABLE ONLY public.payments ALTER COLUMN created_at SET (pg_attver=31543544);


--
-- Name: permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.permissions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(100) NOT NULL,
    name character varying(150) NOT NULL,
    module character varying(80) NOT NULL,
    description text
);
ALTER TABLE ONLY public.permissions ALTER COLUMN id SET (pg_attver=31558032);
ALTER TABLE ONLY public.permissions ALTER COLUMN code SET (pg_attver=31558032);
ALTER TABLE ONLY public.permissions ALTER COLUMN name SET (pg_attver=31558032);
ALTER TABLE ONLY public.permissions ALTER COLUMN module SET (pg_attver=31558032);
ALTER TABLE ONLY public.permissions ALTER COLUMN description SET (pg_attver=31558032);


--
-- Name: persistent_yard_reservations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.persistent_yard_reservations (
    id character varying NOT NULL,
    container_no character varying,
    booking_code character varying,
    block_code character varying,
    bay integer,
    row_no integer,
    tier integer,
    size integer,
    status character varying,
    data jsonb DEFAULT '{}'::jsonb,
    updated_at timestamp with time zone DEFAULT now()
);
ALTER TABLE ONLY public.persistent_yard_reservations ALTER COLUMN id SET (pg_attver=41176696);
ALTER TABLE ONLY public.persistent_yard_reservations ALTER COLUMN container_no SET (pg_attver=41176696);
ALTER TABLE ONLY public.persistent_yard_reservations ALTER COLUMN booking_code SET (pg_attver=41176696);
ALTER TABLE ONLY public.persistent_yard_reservations ALTER COLUMN block_code SET (pg_attver=41176696);
ALTER TABLE ONLY public.persistent_yard_reservations ALTER COLUMN bay SET (pg_attver=41176696);
ALTER TABLE ONLY public.persistent_yard_reservations ALTER COLUMN row_no SET (pg_attver=41176696);
ALTER TABLE ONLY public.persistent_yard_reservations ALTER COLUMN tier SET (pg_attver=41176696);
ALTER TABLE ONLY public.persistent_yard_reservations ALTER COLUMN size SET (pg_attver=41176696);
ALTER TABLE ONLY public.persistent_yard_reservations ALTER COLUMN status SET (pg_attver=41176696);
ALTER TABLE ONLY public.persistent_yard_reservations ALTER COLUMN data SET (pg_attver=41176696);
ALTER TABLE ONLY public.persistent_yard_reservations ALTER COLUMN updated_at SET (pg_attver=41176696);


--
-- Name: pre_alert_containers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pre_alert_containers (
    pre_alert_id uuid NOT NULL,
    container_no character varying NOT NULL,
    iso_type character varying,
    seal_no character varying,
    vgm_kg numeric
);
ALTER TABLE ONLY public.pre_alert_containers ALTER COLUMN pre_alert_id SET (pg_attver=41211536);
ALTER TABLE ONLY public.pre_alert_containers ALTER COLUMN container_no SET (pg_attver=41211536);
ALTER TABLE ONLY public.pre_alert_containers ALTER COLUMN iso_type SET (pg_attver=41211536);
ALTER TABLE ONLY public.pre_alert_containers ALTER COLUMN seal_no SET (pg_attver=41211536);
ALTER TABLE ONLY public.pre_alert_containers ALTER COLUMN vgm_kg SET (pg_attver=41211536);


--
-- Name: preparation_configs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.preparation_configs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    lead_time_minutes integer DEFAULT 0,
    max_rehandle_per_task integer DEFAULT 0,
    staging_block_id uuid,
    reschedule_grace_minutes integer DEFAULT 0,
    delay_check_interval_seconds integer DEFAULT 0,
    estimated_minutes_per_move integer DEFAULT 0,
    weight_due_near integer DEFAULT 0,
    weight_reefer integer DEFAULT 0,
    weight_expiring_free_time integer DEFAULT 0,
    outbound_lead_time_minutes integer DEFAULT 0,
    reefer_max_unplug_minutes integer DEFAULT 0,
    closing_time_grace_minutes integer DEFAULT 0,
    marshalling_mode character varying,
    created_at timestamp with time zone DEFAULT now()
);
ALTER TABLE ONLY public.preparation_configs ALTER COLUMN id SET (pg_attver=41229032);
ALTER TABLE ONLY public.preparation_configs ALTER COLUMN lead_time_minutes SET (pg_attver=41229032);
ALTER TABLE ONLY public.preparation_configs ALTER COLUMN max_rehandle_per_task SET (pg_attver=41229032);
ALTER TABLE ONLY public.preparation_configs ALTER COLUMN staging_block_id SET (pg_attver=41229032);
ALTER TABLE ONLY public.preparation_configs ALTER COLUMN reschedule_grace_minutes SET (pg_attver=41229032);
ALTER TABLE ONLY public.preparation_configs ALTER COLUMN delay_check_interval_seconds SET (pg_attver=41229032);
ALTER TABLE ONLY public.preparation_configs ALTER COLUMN estimated_minutes_per_move SET (pg_attver=41229032);
ALTER TABLE ONLY public.preparation_configs ALTER COLUMN weight_due_near SET (pg_attver=41229032);
ALTER TABLE ONLY public.preparation_configs ALTER COLUMN weight_reefer SET (pg_attver=41229032);
ALTER TABLE ONLY public.preparation_configs ALTER COLUMN weight_expiring_free_time SET (pg_attver=41229032);
ALTER TABLE ONLY public.preparation_configs ALTER COLUMN outbound_lead_time_minutes SET (pg_attver=41229032);
ALTER TABLE ONLY public.preparation_configs ALTER COLUMN reefer_max_unplug_minutes SET (pg_attver=41229032);
ALTER TABLE ONLY public.preparation_configs ALTER COLUMN closing_time_grace_minutes SET (pg_attver=41229032);
ALTER TABLE ONLY public.preparation_configs ALTER COLUMN marshalling_mode SET (pg_attver=41229032);
ALTER TABLE ONLY public.preparation_configs ALTER COLUMN created_at SET (pg_attver=41229032);


--
-- Name: preparation_outbox_messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.preparation_outbox_messages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    event_id character varying,
    event_type character varying,
    payload text,
    version integer DEFAULT 0,
    occurred_at timestamp with time zone,
    published_at timestamp with time zone,
    retry_count integer DEFAULT 0,
    error character varying,
    created_at timestamp with time zone DEFAULT now()
);
ALTER TABLE ONLY public.preparation_outbox_messages ALTER COLUMN id SET (pg_attver=41259456);
ALTER TABLE ONLY public.preparation_outbox_messages ALTER COLUMN event_id SET (pg_attver=41259456);
ALTER TABLE ONLY public.preparation_outbox_messages ALTER COLUMN event_type SET (pg_attver=41259456);
ALTER TABLE ONLY public.preparation_outbox_messages ALTER COLUMN payload SET (pg_attver=41259456);
ALTER TABLE ONLY public.preparation_outbox_messages ALTER COLUMN version SET (pg_attver=41259456);
ALTER TABLE ONLY public.preparation_outbox_messages ALTER COLUMN occurred_at SET (pg_attver=41259456);
ALTER TABLE ONLY public.preparation_outbox_messages ALTER COLUMN published_at SET (pg_attver=41259456);
ALTER TABLE ONLY public.preparation_outbox_messages ALTER COLUMN retry_count SET (pg_attver=41259456);
ALTER TABLE ONLY public.preparation_outbox_messages ALTER COLUMN error SET (pg_attver=41259456);
ALTER TABLE ONLY public.preparation_outbox_messages ALTER COLUMN created_at SET (pg_attver=41259456);


--
-- Name: preparation_tasks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.preparation_tasks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    direction character varying,
    service_order_id uuid,
    slot_booking_id uuid,
    container_no character varying,
    target_ready_at timestamp with time zone,
    start_by timestamp with time zone,
    priority integer DEFAULT 0,
    status character varying,
    planned_rehandle_count integer DEFAULT 0,
    actual_rehandle_count integer DEFAULT 0,
    voyage_id uuid,
    vessel_name character varying,
    voyage_code character varying,
    stowage_position character varying,
    loading_sequence integer,
    quay_crane_code character varying,
    pod character varying,
    vgm_weight double precision,
    is_vgm_verified boolean DEFAULT false,
    is_customs_cleared boolean DEFAULT false,
    has_hold_flag boolean DEFAULT false,
    created_at timestamp with time zone DEFAULT now(),
    ready_at timestamp with time zone,
    cancel_reason character varying,
    note character varying,
    row_version bigint DEFAULT 0,
    vessel_id uuid
);
ALTER TABLE ONLY public.preparation_tasks ALTER COLUMN id SET (pg_attver=41280112);
ALTER TABLE ONLY public.preparation_tasks ALTER COLUMN direction SET (pg_attver=41280112);
ALTER TABLE ONLY public.preparation_tasks ALTER COLUMN service_order_id SET (pg_attver=41280112);
ALTER TABLE ONLY public.preparation_tasks ALTER COLUMN slot_booking_id SET (pg_attver=41280112);
ALTER TABLE ONLY public.preparation_tasks ALTER COLUMN container_no SET (pg_attver=41280112);
ALTER TABLE ONLY public.preparation_tasks ALTER COLUMN target_ready_at SET (pg_attver=41280112);
ALTER TABLE ONLY public.preparation_tasks ALTER COLUMN start_by SET (pg_attver=41280112);
ALTER TABLE ONLY public.preparation_tasks ALTER COLUMN priority SET (pg_attver=41280112);
ALTER TABLE ONLY public.preparation_tasks ALTER COLUMN status SET (pg_attver=41280112);
ALTER TABLE ONLY public.preparation_tasks ALTER COLUMN planned_rehandle_count SET (pg_attver=41280112);
ALTER TABLE ONLY public.preparation_tasks ALTER COLUMN actual_rehandle_count SET (pg_attver=41280112);
ALTER TABLE ONLY public.preparation_tasks ALTER COLUMN voyage_id SET (pg_attver=41280112);
ALTER TABLE ONLY public.preparation_tasks ALTER COLUMN vessel_name SET (pg_attver=41280112);
ALTER TABLE ONLY public.preparation_tasks ALTER COLUMN voyage_code SET (pg_attver=41280112);
ALTER TABLE ONLY public.preparation_tasks ALTER COLUMN stowage_position SET (pg_attver=41280112);
ALTER TABLE ONLY public.preparation_tasks ALTER COLUMN loading_sequence SET (pg_attver=41280112);
ALTER TABLE ONLY public.preparation_tasks ALTER COLUMN quay_crane_code SET (pg_attver=41280112);
ALTER TABLE ONLY public.preparation_tasks ALTER COLUMN pod SET (pg_attver=41280112);
ALTER TABLE ONLY public.preparation_tasks ALTER COLUMN vgm_weight SET (pg_attver=41280112);
ALTER TABLE ONLY public.preparation_tasks ALTER COLUMN is_vgm_verified SET (pg_attver=41280112);
ALTER TABLE ONLY public.preparation_tasks ALTER COLUMN is_customs_cleared SET (pg_attver=41280112);
ALTER TABLE ONLY public.preparation_tasks ALTER COLUMN has_hold_flag SET (pg_attver=41280112);
ALTER TABLE ONLY public.preparation_tasks ALTER COLUMN created_at SET (pg_attver=41280112);
ALTER TABLE ONLY public.preparation_tasks ALTER COLUMN ready_at SET (pg_attver=41280112);
ALTER TABLE ONLY public.preparation_tasks ALTER COLUMN cancel_reason SET (pg_attver=41280112);
ALTER TABLE ONLY public.preparation_tasks ALTER COLUMN note SET (pg_attver=41280112);
ALTER TABLE ONLY public.preparation_tasks ALTER COLUMN row_version SET (pg_attver=41280112);
ALTER TABLE ONLY public.preparation_tasks ALTER COLUMN vessel_id SET (pg_attver=41280112);


--
-- Name: preparation_work_orders; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.preparation_work_orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    preparation_task_id uuid,
    yard_task_id uuid,
    type character varying,
    sequence integer DEFAULT 0,
    container_no character varying,
    from_slot_id uuid,
    to_slot_id uuid,
    equipment_id uuid,
    assignee_id uuid,
    priority integer DEFAULT 0,
    due_at timestamp with time zone,
    status character varying,
    started_at timestamp with time zone,
    completed_at timestamp with time zone,
    fail_reason character varying,
    charge_party character varying,
    selection_reason character varying,
    row_version bigint DEFAULT 0,
    created_at timestamp with time zone DEFAULT now()
);
ALTER TABLE ONLY public.preparation_work_orders ALTER COLUMN id SET (pg_attver=41322880);
ALTER TABLE ONLY public.preparation_work_orders ALTER COLUMN preparation_task_id SET (pg_attver=41322880);
ALTER TABLE ONLY public.preparation_work_orders ALTER COLUMN yard_task_id SET (pg_attver=41322880);
ALTER TABLE ONLY public.preparation_work_orders ALTER COLUMN type SET (pg_attver=41322880);
ALTER TABLE ONLY public.preparation_work_orders ALTER COLUMN sequence SET (pg_attver=41322880);
ALTER TABLE ONLY public.preparation_work_orders ALTER COLUMN container_no SET (pg_attver=41322880);
ALTER TABLE ONLY public.preparation_work_orders ALTER COLUMN from_slot_id SET (pg_attver=41322880);
ALTER TABLE ONLY public.preparation_work_orders ALTER COLUMN to_slot_id SET (pg_attver=41322880);
ALTER TABLE ONLY public.preparation_work_orders ALTER COLUMN equipment_id SET (pg_attver=41322880);
ALTER TABLE ONLY public.preparation_work_orders ALTER COLUMN assignee_id SET (pg_attver=41322880);
ALTER TABLE ONLY public.preparation_work_orders ALTER COLUMN priority SET (pg_attver=41322880);
ALTER TABLE ONLY public.preparation_work_orders ALTER COLUMN due_at SET (pg_attver=41322880);
ALTER TABLE ONLY public.preparation_work_orders ALTER COLUMN status SET (pg_attver=41322880);
ALTER TABLE ONLY public.preparation_work_orders ALTER COLUMN started_at SET (pg_attver=41322880);
ALTER TABLE ONLY public.preparation_work_orders ALTER COLUMN completed_at SET (pg_attver=41322880);
ALTER TABLE ONLY public.preparation_work_orders ALTER COLUMN fail_reason SET (pg_attver=41322880);
ALTER TABLE ONLY public.preparation_work_orders ALTER COLUMN charge_party SET (pg_attver=41322880);
ALTER TABLE ONLY public.preparation_work_orders ALTER COLUMN selection_reason SET (pg_attver=41322880);
ALTER TABLE ONLY public.preparation_work_orders ALTER COLUMN row_version SET (pg_attver=41322880);
ALTER TABLE ONLY public.preparation_work_orders ALTER COLUMN created_at SET (pg_attver=41322880);


--
-- Name: reefer_alerts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reefer_alerts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    alert_code character varying(50) NOT NULL,
    session_id uuid,
    plug_id uuid,
    container_id uuid,
    alert_type character varying(60) NOT NULL,
    severity public.alert_severity DEFAULT 'WARNING'::public.alert_severity NOT NULL,
    status public.reefer_alert_status DEFAULT 'TRIGGERED'::public.reefer_alert_status NOT NULL,
    message text NOT NULL,
    payload jsonb,
    acknowledged_by uuid,
    acknowledged_at timestamp with time zone,
    resolved_by uuid,
    resolved_at timestamp with time zone,
    resolution_notes text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);
ALTER TABLE ONLY public.reefer_alerts ALTER COLUMN id SET (pg_attver=34728432);
ALTER TABLE ONLY public.reefer_alerts ALTER COLUMN alert_code SET (pg_attver=34728432);
ALTER TABLE ONLY public.reefer_alerts ALTER COLUMN session_id SET (pg_attver=34728432);
ALTER TABLE ONLY public.reefer_alerts ALTER COLUMN plug_id SET (pg_attver=34728432);
ALTER TABLE ONLY public.reefer_alerts ALTER COLUMN container_id SET (pg_attver=34728432);
ALTER TABLE ONLY public.reefer_alerts ALTER COLUMN alert_type SET (pg_attver=34728432);
ALTER TABLE ONLY public.reefer_alerts ALTER COLUMN severity SET (pg_attver=34728432);
ALTER TABLE ONLY public.reefer_alerts ALTER COLUMN status SET (pg_attver=34728432);
ALTER TABLE ONLY public.reefer_alerts ALTER COLUMN message SET (pg_attver=34728432);
ALTER TABLE ONLY public.reefer_alerts ALTER COLUMN payload SET (pg_attver=34728432);
ALTER TABLE ONLY public.reefer_alerts ALTER COLUMN acknowledged_by SET (pg_attver=34728432);
ALTER TABLE ONLY public.reefer_alerts ALTER COLUMN acknowledged_at SET (pg_attver=34728432);
ALTER TABLE ONLY public.reefer_alerts ALTER COLUMN resolved_by SET (pg_attver=34728432);
ALTER TABLE ONLY public.reefer_alerts ALTER COLUMN resolved_at SET (pg_attver=34728432);
ALTER TABLE ONLY public.reefer_alerts ALTER COLUMN resolution_notes SET (pg_attver=34728432);
ALTER TABLE ONLY public.reefer_alerts ALTER COLUMN created_at SET (pg_attver=34728432);
ALTER TABLE ONLY public.reefer_alerts ALTER COLUMN updated_at SET (pg_attver=34728432);


--
-- Name: reefer_plugs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reefer_plugs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    slot_id uuid NOT NULL,
    plug_code character varying(50) NOT NULL,
    is_available boolean DEFAULT true NOT NULL,
    is_power_on boolean DEFAULT false NOT NULL,
    usage_status public.socket_usage_status DEFAULT 'AVAILABLE'::public.socket_usage_status NOT NULL,
    technical_status public.socket_technical_status DEFAULT 'HEALTHY'::public.socket_technical_status NOT NULL,
    voltage_type character varying(30) DEFAULT '380V-3Ph-32A'::character varying,
    max_power_kw numeric(6,2),
    last_maintained_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE ONLY public.reefer_plugs ALTER COLUMN id SET (pg_attver=31579056);
ALTER TABLE ONLY public.reefer_plugs ALTER COLUMN slot_id SET (pg_attver=31579056);
ALTER TABLE ONLY public.reefer_plugs ALTER COLUMN plug_code SET (pg_attver=31579056);
ALTER TABLE ONLY public.reefer_plugs ALTER COLUMN is_available SET (pg_attver=31579056);
ALTER TABLE ONLY public.reefer_plugs ALTER COLUMN is_power_on SET (pg_attver=31579056);
ALTER TABLE ONLY public.reefer_plugs ALTER COLUMN usage_status SET (pg_attver=34586672);
ALTER TABLE ONLY public.reefer_plugs ALTER COLUMN technical_status SET (pg_attver=34588456);
ALTER TABLE ONLY public.reefer_plugs ALTER COLUMN voltage_type SET (pg_attver=34598176);
ALTER TABLE ONLY public.reefer_plugs ALTER COLUMN max_power_kw SET (pg_attver=34600704);
ALTER TABLE ONLY public.reefer_plugs ALTER COLUMN last_maintained_at SET (pg_attver=34601144);
ALTER TABLE ONLY public.reefer_plugs ALTER COLUMN created_at SET (pg_attver=34601584);
ALTER TABLE ONLY public.reefer_plugs ALTER COLUMN updated_at SET (pg_attver=34602752);


--
-- Name: reefer_power_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reefer_power_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    request_no character varying(60) NOT NULL,
    container_id uuid NOT NULL,
    target_temperature numeric(5,2) NOT NULL,
    temperature_unit character varying(5) DEFAULT 'C'::character varying NOT NULL,
    temp_tolerance numeric(4,2) DEFAULT 2.00 NOT NULL,
    cargo_description text,
    special_instructions text,
    status public.reefer_request_status DEFAULT 'PENDING_ASSIGNMENT'::public.reefer_request_status NOT NULL,
    requested_by uuid,
    cancelled_reason text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    booking_id uuid,
    booking_code character varying,
    required_power_kw numeric,
    CONSTRAINT reefer_power_requests_temperature_unit_check CHECK (((temperature_unit)::text = ANY ((ARRAY['C'::character varying, 'F'::character varying])::text[])))
);
ALTER TABLE ONLY public.reefer_power_requests ALTER COLUMN id SET (pg_attver=34543296);
ALTER TABLE ONLY public.reefer_power_requests ALTER COLUMN request_no SET (pg_attver=34543296);
ALTER TABLE ONLY public.reefer_power_requests ALTER COLUMN container_id SET (pg_attver=34543296);
ALTER TABLE ONLY public.reefer_power_requests ALTER COLUMN target_temperature SET (pg_attver=34543296);
ALTER TABLE ONLY public.reefer_power_requests ALTER COLUMN temperature_unit SET (pg_attver=34543296);
ALTER TABLE ONLY public.reefer_power_requests ALTER COLUMN temp_tolerance SET (pg_attver=34543296);
ALTER TABLE ONLY public.reefer_power_requests ALTER COLUMN cargo_description SET (pg_attver=34543296);
ALTER TABLE ONLY public.reefer_power_requests ALTER COLUMN special_instructions SET (pg_attver=34543296);
ALTER TABLE ONLY public.reefer_power_requests ALTER COLUMN status SET (pg_attver=34543296);
ALTER TABLE ONLY public.reefer_power_requests ALTER COLUMN requested_by SET (pg_attver=34543296);
ALTER TABLE ONLY public.reefer_power_requests ALTER COLUMN cancelled_reason SET (pg_attver=34543296);
ALTER TABLE ONLY public.reefer_power_requests ALTER COLUMN created_at SET (pg_attver=34543296);
ALTER TABLE ONLY public.reefer_power_requests ALTER COLUMN updated_at SET (pg_attver=34543296);
ALTER TABLE ONLY public.reefer_power_requests ALTER COLUMN booking_id SET (pg_attver=41346056);
ALTER TABLE ONLY public.reefer_power_requests ALTER COLUMN booking_code SET (pg_attver=41368864);
ALTER TABLE ONLY public.reefer_power_requests ALTER COLUMN required_power_kw SET (pg_attver=41369560);


--
-- Name: reefer_power_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reefer_power_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    container_id uuid NOT NULL,
    plug_id uuid NOT NULL,
    assigned_by uuid,
    started_at timestamp with time zone,
    ended_at timestamp with time zone,
    is_active boolean DEFAULT true NOT NULL,
    last_checked_at timestamp with time zone,
    note text,
    request_id uuid,
    session_status public.power_session_status DEFAULT 'AWAITING_POWER'::public.power_session_status NOT NULL,
    actual_power_status public.actual_power_status DEFAULT 'UNKNOWN'::public.actual_power_status NOT NULL,
    assigned_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    power_confirmed_by uuid,
    termination_reason character varying(100),
    parent_session_id uuid,
    billable_hours numeric(8,2) DEFAULT 0.00,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP,
    booking_id uuid,
    booking_code character varying,
    required_power_kw numeric
);
ALTER TABLE ONLY public.reefer_power_sessions ALTER COLUMN id SET (pg_attver=31592880);
ALTER TABLE ONLY public.reefer_power_sessions ALTER COLUMN container_id SET (pg_attver=31592880);
ALTER TABLE ONLY public.reefer_power_sessions ALTER COLUMN plug_id SET (pg_attver=31592880);
ALTER TABLE ONLY public.reefer_power_sessions ALTER COLUMN assigned_by SET (pg_attver=31592880);
ALTER TABLE ONLY public.reefer_power_sessions ALTER COLUMN started_at SET (pg_attver=31592880);
ALTER TABLE ONLY public.reefer_power_sessions ALTER COLUMN ended_at SET (pg_attver=31592880);
ALTER TABLE ONLY public.reefer_power_sessions ALTER COLUMN is_active SET (pg_attver=31592880);
ALTER TABLE ONLY public.reefer_power_sessions ALTER COLUMN last_checked_at SET (pg_attver=31592880);
ALTER TABLE ONLY public.reefer_power_sessions ALTER COLUMN note SET (pg_attver=31592880);
ALTER TABLE ONLY public.reefer_power_sessions ALTER COLUMN request_id SET (pg_attver=34654728);
ALTER TABLE ONLY public.reefer_power_sessions ALTER COLUMN session_status SET (pg_attver=34655584);
ALTER TABLE ONLY public.reefer_power_sessions ALTER COLUMN actual_power_status SET (pg_attver=34657736);
ALTER TABLE ONLY public.reefer_power_sessions ALTER COLUMN assigned_at SET (pg_attver=34659464);
ALTER TABLE ONLY public.reefer_power_sessions ALTER COLUMN power_confirmed_by SET (pg_attver=34660656);
ALTER TABLE ONLY public.reefer_power_sessions ALTER COLUMN termination_reason SET (pg_attver=34661096);
ALTER TABLE ONLY public.reefer_power_sessions ALTER COLUMN parent_session_id SET (pg_attver=34661536);
ALTER TABLE ONLY public.reefer_power_sessions ALTER COLUMN billable_hours SET (pg_attver=34661976);
ALTER TABLE ONLY public.reefer_power_sessions ALTER COLUMN created_at SET (pg_attver=34663544);
ALTER TABLE ONLY public.reefer_power_sessions ALTER COLUMN updated_at SET (pg_attver=34664712);
ALTER TABLE ONLY public.reefer_power_sessions ALTER COLUMN booking_id SET (pg_attver=41370208);
ALTER TABLE ONLY public.reefer_power_sessions ALTER COLUMN booking_code SET (pg_attver=41375080);
ALTER TABLE ONLY public.reefer_power_sessions ALTER COLUMN required_power_kw SET (pg_attver=41375704);


--
-- Name: reefer_temperature_records; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reefer_temperature_records (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    session_id uuid NOT NULL,
    supply_temperature numeric(5,2),
    return_temperature numeric(5,2) NOT NULL,
    temperature_unit character varying(5) DEFAULT 'C'::character varying NOT NULL,
    ambient_temperature numeric(5,2),
    data_source public.temp_data_source DEFAULT 'MANUAL_INSPECTION'::public.temp_data_source NOT NULL,
    is_abnormal boolean DEFAULT false NOT NULL,
    recorded_by uuid,
    device_id character varying(100),
    notes text,
    recorded_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT reefer_temperature_records_temperature_unit_check CHECK (((temperature_unit)::text = ANY ((ARRAY['C'::character varying, 'F'::character varying])::text[])))
);
ALTER TABLE ONLY public.reefer_temperature_records ALTER COLUMN id SET (pg_attver=34688976);
ALTER TABLE ONLY public.reefer_temperature_records ALTER COLUMN session_id SET (pg_attver=34688976);
ALTER TABLE ONLY public.reefer_temperature_records ALTER COLUMN supply_temperature SET (pg_attver=34688976);
ALTER TABLE ONLY public.reefer_temperature_records ALTER COLUMN return_temperature SET (pg_attver=34688976);
ALTER TABLE ONLY public.reefer_temperature_records ALTER COLUMN temperature_unit SET (pg_attver=34688976);
ALTER TABLE ONLY public.reefer_temperature_records ALTER COLUMN ambient_temperature SET (pg_attver=34688976);
ALTER TABLE ONLY public.reefer_temperature_records ALTER COLUMN data_source SET (pg_attver=34688976);
ALTER TABLE ONLY public.reefer_temperature_records ALTER COLUMN is_abnormal SET (pg_attver=34688976);
ALTER TABLE ONLY public.reefer_temperature_records ALTER COLUMN recorded_by SET (pg_attver=34688976);
ALTER TABLE ONLY public.reefer_temperature_records ALTER COLUMN device_id SET (pg_attver=34688976);
ALTER TABLE ONLY public.reefer_temperature_records ALTER COLUMN notes SET (pg_attver=34688976);
ALTER TABLE ONLY public.reefer_temperature_records ALTER COLUMN recorded_at SET (pg_attver=34688976);


--
-- Name: role_permissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.role_permissions (
    role_id uuid NOT NULL,
    permission_id uuid NOT NULL
);
ALTER TABLE ONLY public.role_permissions ALTER COLUMN role_id SET (pg_attver=31621056);
ALTER TABLE ONLY public.role_permissions ALTER COLUMN permission_id SET (pg_attver=31621056);


--
-- Name: roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(50) NOT NULL,
    name character varying(100) NOT NULL,
    description text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.roles ALTER COLUMN id SET (pg_attver=31628232);
ALTER TABLE ONLY public.roles ALTER COLUMN code SET (pg_attver=31628232);
ALTER TABLE ONLY public.roles ALTER COLUMN name SET (pg_attver=31628232);
ALTER TABLE ONLY public.roles ALTER COLUMN description SET (pg_attver=31628232);
ALTER TABLE ONLY public.roles ALTER COLUMN created_at SET (pg_attver=31628232);


--
-- Name: service_prices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.service_prices (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(80) NOT NULL,
    name character varying(150) NOT NULL,
    container_type_id uuid,
    cargo_type public.cargo_type,
    unit character varying(50) NOT NULL,
    unit_price numeric(12,2) NOT NULL,
    effective_from date NOT NULL,
    effective_to date,
    is_active boolean DEFAULT true NOT NULL
);
ALTER TABLE ONLY public.service_prices ALTER COLUMN id SET (pg_attver=31644944);
ALTER TABLE ONLY public.service_prices ALTER COLUMN code SET (pg_attver=31644944);
ALTER TABLE ONLY public.service_prices ALTER COLUMN name SET (pg_attver=31644944);
ALTER TABLE ONLY public.service_prices ALTER COLUMN container_type_id SET (pg_attver=31644944);
ALTER TABLE ONLY public.service_prices ALTER COLUMN cargo_type SET (pg_attver=31644944);
ALTER TABLE ONLY public.service_prices ALTER COLUMN unit SET (pg_attver=31644944);
ALTER TABLE ONLY public.service_prices ALTER COLUMN unit_price SET (pg_attver=31644944);
ALTER TABLE ONLY public.service_prices ALTER COLUMN effective_from SET (pg_attver=31644944);
ALTER TABLE ONLY public.service_prices ALTER COLUMN effective_to SET (pg_attver=31644944);
ALTER TABLE ONLY public.service_prices ALTER COLUMN is_active SET (pg_attver=31644944);


--
-- Name: shipment_document_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.shipment_document_events (
    id bigint NOT NULL,
    direction character varying(10) NOT NULL,
    file_ref character varying(100) NOT NULL,
    document_type character varying(30) NOT NULL,
    action character varying(40) NOT NULL,
    from_status character varying(40),
    to_status character varying(40),
    actor_user_id uuid,
    actor_username character varying(100),
    actor_role character varying(40),
    channel character varying(20) DEFAULT 'PORTAL'::character varying NOT NULL,
    field_changes jsonb DEFAULT '[]'::jsonb NOT NULL,
    document_version integer,
    snapshot jsonb,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT shipment_document_events_channel_check CHECK (((channel)::text = ANY ((ARRAY['PORTAL'::character varying, 'EMAIL'::character varying, 'SYSTEM'::character varying])::text[]))),
    CONSTRAINT shipment_document_events_direction_check CHECK (((direction)::text = ANY ((ARRAY['EXPORT'::character varying, 'IMPORT'::character varying])::text[])))
);
ALTER TABLE ONLY public.shipment_document_events ALTER COLUMN id SET (pg_attver=39018376);
ALTER TABLE ONLY public.shipment_document_events ALTER COLUMN direction SET (pg_attver=39018376);
ALTER TABLE ONLY public.shipment_document_events ALTER COLUMN file_ref SET (pg_attver=39018376);
ALTER TABLE ONLY public.shipment_document_events ALTER COLUMN document_type SET (pg_attver=39018376);
ALTER TABLE ONLY public.shipment_document_events ALTER COLUMN action SET (pg_attver=39018376);
ALTER TABLE ONLY public.shipment_document_events ALTER COLUMN from_status SET (pg_attver=39018376);
ALTER TABLE ONLY public.shipment_document_events ALTER COLUMN to_status SET (pg_attver=39018376);
ALTER TABLE ONLY public.shipment_document_events ALTER COLUMN actor_user_id SET (pg_attver=39018376);
ALTER TABLE ONLY public.shipment_document_events ALTER COLUMN actor_username SET (pg_attver=39018376);
ALTER TABLE ONLY public.shipment_document_events ALTER COLUMN actor_role SET (pg_attver=39018376);
ALTER TABLE ONLY public.shipment_document_events ALTER COLUMN channel SET (pg_attver=39018376);
ALTER TABLE ONLY public.shipment_document_events ALTER COLUMN field_changes SET (pg_attver=39018376);
ALTER TABLE ONLY public.shipment_document_events ALTER COLUMN document_version SET (pg_attver=39018376);
ALTER TABLE ONLY public.shipment_document_events ALTER COLUMN snapshot SET (pg_attver=39018376);
ALTER TABLE ONLY public.shipment_document_events ALTER COLUMN note SET (pg_attver=39018376);
ALTER TABLE ONLY public.shipment_document_events ALTER COLUMN created_at SET (pg_attver=39018376);


--
-- Name: shipment_document_events_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.shipment_document_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: shipment_document_events_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.shipment_document_events_id_seq OWNED BY public.shipment_document_events.id;


--
-- Name: shipment_pre_alerts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.shipment_pre_alerts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    export_booking_id uuid NOT NULL,
    booking_no character varying(100) NOT NULL,
    bl_number character varying(100) NOT NULL,
    vessel_name character varying(200),
    voyage_number character varying(100),
    port_of_loading character varying(200),
    port_of_discharge character varying(200),
    etd timestamp with time zone,
    eta timestamp with time zone,
    bl_type character varying(20),
    freight_terms character varying(20),
    shipper text,
    consignee text,
    notify_party text,
    containers jsonb DEFAULT '[]'::jsonb NOT NULL,
    payload jsonb NOT NULL,
    status character varying(20) DEFAULT 'SENT'::character varying NOT NULL,
    sent_at timestamp with time zone DEFAULT now() NOT NULL,
    received_at timestamp with time zone,
    vessel_id uuid,
    CONSTRAINT shipment_pre_alerts_status_check CHECK (((status)::text = ANY ((ARRAY['SENT'::character varying, 'RECEIVED'::character varying])::text[])))
);
ALTER TABLE ONLY public.shipment_pre_alerts ALTER COLUMN id SET (pg_attver=39078552);
ALTER TABLE ONLY public.shipment_pre_alerts ALTER COLUMN export_booking_id SET (pg_attver=39078552);
ALTER TABLE ONLY public.shipment_pre_alerts ALTER COLUMN booking_no SET (pg_attver=39078552);
ALTER TABLE ONLY public.shipment_pre_alerts ALTER COLUMN bl_number SET (pg_attver=39078552);
ALTER TABLE ONLY public.shipment_pre_alerts ALTER COLUMN vessel_name SET (pg_attver=39078552);
ALTER TABLE ONLY public.shipment_pre_alerts ALTER COLUMN voyage_number SET (pg_attver=39078552);
ALTER TABLE ONLY public.shipment_pre_alerts ALTER COLUMN port_of_loading SET (pg_attver=39078552);
ALTER TABLE ONLY public.shipment_pre_alerts ALTER COLUMN port_of_discharge SET (pg_attver=39078552);
ALTER TABLE ONLY public.shipment_pre_alerts ALTER COLUMN etd SET (pg_attver=39078552);
ALTER TABLE ONLY public.shipment_pre_alerts ALTER COLUMN eta SET (pg_attver=39078552);
ALTER TABLE ONLY public.shipment_pre_alerts ALTER COLUMN bl_type SET (pg_attver=39078552);
ALTER TABLE ONLY public.shipment_pre_alerts ALTER COLUMN freight_terms SET (pg_attver=39078552);
ALTER TABLE ONLY public.shipment_pre_alerts ALTER COLUMN shipper SET (pg_attver=39078552);
ALTER TABLE ONLY public.shipment_pre_alerts ALTER COLUMN consignee SET (pg_attver=39078552);
ALTER TABLE ONLY public.shipment_pre_alerts ALTER COLUMN notify_party SET (pg_attver=39078552);
ALTER TABLE ONLY public.shipment_pre_alerts ALTER COLUMN containers SET (pg_attver=39078552);
ALTER TABLE ONLY public.shipment_pre_alerts ALTER COLUMN payload SET (pg_attver=39078552);
ALTER TABLE ONLY public.shipment_pre_alerts ALTER COLUMN status SET (pg_attver=39078552);
ALTER TABLE ONLY public.shipment_pre_alerts ALTER COLUMN sent_at SET (pg_attver=39078552);
ALTER TABLE ONLY public.shipment_pre_alerts ALTER COLUMN received_at SET (pg_attver=39078552);
ALTER TABLE ONLY public.shipment_pre_alerts ALTER COLUMN vessel_id SET (pg_attver=41376392);


--
-- Name: shipping_line_accounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.shipping_line_accounts (
    user_id uuid NOT NULL,
    shipping_line_id uuid NOT NULL
);
ALTER TABLE ONLY public.shipping_line_accounts ALTER COLUMN user_id SET (pg_attver=38369136);
ALTER TABLE ONLY public.shipping_line_accounts ALTER COLUMN shipping_line_id SET (pg_attver=38369136);


--
-- Name: shipping_line_documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.shipping_line_documents (
    seq bigint NOT NULL,
    kind character varying(20) NOT NULL,
    doc_key character varying(80) NOT NULL,
    data jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT shipping_line_documents_kind_check CHECK (((kind)::text = ANY ((ARRAY['VOYAGE'::character varying, 'MANIFEST'::character varying, 'CUTOFF'::character varying, 'SI'::character varying, 'PORT_REC'::character varying, 'VESSEL'::character varying])::text[])))
);
ALTER TABLE ONLY public.shipping_line_documents ALTER COLUMN seq SET (pg_attver=39232248);
ALTER TABLE ONLY public.shipping_line_documents ALTER COLUMN kind SET (pg_attver=39232248);
ALTER TABLE ONLY public.shipping_line_documents ALTER COLUMN doc_key SET (pg_attver=39232248);
ALTER TABLE ONLY public.shipping_line_documents ALTER COLUMN data SET (pg_attver=39232248);
ALTER TABLE ONLY public.shipping_line_documents ALTER COLUMN created_at SET (pg_attver=39232248);
ALTER TABLE ONLY public.shipping_line_documents ALTER COLUMN updated_at SET (pg_attver=39232248);


--
-- Name: shipping_line_documents_seq_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.shipping_line_documents_seq_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: shipping_line_documents_seq_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.shipping_line_documents_seq_seq OWNED BY public.shipping_line_documents.seq;


--
-- Name: shipping_line_prefixes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.shipping_line_prefixes (
    prefix character varying(4) NOT NULL,
    shipping_line_id uuid NOT NULL,
    CONSTRAINT shipping_line_prefixes_prefix_check CHECK (((prefix)::text ~ '^[A-Z]{3}[UJZ]$'::text))
);
ALTER TABLE ONLY public.shipping_line_prefixes ALTER COLUMN prefix SET (pg_attver=37547344);
ALTER TABLE ONLY public.shipping_line_prefixes ALTER COLUMN shipping_line_id SET (pg_attver=37547344);


--
-- Name: shipping_lines; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.shipping_lines (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    full_name character varying(250) NOT NULL,
    short_name character varying(80) NOT NULL,
    CONSTRAINT shipping_lines_full_name_check CHECK ((btrim((full_name)::text) <> ''::text)),
    CONSTRAINT shipping_lines_short_name_check CHECK ((btrim((short_name)::text) <> ''::text))
);
ALTER TABLE ONLY public.shipping_lines ALTER COLUMN id SET (pg_attver=37530232);
ALTER TABLE ONLY public.shipping_lines ALTER COLUMN full_name SET (pg_attver=37530232);
ALTER TABLE ONLY public.shipping_lines ALTER COLUMN short_name SET (pg_attver=37530232);


--
-- Name: shipping_manifest_bills; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.shipping_manifest_bills (
    manifest_id uuid NOT NULL,
    owner_id uuid NOT NULL,
    bl_number character varying(100) NOT NULL
);
ALTER TABLE ONLY public.shipping_manifest_bills ALTER COLUMN manifest_id SET (pg_attver=38778168);
ALTER TABLE ONLY public.shipping_manifest_bills ALTER COLUMN owner_id SET (pg_attver=38778168);
ALTER TABLE ONLY public.shipping_manifest_bills ALTER COLUMN bl_number SET (pg_attver=38778168);


--
-- Name: shipping_manifests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.shipping_manifests (
    id uuid NOT NULL,
    owner_id uuid NOT NULL,
    request_key uuid NOT NULL,
    payload jsonb NOT NULL,
    revision integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.shipping_manifests ALTER COLUMN id SET (pg_attver=38750680);
ALTER TABLE ONLY public.shipping_manifests ALTER COLUMN owner_id SET (pg_attver=38750680);
ALTER TABLE ONLY public.shipping_manifests ALTER COLUMN request_key SET (pg_attver=38750680);
ALTER TABLE ONLY public.shipping_manifests ALTER COLUMN payload SET (pg_attver=38750680);
ALTER TABLE ONLY public.shipping_manifests ALTER COLUMN revision SET (pg_attver=38750680);
ALTER TABLE ONLY public.shipping_manifests ALTER COLUMN created_at SET (pg_attver=38750680);


--
-- Name: slot_reservations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.slot_reservations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    slot_id uuid,
    work_order_id uuid,
    reserved_until timestamp with time zone,
    created_at timestamp with time zone DEFAULT now()
);
ALTER TABLE ONLY public.slot_reservations ALTER COLUMN id SET (pg_attver=41378680);
ALTER TABLE ONLY public.slot_reservations ALTER COLUMN slot_id SET (pg_attver=41378680);
ALTER TABLE ONLY public.slot_reservations ALTER COLUMN work_order_id SET (pg_attver=41378680);
ALTER TABLE ONLY public.slot_reservations ALTER COLUMN reserved_until SET (pg_attver=41378680);
ALTER TABLE ONLY public.slot_reservations ALTER COLUMN created_at SET (pg_attver=41378680);


--
-- Name: smart_yard_conditions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.smart_yard_conditions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    map_id uuid NOT NULL,
    target_type character varying(10) NOT NULL,
    target_id character varying(120) NOT NULL,
    restricted boolean DEFAULT false NOT NULL,
    congestion numeric(4,3) DEFAULT 0 NOT NULL,
    source character varying(40) DEFAULT 'dispatcher'::character varying NOT NULL,
    valid_until timestamp with time zone,
    observed_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid,
    CONSTRAINT smart_yard_conditions_congestion_check CHECK (((congestion >= (0)::numeric) AND (congestion <= (1)::numeric))),
    CONSTRAINT smart_yard_conditions_target_type_check CHECK (((target_type)::text = ANY ((ARRAY['node'::character varying, 'edge'::character varying])::text[])))
);
ALTER TABLE ONLY public.smart_yard_conditions ALTER COLUMN id SET (pg_attver=36235096);
ALTER TABLE ONLY public.smart_yard_conditions ALTER COLUMN map_id SET (pg_attver=36235096);
ALTER TABLE ONLY public.smart_yard_conditions ALTER COLUMN target_type SET (pg_attver=36235096);
ALTER TABLE ONLY public.smart_yard_conditions ALTER COLUMN target_id SET (pg_attver=36235096);
ALTER TABLE ONLY public.smart_yard_conditions ALTER COLUMN restricted SET (pg_attver=36235096);
ALTER TABLE ONLY public.smart_yard_conditions ALTER COLUMN congestion SET (pg_attver=36235096);
ALTER TABLE ONLY public.smart_yard_conditions ALTER COLUMN source SET (pg_attver=36235096);
ALTER TABLE ONLY public.smart_yard_conditions ALTER COLUMN valid_until SET (pg_attver=36235096);
ALTER TABLE ONLY public.smart_yard_conditions ALTER COLUMN observed_at SET (pg_attver=36235096);
ALTER TABLE ONLY public.smart_yard_conditions ALTER COLUMN updated_by SET (pg_attver=36235096);


--
-- Name: TABLE smart_yard_conditions; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.smart_yard_conditions IS 'Dispatcher or Smart Yard/IoT restrictions and congestion overlays. Expired observations are ignored.';


--
-- Name: smart_yard_maps; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.smart_yard_maps (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    version character varying(120) NOT NULL,
    name character varying(200) NOT NULL,
    map_data jsonb NOT NULL,
    is_active boolean DEFAULT false NOT NULL,
    source character varying(40) DEFAULT 'configuration'::character varying NOT NULL,
    updated_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT smart_yard_maps_map_data_check CHECK ((jsonb_typeof(map_data) = 'object'::text))
);
ALTER TABLE ONLY public.smart_yard_maps ALTER COLUMN id SET (pg_attver=36190656);
ALTER TABLE ONLY public.smart_yard_maps ALTER COLUMN version SET (pg_attver=36190656);
ALTER TABLE ONLY public.smart_yard_maps ALTER COLUMN name SET (pg_attver=36190656);
ALTER TABLE ONLY public.smart_yard_maps ALTER COLUMN map_data SET (pg_attver=36190656);
ALTER TABLE ONLY public.smart_yard_maps ALTER COLUMN is_active SET (pg_attver=36190656);
ALTER TABLE ONLY public.smart_yard_maps ALTER COLUMN source SET (pg_attver=36190656);
ALTER TABLE ONLY public.smart_yard_maps ALTER COLUMN updated_by SET (pg_attver=36190656);
ALTER TABLE ONLY public.smart_yard_maps ALTER COLUMN created_at SET (pg_attver=36190656);
ALTER TABLE ONLY public.smart_yard_maps ALTER COLUMN updated_at SET (pg_attver=36190656);


--
-- Name: TABLE smart_yard_maps; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.smart_yard_maps IS 'NXP-114 canonical directed truck road map. Slot graph nodes are handover approaches, layout stores stack geometry.';


--
-- Name: staff_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.staff_profiles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    employee_code character varying(50) NOT NULL,
    department public.staff_department NOT NULL,
    "position" character varying(100),
    shift_name character varying(50),
    is_on_shift boolean DEFAULT false NOT NULL,
    hired_at date
);
ALTER TABLE ONLY public.staff_profiles ALTER COLUMN id SET (pg_attver=31659904);
ALTER TABLE ONLY public.staff_profiles ALTER COLUMN user_id SET (pg_attver=31659904);
ALTER TABLE ONLY public.staff_profiles ALTER COLUMN employee_code SET (pg_attver=31659904);
ALTER TABLE ONLY public.staff_profiles ALTER COLUMN department SET (pg_attver=31659904);
ALTER TABLE ONLY public.staff_profiles ALTER COLUMN "position" SET (pg_attver=31659904);
ALTER TABLE ONLY public.staff_profiles ALTER COLUMN shift_name SET (pg_attver=31659904);
ALTER TABLE ONLY public.staff_profiles ALTER COLUMN is_on_shift SET (pg_attver=31659904);
ALTER TABLE ONLY public.staff_profiles ALTER COLUMN hired_at SET (pg_attver=31659904);


--
-- Name: surcharges; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.surcharges (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(80) NOT NULL,
    name character varying(150) NOT NULL,
    cargo_type public.cargo_type,
    rate_type character varying(50) NOT NULL,
    amount numeric(12,2) NOT NULL,
    description text,
    is_active boolean DEFAULT true NOT NULL
);
ALTER TABLE ONLY public.surcharges ALTER COLUMN id SET (pg_attver=31673144);
ALTER TABLE ONLY public.surcharges ALTER COLUMN code SET (pg_attver=31673144);
ALTER TABLE ONLY public.surcharges ALTER COLUMN name SET (pg_attver=31673144);
ALTER TABLE ONLY public.surcharges ALTER COLUMN cargo_type SET (pg_attver=31673144);
ALTER TABLE ONLY public.surcharges ALTER COLUMN rate_type SET (pg_attver=31673144);
ALTER TABLE ONLY public.surcharges ALTER COLUMN amount SET (pg_attver=31673144);
ALTER TABLE ONLY public.surcharges ALTER COLUMN description SET (pg_attver=31673144);
ALTER TABLE ONLY public.surcharges ALTER COLUMN is_active SET (pg_attver=31673144);


--
-- Name: system_alerts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.system_alerts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    alert_type character varying(100) NOT NULL,
    title character varying(200) NOT NULL,
    message text NOT NULL,
    severity public.severity_level DEFAULT 'medium'::public.severity_level NOT NULL,
    status public.alert_status DEFAULT 'open'::public.alert_status NOT NULL,
    related_container_id uuid,
    related_booking_id uuid,
    related_gate_transaction_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    acknowledged_by uuid,
    acknowledged_at timestamp with time zone,
    resolved_at timestamp with time zone
);
ALTER TABLE ONLY public.system_alerts ALTER COLUMN id SET (pg_attver=31696688);
ALTER TABLE ONLY public.system_alerts ALTER COLUMN alert_type SET (pg_attver=31696688);
ALTER TABLE ONLY public.system_alerts ALTER COLUMN title SET (pg_attver=31696688);
ALTER TABLE ONLY public.system_alerts ALTER COLUMN message SET (pg_attver=31696688);
ALTER TABLE ONLY public.system_alerts ALTER COLUMN severity SET (pg_attver=31696688);
ALTER TABLE ONLY public.system_alerts ALTER COLUMN status SET (pg_attver=31696688);
ALTER TABLE ONLY public.system_alerts ALTER COLUMN related_container_id SET (pg_attver=31696688);
ALTER TABLE ONLY public.system_alerts ALTER COLUMN related_booking_id SET (pg_attver=31696688);
ALTER TABLE ONLY public.system_alerts ALTER COLUMN related_gate_transaction_id SET (pg_attver=31696688);
ALTER TABLE ONLY public.system_alerts ALTER COLUMN created_at SET (pg_attver=31696688);
ALTER TABLE ONLY public.system_alerts ALTER COLUMN acknowledged_by SET (pg_attver=31696688);
ALTER TABLE ONLY public.system_alerts ALTER COLUMN acknowledged_at SET (pg_attver=31696688);
ALTER TABLE ONLY public.system_alerts ALTER COLUMN resolved_at SET (pg_attver=31696688);


--
-- Name: transport_trip_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.transport_trip_history (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    trip_id uuid NOT NULL,
    from_status character varying(50),
    to_status character varying(50) NOT NULL,
    changed_by uuid,
    note text,
    changed_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.transport_trip_history ALTER COLUMN id SET (pg_attver=34463808);
ALTER TABLE ONLY public.transport_trip_history ALTER COLUMN trip_id SET (pg_attver=34463808);
ALTER TABLE ONLY public.transport_trip_history ALTER COLUMN from_status SET (pg_attver=34463808);
ALTER TABLE ONLY public.transport_trip_history ALTER COLUMN to_status SET (pg_attver=34463808);
ALTER TABLE ONLY public.transport_trip_history ALTER COLUMN changed_by SET (pg_attver=34463808);
ALTER TABLE ONLY public.transport_trip_history ALTER COLUMN note SET (pg_attver=34463808);
ALTER TABLE ONLY public.transport_trip_history ALTER COLUMN changed_at SET (pg_attver=34463808);


--
-- Name: TABLE transport_trip_history; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.transport_trip_history IS 'Lịch sử thay đổi trạng thái chuyến vận chuyển – NXP-137';


--
-- Name: transport_trips; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.transport_trips (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    trip_code character varying(50) NOT NULL,
    driver_id uuid NOT NULL,
    assigned_by uuid,
    booking_id uuid,
    booking_code character varying(50),
    booking_type character varying(20),
    truck_id uuid,
    truck_plate character varying(20),
    container_no character varying(20),
    container_type character varying(50),
    cargo_type character varying(50),
    gate_in_code character varying(20),
    gate_out_code character varying(20),
    yard_block character varying(20),
    yard_slot character varying(20),
    yard_zone character varying(50),
    yard_instructions text,
    seal_no character varying(50),
    container_condition character varying(100),
    recipient_name character varying(100),
    status character varying(50) DEFAULT 'Assigned'::character varying NOT NULL,
    acknowledged_at timestamp with time zone,
    vehicle_picked_up_at timestamp with time zone,
    container_picked_up_at timestamp with time zone,
    gate_in_at timestamp with time zone,
    in_transit_at timestamp with time zone,
    arrived_at_yard_at timestamp with time zone,
    container_delivered_at timestamp with time zone,
    gate_out_at timestamp with time zone,
    vehicle_returned_at timestamp with time zone,
    completed_at timestamp with time zone,
    appointment_start timestamp with time zone,
    appointment_end timestamp with time zone,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    yard_name character varying(150) DEFAULT 'Bãi Container Cảng Tiên Sa'::character varying,
    yard_address character varying(255) DEFAULT 'Số 01 Yết Kiêu, Phường Thọ Quang, Quận Sơn Trà, TP. Đà Nẵng'::character varying,
    yard_lat numeric(10,7) DEFAULT 16.1265000,
    yard_lng numeric(10,7) DEFAULT 108.2225000,
    eir_no character varying(80),
    eir_photo_urls jsonb DEFAULT '[]'::jsonb NOT NULL,
    CONSTRAINT transport_trips_status_check CHECK (((status)::text = ANY ((ARRAY['Assigned'::character varying, 'Acknowledged'::character varying, 'Vehicle Picked Up'::character varying, 'Container Picked Up'::character varying, 'Gate In'::character varying, 'In Transit'::character varying, 'Arrived at Yard'::character varying, 'Container Delivered'::character varying, 'Gate Out Completed'::character varying, 'Vehicle Returned'::character varying, 'Completed'::character varying, 'Cancelled'::character varying])::text[])))
);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN id SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN trip_code SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN driver_id SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN assigned_by SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN booking_id SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN booking_code SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN booking_type SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN truck_id SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN truck_plate SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN container_no SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN container_type SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN cargo_type SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN gate_in_code SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN gate_out_code SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN yard_block SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN yard_slot SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN yard_zone SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN yard_instructions SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN seal_no SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN container_condition SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN recipient_name SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN status SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN acknowledged_at SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN vehicle_picked_up_at SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN container_picked_up_at SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN gate_in_at SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN in_transit_at SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN arrived_at_yard_at SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN container_delivered_at SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN gate_out_at SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN vehicle_returned_at SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN completed_at SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN appointment_start SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN appointment_end SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN note SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN created_at SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN updated_at SET (pg_attver=34412512);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN yard_name SET (pg_attver=34801872);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN yard_address SET (pg_attver=34803720);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN yard_lat SET (pg_attver=34805784);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN yard_lng SET (pg_attver=34807360);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN eir_no SET (pg_attver=39932912);
ALTER TABLE ONLY public.transport_trips ALTER COLUMN eir_photo_urls SET (pg_attver=39933528);


--
-- Name: TABLE transport_trips; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.transport_trips IS 'Chuyến vận chuyển container của Driver – NXP-137';


--
-- Name: COLUMN transport_trips.booking_id; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.transport_trips.booking_id IS 'Soft reference – Booking quản lý bởi .NET service, không dùng FK cứng';


--
-- Name: COLUMN transport_trips.status; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.transport_trips.status IS 'Trạng thái chuyến theo thứ tự: Assigned→Acknowledged→Vehicle Picked Up→Container Picked Up→In Transit→Arrived at Yard→Container Delivered→Gate Out Completed→Completed';


--
-- Name: COLUMN transport_trips.yard_name; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.transport_trips.yard_name IS 'Tên bãi đích cần giao container – NXP-138';


--
-- Name: COLUMN transport_trips.yard_address; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.transport_trips.yard_address IS 'Địa chỉ cụ thể của bãi – NXP-138';


--
-- Name: COLUMN transport_trips.yard_lat; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.transport_trips.yard_lat IS 'Vĩ độ GPS của bãi – NXP-138';


--
-- Name: COLUMN transport_trips.yard_lng; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON COLUMN public.transport_trips.yard_lng IS 'Kinh độ GPS của bãi – NXP-138';


--
-- Name: trucks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.trucks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    carrier_id uuid NOT NULL,
    driver_id uuid,
    plate_number character varying(30) NOT NULL,
    rfid_tag character varying(100),
    vehicle_type character varying(80),
    status public.truck_status DEFAULT 'active'::public.truck_status NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    description text,
    registration_image_url text,
    photo_url text,
    current_location text,
    max_payload_kg numeric,
    payload_confirmed_by uuid,
    payload_confirmed_at timestamp with time zone,
    payload_registration_image_url text
);
ALTER TABLE ONLY public.trucks ALTER COLUMN id SET (pg_attver=31721120);
ALTER TABLE ONLY public.trucks ALTER COLUMN carrier_id SET (pg_attver=31721120);
ALTER TABLE ONLY public.trucks ALTER COLUMN driver_id SET (pg_attver=31721120);
ALTER TABLE ONLY public.trucks ALTER COLUMN plate_number SET (pg_attver=31721120);
ALTER TABLE ONLY public.trucks ALTER COLUMN rfid_tag SET (pg_attver=31721120);
ALTER TABLE ONLY public.trucks ALTER COLUMN vehicle_type SET (pg_attver=31721120);
ALTER TABLE ONLY public.trucks ALTER COLUMN status SET (pg_attver=31721120);
ALTER TABLE ONLY public.trucks ALTER COLUMN created_at SET (pg_attver=31721120);
ALTER TABLE ONLY public.trucks ALTER COLUMN description SET (pg_attver=31721120);
ALTER TABLE ONLY public.trucks ALTER COLUMN registration_image_url SET (pg_attver=31721120);
ALTER TABLE ONLY public.trucks ALTER COLUMN photo_url SET (pg_attver=31721120);
ALTER TABLE ONLY public.trucks ALTER COLUMN current_location SET (pg_attver=31721120);
ALTER TABLE ONLY public.trucks ALTER COLUMN max_payload_kg SET (pg_attver=41388184);
ALTER TABLE ONLY public.trucks ALTER COLUMN payload_confirmed_by SET (pg_attver=41408576);
ALTER TABLE ONLY public.trucks ALTER COLUMN payload_confirmed_at SET (pg_attver=41409272);
ALTER TABLE ONLY public.trucks ALTER COLUMN payload_registration_image_url SET (pg_attver=41409968);


--
-- Name: unclaimed_consignee_queue; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.unclaimed_consignee_queue (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    manifest_id character varying,
    bl_number character varying,
    consignee_name character varying,
    consignee_tax_code character varying,
    container_count integer,
    vessel_name character varying,
    voyage_number character varying,
    eta timestamp with time zone,
    status character varying,
    claimed_by_user_id uuid,
    claimed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    vessel_id uuid
);
ALTER TABLE ONLY public.unclaimed_consignee_queue ALTER COLUMN id SET (pg_attver=41412304);
ALTER TABLE ONLY public.unclaimed_consignee_queue ALTER COLUMN manifest_id SET (pg_attver=41412304);
ALTER TABLE ONLY public.unclaimed_consignee_queue ALTER COLUMN bl_number SET (pg_attver=41412304);
ALTER TABLE ONLY public.unclaimed_consignee_queue ALTER COLUMN consignee_name SET (pg_attver=41412304);
ALTER TABLE ONLY public.unclaimed_consignee_queue ALTER COLUMN consignee_tax_code SET (pg_attver=41412304);
ALTER TABLE ONLY public.unclaimed_consignee_queue ALTER COLUMN container_count SET (pg_attver=41412304);
ALTER TABLE ONLY public.unclaimed_consignee_queue ALTER COLUMN vessel_name SET (pg_attver=41412304);
ALTER TABLE ONLY public.unclaimed_consignee_queue ALTER COLUMN voyage_number SET (pg_attver=41412304);
ALTER TABLE ONLY public.unclaimed_consignee_queue ALTER COLUMN eta SET (pg_attver=41412304);
ALTER TABLE ONLY public.unclaimed_consignee_queue ALTER COLUMN status SET (pg_attver=41412304);
ALTER TABLE ONLY public.unclaimed_consignee_queue ALTER COLUMN claimed_by_user_id SET (pg_attver=41412304);
ALTER TABLE ONLY public.unclaimed_consignee_queue ALTER COLUMN claimed_at SET (pg_attver=41412304);
ALTER TABLE ONLY public.unclaimed_consignee_queue ALTER COLUMN created_at SET (pg_attver=41412304);
ALTER TABLE ONLY public.unclaimed_consignee_queue ALTER COLUMN updated_at SET (pg_attver=41412304);
ALTER TABLE ONLY public.unclaimed_consignee_queue ALTER COLUMN vessel_id SET (pg_attver=41412304);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email character varying(255) NOT NULL,
    full_name character varying(255),
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    username character varying(100) NOT NULL,
    password character varying(255) NOT NULL,
    role character varying(50) NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    reset_token character varying(255),
    reset_token_exp timestamp with time zone,
    shipping_line_id uuid,
    email_verified_at timestamp with time zone,
    invitation_pending boolean DEFAULT false,
    session_id character varying
);
ALTER TABLE ONLY public.users ALTER COLUMN id SET (pg_attver=31743248);
ALTER TABLE ONLY public.users ALTER COLUMN email SET (pg_attver=31743248);
ALTER TABLE ONLY public.users ALTER COLUMN full_name SET (pg_attver=31743248);
ALTER TABLE ONLY public.users ALTER COLUMN created_at SET (pg_attver=31743248);
ALTER TABLE ONLY public.users ALTER COLUMN updated_at SET (pg_attver=31743248);
ALTER TABLE ONLY public.users ALTER COLUMN username SET (pg_attver=31743248);
ALTER TABLE ONLY public.users ALTER COLUMN password SET (pg_attver=31743248);
ALTER TABLE ONLY public.users ALTER COLUMN role SET (pg_attver=31743248);
ALTER TABLE ONLY public.users ALTER COLUMN is_active SET (pg_attver=31743248);
ALTER TABLE ONLY public.users ALTER COLUMN reset_token SET (pg_attver=31743248);
ALTER TABLE ONLY public.users ALTER COLUMN reset_token_exp SET (pg_attver=31743248);
ALTER TABLE ONLY public.users ALTER COLUMN shipping_line_id SET (pg_attver=37567040);
ALTER TABLE ONLY public.users ALTER COLUMN email_verified_at SET (pg_attver=38933824);
ALTER TABLE ONLY public.users ALTER COLUMN invitation_pending SET (pg_attver=41432656);
ALTER TABLE ONLY public.users ALTER COLUMN session_id SET (pg_attver=41448400);


--
-- Name: vessel_calls; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.vessel_calls (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    vessel_id uuid NOT NULL,
    call_code character varying(80) NOT NULL,
    eta timestamp with time zone NOT NULL,
    etd timestamp with time zone,
    ata timestamp with time zone,
    atd timestamp with time zone,
    status public.vessel_call_status DEFAULT 'scheduled'::public.vessel_call_status NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.vessel_calls ALTER COLUMN id SET (pg_attver=31765272);
ALTER TABLE ONLY public.vessel_calls ALTER COLUMN vessel_id SET (pg_attver=31765272);
ALTER TABLE ONLY public.vessel_calls ALTER COLUMN call_code SET (pg_attver=31765272);
ALTER TABLE ONLY public.vessel_calls ALTER COLUMN eta SET (pg_attver=31765272);
ALTER TABLE ONLY public.vessel_calls ALTER COLUMN etd SET (pg_attver=31765272);
ALTER TABLE ONLY public.vessel_calls ALTER COLUMN ata SET (pg_attver=31765272);
ALTER TABLE ONLY public.vessel_calls ALTER COLUMN atd SET (pg_attver=31765272);
ALTER TABLE ONLY public.vessel_calls ALTER COLUMN status SET (pg_attver=31765272);
ALTER TABLE ONLY public.vessel_calls ALTER COLUMN created_by SET (pg_attver=31765272);
ALTER TABLE ONLY public.vessel_calls ALTER COLUMN created_at SET (pg_attver=31765272);


--
-- Name: vessels; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.vessels (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(150) NOT NULL,
    imo_number character varying(50),
    call_sign character varying(50),
    operator_name character varying(150),
    capacity_teu integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.vessels ALTER COLUMN id SET (pg_attver=31780216);
ALTER TABLE ONLY public.vessels ALTER COLUMN name SET (pg_attver=31780216);
ALTER TABLE ONLY public.vessels ALTER COLUMN imo_number SET (pg_attver=31780216);
ALTER TABLE ONLY public.vessels ALTER COLUMN call_sign SET (pg_attver=31780216);
ALTER TABLE ONLY public.vessels ALTER COLUMN operator_name SET (pg_attver=31780216);
ALTER TABLE ONLY public.vessels ALTER COLUMN capacity_teu SET (pg_attver=31780216);
ALTER TABLE ONLY public.vessels ALTER COLUMN created_at SET (pg_attver=31780216);


--
-- Name: vw_eir_search; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.vw_eir_search AS
SELECT
    NULL::uuid AS eir_id,
    NULL::character varying(100) AS reference_no,
    NULL::character varying(30) AS container_no,
    NULL::character varying(30) AS plate_number,
    NULL::character varying(10) AS activity,
    NULL::text AS activity_vi,
    NULL::character varying(100) AS location_code,
    NULL::timestamp with time zone AS check_in_at,
    NULL::timestamp with time zone AS check_out_at,
    NULL::character varying(20) AS eir_status,
    NULL::integer AS media_count;


--
-- Name: yard_blocks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.yard_blocks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(50) NOT NULL,
    name character varying(150) NOT NULL,
    zone character varying(80),
    max_capacity integer NOT NULL,
    current_occupancy integer DEFAULT 0 NOT NULL,
    is_reefer_area boolean DEFAULT false NOT NULL,
    is_dangerous_area boolean DEFAULT false NOT NULL,
    is_oversized_area boolean DEFAULT false NOT NULL,
    is_near_gate boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    layout_version text,
    bay_modules integer,
    row_count integer,
    tier_count integer
);
ALTER TABLE ONLY public.yard_blocks ALTER COLUMN id SET (pg_attver=31805288);
ALTER TABLE ONLY public.yard_blocks ALTER COLUMN code SET (pg_attver=31805288);
ALTER TABLE ONLY public.yard_blocks ALTER COLUMN name SET (pg_attver=31805288);
ALTER TABLE ONLY public.yard_blocks ALTER COLUMN zone SET (pg_attver=31805288);
ALTER TABLE ONLY public.yard_blocks ALTER COLUMN max_capacity SET (pg_attver=31805288);
ALTER TABLE ONLY public.yard_blocks ALTER COLUMN current_occupancy SET (pg_attver=31805288);
ALTER TABLE ONLY public.yard_blocks ALTER COLUMN is_reefer_area SET (pg_attver=31805288);
ALTER TABLE ONLY public.yard_blocks ALTER COLUMN is_dangerous_area SET (pg_attver=31805288);
ALTER TABLE ONLY public.yard_blocks ALTER COLUMN is_oversized_area SET (pg_attver=31805288);
ALTER TABLE ONLY public.yard_blocks ALTER COLUMN is_near_gate SET (pg_attver=31805288);
ALTER TABLE ONLY public.yard_blocks ALTER COLUMN created_at SET (pg_attver=31805288);
ALTER TABLE ONLY public.yard_blocks ALTER COLUMN is_active SET (pg_attver=36807152);
ALTER TABLE ONLY public.yard_blocks ALTER COLUMN layout_version SET (pg_attver=36816048);
ALTER TABLE ONLY public.yard_blocks ALTER COLUMN bay_modules SET (pg_attver=36816488);
ALTER TABLE ONLY public.yard_blocks ALTER COLUMN row_count SET (pg_attver=36816920);
ALTER TABLE ONLY public.yard_blocks ALTER COLUMN tier_count SET (pg_attver=36817352);


--
-- Name: yard_gate_out_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.yard_gate_out_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    trip_id uuid,
    container_id character varying,
    container_type character varying,
    cargo_type character varying,
    driver_name character varying,
    driver_phone character varying,
    driver_id uuid,
    truck_plate character varying,
    gate_name character varying,
    booking_code character varying,
    carrier_name character varying,
    vessel_name character varying,
    weight_kg character varying,
    seal_number character varying,
    yard_block character varying,
    yard_bay character varying,
    yard_row character varying,
    yard_tier character varying,
    yard_slot character varying,
    slot_status character varying,
    released_at timestamp with time zone,
    blocking_containers integer,
    rtg_crane character varying,
    rtg_operator character varying,
    flow_step integer,
    status character varying,
    urgency character varying,
    condition character varying,
    verified_container_id boolean,
    verified_seal boolean,
    verified_no_damage boolean,
    verified_by uuid,
    verified_at timestamp with time zone,
    loaded_at timestamp with time zone,
    requested_time character varying,
    note text,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now(),
    vessel_id uuid
);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN id SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN trip_id SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN container_id SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN container_type SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN cargo_type SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN driver_name SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN driver_phone SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN driver_id SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN truck_plate SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN gate_name SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN booking_code SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN carrier_name SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN vessel_name SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN weight_kg SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN seal_number SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN yard_block SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN yard_bay SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN yard_row SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN yard_tier SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN yard_slot SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN slot_status SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN released_at SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN blocking_containers SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN rtg_crane SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN rtg_operator SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN flow_step SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN status SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN urgency SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN condition SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN verified_container_id SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN verified_seal SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN verified_no_damage SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN verified_by SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN verified_at SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN loaded_at SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN requested_time SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN note SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN created_at SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN updated_at SET (pg_attver=41452720);
ALTER TABLE ONLY public.yard_gate_out_requests ALTER COLUMN vessel_id SET (pg_attver=41452720);


--
-- Name: yard_incident_reports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.yard_incident_reports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(30) NOT NULL,
    incident_type character varying(200) NOT NULL,
    severity character varying(12) DEFAULT 'MEDIUM'::character varying NOT NULL,
    location character varying(200) NOT NULL,
    container_no character varying(20),
    equipment character varying(100),
    description text NOT NULL,
    immediate_action text,
    photos jsonb DEFAULT '[]'::jsonb NOT NULL,
    status character varying(14) DEFAULT 'NEW'::character varying NOT NULL,
    reported_by uuid,
    reported_by_name character varying(150),
    reported_at timestamp with time zone DEFAULT now() NOT NULL,
    acknowledged_by_name character varying(150),
    acknowledged_at timestamp with time zone,
    resolved_by_name character varying(150),
    resolved_at timestamp with time zone,
    resolution_note text,
    details jsonb
);
ALTER TABLE ONLY public.yard_incident_reports ALTER COLUMN id SET (pg_attver=38322352);
ALTER TABLE ONLY public.yard_incident_reports ALTER COLUMN code SET (pg_attver=38322352);
ALTER TABLE ONLY public.yard_incident_reports ALTER COLUMN incident_type SET (pg_attver=38322352);
ALTER TABLE ONLY public.yard_incident_reports ALTER COLUMN severity SET (pg_attver=38322352);
ALTER TABLE ONLY public.yard_incident_reports ALTER COLUMN location SET (pg_attver=38322352);
ALTER TABLE ONLY public.yard_incident_reports ALTER COLUMN container_no SET (pg_attver=38322352);
ALTER TABLE ONLY public.yard_incident_reports ALTER COLUMN equipment SET (pg_attver=38322352);
ALTER TABLE ONLY public.yard_incident_reports ALTER COLUMN description SET (pg_attver=38322352);
ALTER TABLE ONLY public.yard_incident_reports ALTER COLUMN immediate_action SET (pg_attver=38322352);
ALTER TABLE ONLY public.yard_incident_reports ALTER COLUMN photos SET (pg_attver=38322352);
ALTER TABLE ONLY public.yard_incident_reports ALTER COLUMN status SET (pg_attver=38322352);
ALTER TABLE ONLY public.yard_incident_reports ALTER COLUMN reported_by SET (pg_attver=38322352);
ALTER TABLE ONLY public.yard_incident_reports ALTER COLUMN reported_by_name SET (pg_attver=38322352);
ALTER TABLE ONLY public.yard_incident_reports ALTER COLUMN reported_at SET (pg_attver=38322352);
ALTER TABLE ONLY public.yard_incident_reports ALTER COLUMN acknowledged_by_name SET (pg_attver=38322352);
ALTER TABLE ONLY public.yard_incident_reports ALTER COLUMN acknowledged_at SET (pg_attver=38322352);
ALTER TABLE ONLY public.yard_incident_reports ALTER COLUMN resolved_by_name SET (pg_attver=38322352);
ALTER TABLE ONLY public.yard_incident_reports ALTER COLUMN resolved_at SET (pg_attver=38322352);
ALTER TABLE ONLY public.yard_incident_reports ALTER COLUMN resolution_note SET (pg_attver=38322352);
ALTER TABLE ONLY public.yard_incident_reports ALTER COLUMN details SET (pg_attver=38354544);


--
-- Name: yard_operation_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.yard_operation_events (
    "Id" uuid NOT NULL,
    operation_id uuid NOT NULL,
    container_id uuid NOT NULL,
    driver_id uuid NOT NULL,
    operation_status character varying(50) NOT NULL,
    event_type character varying(100) NOT NULL,
    delivery_status character varying(20) NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    published_at timestamp with time zone,
    delivery_error character varying(1000),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.yard_operation_events ALTER COLUMN "Id" SET (pg_attver=31826416);
ALTER TABLE ONLY public.yard_operation_events ALTER COLUMN operation_id SET (pg_attver=31826416);
ALTER TABLE ONLY public.yard_operation_events ALTER COLUMN container_id SET (pg_attver=31826416);
ALTER TABLE ONLY public.yard_operation_events ALTER COLUMN driver_id SET (pg_attver=31826416);
ALTER TABLE ONLY public.yard_operation_events ALTER COLUMN operation_status SET (pg_attver=31826416);
ALTER TABLE ONLY public.yard_operation_events ALTER COLUMN event_type SET (pg_attver=31826416);
ALTER TABLE ONLY public.yard_operation_events ALTER COLUMN delivery_status SET (pg_attver=31826416);
ALTER TABLE ONLY public.yard_operation_events ALTER COLUMN occurred_at SET (pg_attver=31826416);
ALTER TABLE ONLY public.yard_operation_events ALTER COLUMN published_at SET (pg_attver=31826416);
ALTER TABLE ONLY public.yard_operation_events ALTER COLUMN delivery_error SET (pg_attver=31826416);
ALTER TABLE ONLY public.yard_operation_events ALTER COLUMN created_at SET (pg_attver=31826416);


--
-- Name: yard_receipts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.yard_receipts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    container_id uuid,
    container_no character varying(50) NOT NULL,
    expected_seal_no character varying(50),
    actual_seal_no character varying(50),
    is_seal_intact boolean DEFAULT true,
    is_matching_container boolean DEFAULT true,
    condition character varying(50) DEFAULT 'Good'::character varying,
    notes character varying(500),
    received_at timestamp with time zone DEFAULT now(),
    received_by character varying(150),
    inspector_name character varying(150),
    yard_block_code character varying(50),
    location_coordinate character varying(50),
    created_at timestamp with time zone DEFAULT now(),
    created_by character varying(150),
    updated_at timestamp with time zone,
    updated_by character varying(150),
    is_deleted boolean DEFAULT false,
    photo_urls jsonb DEFAULT '[]'::jsonb NOT NULL
);
ALTER TABLE ONLY public.yard_receipts ALTER COLUMN id SET (pg_attver=31851000);
ALTER TABLE ONLY public.yard_receipts ALTER COLUMN container_id SET (pg_attver=31851000);
ALTER TABLE ONLY public.yard_receipts ALTER COLUMN container_no SET (pg_attver=31851000);
ALTER TABLE ONLY public.yard_receipts ALTER COLUMN expected_seal_no SET (pg_attver=31851000);
ALTER TABLE ONLY public.yard_receipts ALTER COLUMN actual_seal_no SET (pg_attver=31851000);
ALTER TABLE ONLY public.yard_receipts ALTER COLUMN is_seal_intact SET (pg_attver=31851000);
ALTER TABLE ONLY public.yard_receipts ALTER COLUMN is_matching_container SET (pg_attver=31851000);
ALTER TABLE ONLY public.yard_receipts ALTER COLUMN condition SET (pg_attver=31851000);
ALTER TABLE ONLY public.yard_receipts ALTER COLUMN notes SET (pg_attver=31851000);
ALTER TABLE ONLY public.yard_receipts ALTER COLUMN received_at SET (pg_attver=31851000);
ALTER TABLE ONLY public.yard_receipts ALTER COLUMN received_by SET (pg_attver=31851000);
ALTER TABLE ONLY public.yard_receipts ALTER COLUMN inspector_name SET (pg_attver=31851000);
ALTER TABLE ONLY public.yard_receipts ALTER COLUMN yard_block_code SET (pg_attver=31851000);
ALTER TABLE ONLY public.yard_receipts ALTER COLUMN location_coordinate SET (pg_attver=31851000);
ALTER TABLE ONLY public.yard_receipts ALTER COLUMN created_at SET (pg_attver=31851000);
ALTER TABLE ONLY public.yard_receipts ALTER COLUMN created_by SET (pg_attver=31851000);
ALTER TABLE ONLY public.yard_receipts ALTER COLUMN updated_at SET (pg_attver=31851000);
ALTER TABLE ONLY public.yard_receipts ALTER COLUMN updated_by SET (pg_attver=31851000);
ALTER TABLE ONLY public.yard_receipts ALTER COLUMN is_deleted SET (pg_attver=31851000);
ALTER TABLE ONLY public.yard_receipts ALTER COLUMN photo_urls SET (pg_attver=43041616);


--
-- Name: yard_restack_plan_steps; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.yard_restack_plan_steps (
    "Id" uuid DEFAULT gen_random_uuid() NOT NULL,
    "PlanId" uuid,
    "StepNumber" integer DEFAULT 0,
    "ContainerNo" character varying,
    "ContainerType" character varying,
    "IsTargetContainer" boolean DEFAULT false,
    "StepType" character varying,
    "FromLocation" character varying,
    "ToLocation" character varying,
    "Status" character varying,
    "EquipmentCode" character varying,
    "OperatorName" character varying,
    "EstimatedDurationMinutes" integer DEFAULT 0,
    "Fee" numeric DEFAULT 0,
    "Reason" character varying,
    "YardTaskId" uuid,
    "CreatedAt" timestamp with time zone DEFAULT now(),
    "UpdatedAt" timestamp with time zone,
    "CompletedAt" timestamp with time zone,
    "IsDeleted" boolean DEFAULT false,
    "CreatedBy" character varying,
    "UpdatedBy" character varying
);
ALTER TABLE ONLY public.yard_restack_plan_steps ALTER COLUMN "Id" SET (pg_attver=41482752);
ALTER TABLE ONLY public.yard_restack_plan_steps ALTER COLUMN "PlanId" SET (pg_attver=41482752);
ALTER TABLE ONLY public.yard_restack_plan_steps ALTER COLUMN "StepNumber" SET (pg_attver=41482752);
ALTER TABLE ONLY public.yard_restack_plan_steps ALTER COLUMN "ContainerNo" SET (pg_attver=41482752);
ALTER TABLE ONLY public.yard_restack_plan_steps ALTER COLUMN "ContainerType" SET (pg_attver=41482752);
ALTER TABLE ONLY public.yard_restack_plan_steps ALTER COLUMN "IsTargetContainer" SET (pg_attver=41482752);
ALTER TABLE ONLY public.yard_restack_plan_steps ALTER COLUMN "StepType" SET (pg_attver=41482752);
ALTER TABLE ONLY public.yard_restack_plan_steps ALTER COLUMN "FromLocation" SET (pg_attver=41482752);
ALTER TABLE ONLY public.yard_restack_plan_steps ALTER COLUMN "ToLocation" SET (pg_attver=41482752);
ALTER TABLE ONLY public.yard_restack_plan_steps ALTER COLUMN "Status" SET (pg_attver=41482752);
ALTER TABLE ONLY public.yard_restack_plan_steps ALTER COLUMN "EquipmentCode" SET (pg_attver=41482752);
ALTER TABLE ONLY public.yard_restack_plan_steps ALTER COLUMN "OperatorName" SET (pg_attver=41482752);
ALTER TABLE ONLY public.yard_restack_plan_steps ALTER COLUMN "EstimatedDurationMinutes" SET (pg_attver=41482752);
ALTER TABLE ONLY public.yard_restack_plan_steps ALTER COLUMN "Fee" SET (pg_attver=41482752);
ALTER TABLE ONLY public.yard_restack_plan_steps ALTER COLUMN "Reason" SET (pg_attver=41482752);
ALTER TABLE ONLY public.yard_restack_plan_steps ALTER COLUMN "YardTaskId" SET (pg_attver=41482752);
ALTER TABLE ONLY public.yard_restack_plan_steps ALTER COLUMN "CreatedAt" SET (pg_attver=41482752);
ALTER TABLE ONLY public.yard_restack_plan_steps ALTER COLUMN "UpdatedAt" SET (pg_attver=41482752);
ALTER TABLE ONLY public.yard_restack_plan_steps ALTER COLUMN "CompletedAt" SET (pg_attver=41482752);
ALTER TABLE ONLY public.yard_restack_plan_steps ALTER COLUMN "IsDeleted" SET (pg_attver=41482752);
ALTER TABLE ONLY public.yard_restack_plan_steps ALTER COLUMN "CreatedBy" SET (pg_attver=41482752);
ALTER TABLE ONLY public.yard_restack_plan_steps ALTER COLUMN "UpdatedBy" SET (pg_attver=41482752);


--
-- Name: yard_restack_plans; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.yard_restack_plans (
    "Id" uuid DEFAULT gen_random_uuid() NOT NULL,
    "PlanCode" character varying,
    "TargetContainerNo" character varying,
    "TargetContainerType" character varying,
    "TargetLocation" character varying,
    "BlockCode" character varying,
    "TargetDestination" character varying,
    "TotalMoves" integer DEFAULT 0,
    "RestackBackToOriginal" boolean DEFAULT false,
    "Status" character varying,
    "EstimatedMinutes" integer DEFAULT 0,
    "EstimatedFee" numeric DEFAULT 0,
    "IsBillable" boolean DEFAULT false,
    "Notes" character varying,
    "AssignedEquipmentCode" character varying,
    "AssignedOperatorName" character varying,
    "CreatedBy" character varying,
    "CreatedAt" timestamp with time zone DEFAULT now(),
    "UpdatedAt" timestamp with time zone,
    "CompletedAt" timestamp with time zone,
    "IsDeleted" boolean DEFAULT false,
    "UpdatedBy" character varying
);
ALTER TABLE ONLY public.yard_restack_plans ALTER COLUMN "Id" SET (pg_attver=41510656);
ALTER TABLE ONLY public.yard_restack_plans ALTER COLUMN "PlanCode" SET (pg_attver=41510656);
ALTER TABLE ONLY public.yard_restack_plans ALTER COLUMN "TargetContainerNo" SET (pg_attver=41510656);
ALTER TABLE ONLY public.yard_restack_plans ALTER COLUMN "TargetContainerType" SET (pg_attver=41510656);
ALTER TABLE ONLY public.yard_restack_plans ALTER COLUMN "TargetLocation" SET (pg_attver=41510656);
ALTER TABLE ONLY public.yard_restack_plans ALTER COLUMN "BlockCode" SET (pg_attver=41510656);
ALTER TABLE ONLY public.yard_restack_plans ALTER COLUMN "TargetDestination" SET (pg_attver=41510656);
ALTER TABLE ONLY public.yard_restack_plans ALTER COLUMN "TotalMoves" SET (pg_attver=41510656);
ALTER TABLE ONLY public.yard_restack_plans ALTER COLUMN "RestackBackToOriginal" SET (pg_attver=41510656);
ALTER TABLE ONLY public.yard_restack_plans ALTER COLUMN "Status" SET (pg_attver=41510656);
ALTER TABLE ONLY public.yard_restack_plans ALTER COLUMN "EstimatedMinutes" SET (pg_attver=41510656);
ALTER TABLE ONLY public.yard_restack_plans ALTER COLUMN "EstimatedFee" SET (pg_attver=41510656);
ALTER TABLE ONLY public.yard_restack_plans ALTER COLUMN "IsBillable" SET (pg_attver=41510656);
ALTER TABLE ONLY public.yard_restack_plans ALTER COLUMN "Notes" SET (pg_attver=41510656);
ALTER TABLE ONLY public.yard_restack_plans ALTER COLUMN "AssignedEquipmentCode" SET (pg_attver=41510656);
ALTER TABLE ONLY public.yard_restack_plans ALTER COLUMN "AssignedOperatorName" SET (pg_attver=41510656);
ALTER TABLE ONLY public.yard_restack_plans ALTER COLUMN "CreatedBy" SET (pg_attver=41510656);
ALTER TABLE ONLY public.yard_restack_plans ALTER COLUMN "CreatedAt" SET (pg_attver=41510656);
ALTER TABLE ONLY public.yard_restack_plans ALTER COLUMN "UpdatedAt" SET (pg_attver=41510656);
ALTER TABLE ONLY public.yard_restack_plans ALTER COLUMN "CompletedAt" SET (pg_attver=41510656);
ALTER TABLE ONLY public.yard_restack_plans ALTER COLUMN "IsDeleted" SET (pg_attver=41510656);
ALTER TABLE ONLY public.yard_restack_plans ALTER COLUMN "UpdatedBy" SET (pg_attver=41510656);


--
-- Name: yard_shifting_charges; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.yard_shifting_charges (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    code character varying(30) NOT NULL,
    source_key character varying(80) NOT NULL,
    container_no character varying(20) NOT NULL,
    booking_id uuid,
    booking_code character varying(60),
    carrier_id uuid,
    moves integer DEFAULT 1 NOT NULL,
    amount numeric(14,0) NOT NULL,
    reason text,
    status character varying(10) DEFAULT 'UNPAID'::character varying NOT NULL,
    order_code bigint,
    payment_link_id character varying(80),
    checkout_url text,
    qr_code text,
    gateway_status character varying(20),
    payment_ref character varying(120),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    paid_at timestamp with time zone
);
ALTER TABLE ONLY public.yard_shifting_charges ALTER COLUMN id SET (pg_attver=44371088);
ALTER TABLE ONLY public.yard_shifting_charges ALTER COLUMN code SET (pg_attver=44371088);
ALTER TABLE ONLY public.yard_shifting_charges ALTER COLUMN source_key SET (pg_attver=44371088);
ALTER TABLE ONLY public.yard_shifting_charges ALTER COLUMN container_no SET (pg_attver=44371088);
ALTER TABLE ONLY public.yard_shifting_charges ALTER COLUMN booking_id SET (pg_attver=44371088);
ALTER TABLE ONLY public.yard_shifting_charges ALTER COLUMN booking_code SET (pg_attver=44371088);
ALTER TABLE ONLY public.yard_shifting_charges ALTER COLUMN carrier_id SET (pg_attver=44371088);
ALTER TABLE ONLY public.yard_shifting_charges ALTER COLUMN moves SET (pg_attver=44371088);
ALTER TABLE ONLY public.yard_shifting_charges ALTER COLUMN amount SET (pg_attver=44371088);
ALTER TABLE ONLY public.yard_shifting_charges ALTER COLUMN reason SET (pg_attver=44371088);
ALTER TABLE ONLY public.yard_shifting_charges ALTER COLUMN status SET (pg_attver=44371088);
ALTER TABLE ONLY public.yard_shifting_charges ALTER COLUMN order_code SET (pg_attver=44371088);
ALTER TABLE ONLY public.yard_shifting_charges ALTER COLUMN payment_link_id SET (pg_attver=44371088);
ALTER TABLE ONLY public.yard_shifting_charges ALTER COLUMN checkout_url SET (pg_attver=44371088);
ALTER TABLE ONLY public.yard_shifting_charges ALTER COLUMN qr_code SET (pg_attver=44371088);
ALTER TABLE ONLY public.yard_shifting_charges ALTER COLUMN gateway_status SET (pg_attver=44371088);
ALTER TABLE ONLY public.yard_shifting_charges ALTER COLUMN payment_ref SET (pg_attver=44371088);
ALTER TABLE ONLY public.yard_shifting_charges ALTER COLUMN created_at SET (pg_attver=44371088);
ALTER TABLE ONLY public.yard_shifting_charges ALTER COLUMN paid_at SET (pg_attver=44371088);


--
-- Name: yard_slot_reservations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.yard_slot_reservations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    slot_id uuid NOT NULL,
    container_id uuid,
    reserved_by uuid,
    reserved_from timestamp with time zone NOT NULL,
    reserved_to timestamp with time zone,
    reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.yard_slot_reservations ALTER COLUMN id SET (pg_attver=31892240);
ALTER TABLE ONLY public.yard_slot_reservations ALTER COLUMN slot_id SET (pg_attver=31892240);
ALTER TABLE ONLY public.yard_slot_reservations ALTER COLUMN container_id SET (pg_attver=31892240);
ALTER TABLE ONLY public.yard_slot_reservations ALTER COLUMN reserved_by SET (pg_attver=31892240);
ALTER TABLE ONLY public.yard_slot_reservations ALTER COLUMN reserved_from SET (pg_attver=31892240);
ALTER TABLE ONLY public.yard_slot_reservations ALTER COLUMN reserved_to SET (pg_attver=31892240);
ALTER TABLE ONLY public.yard_slot_reservations ALTER COLUMN reason SET (pg_attver=31892240);
ALTER TABLE ONLY public.yard_slot_reservations ALTER COLUMN created_at SET (pg_attver=31892240);


--
-- Name: yard_slots; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.yard_slots (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    block_id uuid NOT NULL,
    bay integer NOT NULL,
    row_no integer NOT NULL,
    tier integer NOT NULL,
    status public.yard_slot_status DEFAULT 'empty'::public.yard_slot_status NOT NULL,
    max_weight_kg numeric(12,2),
    has_reefer_plug boolean DEFAULT false NOT NULL,
    container_length_ft smallint,
    module_start integer,
    module_span integer
);
ALTER TABLE ONLY public.yard_slots ALTER COLUMN id SET (pg_attver=31914088);
ALTER TABLE ONLY public.yard_slots ALTER COLUMN block_id SET (pg_attver=31914088);
ALTER TABLE ONLY public.yard_slots ALTER COLUMN bay SET (pg_attver=31914088);
ALTER TABLE ONLY public.yard_slots ALTER COLUMN row_no SET (pg_attver=31914088);
ALTER TABLE ONLY public.yard_slots ALTER COLUMN tier SET (pg_attver=31914088);
ALTER TABLE ONLY public.yard_slots ALTER COLUMN status SET (pg_attver=31914088);
ALTER TABLE ONLY public.yard_slots ALTER COLUMN max_weight_kg SET (pg_attver=31914088);
ALTER TABLE ONLY public.yard_slots ALTER COLUMN has_reefer_plug SET (pg_attver=31914088);
ALTER TABLE ONLY public.yard_slots ALTER COLUMN container_length_ft SET (pg_attver=36824848);
ALTER TABLE ONLY public.yard_slots ALTER COLUMN module_start SET (pg_attver=36825288);
ALTER TABLE ONLY public.yard_slots ALTER COLUMN module_span SET (pg_attver=36825728);


--
-- Name: yard_tasks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.yard_tasks (
    "Id" uuid NOT NULL,
    "TaskCode" character varying(50) NOT NULL,
    "OperationType" character varying(50) NOT NULL,
    "ContainerId" uuid,
    "ContainerNo" character varying(50) NOT NULL,
    "ContainerType" character varying(50),
    "CargoType" character varying(150),
    "VehicleId" uuid,
    "VehiclePlate" character varying(50),
    "DriverId" uuid,
    "DriverName" character varying(150),
    "FromLocation" character varying(100),
    "ToLocation" character varying(100),
    "BlockCode" character varying(50) NOT NULL,
    "EquipmentId" uuid,
    "EquipmentCode" character varying(50),
    "EquipmentType" character varying(50),
    "OperatorId" uuid,
    "OperatorName" character varying(150),
    "Priority" character varying(30) DEFAULT 'Normal'::character varying NOT NULL,
    "Status" character varying(50) DEFAULT 'Assigned'::character varying NOT NULL,
    "DueTime" timestamp with time zone,
    "AssignedAt" timestamp with time zone,
    "AssignedBy" character varying(150),
    "StartTime" timestamp with time zone,
    "EndTime" timestamp with time zone,
    "ExpectedSealNo" character varying(50),
    "ActualSealNo" character varying(50),
    "Condition" character varying(50),
    "ReceivedAt" timestamp with time zone,
    "ReceivedBy" character varying(150),
    "CompletedLocation" character varying(100),
    "Notes" character varying(500),
    "CreatedAt" timestamp with time zone DEFAULT now() NOT NULL,
    "CreatedBy" character varying(150),
    "UpdatedAt" timestamp with time zone,
    "UpdatedBy" character varying(150),
    "IsDeleted" boolean DEFAULT false NOT NULL,
    "InternalFee" numeric(12,2) DEFAULT 0,
    "ShiftingReason" character varying(250),
    booking_id uuid,
    container_visit_id uuid
);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "Id" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "TaskCode" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "OperationType" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "ContainerId" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "ContainerNo" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "ContainerType" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "CargoType" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "VehicleId" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "VehiclePlate" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "DriverId" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "DriverName" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "FromLocation" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "ToLocation" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "BlockCode" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "EquipmentId" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "EquipmentCode" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "EquipmentType" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "OperatorId" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "OperatorName" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "Priority" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "Status" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "DueTime" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "AssignedAt" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "AssignedBy" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "StartTime" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "EndTime" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "ExpectedSealNo" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "ActualSealNo" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "Condition" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "ReceivedAt" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "ReceivedBy" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "CompletedLocation" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "Notes" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "CreatedAt" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "CreatedBy" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "UpdatedAt" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "UpdatedBy" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "IsDeleted" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "InternalFee" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN "ShiftingReason" SET (pg_attver=31929096);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN booking_id SET (pg_attver=36304472);
ALTER TABLE ONLY public.yard_tasks ALTER COLUMN container_visit_id SET (pg_attver=36324896);


--
-- Name: yard_traffic_snapshots; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.yard_traffic_snapshots (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    snapshot_at timestamp with time zone DEFAULT now() NOT NULL,
    total_trucks_inside integer DEFAULT 0 NOT NULL,
    gate_in_count integer DEFAULT 0 NOT NULL,
    gate_out_count integer DEFAULT 0 NOT NULL,
    yard_occupancy_rate numeric(5,2),
    data jsonb
);
ALTER TABLE ONLY public.yard_traffic_snapshots ALTER COLUMN id SET (pg_attver=31965384);
ALTER TABLE ONLY public.yard_traffic_snapshots ALTER COLUMN snapshot_at SET (pg_attver=31965384);
ALTER TABLE ONLY public.yard_traffic_snapshots ALTER COLUMN total_trucks_inside SET (pg_attver=31965384);
ALTER TABLE ONLY public.yard_traffic_snapshots ALTER COLUMN gate_in_count SET (pg_attver=31965384);
ALTER TABLE ONLY public.yard_traffic_snapshots ALTER COLUMN gate_out_count SET (pg_attver=31965384);
ALTER TABLE ONLY public.yard_traffic_snapshots ALTER COLUMN yard_occupancy_rate SET (pg_attver=31965384);
ALTER TABLE ONLY public.yard_traffic_snapshots ALTER COLUMN data SET (pg_attver=31965384);


--
-- Name: shipment_document_events id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipment_document_events ALTER COLUMN id SET DEFAULT nextval('public.shipment_document_events_id_seq'::regclass);


--
-- Name: shipping_line_documents seq; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipping_line_documents ALTER COLUMN seq SET DEFAULT nextval('public.shipping_line_documents_seq_seq'::regclass);


--
-- Name: Containers Containers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Containers"
    ADD CONSTRAINT "Containers_pkey" PRIMARY KEY ("Id");


--
-- Name: Equipments Equipments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Equipments"
    ADD CONSTRAINT "Equipments_pkey" PRIMARY KEY ("Id");


--
-- Name: account_invitations account_invitations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_invitations
    ADD CONSTRAINT account_invitations_pkey PRIMARY KEY (id);


--
-- Name: account_requests account_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_requests
    ADD CONSTRAINT account_requests_pkey PRIMARY KEY (id);


--
-- Name: app_shared_state app_shared_state_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_shared_state
    ADD CONSTRAINT app_shared_state_pkey PRIMARY KEY (key);


--
-- Name: audit_logs audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);


--
-- Name: berth_assignments berth_assignments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.berth_assignments
    ADD CONSTRAINT berth_assignments_pkey PRIMARY KEY (id);


--
-- Name: berth_performance_snapshots berth_performance_snapshots_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.berth_performance_snapshots
    ADD CONSTRAINT berth_performance_snapshots_pkey PRIMARY KEY (id);


--
-- Name: berths berths_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.berths
    ADD CONSTRAINT berths_code_key UNIQUE (code);


--
-- Name: berths berths_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.berths
    ADD CONSTRAINT berths_pkey PRIMARY KEY (id);


--
-- Name: bills_of_lading bills_of_lading_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bills_of_lading
    ADD CONSTRAINT bills_of_lading_pkey PRIMARY KEY (id);


--
-- Name: bl_containers bl_containers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bl_containers
    ADD CONSTRAINT bl_containers_pkey PRIMARY KEY (bl_id, container_no);


--
-- Name: bl_import_batches bl_import_batches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bl_import_batches
    ADD CONSTRAINT bl_import_batches_pkey PRIMARY KEY (id);


--
-- Name: bl_post_issuance_requests bl_post_issuance_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bl_post_issuance_requests
    ADD CONSTRAINT bl_post_issuance_requests_pkey PRIMARY KEY (id);


--
-- Name: booking_batch_trips booking_batch_trips_booking_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_batch_trips
    ADD CONSTRAINT booking_batch_trips_booking_id_key UNIQUE (booking_id);


--
-- Name: booking_batch_trips booking_batch_trips_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_batch_trips
    ADD CONSTRAINT booking_batch_trips_pkey PRIMARY KEY (batch_id, sequence_number);


--
-- Name: booking_batches booking_batches_batch_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_batches
    ADD CONSTRAINT booking_batches_batch_code_key UNIQUE (batch_code);


--
-- Name: booking_batches booking_batches_carrier_id_request_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_batches
    ADD CONSTRAINT booking_batches_carrier_id_request_id_key UNIQUE (carrier_id, request_id);


--
-- Name: booking_batches booking_batches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_batches
    ADD CONSTRAINT booking_batches_pkey PRIMARY KEY (id);


--
-- Name: booking_containers booking_containers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_containers
    ADD CONSTRAINT booking_containers_pkey PRIMARY KEY (booking_id, container_id);


--
-- Name: booking_dispatch_outbox booking_dispatch_outbox_booking_id_version_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_dispatch_outbox
    ADD CONSTRAINT booking_dispatch_outbox_booking_id_version_key UNIQUE (booking_id, version);


--
-- Name: booking_dispatch_outbox booking_dispatch_outbox_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_dispatch_outbox
    ADD CONSTRAINT booking_dispatch_outbox_pkey PRIMARY KEY (id);


--
-- Name: booking_dispatch_state booking_dispatch_state_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_dispatch_state
    ADD CONSTRAINT booking_dispatch_state_pkey PRIMARY KEY (booking_id);


--
-- Name: booking_documents booking_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_documents
    ADD CONSTRAINT booking_documents_pkey PRIMARY KEY (id);


--
-- Name: booking_operations booking_operations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_operations
    ADD CONSTRAINT booking_operations_pkey PRIMARY KEY (id);


--
-- Name: booking_storage_notice_deliveries booking_storage_notice_deliveries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_storage_notice_deliveries
    ADD CONSTRAINT booking_storage_notice_deliveries_pkey PRIMARY KEY (container_visit_id, user_id, notice_key, booking_date);


--
-- Name: bookings bookings_booking_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT bookings_booking_code_key UNIQUE (booking_code);


--
-- Name: bookings bookings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT bookings_pkey PRIMARY KEY (id);


--
-- Name: cargo_notifications cargo_notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cargo_notifications
    ADD CONSTRAINT cargo_notifications_pkey PRIMARY KEY (id);


--
-- Name: cargo_reminders cargo_reminders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cargo_reminders
    ADD CONSTRAINT cargo_reminders_pkey PRIMARY KEY (id);


--
-- Name: carrier_users carrier_users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.carrier_users
    ADD CONSTRAINT carrier_users_pkey PRIMARY KEY (carrier_id, user_id);


--
-- Name: carriers carriers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.carriers
    ADD CONSTRAINT carriers_pkey PRIMARY KEY (id);


--
-- Name: carriers carriers_tax_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.carriers
    ADD CONSTRAINT carriers_tax_code_key UNIQUE (tax_code);


--
-- Name: charge_items charge_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.charge_items
    ADD CONSTRAINT charge_items_pkey PRIMARY KEY (id);


--
-- Name: containers ck_containers_active_iso6346; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.containers
    ADD CONSTRAINT ck_containers_active_iso6346 CHECK ((identity_quarantined OR public.is_valid_container_iso6346((container_no)::text))) NOT VALID;


--
-- Name: container_cargo_types container_cargo_types_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_cargo_types
    ADD CONSTRAINT container_cargo_types_pkey PRIMARY KEY (code);


--
-- Name: container_confirmation_audits container_confirmation_audits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_confirmation_audits
    ADD CONSTRAINT container_confirmation_audits_pkey PRIMARY KEY (id);


--
-- Name: container_damage_reports container_damage_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_damage_reports
    ADD CONSTRAINT container_damage_reports_pkey PRIMARY KEY (id);


--
-- Name: container_declarations container_declarations_id_container_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_declarations
    ADD CONSTRAINT container_declarations_id_container_id_key UNIQUE (id, container_id);


--
-- Name: container_declarations container_declarations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_declarations
    ADD CONSTRAINT container_declarations_pkey PRIMARY KEY (id);


--
-- Name: container_identity_repairs container_identity_repairs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_identity_repairs
    ADD CONSTRAINT container_identity_repairs_pkey PRIMARY KEY (id);


--
-- Name: container_import_batches container_import_batches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_import_batches
    ADD CONSTRAINT container_import_batches_pkey PRIMARY KEY (id);


--
-- Name: container_import_rows container_import_rows_import_batch_id_row_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_import_rows
    ADD CONSTRAINT container_import_rows_import_batch_id_row_number_key UNIQUE (import_batch_id, row_number);


--
-- Name: container_import_rows container_import_rows_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_import_rows
    ADD CONSTRAINT container_import_rows_pkey PRIMARY KEY (id);


--
-- Name: container_movements container_movements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_movements
    ADD CONSTRAINT container_movements_pkey PRIMARY KEY (id);


--
-- Name: container_positions container_positions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_positions
    ADD CONSTRAINT container_positions_pkey PRIMARY KEY (id);


--
-- Name: container_types container_types_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_types
    ADD CONSTRAINT container_types_code_key UNIQUE (code);


--
-- Name: container_types container_types_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_types
    ADD CONSTRAINT container_types_pkey PRIMARY KEY (id);


--
-- Name: container_visit_access container_visit_access_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_visit_access
    ADD CONSTRAINT container_visit_access_pkey PRIMARY KEY (container_visit_id, carrier_id);


--
-- Name: container_visits container_visits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_visits
    ADD CONSTRAINT container_visits_pkey PRIMARY KEY (id);


--
-- Name: container_visits container_visits_visit_reference_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_visits
    ADD CONSTRAINT container_visits_visit_reference_key UNIQUE (visit_reference);


--
-- Name: containers containers_container_no_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.containers
    ADD CONSTRAINT containers_container_no_key UNIQUE (container_no);


--
-- Name: containers containers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.containers
    ADD CONSTRAINT containers_pkey PRIMARY KEY (id);


--
-- Name: dangerous_goods dangerous_goods_container_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dangerous_goods
    ADD CONSTRAINT dangerous_goods_container_id_key UNIQUE (container_id);


--
-- Name: dangerous_goods dangerous_goods_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dangerous_goods
    ADD CONSTRAINT dangerous_goods_pkey PRIMARY KEY (id);


--
-- Name: delivery_order_containers delivery_order_containers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_order_containers
    ADD CONSTRAINT delivery_order_containers_pkey PRIMARY KEY (delivery_order_id, container_no);


--
-- Name: delivery_orders delivery_orders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_orders
    ADD CONSTRAINT delivery_orders_pkey PRIMARY KEY (id);


--
-- Name: driver_booking_notifications driver_booking_notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.driver_booking_notifications
    ADD CONSTRAINT driver_booking_notifications_pkey PRIMARY KEY (id);


--
-- Name: driver_booking_notifications driver_booking_notifications_user_id_booking_id_event_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.driver_booking_notifications
    ADD CONSTRAINT driver_booking_notifications_user_id_booking_id_event_key_key UNIQUE (user_id, booking_id, event_key);


--
-- Name: driver_route_instructions driver_route_instructions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.driver_route_instructions
    ADD CONSTRAINT driver_route_instructions_pkey PRIMARY KEY (id);


--
-- Name: driver_route_progress driver_route_progress_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.driver_route_progress
    ADD CONSTRAINT driver_route_progress_pkey PRIMARY KEY (gate_transaction_id, container_id);


--
-- Name: drivers drivers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.drivers
    ADD CONSTRAINT drivers_pkey PRIMARY KEY (id);


--
-- Name: eir_damage_observations eir_damage_observations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eir_damage_observations
    ADD CONSTRAINT eir_damage_observations_pkey PRIMARY KEY (id);


--
-- Name: eir_media eir_media_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eir_media
    ADD CONSTRAINT eir_media_pkey PRIMARY KEY (id);


--
-- Name: eir_seals eir_seals_eir_transaction_id_sequence_no_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eir_seals
    ADD CONSTRAINT eir_seals_eir_transaction_id_sequence_no_key UNIQUE (eir_transaction_id, sequence_no);


--
-- Name: eir_seals eir_seals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eir_seals
    ADD CONSTRAINT eir_seals_pkey PRIMARY KEY (id);


--
-- Name: eir_transactions eir_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eir_transactions
    ADD CONSTRAINT eir_transactions_pkey PRIMARY KEY (id);


--
-- Name: eir_transactions eir_transactions_reference_no_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eir_transactions
    ADD CONSTRAINT eir_transactions_reference_no_key UNIQUE (reference_no);


--
-- Name: eport_catalog_audit eport_catalog_audit_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_catalog_audit
    ADD CONSTRAINT eport_catalog_audit_pkey PRIMARY KEY (id);


--
-- Name: eport_service_bills eport_service_bills_draft_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_bills
    ADD CONSTRAINT eport_service_bills_draft_id_key UNIQUE (draft_id);


--
-- Name: eport_service_bills eport_service_bills_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_bills
    ADD CONSTRAINT eport_service_bills_pkey PRIMARY KEY (id);


--
-- Name: eport_service_drafts eport_service_drafts_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_drafts
    ADD CONSTRAINT eport_service_drafts_number_key UNIQUE (number);


--
-- Name: eport_service_drafts eport_service_drafts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_drafts
    ADD CONSTRAINT eport_service_drafts_pkey PRIMARY KEY (id);


--
-- Name: eport_service_email_verifications eport_service_email_verifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_email_verifications
    ADD CONSTRAINT eport_service_email_verifications_pkey PRIMARY KEY (id);


--
-- Name: eport_service_mail_queue eport_service_mail_queue_draft_id_kind_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_mail_queue
    ADD CONSTRAINT eport_service_mail_queue_draft_id_kind_key UNIQUE (draft_id, kind);


--
-- Name: eport_service_mail_queue eport_service_mail_queue_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_mail_queue
    ADD CONSTRAINT eport_service_mail_queue_pkey PRIMARY KEY (id);


--
-- Name: eport_service_order_events eport_service_order_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_order_events
    ADD CONSTRAINT eport_service_order_events_pkey PRIMARY KEY (id);


--
-- Name: eport_service_order_states eport_service_order_states_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_order_states
    ADD CONSTRAINT eport_service_order_states_pkey PRIMARY KEY (draft_id);


--
-- Name: eport_service_payments eport_service_payments_draft_id_request_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_payments
    ADD CONSTRAINT eport_service_payments_draft_id_request_id_key UNIQUE (draft_id, request_id);


--
-- Name: eport_service_payments eport_service_payments_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_payments
    ADD CONSTRAINT eport_service_payments_number_key UNIQUE (number);


--
-- Name: eport_service_payments eport_service_payments_order_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_payments
    ADD CONSTRAINT eport_service_payments_order_code_key UNIQUE (order_code);


--
-- Name: eport_service_payments eport_service_payments_payment_link_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_payments
    ADD CONSTRAINT eport_service_payments_payment_link_id_key UNIQUE (payment_link_id);


--
-- Name: eport_service_payments eport_service_payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_payments
    ADD CONSTRAINT eport_service_payments_pkey PRIMARY KEY (id);


--
-- Name: eport_service_registrations eport_service_registrations_draft_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_registrations
    ADD CONSTRAINT eport_service_registrations_draft_id_key UNIQUE (draft_id);


--
-- Name: eport_service_registrations eport_service_registrations_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_registrations
    ADD CONSTRAINT eport_service_registrations_number_key UNIQUE (number);


--
-- Name: eport_service_registrations eport_service_registrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_registrations
    ADD CONSTRAINT eport_service_registrations_pkey PRIMARY KEY (id);


--
-- Name: eport_services eport_services_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_services
    ADD CONSTRAINT eport_services_code_key UNIQUE (code);


--
-- Name: eport_services eport_services_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_services
    ADD CONSTRAINT eport_services_pkey PRIMARY KEY (id);


--
-- Name: eport_tariffs eport_tariffs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_tariffs
    ADD CONSTRAINT eport_tariffs_pkey PRIMARY KEY (id);


--
-- Name: equipment equipment_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipment
    ADD CONSTRAINT equipment_code_key UNIQUE (code);


--
-- Name: equipment equipment_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipment
    ADD CONSTRAINT equipment_pkey PRIMARY KEY (id);


--
-- Name: equipment_tasks equipment_tasks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipment_tasks
    ADD CONSTRAINT equipment_tasks_pkey PRIMARY KEY (id);


--
-- Name: exception_items exception_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.exception_items
    ADD CONSTRAINT exception_items_pkey PRIMARY KEY (id);


--
-- Name: export_booking_containers export_booking_containers_export_booking_id_container_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_booking_containers
    ADD CONSTRAINT export_booking_containers_export_booking_id_container_id_key UNIQUE (export_booking_id, container_id);


--
-- Name: export_booking_containers export_booking_containers_export_booking_id_declaration_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_booking_containers
    ADD CONSTRAINT export_booking_containers_export_booking_id_declaration_id_key UNIQUE (export_booking_id, declaration_id);


--
-- Name: export_booking_containers export_booking_containers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_booking_containers
    ADD CONSTRAINT export_booking_containers_pkey PRIMARY KEY (id);


--
-- Name: export_booking_drafts export_booking_drafts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_booking_drafts
    ADD CONSTRAINT export_booking_drafts_pkey PRIMARY KEY (id);


--
-- Name: export_bookings export_bookings_booking_no_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_bookings
    ADD CONSTRAINT export_bookings_booking_no_key UNIQUE (booking_no);


--
-- Name: export_bookings export_bookings_carrier_id_request_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_bookings
    ADD CONSTRAINT export_bookings_carrier_id_request_id_key UNIQUE (carrier_id, request_id);


--
-- Name: export_bookings export_bookings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_bookings
    ADD CONSTRAINT export_bookings_pkey PRIMARY KEY (id);


--
-- Name: export_document_files export_document_files_object_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_document_files
    ADD CONSTRAINT export_document_files_object_key_key UNIQUE (object_key);


--
-- Name: export_document_files export_document_files_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_document_files
    ADD CONSTRAINT export_document_files_pkey PRIMARY KEY (id);


--
-- Name: export_gate_links export_gate_links_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_gate_links
    ADD CONSTRAINT export_gate_links_pkey PRIMARY KEY (gate_booking_id);


--
-- Name: export_history export_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_history
    ADD CONSTRAINT export_history_pkey PRIMARY KEY (id);


--
-- Name: export_inbox export_inbox_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_inbox
    ADD CONSTRAINT export_inbox_pkey PRIMARY KEY (event_id);


--
-- Name: export_manifests export_manifests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_manifests
    ADD CONSTRAINT export_manifests_pkey PRIMARY KEY (voyage_id);


--
-- Name: export_outbox export_outbox_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_outbox
    ADD CONSTRAINT export_outbox_pkey PRIMARY KEY (id);


--
-- Name: export_source_reservations export_source_reservations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_source_reservations
    ADD CONSTRAINT export_source_reservations_pkey PRIMARY KEY (export_booking_id, container_id);


--
-- Name: export_voyages export_voyages_line_user_id_voyage_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_voyages
    ADD CONSTRAINT export_voyages_line_user_id_voyage_number_key UNIQUE (line_user_id, voyage_number);


--
-- Name: export_voyages export_voyages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_voyages
    ADD CONSTRAINT export_voyages_pkey PRIMARY KEY (id);


--
-- Name: gate_barrier_commands gate_barrier_commands_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_barrier_commands
    ADD CONSTRAINT gate_barrier_commands_pkey PRIMARY KEY (id);


--
-- Name: gate_entry_orders gate_entry_orders_booking_id_dispatch_version_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_entry_orders
    ADD CONSTRAINT gate_entry_orders_booking_id_dispatch_version_key UNIQUE (booking_id, dispatch_version);


--
-- Name: gate_entry_orders gate_entry_orders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_entry_orders
    ADD CONSTRAINT gate_entry_orders_pkey PRIMARY KEY (id);


--
-- Name: gate_media gate_media_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_media
    ADD CONSTRAINT gate_media_pkey PRIMARY KEY (id);


--
-- Name: gate_transaction_containers gate_transaction_containers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_transaction_containers
    ADD CONSTRAINT gate_transaction_containers_pkey PRIMARY KEY (gate_transaction_id, container_id);


--
-- Name: gate_transactions gate_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_transactions
    ADD CONSTRAINT gate_transactions_pkey PRIMARY KEY (id);


--
-- Name: gate_verification_records gate_verification_records_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_verification_records
    ADD CONSTRAINT gate_verification_records_pkey PRIMARY KEY (id);


--
-- Name: gate_verification_records gate_verification_records_verification_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_verification_records
    ADD CONSTRAINT gate_verification_records_verification_code_key UNIQUE (verification_code);


--
-- Name: gates gates_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gates
    ADD CONSTRAINT gates_code_key UNIQUE (code);


--
-- Name: gates gates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gates
    ADD CONSTRAINT gates_pkey PRIMARY KEY (id);


--
-- Name: import_shipment_containers import_shipment_containers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.import_shipment_containers
    ADD CONSTRAINT import_shipment_containers_pkey PRIMARY KEY (shipment_id, container_no);


--
-- Name: import_shipments import_shipments_bl_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.import_shipments
    ADD CONSTRAINT import_shipments_bl_number_key UNIQUE (bl_number);


--
-- Name: import_shipments import_shipments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.import_shipments
    ADD CONSTRAINT import_shipments_pkey PRIMARY KEY (id);


--
-- Name: incidents incidents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incidents
    ADD CONSTRAINT incidents_pkey PRIMARY KEY (id);


--
-- Name: invoices invoices_invoice_no_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_invoice_no_key UNIQUE (invoice_no);


--
-- Name: invoices invoices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_pkey PRIMARY KEY (id);


--
-- Name: lift_operations lift_operations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lift_operations
    ADD CONSTRAINT lift_operations_pkey PRIMARY KEY (id);


--
-- Name: nexusport_schema_versions nexusport_schema_versions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.nexusport_schema_versions
    ADD CONSTRAINT nexusport_schema_versions_pkey PRIMARY KEY (version);


--
-- Name: notifications notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);


--
-- Name: ocr_results ocr_results_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ocr_results
    ADD CONSTRAINT ocr_results_pkey PRIMARY KEY (id);


--
-- Name: operation_plans operation_plans_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.operation_plans
    ADD CONSTRAINT operation_plans_pkey PRIMARY KEY (id);


--
-- Name: operation_plans operation_plans_plan_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.operation_plans
    ADD CONSTRAINT operation_plans_plan_code_key UNIQUE (plan_code);


--
-- Name: optimization_suggestions optimization_suggestions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.optimization_suggestions
    ADD CONSTRAINT optimization_suggestions_pkey PRIMARY KEY (id);


--
-- Name: oversized_details oversized_details_container_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oversized_details
    ADD CONSTRAINT oversized_details_container_id_key UNIQUE (container_id);


--
-- Name: oversized_details oversized_details_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oversized_details
    ADD CONSTRAINT oversized_details_pkey PRIMARY KEY (id);


--
-- Name: payments payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_pkey PRIMARY KEY (id);


--
-- Name: permissions permissions_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permissions
    ADD CONSTRAINT permissions_code_key UNIQUE (code);


--
-- Name: permissions permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permissions
    ADD CONSTRAINT permissions_pkey PRIMARY KEY (id);


--
-- Name: persistent_yard_reservations persistent_yard_reservations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.persistent_yard_reservations
    ADD CONSTRAINT persistent_yard_reservations_pkey PRIMARY KEY (id);


--
-- Name: pre_alert_containers pre_alert_containers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pre_alert_containers
    ADD CONSTRAINT pre_alert_containers_pkey PRIMARY KEY (pre_alert_id, container_no);


--
-- Name: preparation_configs preparation_configs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.preparation_configs
    ADD CONSTRAINT preparation_configs_pkey PRIMARY KEY (id);


--
-- Name: preparation_outbox_messages preparation_outbox_messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.preparation_outbox_messages
    ADD CONSTRAINT preparation_outbox_messages_pkey PRIMARY KEY (id);


--
-- Name: preparation_tasks preparation_tasks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.preparation_tasks
    ADD CONSTRAINT preparation_tasks_pkey PRIMARY KEY (id);


--
-- Name: preparation_work_orders preparation_work_orders_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.preparation_work_orders
    ADD CONSTRAINT preparation_work_orders_pkey PRIMARY KEY (id);


--
-- Name: reefer_alerts reefer_alerts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reefer_alerts
    ADD CONSTRAINT reefer_alerts_pkey PRIMARY KEY (id);


--
-- Name: reefer_plugs reefer_plugs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reefer_plugs
    ADD CONSTRAINT reefer_plugs_pkey PRIMARY KEY (id);


--
-- Name: reefer_plugs reefer_plugs_plug_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reefer_plugs
    ADD CONSTRAINT reefer_plugs_plug_code_key UNIQUE (plug_code);


--
-- Name: reefer_plugs reefer_plugs_slot_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reefer_plugs
    ADD CONSTRAINT reefer_plugs_slot_id_key UNIQUE (slot_id);


--
-- Name: reefer_power_requests reefer_power_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reefer_power_requests
    ADD CONSTRAINT reefer_power_requests_pkey PRIMARY KEY (id);


--
-- Name: reefer_power_sessions reefer_power_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reefer_power_sessions
    ADD CONSTRAINT reefer_power_sessions_pkey PRIMARY KEY (id);


--
-- Name: reefer_temperature_records reefer_temperature_records_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reefer_temperature_records
    ADD CONSTRAINT reefer_temperature_records_pkey PRIMARY KEY (id);


--
-- Name: role_permissions role_permissions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT role_permissions_pkey PRIMARY KEY (role_id, permission_id);


--
-- Name: roles roles_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_code_key UNIQUE (code);


--
-- Name: roles roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.roles
    ADD CONSTRAINT roles_pkey PRIMARY KEY (id);


--
-- Name: service_prices service_prices_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_prices
    ADD CONSTRAINT service_prices_code_key UNIQUE (code);


--
-- Name: service_prices service_prices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_prices
    ADD CONSTRAINT service_prices_pkey PRIMARY KEY (id);


--
-- Name: shipment_document_events shipment_document_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipment_document_events
    ADD CONSTRAINT shipment_document_events_pkey PRIMARY KEY (id);


--
-- Name: shipment_pre_alerts shipment_pre_alerts_bl_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipment_pre_alerts
    ADD CONSTRAINT shipment_pre_alerts_bl_number_key UNIQUE (bl_number);


--
-- Name: shipment_pre_alerts shipment_pre_alerts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipment_pre_alerts
    ADD CONSTRAINT shipment_pre_alerts_pkey PRIMARY KEY (id);


--
-- Name: shipping_line_accounts shipping_line_accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipping_line_accounts
    ADD CONSTRAINT shipping_line_accounts_pkey PRIMARY KEY (user_id);


--
-- Name: shipping_line_documents shipping_line_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipping_line_documents
    ADD CONSTRAINT shipping_line_documents_pkey PRIMARY KEY (kind, doc_key);


--
-- Name: shipping_line_prefixes shipping_line_prefixes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipping_line_prefixes
    ADD CONSTRAINT shipping_line_prefixes_pkey PRIMARY KEY (prefix);


--
-- Name: shipping_lines shipping_lines_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipping_lines
    ADD CONSTRAINT shipping_lines_pkey PRIMARY KEY (id);


--
-- Name: shipping_manifest_bills shipping_manifest_bills_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipping_manifest_bills
    ADD CONSTRAINT shipping_manifest_bills_pkey PRIMARY KEY (owner_id, bl_number);


--
-- Name: shipping_manifests shipping_manifests_owner_id_request_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipping_manifests
    ADD CONSTRAINT shipping_manifests_owner_id_request_key_key UNIQUE (owner_id, request_key);


--
-- Name: shipping_manifests shipping_manifests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipping_manifests
    ADD CONSTRAINT shipping_manifests_pkey PRIMARY KEY (id);


--
-- Name: slot_reservations slot_reservations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.slot_reservations
    ADD CONSTRAINT slot_reservations_pkey PRIMARY KEY (id);


--
-- Name: smart_yard_conditions smart_yard_conditions_map_id_target_type_target_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.smart_yard_conditions
    ADD CONSTRAINT smart_yard_conditions_map_id_target_type_target_id_key UNIQUE (map_id, target_type, target_id);


--
-- Name: smart_yard_conditions smart_yard_conditions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.smart_yard_conditions
    ADD CONSTRAINT smart_yard_conditions_pkey PRIMARY KEY (id);


--
-- Name: smart_yard_maps smart_yard_maps_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.smart_yard_maps
    ADD CONSTRAINT smart_yard_maps_pkey PRIMARY KEY (id);


--
-- Name: smart_yard_maps smart_yard_maps_version_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.smart_yard_maps
    ADD CONSTRAINT smart_yard_maps_version_key UNIQUE (version);


--
-- Name: staff_profiles staff_profiles_employee_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_profiles
    ADD CONSTRAINT staff_profiles_employee_code_key UNIQUE (employee_code);


--
-- Name: staff_profiles staff_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_profiles
    ADD CONSTRAINT staff_profiles_pkey PRIMARY KEY (id);


--
-- Name: staff_profiles staff_profiles_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_profiles
    ADD CONSTRAINT staff_profiles_user_id_key UNIQUE (user_id);


--
-- Name: surcharges surcharges_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.surcharges
    ADD CONSTRAINT surcharges_code_key UNIQUE (code);


--
-- Name: surcharges surcharges_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.surcharges
    ADD CONSTRAINT surcharges_pkey PRIMARY KEY (id);


--
-- Name: system_alerts system_alerts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.system_alerts
    ADD CONSTRAINT system_alerts_pkey PRIMARY KEY (id);


--
-- Name: transport_trip_history transport_trip_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transport_trip_history
    ADD CONSTRAINT transport_trip_history_pkey PRIMARY KEY (id);


--
-- Name: transport_trips transport_trips_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transport_trips
    ADD CONSTRAINT transport_trips_pkey PRIMARY KEY (id);


--
-- Name: transport_trips transport_trips_trip_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transport_trips
    ADD CONSTRAINT transport_trips_trip_code_key UNIQUE (trip_code);


--
-- Name: trucks trucks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trucks
    ADD CONSTRAINT trucks_pkey PRIMARY KEY (id);


--
-- Name: trucks trucks_plate_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trucks
    ADD CONSTRAINT trucks_plate_number_key UNIQUE (plate_number);


--
-- Name: unclaimed_consignee_queue unclaimed_consignee_queue_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.unclaimed_consignee_queue
    ADD CONSTRAINT unclaimed_consignee_queue_pkey PRIMARY KEY (id);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: users users_username_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_username_unique UNIQUE (username);


--
-- Name: container_confirmation_audits ux_container_confirmation_booking_container; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_confirmation_audits
    ADD CONSTRAINT ux_container_confirmation_booking_container UNIQUE (booking_id, container_id);


--
-- Name: vessel_calls vessel_calls_call_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vessel_calls
    ADD CONSTRAINT vessel_calls_call_code_key UNIQUE (call_code);


--
-- Name: vessel_calls vessel_calls_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vessel_calls
    ADD CONSTRAINT vessel_calls_pkey PRIMARY KEY (id);


--
-- Name: vessels vessels_imo_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vessels
    ADD CONSTRAINT vessels_imo_number_key UNIQUE (imo_number);


--
-- Name: vessels vessels_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vessels
    ADD CONSTRAINT vessels_pkey PRIMARY KEY (id);


--
-- Name: yard_blocks yard_blocks_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.yard_blocks
    ADD CONSTRAINT yard_blocks_code_key UNIQUE (code);


--
-- Name: yard_blocks yard_blocks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.yard_blocks
    ADD CONSTRAINT yard_blocks_pkey PRIMARY KEY (id);


--
-- Name: yard_gate_out_requests yard_gate_out_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.yard_gate_out_requests
    ADD CONSTRAINT yard_gate_out_requests_pkey PRIMARY KEY (id);


--
-- Name: yard_incident_reports yard_incident_reports_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.yard_incident_reports
    ADD CONSTRAINT yard_incident_reports_code_key UNIQUE (code);


--
-- Name: yard_incident_reports yard_incident_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.yard_incident_reports
    ADD CONSTRAINT yard_incident_reports_pkey PRIMARY KEY (id);


--
-- Name: yard_operation_events yard_operation_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.yard_operation_events
    ADD CONSTRAINT yard_operation_events_pkey PRIMARY KEY ("Id");


--
-- Name: yard_receipts yard_receipts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.yard_receipts
    ADD CONSTRAINT yard_receipts_pkey PRIMARY KEY (id);


--
-- Name: yard_restack_plan_steps yard_restack_plan_steps_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.yard_restack_plan_steps
    ADD CONSTRAINT yard_restack_plan_steps_pkey PRIMARY KEY ("Id");


--
-- Name: yard_restack_plans yard_restack_plans_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.yard_restack_plans
    ADD CONSTRAINT yard_restack_plans_pkey PRIMARY KEY ("Id");


--
-- Name: yard_shifting_charges yard_shifting_charges_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.yard_shifting_charges
    ADD CONSTRAINT yard_shifting_charges_code_key UNIQUE (code);


--
-- Name: yard_shifting_charges yard_shifting_charges_order_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.yard_shifting_charges
    ADD CONSTRAINT yard_shifting_charges_order_code_key UNIQUE (order_code);


--
-- Name: yard_shifting_charges yard_shifting_charges_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.yard_shifting_charges
    ADD CONSTRAINT yard_shifting_charges_pkey PRIMARY KEY (id);


--
-- Name: yard_shifting_charges yard_shifting_charges_source_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.yard_shifting_charges
    ADD CONSTRAINT yard_shifting_charges_source_key_key UNIQUE (source_key);


--
-- Name: yard_slot_reservations yard_slot_reservations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.yard_slot_reservations
    ADD CONSTRAINT yard_slot_reservations_pkey PRIMARY KEY (id);


--
-- Name: yard_slots yard_slots_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.yard_slots
    ADD CONSTRAINT yard_slots_pkey PRIMARY KEY (id);


--
-- Name: yard_tasks yard_tasks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.yard_tasks
    ADD CONSTRAINT yard_tasks_pkey PRIMARY KEY ("Id");


--
-- Name: yard_traffic_snapshots yard_traffic_snapshots_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.yard_traffic_snapshots
    ADD CONSTRAINT yard_traffic_snapshots_pkey PRIMARY KEY (id);


--
-- Name: idx_alerts_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_alerts_active ON public.reefer_alerts USING btree (status, severity) WHERE (status = ANY (ARRAY['TRIGGERED'::public.reefer_alert_status, 'ACKNOWLEDGED'::public.reefer_alert_status, 'IN_PROGRESS'::public.reefer_alert_status]));


--
-- Name: idx_alerts_session; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_alerts_session ON public.reefer_alerts USING btree (session_id);


--
-- Name: idx_booking_documents_booking_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_booking_documents_booking_id ON public.booking_documents USING btree (booking_id);


--
-- Name: idx_booking_documents_operation_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_booking_documents_operation_id ON public.booking_documents USING btree (booking_operation_id);


--
-- Name: idx_booking_operations_booking_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_booking_operations_booking_id ON public.booking_operations USING btree (booking_id);


--
-- Name: idx_booking_operations_container_no; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_booking_operations_container_no ON public.booking_operations USING btree (container_number);


--
-- Name: idx_booking_operations_type_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_booking_operations_type_status ON public.booking_operations USING btree (operation_type, status);


--
-- Name: idx_reefer_plugs_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reefer_plugs_status ON public.reefer_plugs USING btree (usage_status, technical_status);


--
-- Name: idx_reefer_req_container_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reefer_req_container_status ON public.reefer_power_requests USING btree (container_id, status);


--
-- Name: idx_reefer_req_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reefer_req_created ON public.reefer_power_requests USING btree (created_at DESC);


--
-- Name: idx_shifting_charge_carrier; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_shifting_charge_carrier ON public.yard_shifting_charges USING btree (carrier_id, status);


--
-- Name: idx_shifting_charge_container; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_shifting_charge_container ON public.yard_shifting_charges USING btree (container_no, status);


--
-- Name: idx_temp_session_recorded; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_temp_session_recorded ON public.reefer_temperature_records USING btree (session_id, recorded_at DESC);


--
-- Name: idx_transport_trip_history_trip_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_transport_trip_history_trip_id ON public.transport_trip_history USING btree (trip_id, changed_at);


--
-- Name: idx_transport_trips_driver_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_transport_trips_driver_id ON public.transport_trips USING btree (driver_id, status, appointment_start);


--
-- Name: idx_transport_trips_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_transport_trips_status ON public.transport_trips USING btree (status);


--
-- Name: idx_transport_trips_trip_code; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_transport_trips_trip_code ON public.transport_trips USING btree (trip_code);


--
-- Name: idx_yard_incident_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_yard_incident_status ON public.yard_incident_reports USING btree (status, reported_at DESC);


--
-- Name: ix_bills_of_lading_consignee_company_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_bills_of_lading_consignee_company_id ON public.bills_of_lading USING btree (consignee_company_id);


--
-- Name: ix_bills_of_lading_shipper_company_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_bills_of_lading_shipper_company_id ON public.bills_of_lading USING btree (shipper_company_id);


--
-- Name: ix_bills_of_lading_vessel; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_bills_of_lading_vessel ON public.bills_of_lading USING btree (vessel_id);


--
-- Name: ix_bl_import_batches_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_bl_import_batches_created ON public.bl_import_batches USING btree (created_at DESC);


--
-- Name: ix_bl_post_issuance_bl; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_bl_post_issuance_bl ON public.bl_post_issuance_requests USING btree (bl_number);


--
-- Name: ix_bl_post_issuance_loi_due; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_bl_post_issuance_loi_due ON public.bl_post_issuance_requests USING btree (original_due_at) WHERE (((request_type)::text = 'LOI_RELEASE'::text) AND ((status)::text = 'APPROVED'::text) AND (original_returned_at IS NULL));


--
-- Name: ix_booking_batches_carrier_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_booking_batches_carrier_created ON public.booking_batches USING btree (carrier_id, created_at DESC, id);


--
-- Name: ix_booking_containers_declaration; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_booking_containers_declaration ON public.booking_containers USING btree (declaration_id);


--
-- Name: ix_booking_containers_visit; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_booking_containers_visit ON public.booking_containers USING btree (container_visit_id);


--
-- Name: ix_booking_dispatch_outbox_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_booking_dispatch_outbox_pending ON public.booking_dispatch_outbox USING btree (created_at) WHERE (published_at IS NULL);


--
-- Name: ix_booking_dispatch_queue; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_booking_dispatch_queue ON public.booking_dispatch_state USING btree (status, ready_at);


--
-- Name: ix_booking_storage_notice_deliveries_booking; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_booking_storage_notice_deliveries_booking ON public.booking_storage_notice_deliveries USING btree (booking_id, sent_at DESC);


--
-- Name: ix_container_confirmation_audits_driver_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_container_confirmation_audits_driver_id ON public.container_confirmation_audits USING btree (driver_id);


--
-- Name: ix_container_import_batches_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_container_import_batches_created_at ON public.container_import_batches USING btree (created_at DESC);


--
-- Name: ix_container_import_rows_batch; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_container_import_rows_batch ON public.container_import_rows USING btree (import_batch_id, row_number);


--
-- Name: ix_container_visits_booking; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_container_visits_booking ON public.container_visits USING btree (booking_id);


--
-- Name: ix_container_visits_container_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_container_visits_container_time ON public.container_visits USING btree (container_id, started_at DESC);


--
-- Name: ix_container_visits_intake_match; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_container_visits_intake_match ON public.container_visits USING btree (container_id, movement_type, expected_arrival_at, requested_pickup_date);


--
-- Name: ix_container_visits_requested_service_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_container_visits_requested_service_date ON public.container_visits USING btree (requested_service_date);


--
-- Name: ix_container_visits_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_container_visits_status ON public.container_visits USING btree (visit_status);


--
-- Name: ix_container_visits_vessel_call; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_container_visits_vessel_call ON public.container_visits USING btree (vessel_call_id);


--
-- Name: ix_containers_iso_size_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_containers_iso_size_type ON public.containers USING btree (iso_size_type) WHERE (iso_size_type IS NOT NULL);


--
-- Name: ix_containers_number; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_containers_number ON public."Containers" USING btree ("ContainerNumber");


--
-- Name: ix_containers_number_pattern; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_containers_number_pattern ON public.containers USING btree (container_no varchar_pattern_ops);


--
-- Name: ix_containers_shipping_line; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_containers_shipping_line ON public.containers USING btree (shipping_line_id) WHERE (shipping_line_id IS NOT NULL);


--
-- Name: ix_containers_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_containers_status ON public."Containers" USING btree ("Status");


--
-- Name: ix_damage_reports_eir_transaction; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_damage_reports_eir_transaction ON public.container_damage_reports USING btree (eir_transaction_id);


--
-- Name: ix_declarations_carrier_container; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_declarations_carrier_container ON public.container_declarations USING btree (carrier_id, container_id, created_at DESC);


--
-- Name: ix_declarations_creator_container; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_declarations_creator_container ON public.container_declarations USING btree (declared_by, container_id, created_at DESC);


--
-- Name: ix_delivery_order_containers_no; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_delivery_order_containers_no ON public.delivery_order_containers USING btree (container_no);


--
-- Name: ix_delivery_orders_consignee_company_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_delivery_orders_consignee_company_id ON public.delivery_orders USING btree (consignee_company_id);


--
-- Name: ix_delivery_orders_vessel; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_delivery_orders_vessel ON public.delivery_orders USING btree (vessel_id);


--
-- Name: ix_driver_booking_notifications_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_driver_booking_notifications_user ON public.driver_booking_notifications USING btree (user_id, created_at DESC);


--
-- Name: ix_eir_damage_eir; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_eir_damage_eir ON public.eir_damage_observations USING btree (eir_transaction_id);


--
-- Name: ix_eir_media_container_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_eir_media_container_time ON public.eir_media USING btree (container_id, captured_at DESC);


--
-- Name: ix_eir_media_eir_stage; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_eir_media_eir_stage ON public.eir_media USING btree (eir_transaction_id, capture_stage, subject_type, captured_at);


--
-- Name: ix_eir_media_gate_transaction; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_eir_media_gate_transaction ON public.eir_media USING btree (gate_transaction_id);


--
-- Name: ix_eir_media_truck_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_eir_media_truck_time ON public.eir_media USING btree (truck_id, captured_at DESC);


--
-- Name: ix_eir_plate_normalized; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_eir_plate_normalized ON public.eir_transactions USING btree (regexp_replace(upper((plate_number)::text), '[^A-Z0-9]'::text, ''::text, 'g'::text));


--
-- Name: ix_eir_seals_number; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_eir_seals_number ON public.eir_seals USING btree (seal_number);


--
-- Name: ix_eir_transactions_bl_booking; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_eir_transactions_bl_booking ON public.eir_transactions USING btree (bl_booking_no);


--
-- Name: ix_eir_transactions_check_in; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_eir_transactions_check_in ON public.eir_transactions USING btree (check_in_at DESC);


--
-- Name: ix_eir_transactions_gate_transaction; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_eir_transactions_gate_transaction ON public.eir_transactions USING btree (gate_transaction_id);


--
-- Name: ix_eir_transactions_location; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_eir_transactions_location ON public.eir_transactions USING btree (location_code);


--
-- Name: ix_eir_transactions_plate; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_eir_transactions_plate ON public.eir_transactions USING btree (plate_number);


--
-- Name: ix_eir_transactions_visit; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_eir_transactions_visit ON public.eir_transactions USING btree (container_visit_id);


--
-- Name: ix_eport_export_source_company; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_eport_export_source_company ON public.export_bookings USING btree (carrier_id, created_at DESC, id) WHERE (carrier_id IS NOT NULL);


--
-- Name: ix_eport_mail_ready; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_eport_mail_ready ON public.eport_service_mail_queue USING btree (status, available_at);


--
-- Name: ix_eport_service_drafts_company_updated; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_eport_service_drafts_company_updated ON public.eport_service_drafts USING btree (carrier_id, updated_at DESC, id);


--
-- Name: ix_eport_service_email_actor; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_eport_service_email_actor ON public.eport_service_email_verifications USING btree (actor_id, created_at DESC);


--
-- Name: ix_eport_service_email_draft; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_eport_service_email_draft ON public.eport_service_email_verifications USING btree (draft_id, actor_id, source_hash);


--
-- Name: ix_eport_service_order_event_history; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_eport_service_order_event_history ON public.eport_service_order_events USING btree (draft_id, created_at, id);


--
-- Name: ix_eport_service_order_state_filters; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_eport_service_order_state_filters ON public.eport_service_order_states USING btree (status, payment_status, updated_at DESC, draft_id);


--
-- Name: ix_eport_service_payment_history; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_eport_service_payment_history ON public.eport_service_payments USING btree (draft_id, created_at, id);


--
-- Name: ix_eport_service_registrations_company; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_eport_service_registrations_company ON public.eport_service_registrations USING btree (carrier_id, confirmed_at DESC, id);


--
-- Name: ix_eport_tariff_service; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_eport_tariff_service ON public.eport_tariffs USING btree (service_id, effective_from) WHERE is_active;


--
-- Name: ix_equipments_blockcode; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_equipments_blockcode ON public."Equipments" USING btree ("BlockCode");


--
-- Name: ix_equipments_code; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_equipments_code ON public."Equipments" USING btree ("EquipmentCode");


--
-- Name: ix_equipments_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_equipments_status ON public."Equipments" USING btree ("Status");


--
-- Name: ix_export_bookings_carrier; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_export_bookings_carrier ON public.export_bookings USING btree (carrier_id, created_at DESC);


--
-- Name: ix_export_bookings_draft_deadline; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_export_bookings_draft_deadline ON public.export_bookings USING btree (draft_deadline) WHERE ((si_status)::text = 'Draft'::text);


--
-- Name: ix_export_bookings_line; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_export_bookings_line ON public.export_bookings USING btree (line_user_id, created_at DESC);


--
-- Name: ix_export_bookings_manifest; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_export_bookings_manifest ON public.export_bookings USING btree (manifest_id) WHERE (manifest_id IS NOT NULL);


--
-- Name: ix_export_document_company; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_export_document_company ON public.export_document_files USING btree (carrier_id, created_at DESC);


--
-- Name: ix_export_drafts_company; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_export_drafts_company ON public.export_booking_drafts USING btree (carrier_id, updated_at DESC);


--
-- Name: ix_export_gate_container; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_export_gate_container ON public.export_gate_links USING btree (export_container_id);


--
-- Name: ix_export_voyages_vessel; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_export_voyages_vessel ON public.export_voyages USING btree (vessel_id);


--
-- Name: ix_gate_barrier_commands_gate; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_gate_barrier_commands_gate ON public.gate_barrier_commands USING btree (gate_id, requested_at DESC);


--
-- Name: ix_gate_entry_expiry; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_gate_entry_expiry ON public.gate_entry_orders USING btree (valid_until) WHERE (status = ANY (ARRAY['pending_ack'::text, 'active'::text]));


--
-- Name: ix_gate_entry_plate; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_gate_entry_plate ON public.gate_entry_orders USING btree (vehicle_plate, issued_at DESC);


--
-- Name: ix_gate_media_eir_transaction; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_gate_media_eir_transaction ON public.gate_media USING btree (eir_transaction_id);


--
-- Name: ix_gate_transactions_completed_booking_passages; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_gate_transactions_completed_booking_passages ON public.gate_transactions USING btree (booking_id, gate_type, checked_at DESC, id DESC) INCLUDE (driver_id) WHERE (status = 'completed'::public.gate_status);


--
-- Name: ix_gate_verification_gate_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_gate_verification_gate_time ON public.gate_verification_records USING btree (gate_code, verified_at DESC);


--
-- Name: ix_gate_verification_plate; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_gate_verification_plate ON public.gate_verification_records USING btree (detected_plate);


--
-- Name: ix_gate_verifications_booking_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_gate_verifications_booking_id ON public.gate_verification_records USING btree (booking_id);


--
-- Name: ix_gate_verifications_detected_plate; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_gate_verifications_detected_plate ON public.gate_verification_records USING btree (detected_plate);


--
-- Name: ix_gate_verifications_gate_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_gate_verifications_gate_id ON public.gate_verification_records USING btree (gate_id);


--
-- Name: ix_gate_verifications_rfid_tag; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_gate_verifications_rfid_tag ON public.gate_verification_records USING btree (rfid_tag);


--
-- Name: ix_gate_verifications_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_gate_verifications_status ON public.gate_verification_records USING btree (status);


--
-- Name: ix_gate_verifications_verified_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_gate_verifications_verified_at ON public.gate_verification_records USING btree (verified_at);


--
-- Name: ix_import_shipment_containers_no; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_import_shipment_containers_no ON public.import_shipment_containers USING btree (container_no);


--
-- Name: ix_import_shipments_company; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_import_shipments_company ON public.import_shipments USING btree (consignee_company_id, created_at DESC);


--
-- Name: ix_import_shipments_deadline; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_import_shipments_deadline ON public.import_shipments USING btree (notice_deadline) WHERE ((status)::text = 'NOTICE_SENT'::text);


--
-- Name: ix_import_shipments_line; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_import_shipments_line ON public.import_shipments USING btree (line_user_id, created_at DESC);


--
-- Name: ix_import_shipments_vessel; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_import_shipments_vessel ON public.import_shipments USING btree (vessel_id);


--
-- Name: ix_ocr_results_eir_transaction; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_ocr_results_eir_transaction ON public.ocr_results USING btree (eir_transaction_id);


--
-- Name: ix_pre_alert_containers_no; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_pre_alert_containers_no ON public.pre_alert_containers USING btree (container_no);


--
-- Name: ix_preparation_tasks_vessel; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_preparation_tasks_vessel ON public.preparation_tasks USING btree (vessel_id);


--
-- Name: ix_sde_actor; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_sde_actor ON public.shipment_document_events USING btree (actor_user_id, created_at DESC);


--
-- Name: ix_sde_file; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_sde_file ON public.shipment_document_events USING btree (direction, file_ref, created_at DESC);


--
-- Name: ix_shipment_pre_alerts_vessel; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_shipment_pre_alerts_vessel ON public.shipment_pre_alerts USING btree (vessel_id);


--
-- Name: ix_shipping_line_accounts_line; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_shipping_line_accounts_line ON public.shipping_line_accounts USING btree (shipping_line_id);


--
-- Name: ix_shipping_line_documents_seq; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_shipping_line_documents_seq ON public.shipping_line_documents USING btree (seq);


--
-- Name: ix_shipping_line_prefixes_line; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_shipping_line_prefixes_line ON public.shipping_line_prefixes USING btree (shipping_line_id);


--
-- Name: ix_shipping_manifests_owner; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_shipping_manifests_owner ON public.shipping_manifests USING btree (owner_id, created_at DESC);


--
-- Name: ix_smart_yard_conditions_map; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_smart_yard_conditions_map ON public.smart_yard_conditions USING btree (map_id, valid_until);


--
-- Name: ix_unclaimed_consignee_queue_vessel; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_unclaimed_consignee_queue_vessel ON public.unclaimed_consignee_queue USING btree (vessel_id);


--
-- Name: ix_users_shipping_line; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_users_shipping_line ON public.users USING btree (shipping_line_id) WHERE (shipping_line_id IS NOT NULL);


--
-- Name: ix_visits_declaration; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_visits_declaration ON public.container_visits USING btree (declaration_id);


--
-- Name: ix_yard_gate_out_requests_vessel; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_yard_gate_out_requests_vessel ON public.yard_gate_out_requests USING btree (vessel_id);


--
-- Name: ix_yard_op_events_driver_occurred; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_yard_op_events_driver_occurred ON public.yard_operation_events USING btree (driver_id, occurred_at);


--
-- Name: ix_yard_operation_events_driver_occurred; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_yard_operation_events_driver_occurred ON public.yard_operation_events USING btree (driver_id, occurred_at);


--
-- Name: ix_yard_receipts_containerno; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_yard_receipts_containerno ON public.yard_receipts USING btree (container_no);


--
-- Name: ix_yard_receipts_receivedat; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_yard_receipts_receivedat ON public.yard_receipts USING btree (received_at);


--
-- Name: ix_yard_slots_module_footprint; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_yard_slots_module_footprint ON public.yard_slots USING btree (block_id, row_no, tier, module_start);


--
-- Name: ix_yard_tasks_blockcode; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_yard_tasks_blockcode ON public.yard_tasks USING btree ("BlockCode");


--
-- Name: ix_yard_tasks_booking; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_yard_tasks_booking ON public.yard_tasks USING btree (booking_id) WHERE (booking_id IS NOT NULL);


--
-- Name: ix_yard_tasks_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_yard_tasks_status ON public.yard_tasks USING btree ("Status");


--
-- Name: ix_yard_tasks_taskcode; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_yard_tasks_taskcode ON public.yard_tasks USING btree ("TaskCode");


--
-- Name: ix_yard_tasks_visit; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_yard_tasks_visit ON public.yard_tasks USING btree (container_visit_id) WHERE (container_visit_id IS NOT NULL);


--
-- Name: uq_active_session_per_container; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_active_session_per_container ON public.reefer_power_sessions USING btree (container_id) WHERE (session_status = ANY (ARRAY['AWAITING_POWER'::public.power_session_status, 'ACTIVE'::public.power_session_status]));


--
-- Name: uq_active_session_per_plug; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_active_session_per_plug ON public.reefer_power_sessions USING btree (plug_id) WHERE (session_status = ANY (ARRAY['AWAITING_POWER'::public.power_session_status, 'ACTIVE'::public.power_session_status]));


--
-- Name: uq_bills_of_lading_number_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_bills_of_lading_number_active ON public.bills_of_lading USING btree (upper(btrim((bl_number)::text))) WHERE (((status)::text <> 'CANCELLED'::text) AND (bl_number IS NOT NULL));


--
-- Name: uq_delivery_orders_number; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_delivery_orders_number ON public.delivery_orders USING btree (do_number);


--
-- Name: uq_reefer_req_no; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_reefer_req_no ON public.reefer_power_requests USING btree (request_no);


--
-- Name: ux_account_request_driver; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_account_request_driver ON public.account_requests USING btree (driver_id) WHERE ((status)::text = 'pending'::text);


--
-- Name: ux_account_request_email; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_account_request_email ON public.account_requests USING btree (lower((email)::text)) WHERE ((status)::text = 'pending'::text);


--
-- Name: ux_account_request_username; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_account_request_username ON public.account_requests USING btree (lower((username)::text)) WHERE ((status)::text = 'pending'::text);


--
-- Name: ux_bills_of_lading_bl_number; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_bills_of_lading_bl_number ON public.bills_of_lading USING btree (upper((bl_number)::text), lower((direction)::text));


--
-- Name: ux_bl_containers_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_bl_containers_active ON public.bl_containers USING btree (container_no, direction) WHERE active;


--
-- Name: ux_bl_post_issuance_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_bl_post_issuance_pending ON public.bl_post_issuance_requests USING btree (import_shipment_id, request_type) WHERE ((status)::text = 'PENDING'::text);


--
-- Name: ux_bookings_booking_code; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_bookings_booking_code ON public.bookings USING btree (upper((booking_code)::text)) WHERE (booking_code IS NOT NULL);


--
-- Name: ux_container_visits_source_reference; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_container_visits_source_reference ON public.container_visits USING btree (container_id, source_type, movement_type, source_reference) WHERE (source_reference IS NOT NULL);


--
-- Name: ux_drivers_carrier_id_license_number; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_drivers_carrier_id_license_number ON public.drivers USING btree (carrier_id, license_number);


--
-- Name: ux_drivers_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_drivers_user_id ON public.drivers USING btree (user_id) WHERE (user_id IS NOT NULL);


--
-- Name: ux_eir_booking_visit_activity; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_eir_booking_visit_activity ON public.eir_transactions USING btree (booking_id, container_visit_id, activity) WHERE (booking_id IS NOT NULL);


--
-- Name: ux_eir_media_primary_subject; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_eir_media_primary_subject ON public.eir_media USING btree (eir_transaction_id, subject_type, capture_stage) WHERE is_primary;


--
-- Name: ux_eport_export_source_request; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_eport_export_source_request ON public.export_bookings USING btree (carrier_id, request_id) WHERE ((carrier_id IS NOT NULL) AND (request_id IS NOT NULL));


--
-- Name: ux_eport_service_order_event_request; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_eport_service_order_event_request ON public.eport_service_order_events USING btree (draft_id, request_id) WHERE (request_id IS NOT NULL);


--
-- Name: ux_eport_service_payment_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_eport_service_payment_active ON public.eport_service_payments USING btree (draft_id) WHERE ((status)::text = ANY ((ARRAY['PENDING'::character varying, 'SUBMITTED'::character varying])::text[]));


--
-- Name: ux_eport_service_payment_bank_reference; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_eport_service_payment_bank_reference ON public.eport_service_payments USING btree (bank_reference) WHERE (bank_reference IS NOT NULL);


--
-- Name: ux_eport_service_payment_success; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_eport_service_payment_success ON public.eport_service_payments USING btree (draft_id) WHERE ((status)::text = 'SUCCEEDED'::text);


--
-- Name: ux_export_active_container; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_export_active_container ON public.export_booking_containers USING btree (container_id) WHERE active;


--
-- Name: ux_export_bookings_booking_no; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_export_bookings_booking_no ON public.export_bookings USING btree (upper((booking_no)::text));


--
-- Name: ux_export_prepared_container; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_export_prepared_container ON public.export_source_reservations USING btree (container_id) WHERE active;


--
-- Name: ux_export_voyages_voyage_number; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_export_voyages_voyage_number ON public.export_voyages USING btree (upper((voyage_number)::text));


--
-- Name: ux_gate_entry_booking_open; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_gate_entry_booking_open ON public.gate_entry_orders USING btree (booking_id) WHERE (status = ANY (ARRAY['pending_ack'::text, 'active'::text]));


--
-- Name: ux_shipping_lines_short_name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_shipping_lines_short_name ON public.shipping_lines USING btree (lower((short_name)::text));


--
-- Name: ux_smart_yard_map_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_smart_yard_map_active ON public.smart_yard_maps USING btree (is_active) WHERE is_active;


--
-- Name: ux_trucks_rfid_tag; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_trucks_rfid_tag ON public.trucks USING btree (rfid_tag) WHERE (rfid_tag IS NOT NULL);


--
-- Name: ux_vessels_name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_vessels_name ON public.vessels USING btree (upper(btrim((name)::text)));


--
-- Name: ux_visit_pickup_code; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_visit_pickup_code ON public.container_visits USING btree (pickup_code);


--
-- Name: ux_yard_slots_block_id_bay_row_no_tier; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX ux_yard_slots_block_id_bay_row_no_tier ON public.yard_slots USING btree (block_id, bay, row_no, tier);


--
-- Name: vw_eir_search _RETURN; Type: RULE; Schema: public; Owner: -
--

CREATE OR REPLACE VIEW public.vw_eir_search AS
 SELECT e.id AS eir_id,
    e.reference_no,
    c.container_no,
    e.plate_number,
    e.activity,
        CASE e.activity
            WHEN 'in'::text THEN 'Hạ'::text
            WHEN 'out'::text THEN 'Bốc'::text
            ELSE NULL::text
        END AS activity_vi,
    e.location_code,
    e.check_in_at,
    e.check_out_at,
    e.eir_status,
    (count(m.id))::integer AS media_count
   FROM (((public.eir_transactions e
     JOIN public.container_visits cv ON ((cv.id = e.container_visit_id)))
     JOIN public.containers c ON ((c.id = cv.container_id)))
     LEFT JOIN public.eir_media m ON ((m.eir_transaction_id = e.id)))
  GROUP BY e.id, c.container_no;


--
-- Name: eport_service_bills eport_bill_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER eport_bill_immutable BEFORE DELETE OR UPDATE ON public.eport_service_bills FOR EACH ROW EXECUTE FUNCTION public.guard_eport_bill_immutable();


--
-- Name: eport_service_registrations eport_dispatcher_submission; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER eport_dispatcher_submission BEFORE INSERT ON public.eport_service_registrations FOR EACH ROW EXECUTE FUNCTION public.guard_eport_dispatcher_submission();


--
-- Name: eport_service_drafts eport_service_draft_workflow; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER eport_service_draft_workflow AFTER INSERT OR UPDATE ON public.eport_service_drafts FOR EACH ROW EXECUTE FUNCTION public.track_eport_service_draft_workflow();


--
-- Name: eport_service_order_events eport_service_order_event_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER eport_service_order_event_immutable BEFORE DELETE OR UPDATE ON public.eport_service_order_events FOR EACH ROW EXECUTE FUNCTION public.guard_eport_service_order_event_immutable();


--
-- Name: eport_service_payments eport_service_payment_identity; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER eport_service_payment_identity BEFORE INSERT OR DELETE OR UPDATE ON public.eport_service_payments FOR EACH ROW EXECUTE FUNCTION public.guard_eport_service_payment_identity();


--
-- Name: eport_service_registrations eport_service_registration_email_guard; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER eport_service_registration_email_guard BEFORE INSERT ON public.eport_service_registrations FOR EACH ROW EXECUTE FUNCTION public.enforce_eport_service_registration_email();


--
-- Name: eport_service_registrations eport_service_registration_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER eport_service_registration_immutable BEFORE DELETE OR UPDATE ON public.eport_service_registrations FOR EACH ROW EXECUTE FUNCTION public.guard_eport_service_registration_immutable();


--
-- Name: eport_service_registrations eport_service_registration_workflow; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER eport_service_registration_workflow AFTER INSERT ON public.eport_service_registrations FOR EACH ROW EXECUTE FUNCTION public.track_eport_service_registration_workflow();


--
-- Name: bills_of_lading trg_bills_of_lading_fill_company; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_bills_of_lading_fill_company BEFORE INSERT OR UPDATE OF shipper_tax_code, consignee_tax_code ON public.bills_of_lading FOR EACH ROW EXECUTE FUNCTION public.np_fill_company_ids();


--
-- Name: bills_of_lading trg_bills_of_lading_fill_vessel; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_bills_of_lading_fill_vessel BEFORE INSERT OR UPDATE OF vessel_name ON public.bills_of_lading FOR EACH ROW EXECUTE FUNCTION public.np_fill_vessel_id();


--
-- Name: bills_of_lading trg_bills_of_lading_sync_containers; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_bills_of_lading_sync_containers AFTER INSERT OR UPDATE OF containers, status, direction ON public.bills_of_lading FOR EACH ROW EXECUTE FUNCTION public.np_sync_bl_containers();


--
-- Name: booking_dispatch_state trg_booking_dispatch_changed; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_booking_dispatch_changed AFTER INSERT OR UPDATE ON public.booking_dispatch_state FOR EACH ROW EXECUTE FUNCTION public.booking_dispatch_changed();


--
-- Name: bookings trg_booking_journey_lifecycle; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_booking_journey_lifecycle AFTER UPDATE ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.yard_booking_lifecycle();


--
-- Name: container_visits trg_container_visits_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_container_visits_updated_at BEFORE UPDATE ON public.container_visits FOR EACH ROW EXECUTE FUNCTION public.set_eir_updated_at();


--
-- Name: gate_transactions trg_create_yard_task_on_gate_in; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_create_yard_task_on_gate_in AFTER INSERT OR UPDATE OF status ON public.gate_transactions FOR EACH ROW EXECUTE FUNCTION public.create_yard_task_on_gate_in();


--
-- Name: delivery_orders trg_delivery_orders_fill_company; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_delivery_orders_fill_company BEFORE INSERT OR UPDATE OF consignee_tax_code ON public.delivery_orders FOR EACH ROW EXECUTE FUNCTION public.np_fill_company_ids();


--
-- Name: delivery_orders trg_delivery_orders_fill_vessel; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_delivery_orders_fill_vessel BEFORE INSERT OR UPDATE OF vessel_name ON public.delivery_orders FOR EACH ROW EXECUTE FUNCTION public.np_fill_vessel_id();


--
-- Name: delivery_orders trg_delivery_orders_sync_containers; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_delivery_orders_sync_containers AFTER INSERT OR UPDATE OF containers ON public.delivery_orders FOR EACH ROW EXECUTE FUNCTION public.np_sync_delivery_order_containers();


--
-- Name: booking_dispatch_state trg_dispatch_gate_entry_order; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_dispatch_gate_entry_order AFTER INSERT OR UPDATE ON public.booking_dispatch_state FOR EACH ROW EXECUTE FUNCTION public.sync_dispatch_gate_entry_order();


--
-- Name: bookings trg_driver_booking_changed; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_driver_booking_changed AFTER INSERT OR UPDATE OF driver_id, status, approved_at, appointment_start, appointment_end ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.driver_booking_changed();


--
-- Name: eir_transactions trg_eir_transactions_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_eir_transactions_updated_at BEFORE UPDATE ON public.eir_transactions FOR EACH ROW EXECUTE FUNCTION public.set_eir_updated_at();


--
-- Name: export_bookings trg_export_bookings_fill_line; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_export_bookings_fill_line BEFORE INSERT OR UPDATE OF line_user_id ON public.export_bookings FOR EACH ROW EXECUTE FUNCTION public.np_fill_shipping_line_id();


--
-- Name: gate_transactions trg_export_gate_passage; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_export_gate_passage BEFORE INSERT OR UPDATE ON public.gate_transactions FOR EACH ROW EXECUTE FUNCTION public.guard_export_gate_passage();


--
-- Name: export_voyages trg_export_voyages_fill_line; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_export_voyages_fill_line BEFORE INSERT OR UPDATE OF line_user_id ON public.export_voyages FOR EACH ROW EXECUTE FUNCTION public.np_fill_shipping_line_id();


--
-- Name: export_voyages trg_export_voyages_fill_vessel; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_export_voyages_fill_vessel BEFORE INSERT OR UPDATE OF vessel_name ON public.export_voyages FOR EACH ROW EXECUTE FUNCTION public.np_fill_vessel_id();


--
-- Name: gate_transactions trg_finish_pickup_visit; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_finish_pickup_visit AFTER INSERT OR UPDATE ON public.gate_transactions FOR EACH ROW EXECUTE FUNCTION public.yard_finish_pickup();


--
-- Name: users trg_guard_account_role; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_guard_account_role BEFORE INSERT OR UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION public.guard_account_role();


--
-- Name: import_shipments trg_import_shipments_fill_line; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_import_shipments_fill_line BEFORE INSERT OR UPDATE OF line_user_id ON public.import_shipments FOR EACH ROW EXECUTE FUNCTION public.np_fill_shipping_line_id();


--
-- Name: import_shipments trg_import_shipments_fill_vessel; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_import_shipments_fill_vessel BEFORE INSERT OR UPDATE OF vessel_name ON public.import_shipments FOR EACH ROW EXECUTE FUNCTION public.np_fill_vessel_id();


--
-- Name: import_shipments trg_import_shipments_sync_containers; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_import_shipments_sync_containers AFTER INSERT OR UPDATE OF containers ON public.import_shipments FOR EACH ROW EXECUTE FUNCTION public.np_sync_import_shipment_containers();


--
-- Name: bookings trg_invalidate_booking_dispatch; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_invalidate_booking_dispatch AFTER UPDATE OF driver_id, status, appointment_start, appointment_end ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.invalidate_booking_dispatch();


--
-- Name: bookings trg_invalidate_booking_dispatch_vehicle; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_invalidate_booking_dispatch_vehicle AFTER UPDATE OF truck_id, vehicle_plate ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.invalidate_booking_dispatch_vehicle();


--
-- Name: booking_containers trg_link_booking_container; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_link_booking_container BEFORE INSERT OR UPDATE ON public.booking_containers FOR EACH ROW EXECUTE FUNCTION public.yard_link_booking_container();


--
-- Name: container_declarations trg_lock_declaration; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_lock_declaration BEFORE DELETE OR UPDATE ON public.container_declarations FOR EACH ROW EXECUTE FUNCTION public.yard_lock_declaration();


--
-- Name: preparation_tasks trg_preparation_tasks_fill_vessel; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_preparation_tasks_fill_vessel BEFORE INSERT OR UPDATE OF vessel_name ON public.preparation_tasks FOR EACH ROW EXECUTE FUNCTION public.np_fill_vessel_id();


--
-- Name: eir_transactions trg_protect_receipt; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_protect_receipt BEFORE DELETE OR UPDATE ON public.eir_transactions FOR EACH ROW EXECUTE FUNCTION public.yard_protect_receipt();


--
-- Name: eir_damage_observations trg_protect_receipt_child; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_protect_receipt_child BEFORE INSERT OR DELETE OR UPDATE ON public.eir_damage_observations FOR EACH ROW EXECUTE FUNCTION public.yard_protect_receipt_child();


--
-- Name: eir_media trg_protect_receipt_child; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_protect_receipt_child BEFORE INSERT OR DELETE OR UPDATE ON public.eir_media FOR EACH ROW EXECUTE FUNCTION public.yard_protect_receipt_child();


--
-- Name: eir_seals trg_protect_receipt_child; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_protect_receipt_child BEFORE INSERT OR DELETE OR UPDATE ON public.eir_seals FOR EACH ROW EXECUTE FUNCTION public.yard_protect_receipt_child();


--
-- Name: container_visits trg_protect_visit; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_protect_visit BEFORE DELETE OR UPDATE ON public.container_visits FOR EACH ROW EXECUTE FUNCTION public.yard_protect_visit();


--
-- Name: shipment_document_events trg_sde_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_sde_immutable BEFORE DELETE OR UPDATE ON public.shipment_document_events FOR EACH ROW EXECUTE FUNCTION public.shipment_document_events_immutable();


--
-- Name: shipment_pre_alerts trg_shipment_pre_alerts_fill_vessel; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_shipment_pre_alerts_fill_vessel BEFORE INSERT OR UPDATE OF vessel_name ON public.shipment_pre_alerts FOR EACH ROW EXECUTE FUNCTION public.np_fill_vessel_id();


--
-- Name: shipment_pre_alerts trg_shipment_pre_alerts_sync_containers; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_shipment_pre_alerts_sync_containers AFTER INSERT OR UPDATE OF containers ON public.shipment_pre_alerts FOR EACH ROW EXECUTE FUNCTION public.np_sync_pre_alert_containers();


--
-- Name: driver_route_progress trg_smart_route_validate_progress; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_smart_route_validate_progress BEFORE INSERT OR UPDATE ON public.driver_route_progress FOR EACH ROW EXECUTE FUNCTION public.smart_route_validate_progress();


--
-- Name: container_visits trg_snapshot_visit; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_snapshot_visit AFTER UPDATE ON public.container_visits FOR EACH ROW EXECUTE FUNCTION public.yard_snapshot_visit();


--
-- Name: yard_receipts trg_sync_driver_on_yard_receipt; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_sync_driver_on_yard_receipt AFTER INSERT ON public.yard_receipts FOR EACH ROW EXECUTE FUNCTION public.sync_driver_on_yard_receipt();


--
-- Name: gate_transactions trg_sync_trip_on_gate_passage; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_sync_trip_on_gate_passage AFTER INSERT OR UPDATE OF status ON public.gate_transactions FOR EACH ROW EXECUTE FUNCTION public.sync_trip_on_gate_passage();


--
-- Name: yard_slots trg_tien_sa_slot_footprint; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_tien_sa_slot_footprint BEFORE INSERT OR UPDATE OF block_id, bay, row_no, tier, module_start, module_span, container_length_ft ON public.yard_slots FOR EACH ROW EXECUTE FUNCTION public.guard_tien_sa_slot_footprint();


--
-- Name: transport_trips trg_transport_trips_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_transport_trips_updated_at BEFORE UPDATE ON public.transport_trips FOR EACH ROW EXECUTE FUNCTION public.set_transport_trip_updated_at();


--
-- Name: unclaimed_consignee_queue trg_unclaimed_consignee_queue_fill_vessel; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_unclaimed_consignee_queue_fill_vessel BEFORE INSERT OR UPDATE OF vessel_name ON public.unclaimed_consignee_queue FOR EACH ROW EXECUTE FUNCTION public.np_fill_vessel_id();


--
-- Name: booking_batch_trips trg_validate_booking_batch_trip; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_validate_booking_batch_trip BEFORE INSERT OR UPDATE ON public.booking_batch_trips FOR EACH ROW EXECUTE FUNCTION public.validate_booking_batch_trip();


--
-- Name: booking_containers trg_validate_changed_link; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_validate_changed_link AFTER INSERT OR DELETE OR UPDATE ON public.booking_containers FOR EACH ROW EXECUTE FUNCTION public.yard_validate_changed_link();


--
-- Name: bookings trg_validate_journey_schedule; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER trg_validate_journey_schedule AFTER INSERT OR UPDATE ON public.bookings DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.yard_validate_schedule();


--
-- Name: yard_gate_out_requests trg_yard_gate_out_requests_fill_vessel; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_yard_gate_out_requests_fill_vessel BEFORE INSERT OR UPDATE OF vessel_name ON public.yard_gate_out_requests FOR EACH ROW EXECUTE FUNCTION public.np_fill_vessel_id();


--
-- Name: bl_post_issuance_requests bl_post_issuance_requests_import_shipment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bl_post_issuance_requests
    ADD CONSTRAINT bl_post_issuance_requests_import_shipment_id_fkey FOREIGN KEY (import_shipment_id) REFERENCES public.import_shipments(id);


--
-- Name: booking_batch_trips booking_batch_trips_batch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_batch_trips
    ADD CONSTRAINT booking_batch_trips_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES public.booking_batches(id);


--
-- Name: booking_batch_trips booking_batch_trips_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_batch_trips
    ADD CONSTRAINT booking_batch_trips_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(id);


--
-- Name: booking_batches booking_batches_carrier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_batches
    ADD CONSTRAINT booking_batches_carrier_id_fkey FOREIGN KEY (carrier_id) REFERENCES public.carriers(id);


--
-- Name: booking_batches booking_batches_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_batches
    ADD CONSTRAINT booking_batches_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: booking_containers booking_containers_container_visit_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_containers
    ADD CONSTRAINT booking_containers_container_visit_id_fkey FOREIGN KEY (container_visit_id) REFERENCES public.container_visits(id);


--
-- Name: booking_containers booking_containers_declaration_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_containers
    ADD CONSTRAINT booking_containers_declaration_id_fkey FOREIGN KEY (declaration_id) REFERENCES public.container_declarations(id);


--
-- Name: booking_dispatch_outbox booking_dispatch_outbox_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_dispatch_outbox
    ADD CONSTRAINT booking_dispatch_outbox_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(id) ON DELETE CASCADE;


--
-- Name: booking_dispatch_outbox booking_dispatch_outbox_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_dispatch_outbox
    ADD CONSTRAINT booking_dispatch_outbox_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES public.drivers(id);


--
-- Name: booking_dispatch_state booking_dispatch_state_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_dispatch_state
    ADD CONSTRAINT booking_dispatch_state_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(id) ON DELETE CASCADE;


--
-- Name: booking_dispatch_state booking_dispatch_state_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_dispatch_state
    ADD CONSTRAINT booking_dispatch_state_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES public.drivers(id);


--
-- Name: booking_dispatch_state booking_dispatch_state_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_dispatch_state
    ADD CONSTRAINT booking_dispatch_state_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: booking_documents booking_documents_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_documents
    ADD CONSTRAINT booking_documents_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(id) ON DELETE CASCADE;


--
-- Name: booking_documents booking_documents_booking_operation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_documents
    ADD CONSTRAINT booking_documents_booking_operation_id_fkey FOREIGN KEY (booking_operation_id) REFERENCES public.booking_operations(id) ON DELETE CASCADE;


--
-- Name: booking_operations booking_operations_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_operations
    ADD CONSTRAINT booking_operations_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(id) ON DELETE CASCADE;


--
-- Name: booking_operations booking_operations_container_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_operations
    ADD CONSTRAINT booking_operations_container_id_fkey FOREIGN KEY (container_id) REFERENCES public.containers(id) ON DELETE SET NULL;


--
-- Name: booking_storage_notice_deliveries booking_storage_notice_deliveries_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_storage_notice_deliveries
    ADD CONSTRAINT booking_storage_notice_deliveries_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(id) ON DELETE CASCADE;


--
-- Name: booking_storage_notice_deliveries booking_storage_notice_deliveries_container_visit_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_storage_notice_deliveries
    ADD CONSTRAINT booking_storage_notice_deliveries_container_visit_id_fkey FOREIGN KEY (container_visit_id) REFERENCES public.container_visits(id) ON DELETE CASCADE;


--
-- Name: booking_storage_notice_deliveries booking_storage_notice_deliveries_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_storage_notice_deliveries
    ADD CONSTRAINT booking_storage_notice_deliveries_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: container_confirmation_audits container_confirmation_audits_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_confirmation_audits
    ADD CONSTRAINT container_confirmation_audits_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(id);


--
-- Name: container_confirmation_audits container_confirmation_audits_container_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_confirmation_audits
    ADD CONSTRAINT container_confirmation_audits_container_id_fkey FOREIGN KEY (container_id) REFERENCES public.containers(id);


--
-- Name: container_confirmation_audits container_confirmation_audits_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_confirmation_audits
    ADD CONSTRAINT container_confirmation_audits_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES public.drivers(id);


--
-- Name: container_declarations container_declarations_carrier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_declarations
    ADD CONSTRAINT container_declarations_carrier_id_fkey FOREIGN KEY (carrier_id) REFERENCES public.carriers(id);


--
-- Name: container_declarations container_declarations_container_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_declarations
    ADD CONSTRAINT container_declarations_container_id_fkey FOREIGN KEY (container_id) REFERENCES public.containers(id);


--
-- Name: container_declarations container_declarations_declared_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_declarations
    ADD CONSTRAINT container_declarations_declared_by_fkey FOREIGN KEY (declared_by) REFERENCES public.users(id);


--
-- Name: container_declarations container_declarations_import_batch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_declarations
    ADD CONSTRAINT container_declarations_import_batch_id_fkey FOREIGN KEY (import_batch_id) REFERENCES public.container_import_batches(id);


--
-- Name: container_identity_repairs container_identity_repairs_container_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_identity_repairs
    ADD CONSTRAINT container_identity_repairs_container_id_fkey FOREIGN KEY (container_id) REFERENCES public.containers(id) ON DELETE SET NULL;


--
-- Name: container_import_batches container_import_batches_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_import_batches
    ADD CONSTRAINT container_import_batches_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: container_import_rows container_import_rows_container_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_import_rows
    ADD CONSTRAINT container_import_rows_container_id_fkey FOREIGN KEY (container_id) REFERENCES public.containers(id);


--
-- Name: container_import_rows container_import_rows_container_visit_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_import_rows
    ADD CONSTRAINT container_import_rows_container_visit_id_fkey FOREIGN KEY (container_visit_id) REFERENCES public.container_visits(id);


--
-- Name: container_import_rows container_import_rows_import_batch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_import_rows
    ADD CONSTRAINT container_import_rows_import_batch_id_fkey FOREIGN KEY (import_batch_id) REFERENCES public.container_import_batches(id) ON DELETE CASCADE;


--
-- Name: container_visit_access container_visit_access_carrier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_visit_access
    ADD CONSTRAINT container_visit_access_carrier_id_fkey FOREIGN KEY (carrier_id) REFERENCES public.carriers(id);


--
-- Name: container_visit_access container_visit_access_container_visit_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_visit_access
    ADD CONSTRAINT container_visit_access_container_visit_id_fkey FOREIGN KEY (container_visit_id) REFERENCES public.container_visits(id);


--
-- Name: container_visit_access container_visit_access_granted_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_visit_access
    ADD CONSTRAINT container_visit_access_granted_by_fkey FOREIGN KEY (granted_by) REFERENCES public.users(id);


--
-- Name: container_visits container_visits_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_visits
    ADD CONSTRAINT container_visits_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(id);


--
-- Name: container_visits container_visits_container_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_visits
    ADD CONSTRAINT container_visits_container_id_fkey FOREIGN KEY (container_id) REFERENCES public.containers(id);


--
-- Name: container_visits container_visits_declaration_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_visits
    ADD CONSTRAINT container_visits_declaration_id_fkey FOREIGN KEY (declaration_id) REFERENCES public.container_declarations(id);


--
-- Name: container_visits container_visits_declared_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_visits
    ADD CONSTRAINT container_visits_declared_by_fkey FOREIGN KEY (declared_by) REFERENCES public.users(id);


--
-- Name: container_visits container_visits_import_batch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_visits
    ADD CONSTRAINT container_visits_import_batch_id_fkey FOREIGN KEY (import_batch_id) REFERENCES public.container_import_batches(id);


--
-- Name: container_visits container_visits_vessel_call_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_visits
    ADD CONSTRAINT container_visits_vessel_call_id_fkey FOREIGN KEY (vessel_call_id) REFERENCES public.vessel_calls(id);


--
-- Name: containers containers_shipping_line_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.containers
    ADD CONSTRAINT containers_shipping_line_id_fkey FOREIGN KEY (shipping_line_id) REFERENCES public.shipping_lines(id);


--
-- Name: driver_booking_notifications driver_booking_notifications_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.driver_booking_notifications
    ADD CONSTRAINT driver_booking_notifications_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(id) ON DELETE CASCADE;


--
-- Name: driver_booking_notifications driver_booking_notifications_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.driver_booking_notifications
    ADD CONSTRAINT driver_booking_notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: driver_route_progress driver_route_progress_container_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.driver_route_progress
    ADD CONSTRAINT driver_route_progress_container_id_fkey FOREIGN KEY (container_id) REFERENCES public.containers(id);


--
-- Name: driver_route_progress driver_route_progress_gate_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.driver_route_progress
    ADD CONSTRAINT driver_route_progress_gate_transaction_id_fkey FOREIGN KEY (gate_transaction_id) REFERENCES public.gate_transactions(id);


--
-- Name: drivers drivers_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.drivers
    ADD CONSTRAINT drivers_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: eir_damage_observations eir_damage_observations_eir_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eir_damage_observations
    ADD CONSTRAINT eir_damage_observations_eir_transaction_id_fkey FOREIGN KEY (eir_transaction_id) REFERENCES public.eir_transactions(id) ON DELETE CASCADE;


--
-- Name: eir_damage_observations eir_damage_observations_observed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eir_damage_observations
    ADD CONSTRAINT eir_damage_observations_observed_by_fkey FOREIGN KEY (observed_by) REFERENCES public.users(id);


--
-- Name: eir_media eir_media_captured_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eir_media
    ADD CONSTRAINT eir_media_captured_by_fkey FOREIGN KEY (captured_by) REFERENCES public.users(id);


--
-- Name: eir_media eir_media_container_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eir_media
    ADD CONSTRAINT eir_media_container_id_fkey FOREIGN KEY (container_id) REFERENCES public.containers(id);


--
-- Name: eir_media eir_media_container_visit_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eir_media
    ADD CONSTRAINT eir_media_container_visit_id_fkey FOREIGN KEY (container_visit_id) REFERENCES public.container_visits(id);


--
-- Name: eir_media eir_media_eir_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eir_media
    ADD CONSTRAINT eir_media_eir_transaction_id_fkey FOREIGN KEY (eir_transaction_id) REFERENCES public.eir_transactions(id) ON DELETE CASCADE;


--
-- Name: eir_media eir_media_gate_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eir_media
    ADD CONSTRAINT eir_media_gate_transaction_id_fkey FOREIGN KEY (gate_transaction_id) REFERENCES public.gate_transactions(id);


--
-- Name: eir_media eir_media_truck_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eir_media
    ADD CONSTRAINT eir_media_truck_id_fkey FOREIGN KEY (truck_id) REFERENCES public.trucks(id);


--
-- Name: eir_seals eir_seals_eir_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eir_seals
    ADD CONSTRAINT eir_seals_eir_transaction_id_fkey FOREIGN KEY (eir_transaction_id) REFERENCES public.eir_transactions(id) ON DELETE CASCADE;


--
-- Name: eir_transactions eir_transactions_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eir_transactions
    ADD CONSTRAINT eir_transactions_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(id);


--
-- Name: eir_transactions eir_transactions_container_visit_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eir_transactions
    ADD CONSTRAINT eir_transactions_container_visit_id_fkey FOREIGN KEY (container_visit_id) REFERENCES public.container_visits(id);


--
-- Name: eir_transactions eir_transactions_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eir_transactions
    ADD CONSTRAINT eir_transactions_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: eir_transactions eir_transactions_declaration_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eir_transactions
    ADD CONSTRAINT eir_transactions_declaration_id_fkey FOREIGN KEY (declaration_id) REFERENCES public.container_declarations(id);


--
-- Name: eir_transactions eir_transactions_gate_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eir_transactions
    ADD CONSTRAINT eir_transactions_gate_transaction_id_fkey FOREIGN KEY (gate_transaction_id) REFERENCES public.gate_transactions(id);


--
-- Name: eir_transactions eir_transactions_truck_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eir_transactions
    ADD CONSTRAINT eir_transactions_truck_id_fkey FOREIGN KEY (truck_id) REFERENCES public.trucks(id);


--
-- Name: eir_transactions eir_transactions_yard_slot_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eir_transactions
    ADD CONSTRAINT eir_transactions_yard_slot_id_fkey FOREIGN KEY (yard_slot_id) REFERENCES public.yard_slots(id);


--
-- Name: eport_service_bills eport_service_bills_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_bills
    ADD CONSTRAINT eport_service_bills_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id);


--
-- Name: eport_service_bills eport_service_bills_draft_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_bills
    ADD CONSTRAINT eport_service_bills_draft_id_fkey FOREIGN KEY (draft_id) REFERENCES public.eport_service_registrations(draft_id);


--
-- Name: eport_service_drafts eport_service_drafts_carrier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_drafts
    ADD CONSTRAINT eport_service_drafts_carrier_id_fkey FOREIGN KEY (carrier_id) REFERENCES public.carriers(id);


--
-- Name: eport_service_drafts eport_service_drafts_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_drafts
    ADD CONSTRAINT eport_service_drafts_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: eport_service_drafts eport_service_drafts_main_service_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_drafts
    ADD CONSTRAINT eport_service_drafts_main_service_id_fkey FOREIGN KEY (main_service_id) REFERENCES public.eport_services(id);


--
-- Name: eport_service_email_verifications eport_service_email_verifications_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_email_verifications
    ADD CONSTRAINT eport_service_email_verifications_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id);


--
-- Name: eport_service_email_verifications eport_service_email_verifications_carrier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_email_verifications
    ADD CONSTRAINT eport_service_email_verifications_carrier_id_fkey FOREIGN KEY (carrier_id) REFERENCES public.carriers(id);


--
-- Name: eport_service_mail_queue eport_service_mail_queue_draft_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_mail_queue
    ADD CONSTRAINT eport_service_mail_queue_draft_id_fkey FOREIGN KEY (draft_id) REFERENCES public.eport_service_registrations(draft_id);


--
-- Name: eport_service_order_events eport_service_order_events_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_order_events
    ADD CONSTRAINT eport_service_order_events_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id);


--
-- Name: eport_service_order_events eport_service_order_events_draft_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_order_events
    ADD CONSTRAINT eport_service_order_events_draft_id_fkey FOREIGN KEY (draft_id) REFERENCES public.eport_service_drafts(id);


--
-- Name: eport_service_order_states eport_service_order_states_draft_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_order_states
    ADD CONSTRAINT eport_service_order_states_draft_id_fkey FOREIGN KEY (draft_id) REFERENCES public.eport_service_drafts(id);


--
-- Name: eport_service_payments eport_service_payments_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_payments
    ADD CONSTRAINT eport_service_payments_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: eport_service_payments eport_service_payments_draft_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_payments
    ADD CONSTRAINT eport_service_payments_draft_id_fkey FOREIGN KEY (draft_id) REFERENCES public.eport_service_registrations(draft_id);


--
-- Name: eport_service_registrations eport_service_registrations_carrier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_registrations
    ADD CONSTRAINT eport_service_registrations_carrier_id_fkey FOREIGN KEY (carrier_id) REFERENCES public.carriers(id);


--
-- Name: eport_service_registrations eport_service_registrations_confirmed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_registrations
    ADD CONSTRAINT eport_service_registrations_confirmed_by_fkey FOREIGN KEY (confirmed_by) REFERENCES public.users(id);


--
-- Name: eport_service_registrations eport_service_registrations_draft_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_service_registrations
    ADD CONSTRAINT eport_service_registrations_draft_id_fkey FOREIGN KEY (draft_id) REFERENCES public.eport_service_drafts(id);


--
-- Name: eport_tariffs eport_tariffs_service_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.eport_tariffs
    ADD CONSTRAINT eport_tariffs_service_id_fkey FOREIGN KEY (service_id) REFERENCES public.eport_services(id);


--
-- Name: export_booking_containers export_booking_containers_container_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_booking_containers
    ADD CONSTRAINT export_booking_containers_container_id_fkey FOREIGN KEY (container_id) REFERENCES public.containers(id);


--
-- Name: export_booking_containers export_booking_containers_declaration_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_booking_containers
    ADD CONSTRAINT export_booking_containers_declaration_id_fkey FOREIGN KEY (declaration_id) REFERENCES public.container_declarations(id);


--
-- Name: export_booking_containers export_booking_containers_export_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_booking_containers
    ADD CONSTRAINT export_booking_containers_export_booking_id_fkey FOREIGN KEY (export_booking_id) REFERENCES public.export_bookings(id);


--
-- Name: export_booking_drafts export_booking_drafts_carrier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_booking_drafts
    ADD CONSTRAINT export_booking_drafts_carrier_id_fkey FOREIGN KEY (carrier_id) REFERENCES public.carriers(id);


--
-- Name: export_booking_drafts export_booking_drafts_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_booking_drafts
    ADD CONSTRAINT export_booking_drafts_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: export_booking_drafts export_booking_drafts_submitted_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_booking_drafts
    ADD CONSTRAINT export_booking_drafts_submitted_booking_id_fkey FOREIGN KEY (submitted_booking_id) REFERENCES public.export_bookings(id);


--
-- Name: export_booking_drafts export_booking_drafts_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_booking_drafts
    ADD CONSTRAINT export_booking_drafts_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.users(id);


--
-- Name: export_bookings export_bookings_carrier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_bookings
    ADD CONSTRAINT export_bookings_carrier_id_fkey FOREIGN KEY (carrier_id) REFERENCES public.carriers(id);


--
-- Name: export_bookings export_bookings_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_bookings
    ADD CONSTRAINT export_bookings_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: export_bookings export_bookings_line_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_bookings
    ADD CONSTRAINT export_bookings_line_user_id_fkey FOREIGN KEY (line_user_id) REFERENCES public.users(id);


--
-- Name: export_bookings export_bookings_voyage_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_bookings
    ADD CONSTRAINT export_bookings_voyage_id_fkey FOREIGN KEY (voyage_id) REFERENCES public.export_voyages(id);


--
-- Name: export_document_files export_document_files_carrier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_document_files
    ADD CONSTRAINT export_document_files_carrier_id_fkey FOREIGN KEY (carrier_id) REFERENCES public.carriers(id);


--
-- Name: export_document_files export_document_files_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_document_files
    ADD CONSTRAINT export_document_files_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.users(id);


--
-- Name: export_gate_links export_gate_links_export_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_gate_links
    ADD CONSTRAINT export_gate_links_export_booking_id_fkey FOREIGN KEY (export_booking_id) REFERENCES public.export_bookings(id);


--
-- Name: export_gate_links export_gate_links_export_container_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_gate_links
    ADD CONSTRAINT export_gate_links_export_container_id_fkey FOREIGN KEY (export_container_id) REFERENCES public.export_booking_containers(id);


--
-- Name: export_gate_links export_gate_links_gate_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_gate_links
    ADD CONSTRAINT export_gate_links_gate_booking_id_fkey FOREIGN KEY (gate_booking_id) REFERENCES public.bookings(id);


--
-- Name: export_history export_history_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_history
    ADD CONSTRAINT export_history_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id);


--
-- Name: export_history export_history_export_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_history
    ADD CONSTRAINT export_history_export_booking_id_fkey FOREIGN KEY (export_booking_id) REFERENCES public.export_bookings(id);


--
-- Name: export_history export_history_voyage_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_history
    ADD CONSTRAINT export_history_voyage_id_fkey FOREIGN KEY (voyage_id) REFERENCES public.export_voyages(id);


--
-- Name: export_inbox export_inbox_export_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_inbox
    ADD CONSTRAINT export_inbox_export_booking_id_fkey FOREIGN KEY (export_booking_id) REFERENCES public.export_bookings(id);


--
-- Name: export_inbox export_inbox_voyage_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_inbox
    ADD CONSTRAINT export_inbox_voyage_id_fkey FOREIGN KEY (voyage_id) REFERENCES public.export_voyages(id);


--
-- Name: export_manifests export_manifests_voyage_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_manifests
    ADD CONSTRAINT export_manifests_voyage_id_fkey FOREIGN KEY (voyage_id) REFERENCES public.export_voyages(id);


--
-- Name: export_outbox export_outbox_export_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_outbox
    ADD CONSTRAINT export_outbox_export_booking_id_fkey FOREIGN KEY (export_booking_id) REFERENCES public.export_bookings(id);


--
-- Name: export_outbox export_outbox_voyage_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_outbox
    ADD CONSTRAINT export_outbox_voyage_id_fkey FOREIGN KEY (voyage_id) REFERENCES public.export_voyages(id);


--
-- Name: export_source_reservations export_source_reservations_container_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_source_reservations
    ADD CONSTRAINT export_source_reservations_container_id_fkey FOREIGN KEY (container_id) REFERENCES public.containers(id);


--
-- Name: export_source_reservations export_source_reservations_declaration_id_container_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_source_reservations
    ADD CONSTRAINT export_source_reservations_declaration_id_container_id_fkey FOREIGN KEY (declaration_id, container_id) REFERENCES public.container_declarations(id, container_id);


--
-- Name: export_source_reservations export_source_reservations_export_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_source_reservations
    ADD CONSTRAINT export_source_reservations_export_booking_id_fkey FOREIGN KEY (export_booking_id) REFERENCES public.export_bookings(id);


--
-- Name: export_voyages export_voyages_line_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_voyages
    ADD CONSTRAINT export_voyages_line_user_id_fkey FOREIGN KEY (line_user_id) REFERENCES public.users(id);


--
-- Name: audit_logs fk_audit_logs_user_id_users_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_logs
    ADD CONSTRAINT fk_audit_logs_user_id_users_id FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: berth_assignments fk_berth_assignments_assigned_by_users_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.berth_assignments
    ADD CONSTRAINT fk_berth_assignments_assigned_by_users_id FOREIGN KEY (assigned_by) REFERENCES public.users(id);


--
-- Name: berth_assignments fk_berth_assignments_berth_id_berths_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.berth_assignments
    ADD CONSTRAINT fk_berth_assignments_berth_id_berths_id FOREIGN KEY (berth_id) REFERENCES public.berths(id);


--
-- Name: berth_assignments fk_berth_assignments_vessel_call_id_vessel_calls_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.berth_assignments
    ADD CONSTRAINT fk_berth_assignments_vessel_call_id_vessel_calls_id FOREIGN KEY (vessel_call_id) REFERENCES public.vessel_calls(id);


--
-- Name: berth_performance_snapshots fk_berth_performance_snapshots_berth_id_berths_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.berth_performance_snapshots
    ADD CONSTRAINT fk_berth_performance_snapshots_berth_id_berths_id FOREIGN KEY (berth_id) REFERENCES public.berths(id);


--
-- Name: berth_performance_snapshots fk_berth_performance_snapshots_vessel_call_id_vessel_calls_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.berth_performance_snapshots
    ADD CONSTRAINT fk_berth_performance_snapshots_vessel_call_id_vessel_calls_id FOREIGN KEY (vessel_call_id) REFERENCES public.vessel_calls(id);


--
-- Name: bills_of_lading fk_bills_of_lading_consignee_company_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bills_of_lading
    ADD CONSTRAINT fk_bills_of_lading_consignee_company_id FOREIGN KEY (consignee_company_id) REFERENCES public.carriers(id);


--
-- Name: bills_of_lading fk_bills_of_lading_shipper_company_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bills_of_lading
    ADD CONSTRAINT fk_bills_of_lading_shipper_company_id FOREIGN KEY (shipper_company_id) REFERENCES public.carriers(id);


--
-- Name: bills_of_lading fk_bills_of_lading_vessel; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bills_of_lading
    ADD CONSTRAINT fk_bills_of_lading_vessel FOREIGN KEY (vessel_id) REFERENCES public.vessels(id);


--
-- Name: booking_containers fk_booking_containers_booking_id_bookings_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_containers
    ADD CONSTRAINT fk_booking_containers_booking_id_bookings_id FOREIGN KEY (booking_id) REFERENCES public.bookings(id);


--
-- Name: booking_containers fk_booking_containers_container_id_containers_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_containers
    ADD CONSTRAINT fk_booking_containers_container_id_containers_id FOREIGN KEY (container_id) REFERENCES public.containers(id);


--
-- Name: bookings fk_bookings_approved_by_users_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT fk_bookings_approved_by_users_id FOREIGN KEY (approved_by) REFERENCES public.users(id);


--
-- Name: bookings fk_bookings_carrier_id_carriers_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT fk_bookings_carrier_id_carriers_id FOREIGN KEY (carrier_id) REFERENCES public.carriers(id);


--
-- Name: bookings fk_bookings_created_by_users_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT fk_bookings_created_by_users_id FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: bookings fk_bookings_driver_id_drivers_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT fk_bookings_driver_id_drivers_id FOREIGN KEY (driver_id) REFERENCES public.drivers(id);


--
-- Name: bookings fk_bookings_truck_id_trucks_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bookings
    ADD CONSTRAINT fk_bookings_truck_id_trucks_id FOREIGN KEY (truck_id) REFERENCES public.trucks(id);


--
-- Name: carrier_users fk_carrier_users_carrier_id_carriers_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.carrier_users
    ADD CONSTRAINT fk_carrier_users_carrier_id_carriers_id FOREIGN KEY (carrier_id) REFERENCES public.carriers(id);


--
-- Name: carrier_users fk_carrier_users_user_id_users_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.carrier_users
    ADD CONSTRAINT fk_carrier_users_user_id_users_id FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: charge_items fk_charge_items_booking_id_bookings_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.charge_items
    ADD CONSTRAINT fk_charge_items_booking_id_bookings_id FOREIGN KEY (booking_id) REFERENCES public.bookings(id);


--
-- Name: charge_items fk_charge_items_carrier_id_carriers_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.charge_items
    ADD CONSTRAINT fk_charge_items_carrier_id_carriers_id FOREIGN KEY (carrier_id) REFERENCES public.carriers(id);


--
-- Name: charge_items fk_charge_items_container_id_containers_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.charge_items
    ADD CONSTRAINT fk_charge_items_container_id_containers_id FOREIGN KEY (container_id) REFERENCES public.containers(id);


--
-- Name: charge_items fk_charge_items_invoice_id_invoices_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.charge_items
    ADD CONSTRAINT fk_charge_items_invoice_id_invoices_id FOREIGN KEY (invoice_id) REFERENCES public.invoices(id);


--
-- Name: charge_items fk_charge_items_lift_operation_id_lift_operations_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.charge_items
    ADD CONSTRAINT fk_charge_items_lift_operation_id_lift_operations_id FOREIGN KEY (lift_operation_id) REFERENCES public.lift_operations(id);


--
-- Name: charge_items fk_charge_items_service_price_id_service_prices_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.charge_items
    ADD CONSTRAINT fk_charge_items_service_price_id_service_prices_id FOREIGN KEY (service_price_id) REFERENCES public.service_prices(id);


--
-- Name: charge_items fk_charge_items_surcharge_id_surcharges_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.charge_items
    ADD CONSTRAINT fk_charge_items_surcharge_id_surcharges_id FOREIGN KEY (surcharge_id) REFERENCES public.surcharges(id);


--
-- Name: container_damage_reports fk_container_damage_reports_container_id_containers_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_damage_reports
    ADD CONSTRAINT fk_container_damage_reports_container_id_containers_id FOREIGN KEY (container_id) REFERENCES public.containers(id);


--
-- Name: container_damage_reports fk_container_damage_reports_reported_by_users_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_damage_reports
    ADD CONSTRAINT fk_container_damage_reports_reported_by_users_id FOREIGN KEY (reported_by) REFERENCES public.users(id);


--
-- Name: container_movements fk_container_movements_container_id_containers_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_movements
    ADD CONSTRAINT fk_container_movements_container_id_containers_id FOREIGN KEY (container_id) REFERENCES public.containers(id);


--
-- Name: container_movements fk_container_movements_equipment_id_equipment_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_movements
    ADD CONSTRAINT fk_container_movements_equipment_id_equipment_id FOREIGN KEY (equipment_id) REFERENCES public.equipment(id);


--
-- Name: container_movements fk_container_movements_from_slot_id_yard_slots_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_movements
    ADD CONSTRAINT fk_container_movements_from_slot_id_yard_slots_id FOREIGN KEY (from_slot_id) REFERENCES public.yard_slots(id);


--
-- Name: container_movements fk_container_movements_performed_by_users_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_movements
    ADD CONSTRAINT fk_container_movements_performed_by_users_id FOREIGN KEY (performed_by) REFERENCES public.users(id);


--
-- Name: container_movements fk_container_movements_requested_by_users_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_movements
    ADD CONSTRAINT fk_container_movements_requested_by_users_id FOREIGN KEY (requested_by) REFERENCES public.users(id);


--
-- Name: container_movements fk_container_movements_to_slot_id_yard_slots_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_movements
    ADD CONSTRAINT fk_container_movements_to_slot_id_yard_slots_id FOREIGN KEY (to_slot_id) REFERENCES public.yard_slots(id);


--
-- Name: container_positions fk_container_positions_container_id_containers_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_positions
    ADD CONSTRAINT fk_container_positions_container_id_containers_id FOREIGN KEY (container_id) REFERENCES public.containers(id);


--
-- Name: container_positions fk_container_positions_placed_by_users_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_positions
    ADD CONSTRAINT fk_container_positions_placed_by_users_id FOREIGN KEY (placed_by) REFERENCES public.users(id);


--
-- Name: container_positions fk_container_positions_slot_id_yard_slots_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_positions
    ADD CONSTRAINT fk_container_positions_slot_id_yard_slots_id FOREIGN KEY (slot_id) REFERENCES public.yard_slots(id);


--
-- Name: containers fk_containers_carrier_id_carriers_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.containers
    ADD CONSTRAINT fk_containers_carrier_id_carriers_id FOREIGN KEY (carrier_id) REFERENCES public.carriers(id);


--
-- Name: containers fk_containers_container_type_id_container_types_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.containers
    ADD CONSTRAINT fk_containers_container_type_id_container_types_id FOREIGN KEY (container_type_id) REFERENCES public.container_types(id);


--
-- Name: containers fk_containers_vessel_call_id_vessel_calls_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.containers
    ADD CONSTRAINT fk_containers_vessel_call_id_vessel_calls_id FOREIGN KEY (vessel_call_id) REFERENCES public.vessel_calls(id);


--
-- Name: container_damage_reports fk_damage_reports_container_visit; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_damage_reports
    ADD CONSTRAINT fk_damage_reports_container_visit FOREIGN KEY (container_visit_id) REFERENCES public.container_visits(id) ON DELETE SET NULL;


--
-- Name: container_damage_reports fk_damage_reports_eir_transaction; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.container_damage_reports
    ADD CONSTRAINT fk_damage_reports_eir_transaction FOREIGN KEY (eir_transaction_id) REFERENCES public.eir_transactions(id) ON DELETE SET NULL;


--
-- Name: dangerous_goods fk_dangerous_goods_container_id_containers_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dangerous_goods
    ADD CONSTRAINT fk_dangerous_goods_container_id_containers_id FOREIGN KEY (container_id) REFERENCES public.containers(id);


--
-- Name: delivery_orders fk_delivery_orders_consignee_company_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_orders
    ADD CONSTRAINT fk_delivery_orders_consignee_company_id FOREIGN KEY (consignee_company_id) REFERENCES public.carriers(id);


--
-- Name: delivery_orders fk_delivery_orders_vessel; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_orders
    ADD CONSTRAINT fk_delivery_orders_vessel FOREIGN KEY (vessel_id) REFERENCES public.vessels(id);


--
-- Name: driver_route_instructions fk_driver_route_instructions_booking_id_bookings_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.driver_route_instructions
    ADD CONSTRAINT fk_driver_route_instructions_booking_id_bookings_id FOREIGN KEY (booking_id) REFERENCES public.bookings(id);


--
-- Name: driver_route_instructions fk_driver_route_instructions_driver_id_drivers_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.driver_route_instructions
    ADD CONSTRAINT fk_driver_route_instructions_driver_id_drivers_id FOREIGN KEY (driver_id) REFERENCES public.drivers(id);


--
-- Name: driver_route_instructions fk_driver_route_instructions_to_block_id_yard_blocks_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.driver_route_instructions
    ADD CONSTRAINT fk_driver_route_instructions_to_block_id_yard_blocks_id FOREIGN KEY (to_block_id) REFERENCES public.yard_blocks(id);


--
-- Name: drivers fk_drivers_carrier_id_carriers_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.drivers
    ADD CONSTRAINT fk_drivers_carrier_id_carriers_id FOREIGN KEY (carrier_id) REFERENCES public.carriers(id);


--
-- Name: equipment fk_equipment_current_block_id_yard_blocks_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipment
    ADD CONSTRAINT fk_equipment_current_block_id_yard_blocks_id FOREIGN KEY (current_block_id) REFERENCES public.yard_blocks(id);


--
-- Name: equipment_tasks fk_equipment_tasks_assigned_by_users_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipment_tasks
    ADD CONSTRAINT fk_equipment_tasks_assigned_by_users_id FOREIGN KEY (assigned_by) REFERENCES public.users(id);


--
-- Name: equipment_tasks fk_equipment_tasks_assigned_to_users_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipment_tasks
    ADD CONSTRAINT fk_equipment_tasks_assigned_to_users_id FOREIGN KEY (assigned_to) REFERENCES public.users(id);


--
-- Name: equipment_tasks fk_equipment_tasks_container_id_containers_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipment_tasks
    ADD CONSTRAINT fk_equipment_tasks_container_id_containers_id FOREIGN KEY (container_id) REFERENCES public.containers(id);


--
-- Name: equipment_tasks fk_equipment_tasks_equipment_id_equipment_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipment_tasks
    ADD CONSTRAINT fk_equipment_tasks_equipment_id_equipment_id FOREIGN KEY (equipment_id) REFERENCES public.equipment(id);


--
-- Name: equipment_tasks fk_equipment_tasks_from_slot_id_yard_slots_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipment_tasks
    ADD CONSTRAINT fk_equipment_tasks_from_slot_id_yard_slots_id FOREIGN KEY (from_slot_id) REFERENCES public.yard_slots(id);


--
-- Name: equipment_tasks fk_equipment_tasks_to_slot_id_yard_slots_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.equipment_tasks
    ADD CONSTRAINT fk_equipment_tasks_to_slot_id_yard_slots_id FOREIGN KEY (to_slot_id) REFERENCES public.yard_slots(id);


--
-- Name: export_voyages fk_export_voyages_vessel; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.export_voyages
    ADD CONSTRAINT fk_export_voyages_vessel FOREIGN KEY (vessel_id) REFERENCES public.vessels(id);


--
-- Name: gate_media fk_gate_media_eir_transaction; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_media
    ADD CONSTRAINT fk_gate_media_eir_transaction FOREIGN KEY (eir_transaction_id) REFERENCES public.eir_transactions(id) ON DELETE SET NULL;


--
-- Name: gate_media fk_gate_media_gate_transaction_id_gate_transactions_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_media
    ADD CONSTRAINT fk_gate_media_gate_transaction_id_gate_transactions_id FOREIGN KEY (gate_transaction_id) REFERENCES public.gate_transactions(id);


--
-- Name: gate_transaction_containers fk_gate_transaction_containers_container_id_containers_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_transaction_containers
    ADD CONSTRAINT fk_gate_transaction_containers_container_id_containers_id FOREIGN KEY (container_id) REFERENCES public.containers(id);


--
-- Name: gate_transaction_containers fk_gate_transaction_containers_gate_transaction_id_gate_transac; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_transaction_containers
    ADD CONSTRAINT fk_gate_transaction_containers_gate_transaction_id_gate_transac FOREIGN KEY (gate_transaction_id) REFERENCES public.gate_transactions(id);


--
-- Name: gate_transactions fk_gate_transactions_booking_id_bookings_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_transactions
    ADD CONSTRAINT fk_gate_transactions_booking_id_bookings_id FOREIGN KEY (booking_id) REFERENCES public.bookings(id);


--
-- Name: gate_transactions fk_gate_transactions_checked_by_users_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_transactions
    ADD CONSTRAINT fk_gate_transactions_checked_by_users_id FOREIGN KEY (checked_by) REFERENCES public.users(id);


--
-- Name: gate_transactions fk_gate_transactions_driver_id_drivers_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_transactions
    ADD CONSTRAINT fk_gate_transactions_driver_id_drivers_id FOREIGN KEY (driver_id) REFERENCES public.drivers(id);


--
-- Name: gate_transactions fk_gate_transactions_gate_id_gates_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_transactions
    ADD CONSTRAINT fk_gate_transactions_gate_id_gates_id FOREIGN KEY (gate_id) REFERENCES public.gates(id);


--
-- Name: gate_transactions fk_gate_transactions_truck_id_trucks_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_transactions
    ADD CONSTRAINT fk_gate_transactions_truck_id_trucks_id FOREIGN KEY (truck_id) REFERENCES public.trucks(id);


--
-- Name: gate_transactions fk_gate_transactions_verification_record_id_gate_verification_r; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_transactions
    ADD CONSTRAINT fk_gate_transactions_verification_record_id_gate_verification_r FOREIGN KEY (verification_record_id) REFERENCES public.gate_verification_records(id);


--
-- Name: gate_verification_records fk_gate_verification_records_booking_id_bookings_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_verification_records
    ADD CONSTRAINT fk_gate_verification_records_booking_id_bookings_id FOREIGN KEY (booking_id) REFERENCES public.bookings(id);


--
-- Name: gate_verification_records fk_gate_verification_records_driver_id_drivers_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_verification_records
    ADD CONSTRAINT fk_gate_verification_records_driver_id_drivers_id FOREIGN KEY (driver_id) REFERENCES public.drivers(id);


--
-- Name: gate_verification_records fk_gate_verification_records_gate_id_gates_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_verification_records
    ADD CONSTRAINT fk_gate_verification_records_gate_id_gates_id FOREIGN KEY (gate_id) REFERENCES public.gates(id);


--
-- Name: gate_verification_records fk_gate_verification_records_gate_transaction_id_gate_transacti; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_verification_records
    ADD CONSTRAINT fk_gate_verification_records_gate_transaction_id_gate_transacti FOREIGN KEY (gate_transaction_id) REFERENCES public.gate_transactions(id);


--
-- Name: gate_verification_records fk_gate_verification_records_truck_id_trucks_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_verification_records
    ADD CONSTRAINT fk_gate_verification_records_truck_id_trucks_id FOREIGN KEY (truck_id) REFERENCES public.trucks(id);


--
-- Name: import_shipments fk_import_shipments_vessel; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.import_shipments
    ADD CONSTRAINT fk_import_shipments_vessel FOREIGN KEY (vessel_id) REFERENCES public.vessels(id);


--
-- Name: incidents fk_incidents_related_container_id_containers_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incidents
    ADD CONSTRAINT fk_incidents_related_container_id_containers_id FOREIGN KEY (related_container_id) REFERENCES public.containers(id);


--
-- Name: incidents fk_incidents_related_gate_transaction_id_gate_transactions_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incidents
    ADD CONSTRAINT fk_incidents_related_gate_transaction_id_gate_transactions_id FOREIGN KEY (related_gate_transaction_id) REFERENCES public.gate_transactions(id);


--
-- Name: incidents fk_incidents_related_vessel_call_id_vessel_calls_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incidents
    ADD CONSTRAINT fk_incidents_related_vessel_call_id_vessel_calls_id FOREIGN KEY (related_vessel_call_id) REFERENCES public.vessel_calls(id);


--
-- Name: incidents fk_incidents_reported_by_users_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incidents
    ADD CONSTRAINT fk_incidents_reported_by_users_id FOREIGN KEY (reported_by) REFERENCES public.users(id);


--
-- Name: invoices fk_invoices_carrier_id_carriers_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT fk_invoices_carrier_id_carriers_id FOREIGN KEY (carrier_id) REFERENCES public.carriers(id);


--
-- Name: invoices fk_invoices_issued_by_users_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT fk_invoices_issued_by_users_id FOREIGN KEY (issued_by) REFERENCES public.users(id);


--
-- Name: lift_operations fk_lift_operations_block_id_yard_blocks_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lift_operations
    ADD CONSTRAINT fk_lift_operations_block_id_yard_blocks_id FOREIGN KEY (block_id) REFERENCES public.yard_blocks(id);


--
-- Name: lift_operations fk_lift_operations_container_id_containers_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lift_operations
    ADD CONSTRAINT fk_lift_operations_container_id_containers_id FOREIGN KEY (container_id) REFERENCES public.containers(id);


--
-- Name: lift_operations fk_lift_operations_equipment_id_equipment_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lift_operations
    ADD CONSTRAINT fk_lift_operations_equipment_id_equipment_id FOREIGN KEY (equipment_id) REFERENCES public.equipment(id);


--
-- Name: lift_operations fk_lift_operations_performed_by_users_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lift_operations
    ADD CONSTRAINT fk_lift_operations_performed_by_users_id FOREIGN KEY (performed_by) REFERENCES public.users(id);


--
-- Name: notifications fk_notifications_receiver_carrier_id_carriers_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT fk_notifications_receiver_carrier_id_carriers_id FOREIGN KEY (receiver_carrier_id) REFERENCES public.carriers(id);


--
-- Name: notifications fk_notifications_receiver_user_id_users_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT fk_notifications_receiver_user_id_users_id FOREIGN KEY (receiver_user_id) REFERENCES public.users(id);


--
-- Name: ocr_results fk_ocr_results_eir_transaction; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ocr_results
    ADD CONSTRAINT fk_ocr_results_eir_transaction FOREIGN KEY (eir_transaction_id) REFERENCES public.eir_transactions(id) ON DELETE SET NULL;


--
-- Name: ocr_results fk_ocr_results_gate_transaction_id_gate_transactions_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ocr_results
    ADD CONSTRAINT fk_ocr_results_gate_transaction_id_gate_transactions_id FOREIGN KEY (gate_transaction_id) REFERENCES public.gate_transactions(id);


--
-- Name: operation_plans fk_operation_plans_created_by_users_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.operation_plans
    ADD CONSTRAINT fk_operation_plans_created_by_users_id FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: operation_plans fk_operation_plans_vessel_call_id_vessel_calls_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.operation_plans
    ADD CONSTRAINT fk_operation_plans_vessel_call_id_vessel_calls_id FOREIGN KEY (vessel_call_id) REFERENCES public.vessel_calls(id);


--
-- Name: optimization_suggestions fk_optimization_suggestions_accepted_by_users_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.optimization_suggestions
    ADD CONSTRAINT fk_optimization_suggestions_accepted_by_users_id FOREIGN KEY (accepted_by) REFERENCES public.users(id);


--
-- Name: optimization_suggestions fk_optimization_suggestions_container_id_containers_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.optimization_suggestions
    ADD CONSTRAINT fk_optimization_suggestions_container_id_containers_id FOREIGN KEY (container_id) REFERENCES public.containers(id);


--
-- Name: optimization_suggestions fk_optimization_suggestions_suggested_slot_id_yard_slots_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.optimization_suggestions
    ADD CONSTRAINT fk_optimization_suggestions_suggested_slot_id_yard_slots_id FOREIGN KEY (suggested_slot_id) REFERENCES public.yard_slots(id);


--
-- Name: oversized_details fk_oversized_details_container_id_containers_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.oversized_details
    ADD CONSTRAINT fk_oversized_details_container_id_containers_id FOREIGN KEY (container_id) REFERENCES public.containers(id);


--
-- Name: payments fk_payments_invoice_id_invoices_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT fk_payments_invoice_id_invoices_id FOREIGN KEY (invoice_id) REFERENCES public.invoices(id);


--
-- Name: preparation_tasks fk_preparation_tasks_vessel; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.preparation_tasks
    ADD CONSTRAINT fk_preparation_tasks_vessel FOREIGN KEY (vessel_id) REFERENCES public.vessels(id);


--
-- Name: reefer_plugs fk_reefer_plugs_slot_id_yard_slots_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reefer_plugs
    ADD CONSTRAINT fk_reefer_plugs_slot_id_yard_slots_id FOREIGN KEY (slot_id) REFERENCES public.yard_slots(id);


--
-- Name: reefer_power_sessions fk_reefer_power_sessions_assigned_by_users_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reefer_power_sessions
    ADD CONSTRAINT fk_reefer_power_sessions_assigned_by_users_id FOREIGN KEY (assigned_by) REFERENCES public.users(id);


--
-- Name: reefer_power_sessions fk_reefer_power_sessions_container_id_containers_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reefer_power_sessions
    ADD CONSTRAINT fk_reefer_power_sessions_container_id_containers_id FOREIGN KEY (container_id) REFERENCES public.containers(id);


--
-- Name: reefer_power_sessions fk_reefer_power_sessions_plug_id_reefer_plugs_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reefer_power_sessions
    ADD CONSTRAINT fk_reefer_power_sessions_plug_id_reefer_plugs_id FOREIGN KEY (plug_id) REFERENCES public.reefer_plugs(id);


--
-- Name: role_permissions fk_role_permissions_permission_id_permissions_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT fk_role_permissions_permission_id_permissions_id FOREIGN KEY (permission_id) REFERENCES public.permissions(id);


--
-- Name: role_permissions fk_role_permissions_role_id_roles_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.role_permissions
    ADD CONSTRAINT fk_role_permissions_role_id_roles_id FOREIGN KEY (role_id) REFERENCES public.roles(id);


--
-- Name: service_prices fk_service_prices_container_type_id_container_types_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_prices
    ADD CONSTRAINT fk_service_prices_container_type_id_container_types_id FOREIGN KEY (container_type_id) REFERENCES public.container_types(id);


--
-- Name: shipment_pre_alerts fk_shipment_pre_alerts_vessel; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipment_pre_alerts
    ADD CONSTRAINT fk_shipment_pre_alerts_vessel FOREIGN KEY (vessel_id) REFERENCES public.vessels(id);


--
-- Name: staff_profiles fk_staff_profiles_user_id_users_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.staff_profiles
    ADD CONSTRAINT fk_staff_profiles_user_id_users_id FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: system_alerts fk_system_alerts_acknowledged_by_users_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.system_alerts
    ADD CONSTRAINT fk_system_alerts_acknowledged_by_users_id FOREIGN KEY (acknowledged_by) REFERENCES public.users(id);


--
-- Name: system_alerts fk_system_alerts_related_booking_id_bookings_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.system_alerts
    ADD CONSTRAINT fk_system_alerts_related_booking_id_bookings_id FOREIGN KEY (related_booking_id) REFERENCES public.bookings(id);


--
-- Name: system_alerts fk_system_alerts_related_container_id_containers_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.system_alerts
    ADD CONSTRAINT fk_system_alerts_related_container_id_containers_id FOREIGN KEY (related_container_id) REFERENCES public.containers(id);


--
-- Name: system_alerts fk_system_alerts_related_gate_transaction_id_gate_transactions_; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.system_alerts
    ADD CONSTRAINT fk_system_alerts_related_gate_transaction_id_gate_transactions_ FOREIGN KEY (related_gate_transaction_id) REFERENCES public.gate_transactions(id);


--
-- Name: trucks fk_trucks_carrier_id_carriers_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trucks
    ADD CONSTRAINT fk_trucks_carrier_id_carriers_id FOREIGN KEY (carrier_id) REFERENCES public.carriers(id);


--
-- Name: trucks fk_trucks_driver_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.trucks
    ADD CONSTRAINT fk_trucks_driver_id FOREIGN KEY (driver_id) REFERENCES public.drivers(id) ON DELETE SET NULL;


--
-- Name: unclaimed_consignee_queue fk_unclaimed_consignee_queue_vessel; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.unclaimed_consignee_queue
    ADD CONSTRAINT fk_unclaimed_consignee_queue_vessel FOREIGN KEY (vessel_id) REFERENCES public.vessels(id);


--
-- Name: vessel_calls fk_vessel_calls_created_by_users_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vessel_calls
    ADD CONSTRAINT fk_vessel_calls_created_by_users_id FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: vessel_calls fk_vessel_calls_vessel_id_vessels_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vessel_calls
    ADD CONSTRAINT fk_vessel_calls_vessel_id_vessels_id FOREIGN KEY (vessel_id) REFERENCES public.vessels(id);


--
-- Name: yard_gate_out_requests fk_yard_gate_out_requests_vessel; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.yard_gate_out_requests
    ADD CONSTRAINT fk_yard_gate_out_requests_vessel FOREIGN KEY (vessel_id) REFERENCES public.vessels(id);


--
-- Name: yard_slot_reservations fk_yard_slot_reservations_container_id_containers_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.yard_slot_reservations
    ADD CONSTRAINT fk_yard_slot_reservations_container_id_containers_id FOREIGN KEY (container_id) REFERENCES public.containers(id);


--
-- Name: yard_slot_reservations fk_yard_slot_reservations_reserved_by_users_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.yard_slot_reservations
    ADD CONSTRAINT fk_yard_slot_reservations_reserved_by_users_id FOREIGN KEY (reserved_by) REFERENCES public.users(id);


--
-- Name: yard_slot_reservations fk_yard_slot_reservations_slot_id_yard_slots_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.yard_slot_reservations
    ADD CONSTRAINT fk_yard_slot_reservations_slot_id_yard_slots_id FOREIGN KEY (slot_id) REFERENCES public.yard_slots(id);


--
-- Name: yard_slots fk_yard_slots_block_id_yard_blocks_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.yard_slots
    ADD CONSTRAINT fk_yard_slots_block_id_yard_blocks_id FOREIGN KEY (block_id) REFERENCES public.yard_blocks(id);


--
-- Name: gate_barrier_commands gate_barrier_commands_entry_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_barrier_commands
    ADD CONSTRAINT gate_barrier_commands_entry_order_id_fkey FOREIGN KEY (entry_order_id) REFERENCES public.gate_entry_orders(id);


--
-- Name: gate_barrier_commands gate_barrier_commands_gate_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_barrier_commands
    ADD CONSTRAINT gate_barrier_commands_gate_id_fkey FOREIGN KEY (gate_id) REFERENCES public.gates(id);


--
-- Name: gate_barrier_commands gate_barrier_commands_requested_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_barrier_commands
    ADD CONSTRAINT gate_barrier_commands_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES public.users(id);


--
-- Name: gate_entry_orders gate_entry_orders_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_entry_orders
    ADD CONSTRAINT gate_entry_orders_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(id) ON DELETE CASCADE;


--
-- Name: gate_entry_orders gate_entry_orders_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_entry_orders
    ADD CONSTRAINT gate_entry_orders_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES public.drivers(id);


--
-- Name: gate_entry_orders gate_entry_orders_gate_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_entry_orders
    ADD CONSTRAINT gate_entry_orders_gate_transaction_id_fkey FOREIGN KEY (gate_transaction_id) REFERENCES public.gate_transactions(id);


--
-- Name: gate_entry_orders gate_entry_orders_issued_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_entry_orders
    ADD CONSTRAINT gate_entry_orders_issued_by_fkey FOREIGN KEY (issued_by) REFERENCES public.users(id);


--
-- Name: gate_entry_orders gate_entry_orders_truck_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_entry_orders
    ADD CONSTRAINT gate_entry_orders_truck_id_fkey FOREIGN KEY (truck_id) REFERENCES public.trucks(id);


--
-- Name: gate_transactions gate_transactions_booking_operation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gate_transactions
    ADD CONSTRAINT gate_transactions_booking_operation_id_fkey FOREIGN KEY (booking_operation_id) REFERENCES public.booking_operations(id) ON DELETE SET NULL;


--
-- Name: import_shipments import_shipments_pre_alert_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.import_shipments
    ADD CONSTRAINT import_shipments_pre_alert_id_fkey FOREIGN KEY (pre_alert_id) REFERENCES public.shipment_pre_alerts(id);


--
-- Name: reefer_alerts reefer_alerts_acknowledged_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reefer_alerts
    ADD CONSTRAINT reefer_alerts_acknowledged_by_fkey FOREIGN KEY (acknowledged_by) REFERENCES public.users(id);


--
-- Name: reefer_alerts reefer_alerts_container_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reefer_alerts
    ADD CONSTRAINT reefer_alerts_container_id_fkey FOREIGN KEY (container_id) REFERENCES public.containers(id) ON DELETE SET NULL;


--
-- Name: reefer_alerts reefer_alerts_plug_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reefer_alerts
    ADD CONSTRAINT reefer_alerts_plug_id_fkey FOREIGN KEY (plug_id) REFERENCES public.reefer_plugs(id) ON DELETE SET NULL;


--
-- Name: reefer_alerts reefer_alerts_resolved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reefer_alerts
    ADD CONSTRAINT reefer_alerts_resolved_by_fkey FOREIGN KEY (resolved_by) REFERENCES public.users(id);


--
-- Name: reefer_alerts reefer_alerts_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reefer_alerts
    ADD CONSTRAINT reefer_alerts_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.reefer_power_sessions(id) ON DELETE CASCADE;


--
-- Name: reefer_power_requests reefer_power_requests_container_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reefer_power_requests
    ADD CONSTRAINT reefer_power_requests_container_id_fkey FOREIGN KEY (container_id) REFERENCES public.containers(id) ON DELETE RESTRICT;


--
-- Name: reefer_power_requests reefer_power_requests_requested_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reefer_power_requests
    ADD CONSTRAINT reefer_power_requests_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES public.users(id);


--
-- Name: reefer_power_sessions reefer_power_sessions_parent_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reefer_power_sessions
    ADD CONSTRAINT reefer_power_sessions_parent_session_id_fkey FOREIGN KEY (parent_session_id) REFERENCES public.reefer_power_sessions(id);


--
-- Name: reefer_power_sessions reefer_power_sessions_power_confirmed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reefer_power_sessions
    ADD CONSTRAINT reefer_power_sessions_power_confirmed_by_fkey FOREIGN KEY (power_confirmed_by) REFERENCES public.users(id);


--
-- Name: reefer_power_sessions reefer_power_sessions_request_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reefer_power_sessions
    ADD CONSTRAINT reefer_power_sessions_request_id_fkey FOREIGN KEY (request_id) REFERENCES public.reefer_power_requests(id) ON DELETE SET NULL;


--
-- Name: reefer_temperature_records reefer_temperature_records_recorded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reefer_temperature_records
    ADD CONSTRAINT reefer_temperature_records_recorded_by_fkey FOREIGN KEY (recorded_by) REFERENCES public.users(id);


--
-- Name: reefer_temperature_records reefer_temperature_records_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reefer_temperature_records
    ADD CONSTRAINT reefer_temperature_records_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.reefer_power_sessions(id) ON DELETE CASCADE;


--
-- Name: shipping_line_accounts shipping_line_accounts_shipping_line_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipping_line_accounts
    ADD CONSTRAINT shipping_line_accounts_shipping_line_id_fkey FOREIGN KEY (shipping_line_id) REFERENCES public.shipping_lines(id) ON DELETE CASCADE;


--
-- Name: shipping_line_accounts shipping_line_accounts_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipping_line_accounts
    ADD CONSTRAINT shipping_line_accounts_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: shipping_line_prefixes shipping_line_prefixes_shipping_line_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipping_line_prefixes
    ADD CONSTRAINT shipping_line_prefixes_shipping_line_id_fkey FOREIGN KEY (shipping_line_id) REFERENCES public.shipping_lines(id) ON DELETE CASCADE;


--
-- Name: shipping_manifest_bills shipping_manifest_bills_manifest_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipping_manifest_bills
    ADD CONSTRAINT shipping_manifest_bills_manifest_id_fkey FOREIGN KEY (manifest_id) REFERENCES public.shipping_manifests(id) ON DELETE CASCADE;


--
-- Name: shipping_manifest_bills shipping_manifest_bills_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipping_manifest_bills
    ADD CONSTRAINT shipping_manifest_bills_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public.users(id);


--
-- Name: shipping_manifests shipping_manifests_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.shipping_manifests
    ADD CONSTRAINT shipping_manifests_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public.users(id);


--
-- Name: smart_yard_conditions smart_yard_conditions_map_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.smart_yard_conditions
    ADD CONSTRAINT smart_yard_conditions_map_id_fkey FOREIGN KEY (map_id) REFERENCES public.smart_yard_maps(id) ON DELETE CASCADE;


--
-- Name: smart_yard_conditions smart_yard_conditions_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.smart_yard_conditions
    ADD CONSTRAINT smart_yard_conditions_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: smart_yard_maps smart_yard_maps_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.smart_yard_maps
    ADD CONSTRAINT smart_yard_maps_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: transport_trip_history transport_trip_history_changed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transport_trip_history
    ADD CONSTRAINT transport_trip_history_changed_by_fkey FOREIGN KEY (changed_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: transport_trip_history transport_trip_history_trip_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transport_trip_history
    ADD CONSTRAINT transport_trip_history_trip_id_fkey FOREIGN KEY (trip_id) REFERENCES public.transport_trips(id) ON DELETE CASCADE;


--
-- Name: transport_trips transport_trips_assigned_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transport_trips
    ADD CONSTRAINT transport_trips_assigned_by_fkey FOREIGN KEY (assigned_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: transport_trips transport_trips_driver_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transport_trips
    ADD CONSTRAINT transport_trips_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: transport_trips transport_trips_truck_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.transport_trips
    ADD CONSTRAINT transport_trips_truck_id_fkey FOREIGN KEY (truck_id) REFERENCES public.trucks(id) ON DELETE SET NULL;


--
-- Name: users users_shipping_line_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_shipping_line_id_fkey FOREIGN KEY (shipping_line_id) REFERENCES public.shipping_lines(id);


--
-- Name: yard_tasks yard_tasks_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.yard_tasks
    ADD CONSTRAINT yard_tasks_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.bookings(id);


--
-- Name: yard_tasks yard_tasks_container_visit_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.yard_tasks
    ADD CONSTRAINT yard_tasks_container_visit_id_fkey FOREIGN KEY (container_visit_id) REFERENCES public.container_visits(id);


--
-- PostgreSQL database dump complete
--

\unrestrict pnSZqGgM82Jj70I26FrZkIEtSJ4fzYZKjJ49SdAY4cZY1mOIsTucB5EFj14K00Z


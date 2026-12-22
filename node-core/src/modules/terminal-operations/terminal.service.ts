import { randomUUID } from 'crypto';
import { isDeepStrictEqual } from 'util';
import { PoolClient } from 'pg';
import { getClient } from '../../infrastructure/database/db';
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors/app-error';
import { berthAvailability, buildCalls, departureSummary, Document, instant, overview, Snapshot } from './terminal.model';

const withActionEvent = (result: any, input: TerminalAction, row?: Document) => row?.occurredAt ? {
  ...result, event: { action: input.action, count: input.containerIds.length, reason: input.reason,
    actor: row.actor, occurredAt: instant(row.occurredAt) },
} : result;

export type TerminalAction = { requestId: string; callKey: string; expectedVersion: number; action: 'arrive'|'load'|'exclude'|'depart'|'receive'; containerIds: string[]; reason: string; departureAcknowledgement?: ReturnType<typeof departureSummary> };
export class TerminalOperationsService {
  private overviewReads = new Map<string, { expires: number; promise: Promise<any> }>();
  constructor(private connect = getClient) {}
  private async snapshot(client: PoolClient, summary = false, callKey?: string): Promise<Snapshot> {
    // Only a strictly validated UUID may enter this batched statement. Keep all
    // voyage/manifest identities for unambiguous matching, but read physical
    // evidence only for the selected export voyage instead of the whole port.
    const voyageId = /^export:([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i.exec(callKey || '')?.[1];
    const scope = callKey === undefined ? '' : voyageId ? ` AND b.voyage_id='${voyageId}'::uuid` : ' AND false';
    const statements = ['SELECT * FROM export_voyages ORDER BY etd,id',
      "SELECT doc_key,data FROM shipping_line_documents WHERE kind='VOYAGE' ORDER BY seq",
      `SELECT id,payload - 'generatedBookings' - 'eportOrders' - 'history' - 'blGroups' AS payload FROM shipping_manifests WHERE payload->>'status' IN ('SENT_TO_PORT','PORT_APPROVED','DISCHARGING','RECONCILED') OR NULLIF(payload->>'sentToPortAt','') IS NOT NULL ORDER BY created_at,id`,
      'SELECT * FROM terminal_vessel_calls',
      summary ? `SELECT e.id,e.export_booking_id,e.container_no,e.status,e.active,b.voyage_id
        FROM export_booking_containers e JOIN export_bookings b ON b.id=e.export_booking_id
        WHERE b.status NOT IN ('Cancelled','Rejected') OR e.departure_outcome IS NOT NULL ORDER BY e.container_no,e.id` : `SELECT e.*, b.voyage_id,b.booking_no,b.status AS booking_status,b.port_status,
      export_departure_at_port(e.id) AS received_at_port,
      c.status::text AS physical_status, evidence.visit_id,evidence.visit_status,evidence.position_id,evidence.slot_id,evidence.yard_slot,
      reefer.session_status AS reefer_power_status, reefer.plug_code AS reefer_plug_code,
      damage.code AS damage_hold_code, damage.severity AS damage_hold_severity,
      storage_fee.code AS rollover_fee_code, storage_fee.amount AS rollover_fee_amount
      FROM export_booking_containers e JOIN export_bookings b ON b.id=e.export_booking_id
      JOIN containers c ON c.id=e.container_id
      -- Cont lạnh: phiên cấp điện còn mở (đang cắm điện ACTIVE hoặc mới giữ ổ AWAITING_POWER)
      LEFT JOIN LATERAL (
        SELECT rs.session_status::text AS session_status, rp.plug_code FROM reefer_power_sessions rs
        LEFT JOIN reefer_plugs rp ON rp.id=rs.plug_id
        WHERE rs.container_id=e.container_id AND rs.session_status IN ('ACTIVE','AWAITING_POWER')
        ORDER BY (rs.session_status='ACTIVE') DESC LIMIT 1
      ) reefer ON true
      -- Báo cáo hư hỏng từ mức vừa trở lên chưa xử lý xong sau khi cont vào cảng: giữ cont, không xếp tàu
      LEFT JOIN LATERAL (
        SELECT r.code, r.severity FROM yard_incident_reports r
        WHERE upper(r.container_no)=upper(e.container_no) AND r.status<>'RESOLVED' AND r.severity IN ('MEDIUM','HIGH','CRITICAL')
          AND (r.details->>'kind'='CONTAINER_DAMAGE' OR r.incident_type ILIKE 'Hư hỏng container%')
          AND (e.gate_in_at IS NULL OR r.reported_at>=e.gate_in_at)
        ORDER BY r.reported_at DESC LIMIT 1
      ) damage ON true
      -- Phí lưu bãi do rớt tàu (chủ hàng có lỗi) chưa thanh toán: chưa xếp lên chuyến mới
      LEFT JOIN LATERAL (
        SELECT ch.code, ch.amount FROM yard_shifting_charges ch
        WHERE upper(ch.container_no)=upper(e.container_no) AND ch.source_key LIKE 'ROLLOVER:%' AND ch.status='UNPAID'
        ORDER BY ch.created_at DESC LIMIT 1
      ) storage_fee ON true
      LEFT JOIN LATERAL (
        SELECT visit.id AS visit_id,visit.visit_status,p.id AS position_id,p.slot_id,
          CASE WHEN p.id IS NOT NULL THEN concat(block.code,'-',lpad(s.bay::text,2,'0'),'-',lpad(s.row_no::text,2,'0'),'-',s.tier) END AS yard_slot
        FROM export_gate_links l JOIN booking_containers bc ON bc.booking_id=l.gate_booking_id AND bc.container_id=e.container_id
        JOIN container_visits visit ON visit.id=bc.container_visit_id AND visit.container_id=e.container_id
        LEFT JOIN container_positions p ON p.container_id=e.container_id AND p.is_current AND p.placed_at>=e.gate_in_at AND p.placed_at<=now()
        LEFT JOIN yard_slots s ON s.id=p.slot_id LEFT JOIN yard_blocks block ON block.id=s.block_id
        WHERE l.export_container_id=e.id ORDER BY p.placed_at DESC NULLS LAST,visit.started_at DESC LIMIT 1
      ) evidence ON true
      WHERE (b.status NOT IN ('Cancelled','Rejected') OR e.departure_outcome IS NOT NULL)${scope} ORDER BY e.container_no,e.id`];
    const results = await client.query(statements.join(';\n')) as unknown as { rows: Document[] }[];
    return { voyages: results[0].rows, documents: results[1].rows, manifests: results[2].rows, states: results[3].rows, containers: results[4].rows };
  }
  async getOverview(date: string) {
    const cached = this.overviewReads.get(date);
    if (cached && cached.expires > Date.now()) return cached.promise;
    const entry = { expires: Infinity, promise: null as any as Promise<any> };
    entry.promise = (async () => {
      const client = await this.connect();
      try {
        const result = overview(buildCalls(await this.snapshot(client, true)), date);
        const compact = (call: Document) => ({ key: call.key, vesselName: call.vesselName, voyageNumber: call.voyageNumber,
          eta: call.eta, etd: call.etd, arrivedAt: call.arrivedAt, departedAt: call.departedAt,
          arrived: call.arrived, departed: call.departed, loadingAllowed: call.loadingAllowed, status: call.status, version: call.version,
          exportVoyageId: call.exportVoyageId, importManifestIds: call.importManifestIds,
          counts: { ...call.counts, ready: undefined },
          importsComplete: call.imports.every((c: Document) => ['IN_YARD','GATED_OUT','DELIVERED'].includes(c.dischargeStatus)), summary: true });
        result.arrivals = result.arrivals.map(compact);
        result.departures = result.departures.map(compact);
        result.unscheduled = result.unscheduled.map(compact);
        entry.expires = Date.now() + 3000;
        return result;
      } finally { client.release(); }
    })().catch(error => { if (this.overviewReads.get(date) === entry) this.overviewReads.delete(date); throw error; });
    this.overviewReads.set(date, entry);
    if (this.overviewReads.size > 3) this.overviewReads.delete(this.overviewReads.keys().next().value!);
    return entry.promise;
  }
  private async find(client: PoolClient, key: string, summary = false) {
    const call = buildCalls(await this.snapshot(client, summary, key)).find(c => c.key === key);
    if (!call) throw new NotFoundError('Chuyến tàu'); return call;
  }
  async getCall(key: string): Promise<Document> {
    const client = await this.connect();
    try {
      const call = await this.find(client, key);
      const history = (await client.query(`SELECT e.action,e.occurred_at AS "occurredAt",u.username AS actor,e.payload->>'reason' AS reason,
        jsonb_array_length(e.payload->'containerIds') AS count FROM terminal_vessel_events e LEFT JOIN users u ON u.id=e.actor_id
        WHERE e.call_key=$1 ORDER BY e.occurred_at DESC LIMIT 30`, [key])).rows;
      return { ...call, history };
    } finally { client.release(); }
  }
  async act(input: TerminalAction, actor: string) {
    if (input.action === 'exclude') throw new ValidationError('Tính năng không xếp từng container đã được bỏ. Đối soát container khi xác nhận tàu rời cảng.');
    this.overviewReads.clear();
    const client = await this.connect();
    try {
      await client.query('BEGIN');
      // One shared lock protects capacity across different calls, including
      // simultaneous arrivals and a departure freeing the final occupied berth.
      if (input.action === 'arrive' || input.action === 'depart') {
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['terminal-berth-capacity']);
      }
      // All dispatcher actions for a call are serialized. Replays are checked before stale versions.
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['terminal-call:' + input.callKey]);
      const replay = (await client.query(`SELECT actor_id,payload,result,occurred_at AS "occurredAt",
        (SELECT username FROM users WHERE id=actor_id) AS actor FROM terminal_vessel_events WHERE request_id=$1`, [input.requestId])).rows[0];
      if (replay) {
        if (replay.actor_id !== actor || !isDeepStrictEqual(replay.payload, input)) throw new ConflictError('Mã xác nhận đã được dùng cho nội dung khác.');
        await client.query('COMMIT'); return withActionEvent(replay.result, input, replay);
      }
      // The first read only locates the records to lock; readiness is always
      // re-read with physical evidence after acquiring those locks below.
      let call = await this.find(client, input.callKey, true);
      if (call.exportVoyageId) {
        // Entry receipt already locks its transport booking before touching the
        // export source. Preserve that order when departure cancels late trucks.
        if (input.action === 'depart') await client.query(`SELECT g.id FROM bookings g WHERE g.id IN (
          SELECT a.gate_booking_id FROM export_transport_links a JOIN export_booking_containers e ON e.id=a.export_container_id
            JOIN export_bookings b ON b.id=e.export_booking_id WHERE b.voyage_id=$1
          UNION SELECT a.gate_booking_id FROM export_gate_links a JOIN export_booking_containers e ON e.id=a.export_container_id
            JOIN export_bookings b ON b.id=e.export_booking_id WHERE b.voyage_id=$1) ORDER BY g.id FOR UPDATE`,[call.exportVoyageId]);
        // Existing export operations lock booking then voyage; preserve that order.
        await client.query('SELECT id FROM export_bookings WHERE voyage_id=$1 ORDER BY id FOR UPDATE', [call.exportVoyageId]);
        await client.query('SELECT id FROM export_voyages WHERE id=$1 FOR UPDATE', [call.exportVoyageId]);
        await client.query(`SELECT e.id FROM export_booking_containers e JOIN export_bookings b ON b.id=e.export_booking_id WHERE b.voyage_id=$1 ORDER BY e.id FOR UPDATE OF e`, [call.exportVoyageId]);
        await client.query(`SELECT c.id FROM containers c JOIN export_booking_containers e ON e.container_id=c.id JOIN export_bookings b ON b.id=e.export_booking_id WHERE b.voyage_id=$1 ORDER BY c.id FOR UPDATE OF c`, [call.exportVoyageId]);
        await client.query(`SELECT p.id FROM container_positions p JOIN export_booking_containers e ON e.container_id=p.container_id JOIN export_bookings b ON b.id=e.export_booking_id WHERE b.voyage_id=$1 AND p.is_current ORDER BY p.id FOR UPDATE OF p`, [call.exportVoyageId]);
        await client.query(`SELECT visit.id FROM container_visits visit JOIN booking_containers bc ON bc.container_visit_id=visit.id JOIN export_gate_links l ON l.gate_booking_id=bc.booking_id JOIN export_booking_containers e ON e.id=l.export_container_id AND e.container_id=bc.container_id JOIN export_bookings b ON b.id=e.export_booking_id WHERE b.voyage_id=$1 ORDER BY visit.id FOR UPDATE OF visit`, [call.exportVoyageId]);
        call = await this.find(client, input.callKey);
      }
      await client.query('INSERT INTO terminal_vessel_calls(call_key) VALUES($1) ON CONFLICT DO NOTHING', [call.key]);
      const state = (await client.query('SELECT * FROM terminal_vessel_calls WHERE call_key=$1 FOR UPDATE', [call.key])).rows[0];
      if (state.version !== input.expectedVersion) throw new ConflictError('Chuyến đã được cập nhật. Tải lại trước khi xác nhận.');
      if (call.departed) throw new ConflictError('Tàu đã rời cảng; không thể sửa tác nghiệp.');
      if (input.action === 'arrive') {
        if (call.arrived) throw new ConflictError('Tàu đã được ghi nhận cập cảng.');
        const berths = berthAvailability(buildCalls(await this.snapshot(client, true)));
        if (!berths.available) throw new ConflictError('Đã đủ 5 tàu tại bến. Cần hoàn tất xử lý và xác nhận một tàu rời cảng trước khi đón tàu tiếp theo.');
        await client.query('UPDATE terminal_vessel_calls SET arrived_at=now(),arrived_by=$2 WHERE call_key=$1', [call.key, actor]);
        await this.syncVoyage(client, call, 'BERTHED', 'ata');
        if (call.exportVoyageId) await this.notifyBlockedExports(client, call.key);
      } else {
        if (!call.arrived && input.action !== 'receive') throw new ValidationError('Cần xác nhận tàu cập cảng trước.');
        if (input.action === 'load' && !call.loadingAllowed) throw new ConflictError('Cần hoàn tất dỡ toàn bộ container nhập trước khi xếp hàng xuất.');
        if (input.action === 'load' || input.action === 'receive') {
          const selected = input.containerIds.map(id => call.exports.find((c: Document) => c.id === id));
          if (!selected.length || selected.some(c => !c)) throw new ValidationError('Danh sách container không thuộc chuyến này.');
          if (new Set(input.containerIds).size !== input.containerIds.length) throw new ValidationError('Container bị chọn trùng.');
          if (input.action === 'receive') {
            try {
              for (const id of input.containerIds) await client.query('SELECT reconcile_export_intake($1,$2)', [id, actor]);
            } catch (error: any) {
              if (error.code === '23514') throw new ConflictError(error.message);
              throw error;
            }
          } else if (input.action === 'load') {
            const blocked = selected.filter(c => c.blockedReason);
            if (blocked.length) throw new ConflictError(blocked.map(c => `${c.containerNumber}: ${c.blockedReason}`).join('; '));
            await this.load(client, call, selected, actor);
          }
        } else {
          const summary = departureSummary(call);
          if (summary.unloaded && !isDeepStrictEqual(input.departureAcknowledgement,summary))
            throw new ConflictError(`Còn ${summary.unloaded}/${summary.total} container chưa xếp. Xác nhận lại đối soát hủy tiếp nhận/giữ hàng tại cảng và giữ nguyên toàn bộ phí đăng ký.`);
          if (call.exports.some((c: Document) => !c.id || !c.export_booking_id))
            throw new ConflictError('Còn container chưa xác định hồ sơ xuất chính thức; cần đối soát nguồn trước khi rời cảng.');
          if (call.imports.some((c: Document) => !['IN_YARD','GATED_OUT','DELIVERED'].includes(c.dischargeStatus))) throw new ConflictError('Còn container nhập chưa hoàn tất dỡ/hạ bãi. Kiểm tra phần dỡ tàu trước khi tàu rời cảng.');
          await client.query(`UPDATE terminal_vessel_calls SET arrived_at=COALESCE(arrived_at,$3::timestamptz),departed_at=now(),departed_by=$2 WHERE call_key=$1`, [call.key, actor, call.arrivedAt]);
          if (call.exportVoyageId) {
            await client.query(`INSERT INTO terminal_departure_manifests(voyage_id,manifest_id)
              SELECT $1,unnest($2::uuid[]) ON CONFLICT DO NOTHING`,[call.exportVoyageId,call.exportManifestIds || []]);
            await client.query('SELECT reconcile_export_departure($1,$2)',[call.exportVoyageId,actor]);
            await client.query(`UPDATE export_voyages SET status='Departed',departed_at=now(),version=version+1 WHERE id=$1`, [call.exportVoyageId]);
            await client.query(`UPDATE export_booking_containers e SET active=false FROM export_bookings b WHERE b.id=e.export_booking_id AND b.voyage_id=$1 AND e.status='Loaded'`, [call.exportVoyageId]);
            await client.query(`UPDATE export_source_reservations r SET active=false FROM export_bookings b WHERE b.id=r.export_booking_id AND b.voyage_id=$1`, [call.exportVoyageId]);
            await this.history(client, call, null, 'VoyageDeparted', actor, 'Điều độ xác nhận tàu rời cảng sau đối soát container.');
          }
          await this.syncVoyage(client, call, 'DEPARTED', 'atd');
        }
      }
      await client.query('UPDATE terminal_vessel_calls SET version=version+1 WHERE call_key=$1', [call.key]);
      const result = { call: await this.find(client, call.key), affected: input.containerIds.length };
      const event = (await client.query(`INSERT INTO terminal_vessel_events(request_id,call_key,action,actor_id,payload,result) VALUES($1,$2,$3,$4,$5,$6)
        RETURNING occurred_at AS "occurredAt",(SELECT username FROM users WHERE id=actor_id) AS actor`, [input.requestId, call.key, input.action, actor, input, result])).rows[0];
      await client.query('COMMIT'); return withActionEvent(result, input, event);
    } catch (error) { await client.query('ROLLBACK'); throw error; } finally { this.overviewReads.clear(); client.release(); }
  }
  // Tàu cập cảng: báo ngay cho công ty vận tải (chủ hàng) từng container xuất chưa đủ điều kiện xếp tàu, kèm lý do,
  // để kịp khắc phục trước khi tàu rời. Container chưa vào cảng: báo tàu rời mà chưa vào thì hủy lịch, không cho vào muộn.
  private async notifyBlockedExports(client: PoolClient, callKey: string) {
    const call = await this.find(client, callKey);
    const vessel = `${call.vesselName || ''} / ${call.voyageNumber || ''}`.trim();
    for (const c of (call.exports || []) as Document[]) {
      if (c.loadingStatus !== 'BLOCKED' || !c.export_booking_id) continue;
      const atPort = !!(c.received_at_port || c.gate_in_at);
      const reasons: string[] = (c.blockedReasons || []).filter(Boolean);
      const title = atPort
        ? `Container ${c.container_no} chưa đủ điều kiện xếp tàu ${vessel}`
        : `Container ${c.container_no} chưa vào cảng, tàu ${vessel} đã cập`;
      const message = atPort
        ? `Lý do: ${reasons.join('; ') || 'chưa đạt điều kiện xếp tàu'}. Cần khắc phục trước khi tàu rời; nếu không, container sẽ rớt tàu và phát sinh phí lưu bãi theo lỗi.`
        : `Container chưa vào cảng${reasons.length ? ` (${reasons.join('; ')})` : ''}. Nếu tàu rời mà container chưa vào, hồ sơ hạ hàng và lịch hẹn cổng của chuyến này bị hủy, xe không được vào cảng nữa.`;
      await client.query(`INSERT INTO cargo_notifications(recipient_user_id,recipient_company_id,recipient_role,event_type,direction,priority,
          title,message,data,action_type,action_label,action_url,document_type,document_id,dedup_key)
        SELECT cu.user_id,b.carrier_id,u.role,'ExportLoadingBlocked','export','urgent',$2,$3,
          jsonb_build_object('exportContainerId',$1::uuid,'containerNumber',$4::text,'callKey',$5::text,'reasons',$6::jsonb,'atPort',$7::boolean),
          'view_details','Xem đơn dịch vụ','/services','EXPORT_CONTAINER',$1::text,
          'loading-blocked:'||$1||':'||md5($6::text)||':'||cu.user_id
        FROM export_booking_containers e JOIN export_bookings b ON b.id=e.export_booking_id
        JOIN carrier_users cu ON cu.carrier_id=b.carrier_id JOIN users u ON u.id=cu.user_id AND u.is_active
        WHERE e.id=$1 AND NOT EXISTS(SELECT 1 FROM cargo_notifications x
          WHERE x.dedup_key='loading-blocked:'||$1||':'||md5($6::text)||':'||cu.user_id) ON CONFLICT DO NOTHING`,
        [c.id, title, message, c.container_no, callKey, JSON.stringify(reasons), atPort]);
    }
  }
  private async syncVoyage(client: PoolClient, call: Document, status: string, field: 'ata'|'atd') {
    await client.query(`UPDATE shipping_line_documents SET data=data || jsonb_build_object('status',$2::text,$3::text,now()),updated_at=now() WHERE kind='VOYAGE' AND doc_key=ANY($1::text[])`, [call.documentKeys, status, field]);
    await client.query(`UPDATE shipping_manifests SET payload=payload || jsonb_build_object('vesselStatus',$2::text,$3::text,now()),revision=revision+1 WHERE id=ANY($1::uuid[])`, [call.manifestIds, status, field]);
  }
  private async history(client: PoolClient, call: Document, bookingId: string|null, event: string, actor: string, description: string) {
    await client.query('INSERT INTO export_history(id,export_booking_id,voyage_id,event,actor_id,description) VALUES($1,$2,$3,$4,$5,$6)', [randomUUID(), bookingId, call.exportVoyageId, event, actor, description]);
    await client.query(`INSERT INTO export_outbox(id,export_booking_id,voyage_id,version,event,payload,delivered_at) VALUES($1,$2,$3,COALESCE((SELECT version FROM export_bookings WHERE id=$2),(SELECT version FROM export_voyages WHERE id=$3)), $4,$5,now())`, [randomUUID(), bookingId, call.exportVoyageId, event, { description, actorId: actor }]);
  }
  private async load(client: PoolClient, call: Document, selected: Document[], actor: string) {
    if (!call.exportVoyageId) throw new ValidationError('Chuyến chưa có hồ sơ xuất chính thức.');
    const departed = (await client.query('SELECT departed_at FROM export_voyages WHERE id=$1', [call.exportVoyageId])).rows[0];
    if (departed?.departed_at) throw new ConflictError('Tàu đã rời cảng.');
    await client.query(`UPDATE export_voyages SET status='Loading',version=version+1 WHERE id=$1 AND status<>'Loading'`, [call.exportVoyageId]);
    const ids = selected.map(c => c.id), positions = selected.map(c => c.position_id), visits = selected.map(c => c.visit_id);
    // Cont lạnh phải ngắt nguồn điện trước khi nâng lên tàu (lý do chặn đã chặn phiên ACTIVE; kiểm tra lại trong giao dịch).
    const reeferIds = selected.map(c => c.container_id);
    const plugged = (await client.query(`SELECT c.container_no, rp.plug_code FROM reefer_power_sessions rs
      JOIN containers c ON c.id=rs.container_id LEFT JOIN reefer_plugs rp ON rp.id=rs.plug_id
      WHERE rs.container_id=ANY($1::uuid[]) AND rs.session_status='ACTIVE'`, [reeferIds])).rows;
    if (plugged.length) throw new ConflictError(plugged.map(r => `${r.container_no}: cont lạnh đang cắm điện tại ổ ${r.plug_code || '—'}, cần ngắt nguồn điện trước khi xếp lên tàu`).join('; '));
    // Mới giữ ổ, chưa cắm điện: trả ổ cắm và hủy phiên chờ để ổ không bị kẹt sau khi cont rời bãi.
    const released = await client.query(`UPDATE reefer_power_sessions SET session_status='CANCELLED',is_active=false,ended_at=now(),
        termination_reason='Container xếp lên tàu trước khi cắm điện',updated_at=now()
      WHERE container_id=ANY($1::uuid[]) AND session_status='AWAITING_POWER' RETURNING plug_id,request_id`, [reeferIds]);
    if (released.rows.length) {
      await client.query(`UPDATE reefer_plugs SET usage_status='AVAILABLE',is_available=(technical_status='HEALTHY'),updated_at=now()
        WHERE id=ANY($1::uuid[]) AND usage_status='RESERVED'`, [released.rows.map(r => r.plug_id).filter(Boolean)]);
      await client.query(`UPDATE reefer_power_requests SET status='CANCELLED',cancelled_reason='Container xếp lên tàu trước khi cắm điện',updated_at=now()
        WHERE id=ANY($1::uuid[]) AND status='ASSIGNED'`, [released.rows.map(r => r.request_id).filter(Boolean)]);
    }
    const containers = selected.map(c => c.container_id), slots = selected.map(c => c.slot_id), numbers = selected.map(c => c.container_no);
    await client.query(`UPDATE export_booking_containers SET status='Loaded',loaded_at=now() WHERE id=ANY($1::uuid[])`, [ids]);
    const removed = await client.query('UPDATE container_positions SET is_current=false,removed_at=now() WHERE id=ANY($1::uuid[]) AND is_current', [positions]);
    if (removed.rowCount !== selected.length) throw new ConflictError('Vị trí container đã thay đổi. Tải lại trước khi xác nhận.');
      await client.query(`DELETE FROM persistent_yard_reservations r USING yard_slots s,yard_blocks b
        WHERE s.id=ANY($1::uuid[]) AND upper(r.container_no)=ANY($2::text[]) AND b.id=s.block_id AND upper(r.block_code)=upper(b.code)
        AND r.row_no=s.row_no AND r.tier=s.tier
        AND (
          r.bay=s.bay
          OR (r.bay%2=1 AND s.bay%2=0 AND ((r.bay+1)/2)>=s.module_start AND ((r.bay+1)/2)<s.module_start+COALESCE(s.module_span,1))
        )
        AND EXISTS(SELECT 1 FROM unnest($1::uuid[],$2::text[]) AS pair(slot_id,container_no) WHERE pair.slot_id=s.id AND pair.container_no=upper(r.container_no))`, [slots,numbers]);
    await client.query(`UPDATE yard_slot_reservations r SET reserved_to=now() FROM unnest($1::uuid[],$2::uuid[]) AS pair(container_id,slot_id)
      WHERE r.container_id=pair.container_id AND r.slot_id=pair.slot_id AND r.reserved_from<=now() AND (r.reserved_to IS NULL OR r.reserved_to>now())`, [containers,slots]);
    await client.query(`UPDATE yard_slots s SET status='empty'::yard_slot_status WHERE id=ANY($1::uuid[]) AND NOT EXISTS(SELECT 1 FROM container_positions p WHERE p.slot_id=s.id AND p.is_current) AND NOT EXISTS(SELECT 1 FROM yard_slot_reservations r WHERE r.slot_id=s.id AND r.reserved_from<=now() AND (r.reserved_to IS NULL OR r.reserved_to>now()))`, [slots]);
    await client.query(`UPDATE container_visits SET visit_status='completed',completed_at=now(),updated_at=now() WHERE id=ANY($1::uuid[]) AND container_id=ANY($2::uuid[]) AND visit_status='active'`, [visits,containers]);
    await client.query(`UPDATE containers SET status='loaded'::container_status,left_at=now(),updated_at=now() WHERE id=ANY($1::uuid[])`, [containers]);
    await client.query(`UPDATE yard_tasks SET "Status"='Completed',"UpdatedAt"=now() WHERE container_visit_id=ANY($1::uuid[]) AND lower("Status") NOT IN ('completed','cancelled','canceled')`, [visits]);
    await client.query(`UPDATE export_bookings b SET status=CASE WHEN NOT EXISTS(SELECT 1 FROM export_booking_containers e WHERE e.export_booking_id=b.id AND e.status NOT IN ('Loaded','Excluded','Rolled')) THEN 'Loaded' ELSE status END,version=version+1,updated_at=now() WHERE id=ANY($1::uuid[])`, [selected.map(c => c.export_booking_id)]);
    await this.containerHistory(client, call, ids, 'Loaded', actor, 'Điều độ xác nhận container đã lên tàu.');
  }
  private async containerHistory(client: PoolClient, call: Document, ids: string[], event: string, actor: string, reason: string) {
    await client.query(`INSERT INTO export_history(id,export_booking_id,voyage_id,event,actor_id,description)
      SELECT gen_random_uuid(),e.export_booking_id,$2,$3,$4,e.container_no || ': ' || $5 FROM export_booking_containers e WHERE e.id=ANY($1::uuid[])`, [ids,call.exportVoyageId,event,actor,reason]);
    await client.query(`INSERT INTO export_outbox(id,export_booking_id,voyage_id,version,event,payload,delivered_at)
      SELECT gen_random_uuid(),b.id,$2,b.version,$3,jsonb_build_object('containerIds',jsonb_agg(e.id),'actorId',$4::text,'reason',$5::text,'occurredAt',now()),now()
      FROM export_booking_containers e JOIN export_bookings b ON b.id=e.export_booking_id WHERE e.id=ANY($1::uuid[]) GROUP BY b.id,b.version`, [ids,call.exportVoyageId,event,actor,reason]);
  }
}

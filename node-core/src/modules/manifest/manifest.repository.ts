import { randomUUID } from 'crypto';
import { isDeepStrictEqual } from 'util';
import { getClient, query } from '../../infrastructure/database/db';
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors/app-error';
import { ManifestInput } from './manifest.schema';

export function buildManifest(input: ManifestInput, id: string, manifestNumber: string, createdAt = new Date().toISOString()) {
  const records = input.bills.flatMap(b => b.containers.map(c => ({
    ...c, id: randomUUID(), blNumber: b.blNumber, shipper: b.shipper, consignee: b.consignee,
    cargoType: c.isReefer ? 'REEFER' : 'GENERAL', isIsoValid: true, status: 'VALID',
  })));
  return {
    ...input, id, manifestNumber, createdAt, source: 'NODE_CORE', version: 1,
    status: input.isDraft ? 'DRAFT' : 'VALIDATED', submittedAt: new Date().toISOString(),
    sentToPortAt: null as string | null, voyageInfo: { voyageNumber: input.voyageNumber, vesselName: input.vesselName },
    totalContainers: records.length, totalWeightKg: records.reduce((sum, c) => sum + c.grossWeightKg, 0),
    exceptionsCount: 0, validContainersCount: records.length, exceptionContainersCount: 0, records,
    blGroups: input.bills.map(b => ({ ...b,
      cargoDescription: [...new Set(b.containers.map(c => c.commodity))].join('; '),
      grossWeightKg: b.containers.reduce((sum, c) => sum + c.grossWeightKg, 0),
      containers: records.filter(c => c.blNumber === b.blNumber),
    })),
  };
}

export type StoredManifest = ReturnType<typeof buildManifest> & { revision: number };
export type ManifestSummary = Pick<StoredManifest, 'id' | 'manifestNumber' | 'voyageNumber' | 'vesselName' | 'direction' | 'status' | 'source' | 'createdAt' | 'totalContainers' | 'sentToPortAt' | 'revision'> & { totalBills: number };
const registeredEquipment = `SELECT c.id AS "containerId",c.container_no AS "containerNumber",
  ct.code AS "isoType",c.iso_size_type AS "isoSizeType",c.is_reefer AS "isReefer"
  FROM containers c JOIN container_types ct ON ct.id=c.container_type_id`;
export interface RegisteredEquipment { containerId: string; containerNumber: string; isoType: string; isoSizeType: string | null; isReefer: boolean }
// Trạng thái coi như không còn giữ container trên booking/vận đơn xuất (khớp CLOSED_BOOKING trong blImport.service.js)
const EXPORT_CONTAINER_INACTIVE = "('Excluded', 'Rolled')";
const EXPORT_BOOKING_CLOSED = "('Cancelled', 'Rejected', 'BlIssued')";
export interface BusyContainerConflict { containerNumber: string; source: 'eport' | 'booking' | 'yard'; referenceCode: string; status: string; reason: string }

export class ManifestRepository {
  async lookupContainers(numbers: string[]): Promise<RegisteredEquipment[]> {
    return (await query(`${registeredEquipment} WHERE c.container_no=ANY($1::text[]) AND NOT c.identity_quarantined`, [numbers])).rows;
  }
  async findBusyContainers(
    numbers: string[],
    runner: { query: typeof query } = { query },
  ): Promise<Map<string, BusyContainerConflict>> {
    const normalized = [...new Set(numbers.map(n => String(n || '').trim().toUpperCase()).filter(Boolean))];
    const conflicts = new Map<string, BusyContainerConflict>();
    if (!normalized.length) return conflicts;

    const runSafe = async (sql: string, params: unknown[]) => {
      try {
        return (await runner.query(sql, params)).rows as Array<{ containerNumber: string; referenceCode: string; status: string }>;
      } catch (err) {
        if ((err as { code?: string }).code === '42P01') return [];
        throw err;
      }
    };

    const eportRows = await runSafe(
      `SELECT DISTINCT ON (UPPER(cs->>'containerNumber'))
              UPPER(cs->>'containerNumber') AS "containerNumber",
              COALESCE(r2.number, d2.number, 'lệnh dịch vụ') AS "referenceCode",
              o2.status::text AS "status"
       FROM eport_service_drafts d2
       JOIN eport_service_order_states o2 ON o2.draft_id = d2.id
       LEFT JOIN eport_service_registrations r2 ON r2.draft_id = d2.id
       CROSS JOIN LATERAL jsonb_array_elements(COALESCE(d2.container_snapshots, '[]'::jsonb)) cs
       WHERE UPPER(cs->>'containerNumber') = ANY($1::text[])
         AND o2.status NOT IN ('DRAFT', 'CANCELLED', 'REJECTED')
         AND NOT EXISTS (
           SELECT 1 FROM containers c
           WHERE UPPER(c.container_no) = UPPER(cs->>'containerNumber')
             AND c.left_at IS NOT NULL AND c.left_at > d2.created_at
         )
         AND NOT EXISTS (
           SELECT 1 FROM gate_transactions g
           WHERE UPPER(g.container_number) = UPPER(cs->>'containerNumber')
             AND g.gate_type = 'gate_out' AND g.status = 'completed'
             AND g.checked_at > d2.created_at
         )
         AND NOT EXISTS (
           SELECT 1 FROM export_booking_containers e
           WHERE UPPER(e.container_no) = UPPER(cs->>'containerNumber')
             AND e.loaded_at IS NOT NULL AND e.loaded_at > d2.created_at
         )
       ORDER BY UPPER(cs->>'containerNumber'), d2.created_at DESC`,
      [normalized],
    );
    for (const row of eportRows) {
      conflicts.set(row.containerNumber, {
        containerNumber: row.containerNumber,
        source: 'eport',
        referenceCode: row.referenceCode,
        status: row.status,
        reason: `${row.containerNumber}: container đang có lệnh dịch vụ ${row.referenceCode} chưa hoàn tất (chưa được hủy hoặc chưa giao xong). Không thể thêm vào vận đơn mới trước khi lệnh cũ hoàn tất hoặc bị hủy.`,
      });
    }

    const bookingRows = await runSafe(
      `SELECT DISTINCT ON (UPPER(ct.container_no))
              UPPER(ct.container_no) AS "containerNumber",
              COALESCE(bk.booking_code, bk.id::text) AS "referenceCode",
              bk.status::text AS "status"
       FROM booking_containers bc
       JOIN bookings bk ON bk.id = bc.booking_id
       JOIN containers ct ON ct.id = bc.container_id
       WHERE UPPER(ct.container_no) = ANY($1::text[])
         AND bk.status::text IN ('pending', 'approved', 'ready', 'checked_in')
       ORDER BY UPPER(ct.container_no), bk.created_at DESC`,
      [normalized],
    );
    for (const row of bookingRows) {
      if (!conflicts.has(row.containerNumber)) {
        conflicts.set(row.containerNumber, {
          containerNumber: row.containerNumber,
          source: 'booking',
          referenceCode: row.referenceCode,
          status: row.status,
          reason: `${row.containerNumber}: container đang thuộc booking ${row.referenceCode} chưa hoàn tất. Không thể thêm vào vận đơn mới trước khi booking cũ hoàn tất hoặc bị hủy.`,
        });
      }
    }

    return conflicts;
  }
  async findDirectionConflicts(
    numbers: string[],
    direction?: string,
    runner: { query: typeof query } = { query },
    ownBillNumbers: string[] = [],
  ): Promise<Map<string, BusyContainerConflict>> {
    const dir = String(direction || '').trim().toUpperCase();
    const conflicts = new Map<string, BusyContainerConflict>();
    if (dir !== 'IMPORT' && dir !== 'EXPORT') return conflicts;
    const normalized = [...new Set(numbers.map(n => String(n || '').trim().toUpperCase()).filter(Boolean))];
    if (!normalized.length) return conflicts;

    const safeSet = async (sql: string, params: unknown[]) => {
      try {
        const res = await runner.query(sql, params);
        return new Set(res.rows.map(r => String(r.containerNumber || '').toUpperCase()).filter(Boolean));
      } catch (err) {
        if ((err as { code?: string }).code === '42P01') return new Set<string>();
        throw err;
      }
    };

    const inYardPos = await safeSet(
      `SELECT DISTINCT UPPER(c.container_no) AS "containerNumber"
       FROM container_positions cp
       JOIN containers c ON c.id = cp.container_id
       WHERE cp.is_current = true AND UPPER(c.container_no) = ANY($1::text[])`,
      [normalized],
    );
    const inYardPyr = await safeSet(
      `SELECT DISTINCT UPPER(container_no) AS "containerNumber"
       FROM persistent_yard_reservations
       WHERE UPPER(container_no) = ANY($1::text[])
         AND LOWER(COALESCE(status, '')) IN ('in_yard', 'occupied')`,
      [normalized],
    );
    const inYard = new Set([...inYardPos, ...inYardPyr]);

    // Cả chiều nhập và chiều xuất: chỉ lấy container CHƯA nằm trong bãi và CHƯA giữ vị trí
    const label = dir === 'IMPORT' ? 'chiều nhập' : 'chiều xuất';
    const reservedYsr = await safeSet(
      `SELECT DISTINCT UPPER(c.container_no) AS "containerNumber"
       FROM yard_slot_reservations r
       JOIN containers c ON c.id = r.container_id
       WHERE r.reserved_to IS NULL AND UPPER(c.container_no) = ANY($1::text[])`,
      [normalized],
    );
    const reservedPyr = await safeSet(
      `SELECT DISTINCT UPPER(container_no) AS "containerNumber"
       FROM persistent_yard_reservations
       WHERE UPPER(container_no) = ANY($1::text[])
         AND LOWER(COALESCE(status, '')) = 'reserved'`,
      [normalized],
    );
    const reserved = new Set([...reservedYsr, ...reservedPyr]);

    // Chiều xuất: cùng điều kiện chặn khi phát hành vận đơn (blImport.attachContainers): container đang nằm trên
    // booking/vận đơn xuất khác còn hiệu lực. Bỏ qua các vận đơn của chính bản khai đang lưu.
    const exportBusy = new Map<string, string>();
    if (dir === 'EXPORT') {
      const own = ownBillNumbers.map(n => String(n || '').trim().toUpperCase()).filter(Boolean);
      try {
        const res = await runner.query(
          `SELECT DISTINCT ON (UPPER(e.container_no)) UPPER(e.container_no) AS "containerNumber", b.booking_no AS "referenceCode"
             FROM export_booking_containers e JOIN export_bookings b ON b.id = e.export_booking_id
            WHERE UPPER(e.container_no) = ANY($1::text[])
              AND e.status NOT IN ${EXPORT_CONTAINER_INACTIVE} AND b.status NOT IN ${EXPORT_BOOKING_CLOSED}
              AND NOT (UPPER(COALESCE(b.booking_no, '')) = ANY($2::text[]) OR UPPER(COALESCE(b.bl_number, '')) = ANY($2::text[]))
            ORDER BY UPPER(e.container_no), b.created_at DESC`,
          [normalized, own],
        );
        for (const r of res.rows) exportBusy.set(String(r.containerNumber).toUpperCase(), String(r.referenceCode || ''));
      } catch (err) {
        if ((err as { code?: string }).code !== '42P01') throw err;
      }
    }

    // Chiều nhập: container đang chờ dỡ / chờ hạ bãi ở một bản khai nhập khác còn hiệu lực (khác vận đơn) thì không khai thêm,
    // tránh một container có hai lượt nhập cùng lúc (vd. EGHU7701031 ở TUN2601N và DUY2601N).
    const importBusy = new Map<string, string>();
    if (dir === 'IMPORT') {
      const own = ownBillNumbers.map(n => String(n || '').trim().toUpperCase()).filter(Boolean);
      try {
        const res = await runner.query(
          `SELECT DISTINCT ON (UPPER(x->>'containerNumber')) UPPER(x->>'containerNumber') AS "containerNumber",
                  CONCAT_WS(' / ', sm.payload->>'manifestNumber', sm.payload->>'voyageNumber') AS "referenceCode"
             FROM shipping_manifests sm
             CROSS JOIN LATERAL jsonb_array_elements(COALESCE(sm.payload->'bills', '[]'::jsonb)) b
             CROSS JOIN LATERAL jsonb_array_elements(COALESCE(b->'containers', '[]'::jsonb)) x
            WHERE UPPER(COALESCE(sm.payload->>'direction', 'IMPORT')) = 'IMPORT'
              AND COALESCE(sm.payload->>'status', '') <> 'DRAFT' AND COALESCE(sm.payload->>'isDraft', 'false') <> 'true'
              AND UPPER(COALESCE(sm.payload->>'vesselStatus', '')) NOT IN ('DEPARTED', 'COMPLETED')
              AND UPPER(COALESCE(x->>'dischargeStatus', 'PLANNED')) NOT IN ('IN_YARD', 'GATED_OUT', 'DELIVERED')
              AND UPPER(x->>'containerNumber') = ANY($1::text[])
              AND NOT (UPPER(COALESCE(b->>'blNumber', '')) = ANY($2::text[]))
            ORDER BY UPPER(x->>'containerNumber'), sm.created_at DESC`,
          [normalized, own],
        );
        for (const r of res.rows) importBusy.set(String(r.containerNumber).toUpperCase(), String(r.referenceCode || ''));
      } catch (err) {
        if ((err as { code?: string }).code !== '42P01') throw err;
      }
    }

    for (const no of normalized) {
      if (inYard.has(no)) {
        conflicts.set(no, {
          containerNumber: no,
          source: 'yard',
          referenceCode: 'IN_YARD',
          status: 'IN_YARD',
          reason: `${no}: container đang nằm trong bãi. Vận đơn ${label} chỉ được chọn container chưa nằm trong bãi và chưa giữ vị trí.`,
        });
      } else if (reserved.has(no)) {
        conflicts.set(no, {
          containerNumber: no,
          source: 'yard',
          referenceCode: 'RESERVED',
          status: 'RESERVED',
          reason: `${no}: container đã được giữ vị trí bãi. Vận đơn ${label} chỉ được chọn container chưa nằm trong bãi và chưa giữ vị trí.`,
        });
      } else if (exportBusy.has(no)) {
        conflicts.set(no, {
          containerNumber: no,
          source: 'booking',
          referenceCode: exportBusy.get(no) || '',
          status: 'EXPORT_BOOKED',
          reason: `${no}: container đã thuộc vận đơn xuất khác còn hiệu lực (${exportBusy.get(no)}).`,
        });
      } else if (importBusy.has(no)) {
        conflicts.set(no, {
          containerNumber: no,
          source: 'booking',
          referenceCode: importBusy.get(no) || '',
          status: 'IMPORT_MANIFESTED',
          reason: `${no}: container đang chờ dỡ / hạ bãi theo bản khai nhập khác (${importBusy.get(no)}). Không khai một container trong hai bản khai nhập còn hiệu lực.`,
        });
      }
    }
    return conflicts;
  }
  async usedBillNumbers(owner: string, numbers: string[], excludeManifestId?: string): Promise<string[]> {
    if (excludeManifestId) return (await query('SELECT bl_number FROM shipping_manifest_bills WHERE owner_id=$1 AND bl_number=ANY($2::text[]) AND manifest_id<>$3', [owner, numbers, excludeManifestId])).rows.map(r => r.bl_number);
    return (await query('SELECT bl_number FROM shipping_manifest_bills WHERE owner_id=$1 AND bl_number=ANY($2::text[])', [owner, numbers])).rows.map(r => r.bl_number);
  }
  async lookupContainer(number: string): Promise<RegisteredEquipment | null> {
    return (await query(`${registeredEquipment} WHERE c.container_no=$1 AND NOT c.identity_quarantined AND NOT EXISTS (SELECT 1 FROM yard_demo_container_policy demo WHERE demo.container_id=c.id)`, [number])).rows[0] ?? null;
  }
  async searchAvailableContainers(queryText = '', limit = 20, direction?: string): Promise<RegisteredEquipment[]> {
    const clean = String(queryText || '').trim().toUpperCase().replace(/[\s-]+/g, '');
    const dir = String(direction || '').trim().toUpperCase();
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);
    const contains = clean ? `%${clean}%` : '%';
    const prefix = clean ? `${clean}%` : '%';

    const inYardExpr = `(
      EXISTS (SELECT 1 FROM container_positions cp WHERE cp.container_id = c.id AND cp.is_current = true)
      OR EXISTS (SELECT 1 FROM persistent_yard_reservations pyr WHERE UPPER(pyr.container_no) = UPPER(c.container_no) AND LOWER(COALESCE(pyr.status, '')) IN ('in_yard', 'occupied'))
    )`;
    const reservedExpr = `(
      EXISTS (SELECT 1 FROM yard_slot_reservations r WHERE r.container_id = c.id AND r.reserved_to IS NULL)
      OR EXISTS (SELECT 1 FROM persistent_yard_reservations pyr WHERE UPPER(pyr.container_no) = UPPER(c.container_no) AND LOWER(COALESCE(pyr.status, '')) = 'reserved')
    )`;
    // Chiều nhập và chiều xuất cùng quy tắc: container chưa nằm trong bãi và chưa giữ vị trí
    const exportBusyExpr = `EXISTS (
      SELECT 1 FROM export_booking_containers e JOIN export_bookings b ON b.id = e.export_booking_id
       WHERE UPPER(e.container_no) = UPPER(c.container_no)
         AND e.status NOT IN ${EXPORT_CONTAINER_INACTIVE} AND b.status NOT IN ${EXPORT_BOOKING_CLOSED}
    )`;
    const directionClause = dir === 'IMPORT' || dir === 'EXPORT'
      ? `AND NOT ${inYardExpr} AND NOT ${reservedExpr}${dir === 'EXPORT' ? ` AND NOT ${exportBusyExpr}` : ''}`
      : '';

    try {
      return (await query(
        `${registeredEquipment}
         WHERE NOT c.identity_quarantined AND NOT EXISTS (SELECT 1 FROM yard_demo_container_policy demo WHERE demo.container_id=c.id)
           AND ($1 = '' OR UPPER(c.container_no) LIKE $2)
           ${directionClause}
           AND NOT EXISTS (
             SELECT 1 FROM eport_service_drafts d2
             JOIN eport_service_order_states o2 ON o2.draft_id = d2.id
             WHERE o2.status NOT IN ('DRAFT', 'CANCELLED', 'REJECTED')
               AND EXISTS (
                 SELECT 1 FROM jsonb_array_elements(COALESCE(d2.container_snapshots, '[]'::jsonb)) cs
                 WHERE UPPER(cs->>'containerNumber') = UPPER(c.container_no)
               )
               AND NOT (c.left_at IS NOT NULL AND c.left_at > d2.created_at)
               AND NOT EXISTS (
                 SELECT 1 FROM gate_transactions g
                 WHERE UPPER(g.container_number) = UPPER(c.container_no)
                   AND g.gate_type = 'gate_out' AND g.status = 'completed'
                   AND g.checked_at > d2.created_at
               )
               AND NOT EXISTS (
                 SELECT 1 FROM export_booking_containers e
                 WHERE UPPER(e.container_no) = UPPER(c.container_no)
                   AND e.loaded_at IS NOT NULL AND e.loaded_at > d2.created_at
               )
           )
           AND NOT EXISTS (
             SELECT 1 FROM booking_containers bc
             JOIN bookings bk ON bk.id = bc.booking_id
             WHERE bc.container_id = c.id
               AND bk.status::text IN ('pending', 'approved', 'ready', 'checked_in')
           )
         ORDER BY (CASE WHEN $1 <> '' AND UPPER(c.container_no) LIKE $3 THEN 0 ELSE 1 END), c.container_no ASC
         LIMIT $4`,
        [clean, contains, prefix, safeLimit],
      )).rows;
    } catch (err) {
      if ((err as { code?: string }).code === '42P01') {
        return (await query(
          `${registeredEquipment}
           WHERE NOT c.identity_quarantined AND NOT EXISTS (SELECT 1 FROM yard_demo_container_policy demo WHERE demo.container_id=c.id)
             AND ($1 = '' OR UPPER(c.container_no) LIKE $2)
           ORDER BY (CASE WHEN $1 <> '' AND UPPER(c.container_no) LIKE $3 THEN 0 ELSE 1 END), c.container_no ASC
           LIMIT $4`,
          [clean, contains, prefix, safeLimit],
        )).rows;
      }
      throw err;
    }
  }
  async list(owner: string, direction?: string): Promise<ManifestSummary[]> {
    return (await query(`SELECT jsonb_build_object(
      'id',id,'manifestNumber',payload->>'manifestNumber','voyageNumber',payload->>'voyageNumber',
      'vesselName',payload->>'vesselName','direction',payload->>'direction','status',payload->>'status',
      'source','NODE_CORE','createdAt',created_at,'sentToPortAt',payload->'sentToPortAt','revision',revision,
      'totalContainers',payload->'totalContainers','totalBills',jsonb_array_length(COALESCE(payload->'bills','[]'::jsonb))) AS document
      FROM shipping_manifests WHERE owner_id=$1 AND ($2::text IS NULL OR payload->>'direction'=$2) ORDER BY created_at DESC`, [owner, direction || null])).rows.map(r => r.document);
  }
  async detail(owner: string, id: string): Promise<StoredManifest> {
    const result = await query(`SELECT payload || jsonb_build_object('revision',revision,'createdAt',created_at) AS document FROM shipping_manifests WHERE owner_id=$1 AND id=$2`, [owner, id]);
    if (!result.rows[0]) throw new NotFoundError('Bản khai');
    return result.rows[0].document;
  }
  async save(owner: string, input: ManifestInput, existingId?: string): Promise<StoredManifest> {
    const client = await getClient();
    try {
      await client.query('BEGIN');
      // Serialize identical retries; the unique bill index protects concurrent manifests.
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [owner + input.requestKey]);
      const numbers = input.bills.flatMap(b => b.containers.map(c => c.containerNumber));
      const equipment = (await client.query(`${registeredEquipment} WHERE c.container_no=ANY($1::text[]) AND NOT c.identity_quarantined FOR SHARE OF c,ct`, [numbers])).rows as RegisteredEquipment[];
      const byNumber = new Map(equipment.map(c => [c.containerNumber, c]));
      const missing = numbers.filter(number => !byNumber.has(number));
      if (missing.length) throw new ValidationError(`Container không tồn tại trong hệ thống: ${missing.join(', ')}. Vui lòng khai báo container trước.`);
      const busy = await this.findBusyContainers(numbers, client);
      if (busy.size) throw new ConflictError([...busy.values()].map(item => item.reason).join('\n'));
      const dirConflicts = await this.findDirectionConflicts(numbers, input.direction, client, input.bills.map(b => b.blNumber));
      if (dirConflicts.size) throw new ConflictError([...dirConflicts.values()].map(item => item.reason).join('\n'));
      input = { ...input, bills: input.bills.map(b => ({ ...b, containers: b.containers.map(c => ({ ...c, ...byNumber.get(c.containerNumber)! })) })) };
      const existing = await client.query('SELECT * FROM shipping_manifests WHERE owner_id=$1 AND request_key=$2 FOR UPDATE', [owner, input.requestKey]);
      const row = existing.rows[0] as { id: string; payload: ReturnType<typeof buildManifest>; revision: number; created_at: Date } | undefined;
      if (!existingId && row) {
        const comparable = (value: ManifestInput) => [value.voyageNumber, value.vesselName, value.direction, value.isDraft, value.bills];
        if (!isDeepStrictEqual(comparable(row.payload), comparable(input))) throw new ConflictError('Yêu cầu trước đã được lưu với nội dung khác. Vui lòng tải lại danh sách bản khai.');
        await client.query('COMMIT');
        return { ...row.payload, createdAt: new Date(row.created_at).toISOString(), revision: row.revision };
      }
      if (existingId && (!row || row.id !== existingId)) throw new NotFoundError('Bản khai');
      if (row && (row.payload.status !== 'DRAFT' || row.revision !== input.revision)) throw new ConflictError('Bản khai đã thay đổi hoặc đã hoàn tất. Vui lòng tải lại.');
      const id = row?.id || randomUUID();
      const document = buildManifest(input, id, row?.payload.manifestNumber || `MNF-${new Date().getUTCFullYear()}-${id.slice(0, 8).toUpperCase()}`, row ? new Date(row.created_at).toISOString() : undefined);
      const revision = (row?.revision || 0) + 1;
      if (row) {
        await client.query('UPDATE shipping_manifests SET payload=$1,revision=$2 WHERE id=$3 AND owner_id=$4', [document, revision, id, owner]);
        await client.query('DELETE FROM shipping_manifest_bills WHERE manifest_id=$1 AND owner_id=$2', [id, owner]);
      } else {
        await client.query('INSERT INTO shipping_manifests(id,owner_id,request_key,payload,created_at) VALUES($1,$2,$3,$4,$5)', [id, owner, input.requestKey, document, document.createdAt]);
      }
      for (const b of input.bills) await client.query('INSERT INTO shipping_manifest_bills(manifest_id,owner_id,bl_number) VALUES($1,$2,$3)', [id, owner, b.blNumber]);
      await client.query('COMMIT');
      return { ...document, revision };
    } catch (error) {
      await client.query('ROLLBACK');
      if ((error as { code?: string }).code === '23505') throw new ConflictError('Số vận đơn đã được sử dụng trong bản khai khác.');
      throw error;
    } finally { client.release(); }
  }
  async send(owner: string, id: string) {
    const result = await query(`UPDATE shipping_manifests SET
      payload=(payload - 'portApprovalStatus' - 'portApprovedAt' - 'portApprovedBy') || jsonb_build_object('status','SENT_TO_PORT','sentToPortAt',now()),
      revision=revision+1
      WHERE owner_id=$1 AND id=$2 AND payload->>'status' IN ('VALIDATED','SENT_TO_PORT','PORT_APPROVED','DISCHARGING','RECONCILED') RETURNING payload`, [owner, id]);
    if (!result.rows[0]) throw new ConflictError('Chỉ gửi được bản khai đã hoàn tất.');
    return { status: result.rows[0].payload.status, sentToPortAt: result.rows[0].payload.sentToPortAt, summary: { totalContainers: result.rows[0].payload.totalContainers, matchedCount: 0, pendingPortCount: result.rows[0].payload.totalContainers, portReceivedCount: 0, mismatchedCount: 0, matchPercentage: 0 }, reconciliationDetails: [] };
  }
  async recall(owner: string, id: string) {
    const result = await query(`UPDATE shipping_manifests SET
      payload=(payload - 'portApprovalStatus' - 'portApprovedAt' - 'portApprovedBy') || jsonb_build_object('status','VALIDATED','sentToPortAt',null),
      revision=revision+1
      WHERE owner_id=$1 AND id=$2 AND payload->>'status' IN ('SENT_TO_PORT','PORT_APPROVED','RECONCILED') RETURNING id`, [owner, id]);
    if (!result.rows[0]) throw new ConflictError('Bản khai chưa được gửi hoặc không còn khả dụng.');
  }
  async listSyncedForPort(): Promise<any[]> {
    const result = await query(`SELECT sm.payload || jsonb_build_object(
      'id', sm.id,
      'createdAt', sm.created_at,
      'revision', sm.revision,
      'manifestId', sm.id,
      'manifestNumber', sm.payload->>'manifestNumber',
      'voyageNumber', sm.payload->>'voyageNumber',
      'vesselName', sm.payload->>'vesselName',
      'shippingLine', COALESCE(NULLIF(sm.payload->>'shippingLine', ''), sl.full_name, sl.short_name),
      'direction', sm.payload->>'direction',
      'status', sm.payload->>'status',
      'source', 'NODE_CORE'
    ) AS document
    FROM shipping_manifests sm
    LEFT JOIN shipping_line_accounts sla ON sla.user_id = sm.owner_id
    LEFT JOIN shipping_lines sl ON sl.id = sla.shipping_line_id
    WHERE sm.payload->>'sentToPortAt' IS NOT NULL 
       OR sm.payload->>'status' IN ('SENT_TO_PORT', 'PORT_APPROVED', 'DISCHARGING', 'RECONCILED')
    ORDER BY sm.created_at DESC`);
    return result.rows.map(r => r.document);
  }
  async approvePort(id: string, approvedBy = 'Cảng Tiên Sa'): Promise<any> {
    const now = new Date().toISOString();
    const result = await query(`UPDATE shipping_manifests SET
      payload = jsonb_set(
        jsonb_set(
          jsonb_set(
            jsonb_set(payload, '{status}', '"PORT_APPROVED"'),
            '{portApprovalStatus}', '"PORT_APPROVED"'
          ),
          '{portApprovedAt}', to_jsonb($2::text)
        ),
        '{portApprovedBy}', to_jsonb($3::text)
      ),
      revision = revision + 1
      WHERE id::text = $1 
         OR payload->>'manifestNumber' = $1 
         OR payload->>'id' = $1
         OR payload->>'voyageNumber' = $1 
         OR payload->'voyageInfo'->>'voyageNumber' = $1 
         OR payload->>'vesselName' = $1 
         OR payload->'voyageInfo'->>'vesselName' = $1
      RETURNING payload || jsonb_build_object('id', id, 'createdAt', created_at) AS document`, [id, now, approvedBy]);
    if (!result.rows[0]) {
      return { success: true, notFound: true, message: `Bản khai ${id} không tồn tại trên PostgreSQL server.` };
    }
    return result.rows[0].document;
  }
  async resetPortPending(id: string): Promise<any> {
    const result = await query(`UPDATE shipping_manifests SET
      payload = jsonb_set(
        jsonb_set(payload, '{status}', '"SENT_TO_PORT"'),
        '{portApprovalStatus}', '"PENDING_APPROVAL"'
      ),
      revision = revision + 1
      WHERE id::text = $1 
         OR payload->>'manifestNumber' = $1 
         OR payload->>'id' = $1
         OR payload->>'voyageNumber' = $1 
         OR payload->'voyageInfo'->>'voyageNumber' = $1 
         OR payload->>'vesselName' = $1 
         OR payload->'voyageInfo'->>'vesselName' = $1
      RETURNING payload || jsonb_build_object('id', id, 'createdAt', created_at) AS document`, [id]);
    if (!result.rows[0]) {
      return { success: true, notFound: true, message: `Bản khai ${id} không tồn tại trên PostgreSQL server.` };
    }
    return result.rows[0].document;
  }
  async resetAll(): Promise<any> {
    await query(`TRUNCATE TABLE
      shipping_manifest_bills,
      shipping_manifests,
      eport_service_mail_queue,
      eport_service_payments,
      eport_service_bills,
      eport_service_order_events,
      eport_service_order_states,
      eport_service_registrations,
      eport_service_email_verifications,
      eport_service_drafts;`);

    // Đồng thời giải phóng toàn bộ ô bãi đã đặt trước (reserved / occupied) về lại 'empty' và xóa nhiệm vụ dỡ tàu
    try {
      await query(`UPDATE yard_slots SET status = 'empty'::yard_slot_status WHERE status::text IN ('occupied', 'reserved')`);
    } catch (e) {
      console.warn('Lỗi reset yard_slots:', e);
    }
    try {
      await query(`DELETE FROM container_positions`);
    } catch (e) {
      console.warn('Lỗi reset container_positions:', e);
    }
    try {
      await query(`DELETE FROM yard_tasks`);
    } catch (e) {
      console.warn('Lỗi reset yard_tasks:', e);
    }

    return { success: true, message: 'Đã xóa toàn bộ bản khai, đơn ePort và giải phóng toàn bộ vị trí đặt chỗ bãi để test lại từ đầu.' };
  }
  async savePortBookings(id: string, bookings: any[], canApprove = false): Promise<any> {
    // Chỉ cập nhật đúng một bản khai theo id (trước đây khớp cả tên tàu / số chuyến nên có thể ghi đè nhiều bản khai).
    const current = (await query(`SELECT id, payload->'generatedBookings' AS bookings FROM shipping_manifests
      WHERE id::text = $1 OR payload->>'manifestNumber' = $1 OR payload->>'id' = $1 ORDER BY (id::text = $1) DESC LIMIT 1`, [id])).rows[0];
    if (!current) {
      return { success: true, notFound: true, message: `Bản khai ${id} không tồn tại trên PostgreSQL server.` };
    }
    let next = Array.isArray(bookings) ? bookings : [];
    if (!canApprove) {
      // Chỉ Dispatcher / Quản trị viên được ra quyết định duyệt / từ chối lịch hẹn. Vai trò khác (vd. công ty vận tải gửi
      // thông tin xe: WaitingTransport -> Pending) vẫn cập nhật được, nhưng không tự đặt trạng thái đã duyệt / từ chối.
      const decided = (v: unknown) => ['approved', 'ready', 'rejected'].includes(String(v ?? '').toLowerCase());
      const approvalKeys = ['approvedAt', 'approvedBy', 'approvalStatus', 'rejectedReason', 'rejectedAt', 'rejectedBy'];
      const stored = new Map((Array.isArray(current.bookings) ? current.bookings : []).map((b: any) => [String(b?.id ?? ''), b]));
      next = next.map((b: any) => {
        const prev: any = stored.get(String(b?.id ?? ''));
        const kept: any = { ...b };
        if (decided(b?.status) && String(b?.status).toLowerCase() !== String(prev?.status ?? '').toLowerCase()) {
          kept.status = prev?.status ?? 'Pending';
        }
        for (const key of approvalKeys) {
          if (prev && key in prev) kept[key] = prev[key]; else delete kept[key];
        }
        return kept;
      });
    }
    const result = await query(`UPDATE shipping_manifests SET payload = jsonb_set(payload, '{generatedBookings}', $2::jsonb), revision = revision + 1
      WHERE id = $1 RETURNING id`, [current.id, JSON.stringify(next)]);
    return { id: result.rows[0].id, count: next.length };
  }

}

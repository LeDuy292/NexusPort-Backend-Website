// Projection of the existing voyage/manifest/export sources. No equipment or yard state is invented.
export type Document = Record<string, any>;
export type Snapshot = { voyages: Document[]; documents: Document[]; manifests: Document[]; containers: Document[]; states: Document[] };
const norm = (value: unknown) => String(value || '').trim().toUpperCase().replace(/\s+/g, ' ');
const identity = (vessel: unknown, voyage: unknown) => `${norm(vessel)}|${norm(voyage)}`;
export function instant(value: any): string | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(+value) ? null : value.toISOString();
  let text = String(value).trim();
  if (!/^\d{4}-\d{2}-\d{2}(?:$|[ T])/.test(text)) return null;
  if (text.length === 10) text += 'T00:00:00+07:00';
  else { text = text.replace(' ', 'T'); if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(text)) text += '+07:00'; }
  const date = new Date(text);
  return Number.isNaN(+date) ? null : date.toISOString();
}
export function vnDay(value: any): string | null {
  const date = instant(value);
  return date ? new Date(+new Date(date) + 7 * 3600000).toISOString().slice(0, 10) : null;
}
function manifestContainers(manifest: Document): Document[] {
  // Bills are authoritative when present; legacy manifests keep a flattened list.
  const rows = Array.isArray(manifest.bills) && manifest.bills.length
    ? manifest.bills.flatMap((b: Document) => (b.containers || []).map((c: Document) => ({ ...c, blNumber: b.blNumber })))
    : manifest.containers || manifest.records || [];
  return rows.filter((c: Document) => c.containerNumber || c.containerNo);
}
export function readiness(c: Document, arrived: boolean, departed: boolean): string | null {
  if (departed) return 'Tàu đã rời cảng';
  if (['Loaded','Excluded','Rolled'].includes(c.status)) return c.status === 'Loaded' ? 'Đã lên tàu' : 'Không xếp chuyến này';
  if (!c.id || !c.export_booking_id) return 'Chưa có hồ sơ xuất chính thức';
  if (!c.active || ['Cancelled','Rejected','BlIssued'].includes(c.booking_status)) return 'Hồ sơ không còn cho phép xếp';
  if (c.status !== 'GateIn' || !c.gate_in_at) return 'Chưa ghi nhận Gate In thực tế';
  if (c.port_status !== 'Accepted') return 'Chưa được cảng chấp nhận';
  if (!c.customs_cleared) return 'Chưa thông quan';
  if (!(Number(c.vgm_kg) > 0) || !c.seal_number) return 'Thiếu VGM hoặc số seal';
  if (!c.visit_id || !c.position_id || c.visit_status !== 'active' || c.physical_status !== 'in_yard') return 'Chưa hạ bãi đúng lượt tiếp nhận';
  if (!arrived) return 'Chưa xác nhận tàu cập cảng';
  return null;
}
export function buildCalls(data: Snapshot): Document[] {
  const groups = new Map<string, Document>();
  const candidates = new Map<string, string[]>();
  const register = (key: string, vessel: any, voyage: any) => {
    const id = identity(vessel, voyage), keys = candidates.get(id) || [];
    if (!keys.includes(key)) candidates.set(id, [...keys, key]);
  };
  const make = (key: string, v: Document) => {
    const state = data.states.find(s => s.call_key === key) || {};
    const call: Document = { key, vesselName: v.vesselName, voyageNumber: v.voyageNumber, berth: v.berth || v.terminal || null,
      eta: instant(v.eta), etd: instant(v.etd), arrivedAt: instant(state.arrived_at || v.ata), departedAt: instant(state.departed_at || v.atd),
      sourceStatus: norm(v.status), version: state.version || 0, exportVoyageId: null, manifestIds: [], importManifestIds: [], exportManifestIds: [], documentKeys: [], imports: [], exports: [] };
    groups.set(key, call); register(key, v.vesselName, v.voyageNumber); return call;
  };
  for (const v of data.voyages) {
    // export_voyages.eta is destination ETA and must never count as arrival at this terminal.
    const call = make(`export:${v.id}`, { vesselName: v.vessel_name, voyageNumber: v.voyage_number, etd: v.etd, status: v.status, atd: v.departed_at });
    call.exportVoyageId = v.id; call.voyageVersion = v.version;
  }
  for (const row of data.documents) {
    const v = row.data, matches = candidates.get(identity(v.vesselName, v.voyageNumber)) || [];
    const call = matches.length === 1 ? groups.get(matches[0])! : make(`voyage:${row.doc_key}`, v);
    call.documentKeys.push(row.doc_key);
    call.berth ||= v.berth || v.terminal || null; call.eta ||= instant(v.eta); call.etd ||= instant(v.etd);
    call.arrivedAt ||= instant(v.ata); call.departedAt ||= instant(v.atd);
    if (['BERTHED','OPERATING','DEPARTED','COMPLETED'].includes(norm(v.status))) call.sourceStatus = norm(v.status);
  }
  for (const row of data.manifests) {
    const m = row.payload, matches = candidates.get(identity(m.vesselName, m.voyageNumber)) || [];
    // Ambiguous names never attach one line's manifest to another line's voyage.
    const call = matches.length === 1 ? groups.get(matches[0])! : make(`manifest:${row.id}`, m);
    call.manifestIds.push(row.id); call.berth ||= m.berth || m.berthCode || null;
    call.eta ||= instant(m.eta); call.etd ||= instant(m.etd);
    const direction = norm(m.direction);
    const isExport = direction === 'EXPORT' || direction === 'XUẤT KHẨU';
    (isExport ? call.exportManifestIds : call.importManifestIds).push(row.id);
    const target = isExport ? call.exports : call.imports;
    for (const c of manifestContainers(m)) {
      const number = norm(c.containerNumber || c.containerNo);
      if (!target.some((t: Document) => t.containerNumber === number)) target.push({ ...c, containerNumber: number, manifestId: row.id });
    }
  }
  for (const c of data.containers) {
    const call = groups.get(`export:${c.voyage_id}`); if (!call) continue;
    const existing = call.exports.findIndex((x: Document) => x.containerNumber === norm(c.container_no));
    const row = { ...(existing >= 0 ? call.exports[existing] : {}), ...c, containerNumber: norm(c.container_no), sealNumber: c.seal_number,
      isoType: c.type_code, bookingNumber: c.booking_no, yardSlot: c.yard_slot, loadedAt: instant(c.loaded_at) };
    if (existing >= 0) call.exports[existing] = row; else call.exports.push(row);
  }
  return [...groups.values()].map(call => {
    const departed = !!call.departedAt || ['DEPARTED','COMPLETED'].includes(call.sourceStatus);
    const arrived = !!call.arrivedAt || departed || ['BERTHED','OPERATING'].includes(call.sourceStatus);
    call.arrived = arrived; call.departed = departed;
    call.exports = call.exports.map((c: Document) => ({ ...c, blockedReason: readiness(c, arrived, departed),
      loadingStatus: c.status === 'Loaded' ? (departed ? 'DEPARTED' : 'LOADED') : ['Excluded','Rolled'].includes(c.status) ? 'EXCLUDED' : readiness(c, arrived, departed) ? 'BLOCKED' : 'READY' }));
    call.counts = { imports: call.imports.length, inYard: call.imports.filter((c: Document) => c.dischargeStatus === 'IN_YARD').length,
      allocated: call.imports.filter((c: Document) => c.reservedSlot || c.yardSlot || c.allocatedSlot).length,
      exports: call.exports.length, loaded: call.exports.filter((c: Document) => c.status === 'Loaded').length,
      excluded: call.exports.filter((c: Document) => ['Excluded','Rolled'].includes(c.status)).length,
      ready: call.exports.filter((c: Document) => c.loadingStatus === 'READY').length };
    call.status = departed ? 'DEPARTED' : arrived ? 'OPERATING' : 'SCHEDULED';
    return call;
  });
}
export function overview(calls: Document[], date: string) {
  const arrivals = calls.filter(c => vnDay(c.eta) === date || vnDay(c.arrivedAt) === date);
  // Keep overdue export work on the operations board until the vessel actually
  // departs. Completion changes status; it never removes the cargo manifest.
  const departures = calls.filter(c => {
    const arrivalDay = vnDay(c.arrivedAt || c.eta), departureDay = vnDay(c.etd);
    return departureDay === date || vnDay(c.departedAt) === date ||
      (!c.departed && c.arrived && c.counts.exports > 0 && arrivalDay && arrivalDay <= date && (!departureDay || departureDay < date));
  });
  const sum = (list: Document[], field: string) => list.reduce((n, c) => n + c.counts[field], 0);
  return { date, arrivals, departures, unscheduled: calls.filter(c => !c.eta && !c.etd && !c.departed),
    totals: { arrivals: arrivals.length, arrived: arrivals.filter(c => c.arrived).length, departures: departures.length, departed: departures.filter(c => c.departed).length,
      imports: sum(arrivals, 'imports'), inYard: sum(arrivals, 'inYard'), allocated: sum(arrivals, 'allocated'), exports: sum(departures, 'exports'), loaded: sum(departures, 'loaded'), excluded: sum(departures, 'excluded') } };
}

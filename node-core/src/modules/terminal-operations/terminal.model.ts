// Projection of the existing voyage/manifest/export sources. No equipment or yard state is invented.
export type Document = Record<string, any>;
export type Snapshot = { voyages: Document[]; documents: Document[]; manifests: Document[]; containers: Document[]; states: Document[] };
export const BERTH_CAPACITY = 5;
export const importsComplete = (call: Document): boolean => call.imports.every((c: Document) => ['IN_YARD','GATED_OUT','DELIVERED'].includes(c.dischargeStatus));
export const berthAvailability = (calls: Document[]) => {
  const occupied = calls.filter(c => c.arrived && !c.departed).length;
  return { capacity: BERTH_CAPACITY, occupied, available: Math.max(0, BERTH_CAPACITY - occupied) };
};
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
export function readinessReasons(c: Document, arrived: boolean, departed: boolean): string[] {
  if (departed) return ['Tàu đã rời cảng'];
  if (['Loaded','Excluded','Rolled'].includes(c.status)) return [c.status === 'Loaded' ? 'Đã lên tàu' : 'Không xếp chuyến này'];
  if (!c.id || !c.export_booking_id) return ['Chưa có hồ sơ xuất chính thức'];
  if (!c.active || ['Cancelled','Rejected','BlIssued'].includes(c.booking_status)) return ['Hồ sơ không còn cho phép xếp'];
  const reasons: string[] = [];
  if (c.status !== 'GateIn' || !c.gate_in_at) reasons.push(c.physical_status === 'in_yard'
    ? 'Container đang trong bãi nhưng chưa đồng bộ lượt tiếp nhận với hồ sơ xuất chuyến này'
    : 'Chưa ghi nhận Gate In cho hồ sơ xuất chuyến này');
  if (c.port_status !== 'Accepted') reasons.push('Chưa được cảng chấp nhận');
  if (!c.customs_cleared) reasons.push('Chưa thông quan');
  if (!(Number(c.vgm_kg) > 0) || !c.seal_number) reasons.push('Thiếu VGM hoặc số seal');
  if (!c.visit_id || !c.position_id || c.visit_status !== 'active' || c.physical_status !== 'in_yard') reasons.push('Chưa hạ bãi đúng lượt tiếp nhận');
  if (!arrived) reasons.push('Chưa xác nhận tàu cập cảng');
  if (c.rollover_fee_code)
    reasons.unshift(`Còn phí lưu bãi do rớt tàu chưa thanh toán (${c.rollover_fee_code} · ${Number(c.rollover_fee_amount || 0).toLocaleString('vi-VN')} đ): chủ hàng cần thanh toán trước khi xếp lên chuyến này`);
  if (c.damage_hold_code)
    reasons.unshift(`Container hư hỏng ${c.damage_hold_severity === 'CRITICAL' ? 'nghiêm trọng' : c.damage_hold_severity === 'MEDIUM' ? 'mức vừa' : 'nặng'} (${c.damage_hold_code}): cảng tạm giữ, cần sửa chữa hoặc đổi container; Dispatcher đánh dấu sự cố đã xử lý thì mới xếp tàu được`);
  if (c.reefer_power_status === 'ACTIVE')
    reasons.unshift(`Cont lạnh đang cắm điện tại ổ ${c.reefer_plug_code || '—'}: cần ngắt nguồn điện (kết thúc phiên cấp điện ở trang Quản lý cont lạnh) trước khi xếp lên tàu`);
  return reasons;
}
export const readiness = (c: Document, arrived: boolean, departed: boolean): string | null => readinessReasons(c, arrived, departed)[0] || null;
export function departureSummary(call: Document) {
  const unloaded = call.exports.filter((c: Document) => c.status !== 'Loaded');
  const atPort = (c: Document) => !!c.received_at_port || !!c.gate_in_at || !!c.position_id || c.departure_outcome === 'RETAINED_AT_PORT';
  return { total: call.exports.length, loaded: call.exports.length-unloaded.length, unloaded: unloaded.length,
    noArrival: unloaded.filter((c: Document) => !atPort(c)).length,
    retained: unloaded.filter(atPort).length };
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
    call.loadingAllowed = arrived && importsComplete(call);
    call.exports = call.exports.map((c: Document) => {
      const reasons = readinessReasons(c, arrived, departed);
      if (!departed && !['Loaded','Excluded','Rolled'].includes(c.status) && arrived && !importsComplete(call))
        reasons.unshift('Cần hoàn tất dỡ toàn bộ container nhập trước khi xếp hàng xuất');
      return { ...c, blockedReasons: reasons, blockedReason: reasons[0] || null,
        loadingStatus: c.departure_outcome === 'CANCELLED_NO_ARRIVAL' ? 'CANCELLED_NO_ARRIVAL'
          : c.departure_outcome === 'RETAINED_AT_PORT' ? 'RETAINED_AT_PORT'
          : c.status === 'Loaded' ? (departed ? 'DEPARTED' : 'LOADED') : ['Excluded','Rolled'].includes(c.status) ? 'EXCLUDED' : reasons.length ? 'BLOCKED' : 'READY' };
    });
    call.counts = { imports: call.imports.length, inYard: call.imports.filter((c: Document) => ['IN_YARD','GATED_OUT','DELIVERED'].includes(c.dischargeStatus)).length,
      allocated: call.imports.filter((c: Document) => c.reservedSlot || c.yardSlot || c.allocatedSlot).length,
      exports: call.exports.length, loaded: call.exports.filter((c: Document) => c.status === 'Loaded').length,
      excluded: call.exports.filter((c: Document) => ['Excluded','Rolled'].includes(c.status)).length,
      ready: call.exports.filter((c: Document) => c.loadingStatus === 'READY').length };
    call.status = departed ? 'DEPARTED' : arrived ? 'OPERATING' : 'SCHEDULED';
    call.departureSummary = departureSummary(call);
    return call;
  });
}
export function overview(calls: Document[], date: string) {
  // ETD is a fallback operating day, never the export destination ETA.
  const onBoard = (c: Document, planned: any, actual: any) => {
    const plannedDay = vnDay(planned), actualDay = vnDay(actual);
    const startedDay = vnDay(c.arrivedAt) || vnDay(c.eta || c.etd);
    return plannedDay === date || actualDay === date ||
      (!c.departed && ((startedDay && startedDay <= date) || (c.arrived && !startedDay)));
  };
  const arrivalActivity = calls.filter(c => onBoard(c, c.eta || c.etd, c.arrivedAt));
  const departureActivity = calls.filter(c => onBoard(c, c.etd || c.eta || c.arrivedAt, c.departedAt));
  // Keep the completed arrival step available for calls departing on this day,
  // even when their actual arrival was on an earlier day. The UI filters active
  // work separately; history must not disappear as a call advances.
  const arrivals = calls.filter(c => arrivalActivity.includes(c) || (c.arrived && departureActivity.includes(c)));
  const departures = calls.filter(c => {
    if (!c.departed && (!c.arrived || !importsComplete(c))) return false;
    return onBoard(c, c.etd || c.eta || c.arrivedAt, c.departedAt);
  });
  const sum = (list: Document[], field: string) => list.reduce((n, c) => n + c.counts[field], 0);
  return { date, berths: berthAvailability(calls), arrivals, departures, unscheduled: calls.filter(c => !c.eta && !c.etd && !c.arrived && !c.departed),
    totals: { arrivals: arrivalActivity.length, arrived: arrivalActivity.filter(c => c.arrived).length, departures: departureActivity.length, departed: departureActivity.filter(c => c.departed).length,
      imports: sum(arrivalActivity, 'imports'), inYard: sum(arrivalActivity, 'inYard'), allocated: sum(arrivalActivity, 'allocated'), exports: sum(departureActivity, 'exports'), loaded: sum(departureActivity, 'loaded'), excluded: sum(departureActivity, 'excluded') } };
}

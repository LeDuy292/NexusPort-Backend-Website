'use strict';

const {
  vessels,
  voyages,
  cutOffHistory,
  shippingInstructions,
  manifests,
  portReconciliationRecords,
  resetData,
} = require('./shippingLine.data');
const repo = require('./shippingLine.repository');
const { QueryTypes } = require('sequelize');
const { recordDocumentEvent } = require('../document-workflow/documentEvents');
const { wrapService, resetStored } = require('./shippingLine.state');
const { buildVoyageNumber } = require('./voyageNumber');
const voyageSync = require('./voyageSync');

// Gắn thông tin e-D/O (đang hiệu lực / đã hủy gần nhất) vào một B/L
function attachEdo(bl, edos) {
  const mine = edos.filter(d => repo.norm(d.blNumber) === repo.norm(bl.blNumber));
  const activeEdo = mine.find(d => d.status !== 'CANCELLED');
  const lastCancelledEdo = mine.find(d => d.status === 'CANCELLED');
  return {
    ...bl,
    edoIssued: Boolean(activeEdo),
    edoNumber: activeEdo ? activeEdo.edoNumber : null,
    activeEdo: activeEdo || null,
    lastCancelledEdo: !activeEdo && lastCancelledEdo ? lastCancelledEdo : null,
  };
}

const blEventRef = (bl) => bl.bookingNo || bl.blNumber;

// ISO 6346 validation helper: 4 chữ cái (mã chủ sở hữu/loại) + 6 số sê-ri + 1 chữ số kiểm tra (Check digit)
function validateContainerNumberISO(containerNo) {
  if (!containerNo || typeof containerNo !== 'string') {
    return { isValid: false, reason: 'Số container không được để trống' };
  }
  const clean = containerNo.trim().toUpperCase();
  if (clean.length !== 11) {
    return { isValid: false, reason: 'Số container phải có đúng 11 ký tự (4 chữ cái + 7 chữ số)' };
  }
  const isoRegex = /^[A-Z]{4}\d{7}$/;
  if (!isoRegex.test(clean)) {
    return { isValid: false, reason: 'Định dạng container phải gồm 4 chữ cái in hoa và 7 chữ số' };
  }

  const charValues = {
    A: 10, B: 12, C: 13, D: 14, E: 15, F: 16, G: 17, H: 18, I: 19, J: 20,
    K: 21, L: 23, M: 24, N: 25, O: 26, P: 27, Q: 28, R: 29, S: 30, T: 31,
    U: 32, V: 34, W: 35, X: 36, Y: 37, Z: 38
  };

  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const char = clean[i];
    const val = (char >= '0' && char <= '9') ? parseInt(char, 10) : charValues[char];
    sum += val * Math.pow(2, i);
  }

  const remainder = sum % 11;
  const expectedCheckDigit = remainder === 10 ? 0 : remainder;
  const actualCheckDigit = parseInt(clean[10], 10);

  if (actualCheckDigit !== expectedCheckDigit) {
    return {
      isValid: false,
      expectedCheckDigit,
      actualCheckDigit,
      reason: `Chữ số kiểm tra sai chuẩn ISO 6346 (Đang ghi: ${actualCheckDigit}, chuẩn ISO yêu cầu: ${expectedCheckDigit})`,
    };
  }

  return { isValid: true, expectedCheckDigit, actualCheckDigit };
}

class ShippingLineService {

  // Khôi phục dữ liệu mẫu về trạng thái gốc
  async resetSeedData() {
    const summary = resetData();
    await resetStored();
    return summary;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 1. DASHBOARD OVERVIEW
  // ═══════════════════════════════════════════════════════════════════════════
  async getDashboardSummary() {
    const billsOfLading = await repo.listBls();
    const deliveryOrders = await repo.listDos();
    // 1. KPIs
    const totalVessels = vessels.length;
    const activeVoyages = voyages.filter(v => ['SCHEDULED', 'IN_TRANSIT', 'BERTHED', 'OPERATING'].includes(v.status)).length;
    
    let totalContainers = 0;
    manifests.forEach(m => { totalContainers += (m.records ? m.records.length : 0); });

    const totalManifests = manifests.length;
    const totalBillsOfLading = billsOfLading.length;
    const pendingEdos = deliveryOrders.filter(d => d.status === 'PENDING').length;
    const issuedEdos = deliveryOrders.filter(d => d.status === 'ISSUED').length;
    const expiredEdos = deliveryOrders.filter(d => d.status === 'EXPIRED').length;

    // 2. Cảnh báo nghiệp vụ (Alerts)
    const alerts = [];
    
    // Cảnh báo Cut-off sắp đến
    voyages.forEach(v => {
      if (['SCHEDULED', 'IN_TRANSIT', 'BERTHED'].includes(v.status)) {
        alerts.push({
          id: `alt-cut-${v.id}`,
          type: 'WARNING',
          category: 'VOYAGE_CUTOFF',
          title: `Chuyến tàu ${v.voyageNumber} (${v.vesselName}) sắp chốt Cut-off`,
          description: `CY Cut-off: ${v.cyCutOff} | VGM Cut-off: ${v.vgmCutOff} tại cảng ${v.pol}`,
          targetPath: '/shipping-line/voyages',
          timestamp: v.cyCutOff,
        });
      }
    });

    // Cảnh báo Manifest có ngoại lệ
    manifests.forEach(m => {
      if (m.status === 'EXCEPTION' || m.exceptionsCount > 0) {
        alerts.push({
          id: `alt-mnf-${m.id}`,
          type: 'ERROR',
          category: 'MANIFEST_EXCEPTION',
          title: `Bản khai ${m.manifestNumber} có ${m.exceptionsCount} ngoại lệ cần xử lý`,
          description: `Chuyến tàu ${m.voyageNumber}: Phát hiện dữ liệu thiếu số seal hoặc không hợp lệ.`,
          targetPath: '/shipping-line/manifest',
          timestamp: m.submittedAt,
        });
      }
    });

    // Cảnh báo eDO sắp hết hạn hoặc hết hạn
    deliveryOrders.forEach(d => {
      if (d.status === 'EXPIRED') {
        alerts.push({
          id: `alt-edo-${d.id}`,
          type: 'WARNING',
          category: 'EDO_EXPIRED',
          title: `Lệnh eDO ${d.edoNumber} đã hết hạn hiệu lực giao hàng`,
          description: `Chủ hàng: ${d.consignee} (Vận đơn: ${d.blNumber}) cần làm thủ tục gia hạn.`,
          targetPath: '/shipping-line/delivery-orders',
          timestamp: d.validUntil,
        });
      }
    });

    // 3. Hoạt động gần đây (Recent Activities)
    const recentActivities = [
      {
        id: 'act-1',
        title: 'Cập nhật mốc CY Cut-off chuyến EG-2605W',
        detail: 'Gia hạn thêm 2 tiếng hỗ trợ đoàn xe hàng lạnh miền Tây',
        user: 'shipping01',
        time: 'Hôm nay 14:20',
        badge: 'LỊCH TÀU',
      },
      {
        id: 'act-2',
        title: 'Phát hành lệnh giao hàng điện tử EDO-2026-0112',
        detail: 'Cấp cho 2 container vận đơn BL-VNDAD-8902',
        user: 'shipping01',
        time: '04/11/2026 15:30',
        badge: 'eDO ISSUED',
      },
      {
        id: 'act-3',
        title: 'Đối soát Manifest chuyến MM-2601S thành công',
        detail: '100% container khớp hoàn toàn với dữ liệu cổng TC-HICT',
        user: 'shipping01',
        time: '05/11/2026 16:40',
        badge: 'ĐỐI SOÁT',
      },
      {
        id: 'act-4',
        title: 'Tiếp nhận bản khai Manifest chuyến OC-2612E',
        detail: 'Hệ thống tự động phát hiện 1 container thiếu số chì (Seal)',
        user: 'shipping01',
        time: '06/11/2026 09:15',
        badge: 'MANIFEST',
      },
    ];

    return {
      kpis: {
        totalVessels,
        activeVoyages,
        totalContainers,
        totalManifests,
        totalBillsOfLading,
        pendingEdos,
        issuedEdos,
        expiredEdos,
      },
      alerts,
      recentActivities,
      recentVoyages: voyages.slice(0, 4),
    };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 2. VESSEL & VOYAGE MANAGEMENT
  // ═══════════════════════════════════════════════════════════════════════════
  /**
   * Tài khoản Hãng tàu chỉ thấy dữ liệu của hãng mình. Các vai trò khác (Administrator, Dispatcher…)
   * và lời gọi nội bộ không truyền actor thì thấy tất cả.
   */
  async lineScope(actor) {
    if (!actor || actor.role !== 'Shipping Line') return null;
    return voyageSync.lineKeyOfUser(actor.id);
  }

  async getVessels(search, actor) {
    const lineKey = await this.lineScope(actor);
    let list = vessels;
    if (lineKey) {
      await voyageSync.syncFromDb(voyages, vessels);
      // Tàu của hãng = tàu hãng tự thêm, hoặc tàu đang chạy trên chuyến của hãng
      const usedByMe = new Set(voyages.filter(v => v.lineKey === lineKey).map(v => String(v.vesselName).toUpperCase()));
      list = vessels.filter(v => v.lineKey === lineKey || usedByMe.has(String(v.vesselName).toUpperCase()));
    }
    if (!search) return list;
    const q = search.trim().toLowerCase();
    return list.filter(
      v => v.vesselName.toLowerCase().includes(q) ||
           v.imoNumber.includes(q) ||
           v.callSign.toLowerCase().includes(q)
    );
  }

  async createVessel(payload = {}, user = 'shipping01') {
    const vesselName = String(payload.vesselName || '').trim().replace(/\s+/g, ' ').toUpperCase();
    const imoNumber = String(payload.imoNumber || '').replace(/\D/g, '');
    const callSign = String(payload.callSign || '').trim().toUpperCase();
    const capacityTeu = Number(payload.capacityTeu);
    if (!vesselName) throw new Error('Tên tàu là bắt buộc');
    if (!/^\d{7}$/.test(imoNumber)) throw new Error('Số IMO gồm đúng 7 chữ số');
    if (!callSign) throw new Error('Hô hiệu (Call Sign) là bắt buộc');
    if (!Number.isFinite(capacityTeu) || capacityTeu <= 0) throw new Error('Sức chở (TEU) phải lớn hơn 0');
    if (vessels.some(v => v.imoNumber === imoNumber)) throw new Error(`Số IMO ${imoNumber} đã có trong danh mục`);
    if (vessels.some(v => v.vesselName.toUpperCase() === vesselName)) throw new Error(`Tàu ${vesselName} đã có trong danh mục`);

    const vessel = {
      id: `ves-${Date.now()}`,
      vesselName,
      imoNumber,
      callSign,
      flag: String(payload.flag || '').trim() || 'Chưa cập nhật',
      vesselType: String(payload.vesselType || '').trim() || 'Container Ship',
      capacityTeu: Math.round(capacityTeu),
      status: 'ACTIVE',
      createdBy: user,
      lineKey: await voyageSync.lineKeyOfUsername(user),
    };
    vessels.unshift(vessel);
    return vessel;
  }

  async getVoyages(filters = {}, actor) {
    await voyageSync.syncFromDb(voyages, vessels);
    const lineKey = await this.lineScope(actor);
    let result = lineKey ? voyages.filter(v => v.lineKey === lineKey) : [...voyages];
    if (filters.status) {
      result = result.filter(v => v.status === filters.status);
    } else if (String(filters.includeCompleted) !== 'true') {
      // Chuyến đã rời cảng hoặc hoàn tất không còn nhận khai báo: ẩn khỏi danh sách mặc định
      result = result.filter(v => !['DEPARTED', 'COMPLETED'].includes(v.status));
    }
    if (filters.search) {
      const q = filters.search.trim().toLowerCase();
      result = result.filter(
        v => v.voyageNumber.toLowerCase().includes(q) ||
             v.vesselName.toLowerCase().includes(q) ||
             v.pol.toLowerCase().includes(q) ||
             v.pod.toLowerCase().includes(q)
      );
    }
    return result;
  }

  async getVoyageDetail(id) {
    const voy = voyages.find(v => v.id === id || v.voyageNumber === id);
    if (!voy) throw new Error('Không tìm thấy thông tin chuyến tàu');

    const billsOfLading = await repo.listBls();
    const relatedManifests = manifests.filter(m => m.voyageNumber === voy.voyageNumber);
    const relatedBls = billsOfLading.filter(b => b.voyageNumber === voy.voyageNumber);
    const history = cutOffHistory.filter(h => h.voyageNumber === voy.voyageNumber);

    return {
      ...voy,
      manifests: relatedManifests,
      billsOfLading: relatedBls,
      cutOffHistory: history,
    };
  }

  async createVoyage(payload, user = 'shipping01') {
    if (!payload.vesselId) {
      throw new Error('Tàu được chọn là bắt buộc');
    }

    const vessel = vessels.find(v => v.id === payload.vesselId);
    if (!vessel) throw new Error('Tàu được chọn không hợp lệ');

    await voyageSync.syncFromDb(voyages, vessels);
    // Mã chuyến theo quy tắc chung (voyageNumber.js); kiểm tra trùng trên cả chuyến của Hãng tàu và chuyến xuất trong DB
    const dbVoyages = (await repo.sequelize.query('SELECT voyage_number FROM export_voyages', { type: QueryTypes.SELECT })).map((r) => r.voyage_number);
    const taken = [...voyages.map((v) => v.voyageNumber), ...dbVoyages].map((no) => String(no || '').toUpperCase());
    let voyageNumber = payload.voyageNumber ? payload.voyageNumber.trim().toUpperCase() : '';
    if (!voyageNumber || (payload.autoGenerate && taken.includes(voyageNumber))) {
      voyageNumber = buildVoyageNumber({ vesselName: vessel.vesselName, eta: payload.eta, pol: payload.pol, pod: payload.pod, taken });
    }
    if (!/^[A-Z0-9][A-Z0-9-]{2,19}$/.test(voyageNumber)) {
      const err = new Error('Mã chuyến tàu chỉ gồm chữ in hoa, số và dấu gạch ngang (3-20 ký tự)');
      err.statusCode = 400;
      throw err;
    }
    if (taken.includes(voyageNumber)) {
      const err = new Error(`Mã chuyến tàu ${voyageNumber} đã tồn tại trong hệ thống`);
      err.statusCode = 409;
      throw err;
    }

    // Mốc thời gian phải do người dùng nhập, đúng thứ tự: VGM ≤ hạ bãi (CY) < ETD, ETA < ETD, hạn chót chưa qua
    const at = (v) => (v ? new Date(String(v).includes('T') ? v : String(v).replace(' ', 'T') + '+07:00') : null);
    const [eta, etd, cy, vgm] = [at(payload.eta), at(payload.etd), at(payload.cyCutOff), at(payload.vgmCutOff)];
    if (![eta, etd, cy, vgm].every((d) => d && !Number.isNaN(d.getTime()))) throw new Error('Cần nhập đủ ETA, ETD, hạn chót hạ bãi và hạn chót nộp VGM');
    if (cy <= new Date() || vgm <= new Date()) throw new Error('Hạn chót hạ bãi và hạn chót nộp VGM phải ở thời điểm sau hiện tại');
    if (vgm > cy) throw new Error('Hạn chót nộp VGM không được sau hạn chót hạ bãi');
    if (cy >= etd) throw new Error('Hạn chót hạ bãi phải trước giờ tàu rời cảng (ETD)');
    if (eta >= etd) throw new Error('Giờ tàu đến (ETA) phải trước giờ tàu rời cảng (ETD)');

    const newVoyage = {
      id: `voy-${Date.now()}`,
      voyageNumber,
      vesselId: vessel.id,
      vesselName: vessel.vesselName,
      pol: payload.pol || 'Cảng Tiên Sa, Đà Nẵng (VNDAD)',
      pod: payload.pod || 'Tokyo, Nhật Bản (JPTYO)',
      eta: payload.eta,
      etd: payload.etd,
      ata: null,
      atd: null,
      cyCutOff: payload.cyCutOff,
      vgmCutOff: payload.vgmCutOff,
      status: payload.status || 'SCHEDULED',
      terminal: payload.terminal || 'Bến số 1 (TS-01) - Cảng Tiên Sa',
      remarks: payload.remarks || '',
      manifestCount: 0,
      containerCount: 0,
      lineKey: await voyageSync.lineKeyOfUsername(user),
    };

    // Chuyến xuất ghi luôn vào danh sách chuyến xuất trong DB (booking / ePort dùng chung)
    newVoyage.dbVoyageId = await voyageSync.createInDb(newVoyage, user);
    voyages.unshift(newVoyage);
    return newVoyage;
  }

  async updateVoyage(id, payload, user = 'shipping01', role = null) {
    const idx = voyages.findIndex(v => v.id === id || v.voyageNumber === id);
    if (idx === -1) throw new Error('Không tìm thấy chuyến tàu');

    const current = voyages[idx];

    // Trạng thái chuyến tàu (cập cảng, làm hàng, rời cảng…) do Điều độ viên (Dispatcher) xác nhận và tự động đồng bộ sang Hãng tàu.
    const isShippingLineRole = role && ['Shipping Line', 'ShippingLine', 'SHIPPING_LINE'].includes(role);
    if (isShippingLineRole && payload.status && payload.status !== current.status) {
      const err = new Error('Trạng thái chuyến tàu do Điều độ viên (Dispatcher) xác nhận; Hãng tàu chỉ xem trạng thái tự động cập nhật.');
      err.statusCode = 403;
      throw err;
    }

    // Ghi nhận lịch sử nếu thay đổi Cut-off
    if (payload.cyCutOff && payload.cyCutOff !== current.cyCutOff) {
      cutOffHistory.unshift({
        id: `coh-${Date.now().toString().slice(-4)}`,
        voyageNumber: current.voyageNumber,
        field: 'CY Cut-off',
        oldValue: current.cyCutOff,
        newValue: payload.cyCutOff,
        reason: payload.updateReason || 'Điều chỉnh kế hoạch tiếp nhận hàng tại bãi',
        updatedBy: user,
        timestamp: new Date().toISOString().replace('T', ' ').slice(0, 19),
      });
    }

    if (payload.vgmCutOff && payload.vgmCutOff !== current.vgmCutOff) {
      cutOffHistory.unshift({
        id: `coh-${Date.now().toString().slice(-4)}`,
        voyageNumber: current.voyageNumber,
        field: 'VGM Cut-off',
        oldValue: current.vgmCutOff,
        newValue: payload.vgmCutOff,
        reason: payload.updateReason || 'Điều chỉnh thời hạn chốt tải trọng',
        updatedBy: user,
        timestamp: new Date().toISOString().replace('T', ' ').slice(0, 19),
      });
    }

    const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16);
    let extraFields = {};
    if (payload.status === 'BERTHED' && !current.ata) {
      extraFields.ata = nowStr;
    }
    if (payload.status === 'DEPARTED' && !current.atd) {
      extraFields.atd = nowStr;
    }

    if (payload.voyageNumber && String(payload.voyageNumber).trim().toUpperCase() !== String(current.voyageNumber).toUpperCase()) {
      throw new Error('Mã chuyến tàu được hệ thống cấp và không thể đổi');
    }
    voyages[idx] = {
      ...current,
      ...payload,
      voyageNumber: current.voyageNumber,
      ...extraFields,
      id: current.id,
      voyageNumber: current.voyageNumber,
    };

    try {
      await voyageSync.updateInDb(voyages[idx]);
    } catch (err) {
      voyages[idx] = current; // DB không nhận mốc giờ mới thì giữ nguyên chuyến
      throw err;
    }

    // Trạng thái do Hãng tàu đặt được ghi vào các bản khai của chuyến để Dispatcher (mọi máy) thấy khi đồng bộ; Dispatcher chỉ xem.
    if (payload.status && payload.status !== current.status) {
      try {
        await repo.sequelize.query(
          `UPDATE shipping_manifests SET payload = jsonb_set(payload, '{vesselStatus}', to_jsonb(CAST(:status AS text)), true)
            WHERE upper(payload->>'voyageNumber') = upper(:voyage)`,
          { replacements: { status: payload.status, voyage: current.voyageNumber } },
        );
      } catch (err) {
        console.warn('[voyage] Không ghi được trạng thái tàu vào bản khai:', err.message);
      }
    }
    return voyages[idx];
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 3. MANIFEST MANAGEMENT
  // ═══════════════════════════════════════════════════════════════════════════
  async getManifests(filters = {}) {
    let result = [...manifests];
    if (filters.voyageNumber) {
      result = result.filter(m => m.voyageNumber === filters.voyageNumber);
    }
    if (filters.status) {
      result = result.filter(m => m.status === filters.status);
    }
    if (filters.direction) {
      result = result.filter(m => m.direction === filters.direction);
    }
    return result;
  }

  async getManifestDetail(id) {
    const billsOfLading = await repo.listBls();
    const mnf = manifests.find(m => m.id === id || m.manifestNumber === id);
    if (!mnf) throw new Error('Không tìm thấy bản khai hàng hóa (Manifest)');

    // 1. Gắn thông tin chi tiết Voyage phục vụ Header đầy đủ
    const voy = voyages.find(v => v.voyageNumber === mnf.voyageNumber);
    const voyageInfo = voy ? {
      voyageNumber: voy.voyageNumber,
      vesselName: voy.vesselName,
      pol: voy.pol,
      pod: voy.pod,
      terminal: voy.terminal,
      eta: voy.eta,
      etd: voy.etd,
      status: voy.status,
    } : null;

    // 2. Thẩm định từng container: chuẩn ISO 6346 (chữ số kiểm tra), số chì (Seal), khối lượng và trạng thái B/L
    const enhancedRecords = (mnf.records || []).map(rec => {
      const isoRes = validateContainerNumberISO(rec.containerNumber);
      const hasSeal = Boolean(rec.sealNumber && rec.sealNumber.trim());
      const hasWeight = Boolean(Number(rec.grossWeightKg) > 0);
      const bl = billsOfLading.find(b => b.blNumber === rec.blNumber);
      const isBlIssued = bl ? (bl.status === 'ISSUED' || bl.status === 'TELEX_RELEASED' || bl.status === 'SURRENDERED') : true;

      const isException = !isoRes.isValid || !hasSeal || !hasWeight || !isBlIssued;
      let reasons = [];
      if (!isoRes.isValid) reasons.push(isoRes.reason);
      if (!hasSeal) reasons.push('Thiếu số chì niêm phong (Seal Number)');
      if (!hasWeight) reasons.push('Chưa khai báo trọng lượng VGM');
      if (!isBlIssued) reasons.push(`Vận đơn ${rec.blNumber} chưa được phát hành chính thức`);

      const matchingBlContainer = bl?.containers?.find(c => c.containerNumber === rec.containerNumber);
      const tempRequired = rec.tempRequired || matchingBlContainer?.tempRequired || (rec.isoType && rec.isoType.includes('RF') ? '-18.0°C' : null);

      return {
        ...rec,
        isIsoValid: isoRes.isValid,
        expectedCheckDigit: isoRes.expectedCheckDigit,
        actualCheckDigit: isoRes.actualCheckDigit,
        status: isException ? 'EXCEPTION' : 'VALID',
        exceptionReason: reasons.length ? reasons.join('; ') : null,
        tempRequired,
        cargoDescription: bl?.cargoDescription || rec.commodity,
      };
    });

    // 3. Gom nhóm theo Vận đơn (B/L) cho cấu trúc bảng phân tầng (Accordion)
    const blMap = {};
    enhancedRecords.forEach(rec => {
      const blNo = rec.blNumber || 'KHONG_CO_BL';
      if (!blMap[blNo]) {
        const blObj = billsOfLading.find(b => b.blNumber === blNo);
        blMap[blNo] = {
          blNumber: blNo,
          shipper: blObj?.shipper || 'Chưa xác định người gửi',
          consignee: blObj?.consignee || 'Chưa xác định người nhận',
          notifyParty: blObj?.notifyParty || 'Như người nhận',
          cargoDescription: blObj?.cargoDescription || rec.commodity || 'Hàng hóa thông thường',
          packageCount: blObj?.packageCount || 1,
          packageUnit: blObj?.packageUnit || 'Kiện',
          grossWeightKg: blObj?.grossWeightKg || 0,
          blType: blObj?.blType || 'SEAWAY_BILL',
          status: blObj?.status || 'ISSUED',
          isIssued: blObj ? (blObj.status === 'ISSUED' || blObj.status === 'TELEX_RELEASED' || blObj.status === 'SURRENDERED') : false,
          containers: [],
        };
      }
      blMap[blNo].containers.push(rec);
    });

    const blGroups = Object.values(blMap);

    // 4. Kiểm tra cảnh báo B/L chưa phát hành trong chuyến tàu
    const voyageBls = billsOfLading.filter(b => b.voyageNumber === mnf.voyageNumber);
    const hasUnissuedBls = voyageBls.some(b => b.status === 'DRAFT');

    const validContainersCount = enhancedRecords.filter(r => r.status === 'VALID').length;
    const exceptionContainersCount = enhancedRecords.filter(r => r.status === 'EXCEPTION').length;

    const updatedStatus = exceptionContainersCount > 0 
      ? 'EXCEPTION' 
      : (mnf.status === 'RECONCILED' ? 'RECONCILED' : 'VALIDATED');

    return {
      ...mnf,
      status: updatedStatus,
      records: enhancedRecords,
      blGroups,
      voyageInfo,
      hasUnissuedBls,
      validContainersCount,
      exceptionContainersCount,
    };
  }

  // Lấy danh sách Vận đơn (B/L) ứng viên cho chuyến tàu (dùng cho tạo manifest xuất khẩu tự động)
  async getCandidateBlsForVoyage(voyageNumber) {
    const billsOfLading = await repo.listBls();
    if (!voyageNumber) return { candidateBls: [], totalContainers: 0, hasUnissuedBls: false };
    const matchedBls = billsOfLading.filter(b => b.voyageNumber === voyageNumber);
    const voy = voyages.find(v => v.voyageNumber === voyageNumber);

    let totalContainers = 0;
    let totalGrossWeight = 0;
    const containers = [];

    matchedBls.forEach(bl => {
      const isIssued = bl.status === 'ISSUED' || bl.status === 'TELEX_RELEASED' || bl.status === 'SURRENDERED';
      (bl.containers || []).forEach(c => {
        totalContainers++;
        const gross = Number(c.grossWeightKg) || 0;
        totalGrossWeight += gross;
        const isReefer = (c.isoType && c.isoType.includes('RF')) || c.cargoType === 'REEFER';
        const isDangerous = c.cargoType === 'DANGEROUS' || Boolean(c.unNumber || c.dgClass);
        const isOog = (c.isoType && (c.isoType.includes('FR') || c.isoType.includes('OT'))) || c.cargoType === 'OOG';
        const isConditional = c.cargoType === 'CONDITIONAL' || Boolean(c.quarantineType);

        containers.push({
          containerNumber: c.containerNumber,
          isoType: c.isoType || '40HC',
          sealNumber: c.sealNumber || '',
          grossWeightKg: gross,
          tempRequired: c.tempRequired || (isReefer ? '-18.0°C' : null),
          ventilation: c.ventilation || (isReefer ? '25 CBM/h' : null),
          humidity: c.humidity || (isReefer ? '85% RH' : null),
          unNumber: c.unNumber || (isDangerous ? 'UN 1993' : null),
          dgClass: c.dgClass || (isDangerous ? 'Class 3' : null),
          packingGroup: c.packingGroup || (isDangerous ? 'PG II' : null),
          flashPoint: c.flashPoint || (isDangerous ? '23°C' : null),
          hasDgd: c.hasDgd !== undefined ? c.hasDgd : isDangerous,
          dgdFile: c.dgdFile || (isDangerous ? 'DGD_Signed_IMO.pdf' : null),
          hasMsds: c.hasMsds !== undefined ? c.hasMsds : isDangerous,
          msdsFile: c.msdsFile || (isDangerous ? 'MSDS_Chemical_Safety.pdf' : null),
          overHeightCm: c.overHeightCm || null,
          overWidthCm: c.overWidthCm || null,
          dimensions: c.dimensions || null,
          quarantineType: c.quarantineType || null,
          certificateNo: c.certificateNo || null,
          blNumber: bl.blNumber,
          commodity: bl.cargoDescription || 'Hàng hóa theo vận đơn',
          cargoType: isDangerous ? 'DANGEROUS' : isReefer ? 'REEFER' : isOog ? 'OOG' : isConditional ? 'CONDITIONAL' : (c.cargoType || 'GENERAL'),
          shipper: bl.shipper,
          consignee: bl.consignee,
          packageCount: bl.packageCount,
          packageUnit: bl.packageUnit,
          isBlIssued: isIssued,
          blStatus: bl.status,
        });
      });
    });

    const hasUnissuedBls = matchedBls.some(b => b.status === 'DRAFT' || b.status === 'CANCELLED');

    // Kiểm tra xem chuyến tàu đã có manifest chưa
    const existingManifests = manifests.filter(m => m.voyageNumber === voyageNumber);

    return {
      voyageNumber,
      voyageInfo: voy ? {
        voyageNumber: voy.voyageNumber,
        vesselName: voy.vesselName,
        pol: voy.pol,
        pod: voy.pod,
        terminal: voy.terminal,
        eta: voy.eta,
        etd: voy.etd,
        cyCutOff: voy.cyCutOff,
        vgmCutOff: voy.vgmCutOff,
        status: voy.status,
      } : null,
      blCount: matchedBls.length,
      candidateBls: matchedBls,
      totalContainers,
      totalGrossWeight,
      hasUnissuedBls,
      existingManifestsCount: existingManifests.length,
      existingManifest: existingManifests[0] || null,
      containers,
    };
  }

  async createManifest(payload, user = 'shipping01') {
    const billsOfLading = await repo.listBls();
    const inputRecords = payload.records || payload.containers || [];
    if (!payload.voyageNumber || !inputRecords.length) {
      throw new Error('Chuyến tàu và danh sách container là bắt buộc');
    }

    const voy = voyages.find(v => v.voyageNumber === payload.voyageNumber);
    const direction = payload.direction || 'EXPORT';
    const isDraft = payload.status === 'DRAFT' || payload.isDraft === true;

    // Kiểm tra khai trùng cho cùng chuyến tàu và hướng khai
    const existingIndex = manifests.findIndex(
      m => m.voyageNumber === payload.voyageNumber && m.direction === direction
    );
    const existing = existingIndex !== -1 ? manifests[existingIndex] : null;

    if (existing && !payload.isAmendment && !payload.allowOverwrite) {
      if (existing.status !== 'DRAFT') {
        throw new Error(
          `Chuyến tàu ${payload.voyageNumber} hướng ${direction === 'EXPORT' ? 'Xuất khẩu' : 'Nhập khẩu'} đã có bản khai ${existing.manifestNumber} (${existing.status}). Vui lòng chọn "Tạo bản khai điều chỉnh (Amendment)" hoặc cập nhật bản khai cũ.`
        );
      }
    }

    // Đếm và phát hiện trùng lặp container trong cùng đợt khai
    const seenContainers = new Set();
    const duplicateContainers = new Set();
    inputRecords.forEach(r => {
      const cNo = (r.containerNumber || '').toUpperCase().trim();
      if (cNo) {
        if (seenContainers.has(cNo)) duplicateContainers.add(cNo);
        seenContainers.add(cNo);
      }
    });

    let totalWeight = 0;
    const records = inputRecords.map((r, i) => {
      const gross = Number(r.grossWeightKg) || 0;
      totalWeight += gross;
      const cNo = (r.containerNumber || '').toUpperCase().trim();

      // Kiểm tra ISO 6346 với chữ số kiểm tra
      const isoRes = validateContainerNumberISO(cNo);
      const hasSeal = Boolean(r.sealNumber && r.sealNumber.trim());
      const hasWeight = gross > 0 && gross <= 36000;
      const bl = billsOfLading.find(b => b.blNumber === r.blNumber);
      const isBlIssued = bl ? (bl.status === 'ISSUED' || bl.status === 'TELEX_RELEASED' || bl.status === 'SURRENDERED') : true;
      const isDuplicate = duplicateContainers.has(cNo);

      const isReefer = (r.isoType && r.isoType.includes('RF')) || r.cargoType === 'REEFER';
      const hasTemp = !isReefer || Boolean(r.tempRequired && r.tempRequired.trim());

      const isDangerous = r.cargoType === 'DANGEROUS' || Boolean(r.unNumber || r.dgClass);
      const hasDgInfo = !isDangerous || Boolean(r.unNumber && r.dgClass);
      const hasDgd = !isDangerous || Boolean(r.hasDgd || r.dgdFile);
      const hasMsds = !isDangerous || Boolean(r.hasMsds || r.msdsFile);

      const isOog = (r.isoType && (r.isoType.includes('FR') || r.isoType.includes('OT'))) || r.cargoType === 'OOG';
      const hasOogDims = !isOog || Boolean(r.overHeightCm || r.overWidthCm || r.dimensions);

      const isConditional = r.cargoType === 'CONDITIONAL' || Boolean(r.quarantineType);
      const hasCert = !isConditional || Boolean(r.certificateNo);

      let reasons = [];
      if (!isoRes.isValid) reasons.push(isoRes.reason);
      if (isDuplicate) reasons.push(`Trùng lặp số container ${cNo} trong đợt khai`);
      if (!hasSeal) reasons.push('Thiếu số chì niêm phong (Seal Number)');
      if (!hasWeight) reasons.push(gross <= 0 ? 'Chưa khai báo trọng lượng VGM' : 'Khối lượng vượt tải trọng cho phép (> 36.000 kg)');
      if (!isBlIssued) reasons.push(`Vận đơn ${r.blNumber} chưa được phát hành chính thức`);
      if (!hasTemp) reasons.push('Container lạnh bắt buộc có nhiệt độ cài đặt (Set Temperature)');
      if (isDangerous && !hasDgInfo) reasons.push('Hàng nguy hiểm bắt buộc khai báo Mã UN và Phân nhóm IMO');
      if (isDangerous && (!hasDgd || !hasMsds)) reasons.push('Hàng nguy hiểm bắt buộc nộp Bản khai DGD và Giấy an toàn hóa chất (MSDS)');
      if (isOog && !hasOogDims) reasons.push('Hàng quá khổ (OOG) bắt buộc có thông số kích thước vượt khổ');
      if (isConditional && !hasCert) reasons.push('Hàng có điều kiện bắt buộc có Số giấy chứng nhận kiểm dịch / hun trùng');

      const isException = reasons.length > 0;

      return {
        id: `rec-${Date.now()}-${i}`,
        containerNumber: cNo,
        isoType: r.isoType || '40HC',
        sealNumber: (r.sealNumber || '').trim(),
        grossWeightKg: gross,
        // Thông số hàng lạnh
        tempRequired: r.tempRequired || (isReefer ? '-18.0°C' : null),
        ventilation: r.ventilation || (isReefer ? '25 CBM/h' : null),
        humidity: r.humidity || (isReefer ? '85% RH' : null),
        // Thông số hàng nguy hiểm
        unNumber: r.unNumber || (isDangerous ? 'UN 1993' : null),
        dgClass: r.dgClass || (isDangerous ? 'Class 3' : null),
        packingGroup: r.packingGroup || (isDangerous ? 'PG II' : null),
        flashPoint: r.flashPoint || (isDangerous ? '23°C' : null),
        hasDgd: Boolean(r.hasDgd || r.dgdFile),
        dgdFile: r.dgdFile || (isDangerous && r.hasDgd !== false ? 'DGD_Signed_IMO.pdf' : null),
        hasMsds: Boolean(r.hasMsds || r.msdsFile),
        msdsFile: r.msdsFile || (isDangerous && r.hasMsds !== false ? 'MSDS_Chemical_Safety.pdf' : null),
        // Thông số hàng quá khổ
        overHeightCm: Number(r.overHeightCm) || (isOog ? 45 : null),
        overWidthCm: Number(r.overWidthCm) || (isOog ? 30 : null),
        overLengthCm: Number(r.overLengthCm) || null,
        dimensions: r.dimensions || (isOog ? '12.2m x 2.85m x 3.05m' : null),
        // Thông số hàng có điều kiện
        quarantineType: r.quarantineType || (isConditional ? 'Kiểm dịch thực vật' : null),
        certificateNo: r.certificateNo || (isConditional ? 'KDTV-DAD-2026-88' : null),
        blNumber: (r.blNumber || '').trim(),
        commodity: r.commodity || (bl ? bl.cargoDescription : 'Hàng hóa thông thường'),
        cargoType: isDangerous ? 'DANGEROUS' : isReefer ? 'REEFER' : isOog ? 'OOG' : isConditional ? 'CONDITIONAL' : (r.cargoType || 'GENERAL'),
        shipper: r.shipper || (bl ? bl.shipper : null),
        consignee: r.consignee || (bl ? bl.consignee : null),
        packageCount: r.packageCount || (bl ? bl.packageCount : null),
        packageUnit: r.packageUnit || (bl ? bl.packageUnit : null),
        status: isException ? 'EXCEPTION' : 'VALID',
        exceptionReason: reasons.length ? reasons.join('; ') : null,
        isIsoValid: isoRes.isValid,
        expectedCheckDigit: isoRes.expectedCheckDigit,
        actualCheckDigit: isoRes.actualCheckDigit,
      };
    });

    const hasExceptions = records.some(r => r.status === 'EXCEPTION');
    const exceptionsCount = records.filter(r => r.status === 'EXCEPTION').length;

    let targetStatus = 'VALIDATED';
    if (isDraft) {
      targetStatus = 'DRAFT';
    } else if (hasExceptions) {
      targetStatus = 'EXCEPTION';
    } else {
      targetStatus = 'SUBMITTED';
    }

    let manifestNumber = `MNF-2026-${(manifests.length + 1).toString().padStart(3, '0')}`;
    let version = 1;
    let history = [
      {
        action: isDraft ? 'CREATED_DRAFT' : 'SUBMITTED',
        by: user,
        timestamp: new Date().toISOString().replace('T', ' ').slice(0, 19),
        note: isDraft ? 'Lưu bản nháp manifest' : 'Nộp chính thức bản khai sang cảng',
      }
    ];

    if (existing) {
      if (existing.status === 'DRAFT' || payload.allowOverwrite) {
        // Cập nhật bản nháp cũ
        existing.records = records;
        existing.totalContainers = records.length;
        existing.totalGrossWeightKg = totalWeight;
        existing.status = targetStatus;
        existing.exceptionsCount = exceptionsCount;
        existing.updatedAt = new Date().toISOString().replace('T', ' ').slice(0, 19);
        existing.history = existing.history || [];
        existing.history.push({
          action: isDraft ? 'UPDATED_DRAFT' : 'SUBMITTED_FROM_DRAFT',
          by: user,
          timestamp: new Date().toISOString().replace('T', ' ').slice(0, 19),
          note: isDraft ? 'Cập nhật lại bản nháp' : 'Chính thức nộp bản khai từ bản nháp',
        });
        return existing;
      } else if (payload.isAmendment) {
        manifestNumber = `${existing.manifestNumber}-AMD${(existing.version || 1) + 1}`;
        version = (existing.version || 1) + 1;
        history.push({
          action: 'AMENDMENT',
          by: user,
          timestamp: new Date().toISOString().replace('T', ' ').slice(0, 19),
          note: `Bản khai sửa đổi phiên bản ${version} thay thế cho ${existing.manifestNumber}`,
        });
      }
    }

    const newManifest = {
      id: `mnf-${Date.now()}`,
      manifestNumber,
      version,
      voyageNumber: voy ? voy.voyageNumber : payload.voyageNumber,
      vesselName: voy ? voy.vesselName : 'Vessel',
      direction,
      totalContainers: records.length,
      totalGrossWeightKg: totalWeight,
      status: targetStatus,
      submittedAt: new Date().toISOString().replace('T', ' ').slice(0, 19),
      submittedBy: user,
      validatedAt: isDraft ? null : new Date().toISOString().replace('T', ' ').slice(0, 19),
      reconciledAt: null,
      reconciliationStatus: 'PENDING',
      exceptionsCount,
      history,
      records,
    };

    manifests.unshift(newManifest);
    return newManifest;
  }

  async resolveManifestException(manifestId, recordId, updatedData, user = 'shipping01') {
    const billsOfLading = await repo.listBls();
    const mnf = manifests.find(m => m.id === manifestId || m.manifestNumber === manifestId);
    if (!mnf) throw new Error('Không tìm thấy Manifest');

    const rec = mnf.records.find(r => r.id === recordId);
    if (!rec) throw new Error('Không tìm thấy bản ghi container trong Manifest');

    // Cập nhật thông tin sửa đổi
    if (updatedData.cargoType) rec.cargoType = updatedData.cargoType;
    if (updatedData.containerNumber) rec.containerNumber = updatedData.containerNumber.toUpperCase().trim();
    if (updatedData.sealNumber !== undefined) rec.sealNumber = updatedData.sealNumber.trim();
    if (updatedData.grossWeightKg) rec.grossWeightKg = Number(updatedData.grossWeightKg);
    if (updatedData.blNumber) rec.blNumber = updatedData.blNumber.trim();
    if (updatedData.tempRequired !== undefined) rec.tempRequired = updatedData.tempRequired;
    if (updatedData.ventilation !== undefined) rec.ventilation = updatedData.ventilation;
    if (updatedData.humidity !== undefined) rec.humidity = updatedData.humidity;
    if (updatedData.unNumber !== undefined) rec.unNumber = updatedData.unNumber;
    if (updatedData.dgClass !== undefined) rec.dgClass = updatedData.dgClass;
    if (updatedData.hasDgd !== undefined) {
      rec.hasDgd = Boolean(updatedData.hasDgd);
      if (rec.hasDgd && !rec.dgdFile) rec.dgdFile = 'DGD_Signed_IMO.pdf';
    }
    if (updatedData.dgdFile !== undefined) rec.dgdFile = updatedData.dgdFile;
    if (updatedData.hasMsds !== undefined) {
      rec.hasMsds = Boolean(updatedData.hasMsds);
      if (rec.hasMsds && !rec.msdsFile) rec.msdsFile = 'MSDS_Chemical_Safety.pdf';
    }
    if (updatedData.msdsFile !== undefined) rec.msdsFile = updatedData.msdsFile;
    if (updatedData.overHeightCm !== undefined) rec.overHeightCm = Number(updatedData.overHeightCm);
    if (updatedData.overWidthCm !== undefined) rec.overWidthCm = Number(updatedData.overWidthCm);
    if (updatedData.dimensions !== undefined) rec.dimensions = updatedData.dimensions;
    if (updatedData.quarantineType !== undefined) rec.quarantineType = updatedData.quarantineType;
    if (updatedData.certificateNo !== undefined) rec.certificateNo = updatedData.certificateNo;

    // Kiểm tra lại toàn diện ISO 6346, Seal, VGM, B/L, DG và Hàng đặc thù
    const isoRes = validateContainerNumberISO(rec.containerNumber);
    const hasSeal = Boolean(rec.sealNumber && rec.sealNumber.trim());
    const hasWeight = Boolean(Number(rec.grossWeightKg) > 0);
    const bl = billsOfLading.find(b => b.blNumber === rec.blNumber);
    const isBlIssued = bl ? (bl.status === 'ISSUED' || bl.status === 'TELEX_RELEASED' || bl.status === 'SURRENDERED') : true;

    const isReefer = (rec.isoType && rec.isoType.includes('RF')) || rec.cargoType === 'REEFER';
    const hasTemp = !isReefer || Boolean(rec.tempRequired && rec.tempRequired.trim());

    const isDangerous = rec.cargoType === 'DANGEROUS' || rec.cargoType === 'DG' || Boolean(rec.unNumber || rec.dgClass);
    const hasDgInfo = !isDangerous || Boolean(rec.unNumber && rec.dgClass);
    const hasDgd = !isDangerous || Boolean(rec.hasDgd || rec.dgdFile);
    const hasMsds = !isDangerous || Boolean(rec.hasMsds || rec.msdsFile);

    const isOog = (rec.isoType && (rec.isoType.includes('FR') || rec.isoType.includes('OT'))) || rec.cargoType === 'OOG';
    const hasOogDims = !isOog || Boolean(rec.overHeightCm || rec.overWidthCm || rec.dimensions);

    const isConditional = rec.cargoType === 'CONDITIONAL' || Boolean(rec.quarantineType);
    const hasCert = !isConditional || Boolean(rec.certificateNo);

    let reasons = [];
    if (!isoRes.isValid) reasons.push(isoRes.reason);
    if (!hasSeal) reasons.push('Thiếu số chì niêm phong (Seal Number)');
    if (!hasWeight) reasons.push('Chưa khai báo trọng lượng VGM');
    if (!isBlIssued) reasons.push(`Vận đơn ${rec.blNumber} chưa được phát hành chính thức`);
    if (!hasTemp) reasons.push('Container lạnh bắt buộc có nhiệt độ cài đặt');
    if (isDangerous && !hasDgInfo) reasons.push('Hàng nguy hiểm bắt buộc có Mã UN và Phân nhóm IMO');
    if (isDangerous && (!hasDgd || !hasMsds)) reasons.push('Hàng nguy hiểm bắt buộc nộp Bản khai DGD và Giấy an toàn hóa chất (MSDS)');
    if (isOog && !hasOogDims) reasons.push('Hàng quá khổ (OOG) bắt buộc có thông số kích thước vượt khổ');
    if (isConditional && !hasCert) reasons.push('Hàng có điều kiện bắt buộc có Số giấy chứng nhận kiểm dịch / hun trùng');

    const isException = reasons.length > 0;
    rec.status = isException ? 'EXCEPTION' : 'VALID';
    rec.exceptionReason = reasons.length ? reasons.join('; ') : null;

    // Đánh giá lại tổng thể Manifest
    const remainingExceptions = mnf.records.filter(r => r.status === 'EXCEPTION').length;
    mnf.exceptionsCount = remainingExceptions;
    if (remainingExceptions === 0) {
      mnf.status = 'VALIDATED';
    } else {
      mnf.status = 'EXCEPTION';
    }

    return await this.getManifestDetail(manifestId);
  }

  async reconcileManifest(manifestId) {
    const mnf = manifests.find(m => m.id === manifestId || m.manifestNumber === manifestId);
    if (!mnf) throw new Error('Không tìm thấy Manifest');

    const TOLERANCE_KG = 100; // Ngưỡng dung sai trạm cân Cảng cho phép: ±100 kg

    let portReceivedCount = 0;
    let matchedCount = 0;
    let mismatchedCount = 0;
    let pendingPortCount = 0;

    const reconciliationDetails = mnf.records.map(rec => {
      const portRec = portReconciliationRecords.find(p => p.containerNumber === rec.containerNumber);
      
      // Nếu container chưa qua cổng hoặc chưa có dữ liệu cân/seal từ cảng
      const isGateCompleted = portRec && portRec.portStatus === 'GATE_IN_COMPLETED' && portRec.portGateInTime;
      if (!isGateCompleted) {
        pendingPortCount++;
        return {
          containerNumber: rec.containerNumber,
          manifestWeight: rec.grossWeightKg,
          manifestSeal: rec.sealNumber,
          portWeight: null,
          portSeal: null,
          portGateInTime: null,
          status: 'PENDING_PORT',
          statusText: 'Chờ cảng (Chưa qua cổng)',
          isMatched: false,
          isPending: true,
          weightDiff: null,
          notes: 'Xe chưa hoàn tất thủ tục hạ bãi qua cổng Cảng Tiên Sa',
        };
      }

      portReceivedCount++;
      const weightDiff = Math.abs(rec.grossWeightKg - portRec.portGrossWeightKg);
      const isWeightAcceptable = weightDiff <= TOLERANCE_KG;
      const isSealMatch = rec.sealNumber === portRec.portSealNumber;

      if (isWeightAcceptable && isSealMatch) {
        matchedCount++;
        const diffNote = weightDiff === 0 
          ? 'Khớp tuyệt đối 100%' 
          : `Lệch ${weightDiff} kg (nằm trong ngưỡng dung sai ±${TOLERANCE_KG} kg)`;
        return {
          containerNumber: rec.containerNumber,
          manifestWeight: rec.grossWeightKg,
          manifestSeal: rec.sealNumber,
          portWeight: portRec.portGrossWeightKg,
          portSeal: portRec.portSealNumber,
          portGateInTime: portRec.portGateInTime,
          status: 'MATCHED',
          statusText: 'Khớp 100%',
          isMatched: true,
          isPending: false,
          weightDiff,
          notes: `Số seal trùng khớp; Trọng lượng VGM ${diffNote}`,
        };
      } else {
        mismatchedCount++;
        let reason = [];
        if (!isSealMatch) reason.push(`Sai lệch số seal (Bản khai: ${rec.sealNumber} ≠ Cảng: ${portRec.portSealNumber || 'Chưa ghi nhận'})`);
        if (!isWeightAcceptable) reason.push(`Sai lệch trọng lượng vượt ngưỡng (Chênh lệch: ${weightDiff} kg > ${TOLERANCE_KG} kg)`);
        return {
          containerNumber: rec.containerNumber,
          manifestWeight: rec.grossWeightKg,
          manifestSeal: rec.sealNumber,
          portWeight: portRec.portGrossWeightKg,
          portSeal: portRec.portSealNumber,
          portGateInTime: portRec.portGateInTime,
          status: 'MISMATCHED',
          statusText: 'Lệch số liệu',
          isMatched: false,
          isPending: false,
          weightDiff,
          notes: reason.join('; '),
        };
      }
    });

    const matchPercentage = portReceivedCount > 0 
      ? Math.round((matchedCount / portReceivedCount) * 100) 
      : 0;

    const summary = {
      totalContainers: mnf.records.length,
      portReceivedCount,
      pendingPortCount,
      matchedCount,
      mismatchedCount,
      matchPercentage,
      toleranceKg: TOLERANCE_KG,
    };

    const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
    mnf.reconciledAt = now;
    mnf.sentToPortAt = mnf.sentToPortAt || now;
    mnf.sentToPort = true;
    mnf.portSyncStatus = 'RECEIVED_BY_PORT';
    mnf.reconciliationStatus = (mismatchedCount === 0 && portReceivedCount > 0) ? 'MATCHED' : (mismatchedCount > 0 ? 'MISMATCHED' : 'PENDING');
    if (mismatchedCount === 0 && portReceivedCount === mnf.records.length) {
      mnf.status = 'RECONCILED';
    } else {
      mnf.status = 'SENT_TO_PORT';
    }

    return {
      manifestId: mnf.id,
      manifestNumber: mnf.manifestNumber,
      sentToPortAt: mnf.sentToPortAt,
      summary,
      matchPercentage,
      reconciliationDetails,
    };
  }

  async sendManifestToPort(manifestId) {
    const mnf = manifests.find(m => m.id === manifestId || m.manifestNumber === manifestId);
    if (!mnf) throw new Error('Không tìm thấy Manifest');

    const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
    mnf.sentToPort = true;
    mnf.sentToPortAt = now;
    mnf.status = 'SENT_TO_PORT';
    mnf.portSyncStatus = 'RECEIVED_BY_PORT';

    // Thực hiện tự động đối soát số liệu cân và seal
    const recon = await this.reconcileManifest(manifestId);

    const voy = voyages.find(v => v.voyageNumber === mnf.voyageNumber);

    return {
      success: true,
      manifestId: mnf.id,
      manifestNumber: mnf.manifestNumber,
      vesselName: voy?.vesselName || mnf.vesselName || 'EVER ENVOY',
      voyageNumber: mnf.voyageNumber,
      direction: mnf.direction,
      totalContainers: mnf.records?.length || 0,
      sentToPortAt: now,
      status: 'SENT_TO_PORT',
      message: 'Đã gửi dữ liệu Bản khai hàng hóa (Manifest) cho Cảng Tiên Sa thành công. Dữ liệu đã sẵn sàng để đối soát tại Gate Booking.',
      summary: recon.summary,
      matchPercentage: recon.matchPercentage,
      reconciliationDetails: recon.reconciliationDetails,
    };
  }

  async getSyncedManifests() {
    return manifests
      .filter(m => m.sentToPort || m.sentToPortAt || m.status === 'SENT_TO_PORT' || m.status === 'RECONCILED')
      .map(m => {
        const voy = voyages.find(v => v.voyageNumber === m.voyageNumber);
        return {
          id: m.id,
          manifestNumber: m.manifestNumber,
          voyageNumber: m.voyageNumber,
          vesselName: voy?.vesselName || m.vesselName || 'Tàu biển quốc tế',
          direction: m.direction,
          totalContainers: m.records?.length || 0,
          sentToPortAt: m.sentToPortAt || m.reconciledAt,
          status: m.status,
          containers: (m.records || []).map(r => ({
            containerNumber: r.containerNumber,
            sealNumber: r.sealNumber,
            grossWeightKg: r.grossWeightKg,
            blNumber: r.blNumber,
            isoType: r.isoType,
          })),
        };
      });
  }

  async lookupContainerManifest(containerNo) {
    if (!containerNo) return { found: false, message: 'Số container không hợp lệ' };
    const cleanNo = containerNo.trim().toUpperCase();

    for (const mnf of manifests) {
      const rec = (mnf.records || []).find(r => r.containerNumber?.trim().toUpperCase() === cleanNo);
      if (rec) {
        const voy = voyages.find(v => v.voyageNumber === mnf.voyageNumber);
        const isSent = Boolean(mnf.sentToPort || mnf.sentToPortAt || mnf.status === 'SENT_TO_PORT' || mnf.status === 'RECONCILED');
        return {
          found: true,
          manifestId: mnf.id,
          manifestNumber: mnf.manifestNumber,
          direction: mnf.direction,
          vesselName: voy?.vesselName || mnf.vesselName || 'EVER ENVOY',
          voyageNumber: mnf.voyageNumber,
          containerNumber: rec.containerNumber,
          sealNumber: rec.sealNumber,
          grossWeightKg: rec.grossWeightKg,
          isoType: rec.isoType,
          blNumber: rec.blNumber,
          cargoDescription: rec.cargoDescription || rec.commodity,
          sentToPort: isSent,
          sentToPortAt: mnf.sentToPortAt || mnf.reconciledAt || null,
          status: isSent ? 'SENT_TO_PORT' : mnf.status,
        };
      }
    }
    return { found: false, message: 'Container chưa nằm trong Bản khai hàng hóa nào của hãng tàu' };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 4. BILL OF LADING (B/L) MANAGEMENT
  // ═══════════════════════════════════════════════════════════════════════════
  async getBillsOfLading(filters = {}) {
    const [bls, edos] = await Promise.all([repo.listBls(), repo.listDos()]);
    let result = bls.map(b => attachEdo(b, edos));
    if (filters.status) {
      result = result.filter(b => b.status === filters.status);
    }
    if (filters.voyageNumber) {
      result = result.filter(b => b.voyageNumber === filters.voyageNumber);
    }
    if (filters.search) {
      const q = filters.search.trim().toLowerCase();
      result = result.filter(
        b => (b.blNumber || '').toLowerCase().includes(q) ||
             (b.shipper || '').toLowerCase().includes(q) ||
             (b.consignee || '').toLowerCase().includes(q) ||
             (b.containers && b.containers.some(c => (c.containerNumber || '').toLowerCase().includes(q)))
      );
    }
    return result;
  }

  async getBillOfLadingDetail(id) {
    const bl = await repo.findBl(id);
    if (!bl) throw new Error('Không tìm thấy Vận đơn (Bill of Lading)');
    const edos = await repo.listDos();
    return { ...attachEdo(bl, edos), containers: bl.containers || [] };
  }

  // Lấy danh sách Hướng dẫn gửi hàng (SI) phục vụ tạo B/L xuất khẩu
  async getShippingInstructions(filters = {}) {
    let result = [...shippingInstructions];
    if (filters.voyageNumber) {
      result = result.filter(s => s.voyageNumber === filters.voyageNumber);
    }
    if (filters.search) {
      const q = filters.search.trim().toLowerCase();
      result = result.filter(
        s => s.siNumber.toLowerCase().includes(q) ||
             s.shipper.toLowerCase().includes(q) ||
             s.consignee.toLowerCase().includes(q) ||
             s.bookingNumber.toLowerCase().includes(q)
      );
    }
    return result;
  }

  async createBillOfLading(payload, user = 'shipping01') {
    const direction = payload.direction === 'EXPORT' ? 'EXPORT' : 'IMPORT';

    // 1. Kiểm tra bắt buộc Người nhận hàng (Consignee *)
    if (!payload.consignee || !payload.consignee.trim()) {
      throw new Error('Người nhận hàng (Consignee) là thông tin bắt buộc có dấu * làm căn cứ pháp lý giải phóng hàng hóa');
    }

    // 2. Xử lý số vận đơn: Nhập khẩu yêu cầu nhập (hoặc lấy từ Manifest), Xuất khẩu do hệ thống sinh
    let blNumber = (payload.blNumber || '').trim().toUpperCase();
    if (direction === 'EXPORT') {
      if (!blNumber || blNumber.startsWith('AUTO') || blNumber === 'HỆ THỐNG TỰ SINH') {
        blNumber = `BL-EXP-DAD-${new Date().getFullYear().toString().slice(-2)}${String(new Date().getMonth() + 1).padStart(2, '0')}-${Math.floor(1000 + Math.random() * 9000)}`;
      }
    } else {
      // Chiều nhập khẩu bắt buộc có số B/L từ chứng từ gốc cảng đi
      if (!blNumber) {
        throw new Error('Vui lòng nhập số vận đơn B/L cho hàng nhập khẩu (số B/L do hãng tàu tại cảng đi cấp)');
      }
    }

    const billsOfLading = await repo.listBls();
    if (billsOfLading.some(b => repo.norm(b.blNumber) === repo.norm(blNumber) && b.status !== 'CANCELLED')) {
      throw new Error(`Số vận đơn ${blNumber} đã tồn tại trong hệ thống`);
    }

    // 3. Lấy thông tin chuyến tàu & kiểm tra xung đột container
    const voyageNo = payload.voyageNumber || 'EG-2605W';
    const voy = voyages.find(v => v.voyageNumber === voyageNo);
    const vesselName = payload.vesselName || voy?.vesselName || 'EVER GLORY';
    const pol = payload.pol || (voy ? voy.pol : (direction === 'EXPORT' ? 'Cảng Tiên Sa, Đà Nẵng (VNDAD)' : 'Yokohama, Nhật Bản (JPYOK)'));
    const pod = payload.pod || (voy ? voy.pod : (direction === 'EXPORT' ? 'Tokyo, Nhật Bản (JPTYO)' : 'Cảng Tiên Sa, Đà Nẵng (VNDAD)'));

    // Kiểm tra quy tắc: Một container chỉ thuộc một B/L trong cùng một chuyến tàu
    const containers = Array.isArray(payload.containers) ? payload.containers : [];
    if (containers.length > 0) {
      const activeBlsInVoyage = billsOfLading.filter(b =>
        b.voyageNumber === voyageNo &&
        b.status !== 'CANCELLED' &&
        b.blNumber?.toUpperCase() !== blNumber.toUpperCase()
      );
      for (const cont of containers) {
        const cNo = (cont.containerNumber || '').trim().toUpperCase();
        if (!cNo) continue;
        const dupBl = activeBlsInVoyage.find(b => (b.containers || []).some(bc => (bc.containerNumber || '').trim().toUpperCase() === cNo));
        if (dupBl) {
          throw new Error(`Xung đột container: Container ${cNo} đã thuộc vận đơn ${dupBl.blNumber} trong cùng chuyến tàu ${voyageNo}. Theo quy tắc hàng hải quốc tế, một container chỉ thuộc duy nhất một B/L trong cùng một chuyến.`);
        }
      }

      // Kiểm tra container đã có lệnh dịch vụ ePort hoặc booking khác chưa hoàn tất hay chưa
      const containerNumbers = [...new Set(containers.map(c => (c.containerNumber || '').trim().toUpperCase()).filter(Boolean))];
      if (containerNumbers.length > 0 && repo.sequelize) {
        const eportBusy = await repo.sequelize.query(
          `SELECT DISTINCT ON (UPPER(cs->>'containerNumber'))
                  UPPER(cs->>'containerNumber') AS "containerNumber",
                  COALESCE(r2.number, d2.number, 'lệnh dịch vụ') AS "referenceCode"
           FROM eport_service_drafts d2
           JOIN eport_service_order_states o2 ON o2.draft_id = d2.id
           LEFT JOIN eport_service_registrations r2 ON r2.draft_id = d2.id
           CROSS JOIN LATERAL jsonb_array_elements(COALESCE(d2.container_snapshots, '[]'::jsonb)) cs
           WHERE UPPER(cs->>'containerNumber') IN (:numbers)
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
          { replacements: { numbers: containerNumbers }, type: QueryTypes.SELECT },
        ).catch(err => (err?.original?.code === '42P01' || err?.parent?.code === '42P01' ? [] : Promise.reject(err)));

        if (eportBusy.length > 0) {
          const msg = eportBusy
            .map(row => `${row.containerNumber}: container đang có lệnh dịch vụ ${row.referenceCode} chưa hoàn tất (chưa được hủy hoặc chưa giao xong). Không thể thêm vào vận đơn mới trước khi lệnh cũ hoàn tất hoặc bị hủy.`)
            .join('\n');
          const err = new Error(msg);
          err.statusCode = 409;
          throw err;
        }

        const bookingBusy = await repo.sequelize.query(
          `SELECT DISTINCT ON (UPPER(ct.container_no))
                  UPPER(ct.container_no) AS "containerNumber",
                  COALESCE(bk.booking_code, bk.id::text) AS "referenceCode"
           FROM booking_containers bc
           JOIN bookings bk ON bk.id = bc.booking_id
           JOIN containers ct ON ct.id = bc.container_id
           WHERE UPPER(ct.container_no) IN (:numbers)
             AND bk.status::text IN ('pending', 'approved', 'ready', 'checked_in')
           ORDER BY UPPER(ct.container_no), bk.created_at DESC`,
          { replacements: { numbers: containerNumbers }, type: QueryTypes.SELECT },
        ).catch(err => (err?.original?.code === '42P01' || err?.parent?.code === '42P01' ? [] : Promise.reject(err)));

        if (bookingBusy.length > 0) {
          const msg = bookingBusy
            .map(row => `${row.containerNumber}: container đang thuộc booking ${row.referenceCode} chưa hoàn tất. Không thể thêm vào vận đơn mới trước khi booking cũ hoàn tất hoặc bị hủy.`)
            .join('\n');
          const err = new Error(msg);
          err.statusCode = 409;
          throw err;
        }
      }
    }

    // Tự động tính tổng trọng lượng VGM từ container nếu chưa có
    const totalVgmKg = containers.reduce((sum, c) => sum + (Number(c.grossWeightKg) || 0), 0);
    const grossWeightKg = Number(payload.grossWeightKg) || (totalVgmKg > 0 ? totalVgmKg : 20000);

    // 4. Quản lý tài chính: KHÔNG cho chọn đã thu phụ phí khi tạo B/L.
    // Phụ phí địa phương mặc định là UNPAID (sẽ ghi nhận qua nghiệp vụ thu phí có chứng từ).
    // Riêng cước trả trước (PREPAID), hệ thống tự ghi nhận đã thu tại cảng đi.
    const freightStatus = payload.freightStatus === 'COLLECT' ? 'COLLECT' : 'PREPAID';
    const isFreightPrepaid = freightStatus === 'PREPAID';

    const newBl = {
      blNumber,
      direction,
      blType: payload.blType || 'ORIGINAL',
      voyageNumber: voyageNo,
      vesselName,
      pol,
      pod,
      shipper: payload.shipper || 'Công ty TNHH Tiếp Vận Hàng Hải Tiên Sa',
      consignee: payload.consignee.trim(),
      notifyParty: payload.notifyParty || 'Same as Consignee',
      cargoDescription: payload.cargoDescription || 'Hàng hóa thông thường',
      packageCount: Number(payload.packageCount) || 100,
      packageUnit: payload.packageUnit || 'Packages',
      grossWeightKg,
      measurementCbm: Number(payload.measurementCbm) || 45,
      freightStatus,
      freightAmountUsd: Number(payload.freightAmountUsd) || 2000,
      freightPaid: isFreightPrepaid,
      freightPaymentStatus: isFreightPrepaid ? 'PAID' : 'UNPAID',
      localChargesStatus: 'UNPAID', // Mặc định luôn là Chưa thu
      status: payload.isDraft || payload.status === 'DRAFT' ? 'DRAFT' : 'ISSUED',
      edoIssued: false,
      edoNumber: null,
      sourceType: payload.sourceType || 'MANUAL', // MANUAL, MANIFEST_IMPORT, SI_EXPORT
      sourceReference: payload.sourceReference || null,
      bookingNo: payload.bookingNo || null,
      issueDate: new Date().toISOString().replace('T', ' ').slice(0, 16),
      attachedFiles: [],
      containers,
    };

    let saved;
    try {
      saved = await repo.insertBl(newBl);
    } catch (err) {
      if (err?.original?.code === '23505' || err?.parent?.code === '23505') {
        throw new Error(`Số vận đơn ${blNumber} đã tồn tại trong hệ thống`);
      }
      throw err;
    }
    await recordDocumentEvent({
      direction,
      fileRef: blEventRef(saved),
      documentType: 'BL',
      action: saved.status === 'DRAFT' ? 'DRAFT_CREATED' : 'ISSUED',
      toStatus: saved.status,
      actor: { username: user },
      snapshot: saved,
    });
    return saved;
  }

  async updateBlStatus(id, newStatus, user = 'shipping01') {
    const bl = await repo.findBl(id);
    if (!bl) throw new Error('Không tìm thấy vận đơn');

    const validStatuses = ['DRAFT', 'ISSUED', 'SURRENDERED', 'TELEX_RELEASED', 'CANCELLED'];
    if (!validStatuses.includes(newStatus)) {
      throw new Error('Trạng thái vận đơn không hợp lệ');
    }

    const updated = await repo.updateBl(bl.id, { status: newStatus });
    await recordDocumentEvent({
      direction: bl.direction,
      fileRef: blEventRef(bl),
      documentType: 'BL',
      action: 'STATUS_CHANGED',
      fromStatus: bl.status,
      toStatus: newStatus,
      actor: { username: user },
    });
    return updated;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 5. DELIVERY ORDER (eDO) & LINER HOLD MANAGEMENT
  // ═══════════════════════════════════════════════════════════════════════════
  async getDeliveryOrders(filters = {}) {
    let result = await repo.listDos();
    if (filters.status) {
      result = result.filter(d => d.status === filters.status);
    }
    if (filters.search) {
      const q = filters.search.trim().toLowerCase();
      result = result.filter(
        d => (d.edoNumber || '').toLowerCase().includes(q) ||
             (d.blNumber || '').toLowerCase().includes(q) ||
             (d.consignee || '').toLowerCase().includes(q)
      );
    }
    return result;
  }

  async getDeliveryOrderDetail(id) {
    const edo = await repo.findDo(id);
    if (!edo) throw new Error('Không tìm thấy lệnh giao hàng eDO');
    return { ...edo, containers: edo.containers || [] };
  }

  // Luồng kiểm tra 4 điều kiện cốt lõi phát hành eDO (Eligibility Check)
  async checkEdoEligibility(blNumber, { transaction } = {}) {
    const rawBl = (blNumber || '').trim();
    const cleanBlNo = rawBl.replace(/\s+/g, '').toUpperCase();
    const bl = await repo.findBl(rawBl, { transaction });

    if (!bl) {
      return {
        eligible: false,
        status: 'INELIGIBLE',
        isFeeUnpaid: false,
        criteria: [
          {
            id: 'BL_EXIST',
            name: '1. Tìm thấy vận đơn (B/L)',
            passed: false,
            detail: `Không tìm thấy số vận đơn "${blNumber}" trong hệ thống hãng tàu.`,
          },
        ],
        reasons: [`Không tìm thấy số vận đơn ${blNumber} trong hệ thống hãng tàu`],
      };
    }

    // ── KIỂM TRA 0: HƯỚNG VẬN TẢI (CHỈ PHÁT HÀNH CHO CHIỀU NHẬP KHẨU) ──
    const isImport = bl.direction === 'IMPORT';
    let directionDetail = '';
    if (isImport) {
      directionDetail = 'Vận đơn thuộc luồng HÀNG NHẬP KHẨU (Cảng dỡ: Cảng Tiên Sa) — Hợp lệ để phát hành lệnh giao hàng eDO';
    } else {
      directionDetail = 'Vận đơn thuộc luồng HÀNG XUẤT KHẨU (Export). Theo tập quán và quy định hàng hải quốc tế, Lệnh giao hàng (D/O / eDO) CHỈ phát hành ở chiều NHẬP KHẨU tại cảng đến để người nhận giải phóng hàng; TUYỆT ĐỐI KHÔNG áp dụng cho hàng xuất khẩu.';
    }

    // ── KIỂM TRA 1: GIẢI PHÓNG VẬN ĐƠN (B/L RELEASE) ──
    let isBlReleased = false;
    let blReleaseDetail = '';
    let blActionRequired = null;

    if (bl.status === 'CANCELLED') {
      blReleaseDetail = 'Vận đơn B/L đã bị hủy (Cancelled), không có giá trị giao hàng';
    } else if (bl.status === 'TELEX_RELEASED') {
      isBlReleased = true;
      blReleaseDetail = 'Đã phát hành Điện giao hàng (Telex Release)';
    } else if (bl.status === 'SURRENDERED') {
      isBlReleased = true;
      blReleaseDetail = 'Đã thu hồi B/L gốc tại hãng tàu (Surrendered B/L)';
    } else if (bl.status === 'ISSUED' && bl.blType === 'SEAWAY_BILL') {
      isBlReleased = true;
      blReleaseDetail = 'Vận đơn Seaway Bill — Giải phóng tự động, không yêu cầu nộp bản gốc';
    } else if (bl.blType === 'ORIGINAL') {
      isBlReleased = false;
      blReleaseDetail = 'Chưa nộp B/L gốc: Chủ hàng bắt buộc xuất trình và nộp lại vận đơn gốc trước khi nhận hàng';
      blActionRequired = 'SURRENDER_ORIGINAL';
    } else {
      isBlReleased = false;
      blReleaseDetail = 'Vận đơn chưa được giải phóng hợp lệ tại cảng đến';
      blActionRequired = 'RELEASE_BL';
    }

    // ── KIỂM TRA 2: TÀI CHÍNH & CƯỚC PHÍ (FINANCIAL SETTLEMENT) ──
    const isLocalChargesPaid = bl.localChargesStatus === 'PAID';
    const isFreightCollect = bl.freightStatus === 'COLLECT';
    const isFreightPaid = bl.freightStatus === 'PREPAID' || bl.freightPaid === true || bl.freightPaymentStatus === 'PAID';

    let isFinanceClear = true;
    const feeDetails = [];
    const feeIssues = [];

    if (!isLocalChargesPaid) {
      isFinanceClear = false;
      feeIssues.push('Phụ phí cảng đến (Local Charges) chưa thanh toán');
      feeDetails.push('Chưa thu phụ phí cảng đến');
    }

    if (isFreightCollect && !isFreightPaid) {
      isFinanceClear = false;
      const amount = (bl.freightAmountUsd || 0).toLocaleString();
      feeIssues.push(`Cước tàu trả sau ($${amount} USD) chưa thu`);
      feeDetails.push(`Chưa thu cước tàu trả sau ($${amount} USD)`);
    }

    const financeDetail = isFinanceClear
      ? 'Đã thu đủ cước biển và phụ phí tại Cảng Tiên Sa'
      : feeDetails.join(' & ');

    // ── KIỂM TRA 3: NGƯỜI NHẬN HÀNG HỢP LỆ (CONSIGNEE VERIFICATION) ──
    const hasConsignee = !!(bl.consignee && bl.consignee.trim().length > 3);
    const isConsigneeHold = !!bl.consigneeHold;
    const isConsigneeValid = hasConsignee && !isConsigneeHold;
    const consigneeDetail = isConsigneeValid
      ? `Đã xác thực pháp nhân nhận hàng: ${bl.consignee}`
      : isConsigneeHold
        ? `Người nhận hàng đang có tranh chấp: ${bl.consigneeHoldReason || 'Tạm giữ theo yêu cầu pháp lý'}`
        : 'Chưa xác định danh tính hoặc thiếu thông tin người nhận hàng hợp lệ';

    // ── KIỂM TRA 4: KHAI BÁO MANIFEST & TÌNH TRẠNG TẠM GIỮ (MANIFEST & HOLD) ──
    const isInManifest = bl.inManifest !== false;
    const isCustomsHold = !!bl.isCustomsHold;
    const isCarrierHold = !!bl.isCarrierHold;
    const isHold = isCustomsHold || isCarrierHold;
    const isManifestHoldPassed = isInManifest && !isHold;

    let manifestHoldDetail = '';
    if (!isInManifest) {
      manifestHoldDetail = 'Vận đơn chưa được đăng ký trong Bản khai hàng hóa (Manifest) gửi Cảng Tiên Sa';
    } else if (isCustomsHold) {
      manifestHoldDetail = `Cơ quan Hải quan tạm giữ: ${bl.holdReason || 'Kiểm tra thực tế hàng hóa (Luồng Đỏ)'}`;
    } else if (isCarrierHold) {
      manifestHoldDetail = `Hãng tàu tạm giữ hàng: ${bl.holdReason || 'Tranh chấp chứng từ thương mại'}`;
    } else {
      manifestHoldDetail = 'Đã có trong Manifest nhập khẩu gửi cảng, không có lệnh tạm giữ từ Hải quan / Hãng tàu';
    }

    // ── KIỂM TRA 5: KIỂM SOÁT TRÙNG LẶP LỆNH GIAO HÀNG (eDO DUPLICATE CHECK) ──
    const blEdos = (await repo.listDos({ transaction })).filter(d => repo.norm(d.blNumber) === repo.norm(bl.blNumber));
    const activeEdo = blEdos.find(d => d.status !== 'CANCELLED');
    const lastCancelledEdo = blEdos.find(d => d.status === 'CANCELLED');
    const isEdoNotDuplicate = !activeEdo;

    let duplicateDetail = '';
    if (activeEdo) {
      duplicateDetail = `Vận đơn đã được cấp lệnh eDO ${activeEdo.edoNumber} (ngày ${activeEdo.issueDate}). Nghiệp vụ hàng hải nghiêm cấm phát hành trùng khi lệnh cũ còn hiệu lực. Bắt buộc hủy lệnh cũ trước khi cấp lại.`;
    } else if (lastCancelledEdo) {
      duplicateDetail = `Lệnh eDO trước đó (${lastCancelledEdo.edoNumber}) đã được hủy ngày ${lastCancelledEdo.cancelledAt || 'gần đây'}. Đủ điều kiện phát hành lệnh eDO mới thay thế.`;
    } else {
      duplicateDetail = 'Chưa có lệnh eDO nào được cấp cho vận đơn này (Sẵn sàng cấp mới)';
    }

    // Tổng hợp danh sách tiêu chí kiểm tra nghiệp vụ cấp eDO
    const criteria = [
      {
        id: 'DIRECTION_CHECK',
        name: 'Hướng vận chuyển (Chỉ cấp cho hàng Nhập khẩu)',
        passed: isImport,
        detail: directionDetail,
        actionRequired: null,
      },
      {
        id: 'BL_RELEASE',
        name: 'Giải phóng Vận đơn (B/L Release)',
        passed: isBlReleased,
        detail: blReleaseDetail,
        actionRequired: blActionRequired,
      },
      {
        id: 'FINANCIAL',
        name: 'Tài chính & Cước phí (Financial Settlement)',
        passed: isFinanceClear,
        detail: financeDetail,
        isFeeUnpaid: !isFinanceClear,
        feeIssues,
        actionRequired: !isFinanceClear ? 'COLLECT_FEES' : null,
      },
      {
        id: 'CONSIGNEE',
        name: 'Người nhận hàng hợp lệ (Consignee Verification)',
        passed: isConsigneeValid,
        detail: consigneeDetail,
        actionRequired: null,
      },
      {
        id: 'MANIFEST_HOLD',
        name: 'Khai báo Manifest & Kiểm soát tạm giữ',
        passed: isManifestHoldPassed,
        detail: manifestHoldDetail,
        isHold,
        actionRequired: null,
      },
      {
        id: 'EDO_DUPLICATE_CHECK',
        name: 'Kiểm soát trùng lặp lệnh giao hàng (eDO)',
        passed: isEdoNotDuplicate,
        detail: duplicateDetail,
        activeEdoNumber: activeEdo ? activeEdo.edoNumber : null,
        activeEdoId: activeEdo ? activeEdo.id : null,
        actionRequired: activeEdo ? 'CANCEL_EXISTING_EDO' : null,
      },
    ];

    const eligible = criteria.every(c => c.passed);
    const failedCriteria = criteria.filter(c => !c.passed);
    const reasons = failedCriteria.map(c => `${c.name}: ${c.detail}`);

    // Gợi ý thông tin dự thảo eDO
    const now = new Date();
    const expiryDate = new Date(now.getTime() + 7 * 24 * 3600 * 1000);
    const formatDt = (d) => {
      const yr = d.getFullYear();
      const mo = String(d.getMonth() + 1).padStart(2, '0');
      const da = String(d.getDate()).padStart(2, '0');
      return `${yr}-${mo}-${da} 23:59:00`;
    };

    return {
      eligible,
      status: eligible ? 'ELIGIBLE' : 'INELIGIBLE',
      criteria,
      reasons,
      isExport: !isImport,
      direction: bl.direction,
      isAlreadyIssued: Boolean(activeEdo),
      activeEdo: activeEdo || null,
      lastCancelledEdo: lastCancelledEdo || null,
      isFeeUnpaid: !isFinanceClear,
      feeIssues,
      bl,
      containers: bl.containers || [],
      edoDraftInfo: {
        consignee: bl.consignee,
        vesselVoyage: `${bl.vesselName} (${bl.voyageNumber})`,
        terminal: bl.terminal || 'Bến số 1 (TS-01) - Cảng Tiên Sa',
        pol: bl.pol,
        pod: bl.pod,
        suggestedValidUntil: formatDt(expiryDate),
        defaultEmptyReturnDepot: 'Bãi Depot Cảng Tiên Sa (Khu C)',
        depotOptions: [
          'Bãi Depot Cảng Tiên Sa (Khu C)',
          'Bãi Depot Cảng Liên Chiểu',
          'Bãi Depot ICD Hòa Cầm - Đà Nẵng',
          'Bãi Depot Khu Kinh Tế Chu Lai',
        ],
        freeTimeDays: 7,
      },
      financialSummary: {
        freightStatus: bl.freightStatus,
        freightAmountUsd: bl.freightAmountUsd || 0,
        isFreightPaid,
        localChargesStatus: bl.localChargesStatus,
        isLocalChargesPaid,
        totalFeesPending: !isFinanceClear,
      },
    };
  }

  // Luồng phát hành eDO
  async issueEdo(payload, user = 'shipping01', { transaction: parentTransaction } = {}) {
    const { blNumber, validUntil, containerNumbers, emptyReturnDepot, freeTimeDays, notes, pickupDepot, consigneeTaxCode, consigneeCompanyId } = payload;
    if (!blNumber) throw new Error('Số B/L là bắt buộc');

    // Kiểm tra điều kiện trước khi phát hành - Chặn 100% nếu chưa đạt
    const check = await this.checkEdoEligibility(blNumber, { transaction: parentTransaction });
    if (!check.eligible) {
      if (check.isExport || check.bl?.direction !== 'IMPORT') {
        throw new Error(`TỪ CHỐI PHÁT HÀNH: Vận đơn ${blNumber} là vận đơn XUẤT KHẨU. Quy định hàng hải quốc tế quy định Lệnh giao hàng (D/O) CHỈ được phát hành ở chiều NHẬP KHẨU tại cảng đến, KHÔNG phát hành ở chiều xuất.`);
      }
      if (check.isAlreadyIssued) {
        throw new Error(`TỪ CHỐI PHÁT HÀNH: Vận đơn ${blNumber} đã có lệnh giao hàng điện tử ${check.activeEdo?.edoNumber} đang có hiệu lực. Nghiệp vụ hàng hải nghiêm cấm phát hành trùng 2 lệnh giao hàng. Vui lòng hủy lệnh cũ trước khi phát hành lại.`);
      }
      if (check.isFeeUnpaid) {
        throw new Error(`TỪ CHỐI PHÁT HÀNH eDO: Vận đơn ${blNumber} chưa hoàn tất nộp phí dịch vụ (${check.feeIssues.join('; ')}). Quy định an toàn tài chính nghiêm cấm phát hành lệnh giao hàng khi chưa thu phí.`);
      }
      throw new Error(`Không đủ điều kiện phát hành eDO: ${check.reasons.join('; ')}`);
    }

    const bl = check.bl;
    const edoNumber = await repo.nextDoNumber(undefined, { transaction: parentTransaction });
    const selectedContainers = (bl.containers || [])
      .filter(c => !containerNumbers || containerNumbers.includes(c.containerNumber))
      .map(c => ({
        containerNumber: c.containerNumber,
        isoType: c.isoType,
        sealNumber: c.sealNumber,
        pickupDepot: pickupDepot || 'Bãi container Cảng Tiên Sa',
        gateOutStatus: 'NOT_GATE_OUT',
      }));

    const newEdo = {
      edoNumber,
      blNumber: bl.blNumber,
      voyageNumber: bl.voyageNumber,
      vesselName: bl.vesselName,
      consignee: bl.consignee,
      consigneeTaxCode: consigneeTaxCode || null,
      consigneeCompanyId: consigneeCompanyId || null,
      issueDate: new Date().toISOString().replace('T', ' ').slice(0, 16),
      validUntil: validUntil || check.edoDraftInfo?.suggestedValidUntil || '2026-11-20 23:59:00',
      emptyReturnDepot: emptyReturnDepot || 'Bãi Depot Cảng Tiên Sa (Khu C)',
      freeTimeDays: Number(freeTimeDays) || 7,
      pinCode: `PIN-${Math.floor(1000 + Math.random() * 9000)}`,
      status: 'ISSUED',
      issuedBy: user,
      releaseOfficer: 'Đại diện Hãng tàu (NexusPort Liner Agent)',
      containers: selectedContainers,
      notes: notes || 'Đã thu đủ phí và xác nhận quyền nhận hàng. Xuất trình lệnh này tại cổng để lấy container.',
    };

    // Khóa dòng B/L để hai yêu cầu đồng thời không cùng phát hành được 2 lệnh còn hiệu lực
    const persist = async (transaction) => {
      await repo.sequelize.query('SELECT id FROM bills_of_lading WHERE id = :id FOR UPDATE', {
        replacements: { id: bl.id }, transaction, type: QueryTypes.SELECT,
      });
      const [dup] = await repo.sequelize.query(
        `SELECT do_number FROM delivery_orders
          WHERE upper(regexp_replace(bl_number, '\\s+', '', 'g')) = :n AND status IN ('RELEASED', 'HELD') LIMIT 1`,
        { replacements: { n: repo.norm(bl.blNumber) }, transaction, type: QueryTypes.SELECT },
      );
      if (dup) {
        throw new Error(`TỪ CHỐI PHÁT HÀNH: Vận đơn ${bl.blNumber} đã có lệnh giao hàng điện tử ${dup.do_number} đang có hiệu lực.`);
      }
      return repo.insertDo(newEdo, { transaction });
    };
    const saved = parentTransaction ? await persist(parentTransaction) : await repo.sequelize.transaction(persist);

    await recordDocumentEvent({
      direction: 'IMPORT',
      fileRef: bl.blNumber,
      documentType: 'DO',
      action: 'ISSUED',
      toStatus: 'ISSUED',
      actor: { username: user },
      snapshot: saved,
    }, { transaction: parentTransaction });

    return saved;
  }

  // Thu hồi B/L gốc để giải phóng hàng
  async surrenderBl(idOrBlNumber, user = 'shipping01') {
    const found = await repo.findBl(idOrBlNumber);
    if (!found) throw new Error('Không tìm thấy vận đơn để thu hồi');

    const bl = await repo.updateBl(found.id, { status: 'SURRENDERED' });
    await recordDocumentEvent({
      direction: found.direction,
      fileRef: blEventRef(found),
      documentType: 'BL',
      action: 'SURRENDERED',
      fromStatus: found.status,
      toStatus: 'SURRENDERED',
      actor: { username: user },
    });
    const check = await this.checkEdoEligibility(bl.blNumber);
    return {
      bl,
      eligibility: check,
      message: `Đã xác nhận thu hồi B/L gốc cho vận đơn ${bl.blNumber}`,
    };
  }

  // Thu phí dịch vụ cho vận đơn (Cước biển & Local Charges)
  async collectBlFees(idOrBlNumber, user = 'shipping01') {
    const found = await repo.findBl(idOrBlNumber);
    if (!found) throw new Error('Không tìm thấy vận đơn để thu phí');

    const patch = { localChargesStatus: 'PAID' };
    if (found.freightStatus === 'COLLECT') {
      patch.freightPaid = true;
      patch.freightPaymentStatus = 'PAID';
    }
    const bl = await repo.updateBl(found.id, patch);
    await recordDocumentEvent({
      direction: found.direction,
      fileRef: blEventRef(found),
      documentType: 'PAYMENT',
      action: 'FEES_COLLECTED',
      actor: { username: user },
      fieldChanges: Object.entries(patch).map(([field, value]) => ({ field, old: found[field], new: value })),
    });

    const check = await this.checkEdoEligibility(bl.blNumber);
    return {
      bl,
      eligibility: check,
      message: `Đã xác nhận thu đủ phí cho vận đơn ${bl.blNumber}`,
    };
  }

  // Gia hạn eDO
  async extendEdo(id, newValidUntil, reason, user = 'shipping01') {
    const edo = await repo.findDo(id);
    if (!edo) throw new Error('Không tìm thấy eDO');

    const updated = await repo.updateDo(edo.id, {
      validUntil: newValidUntil,
      status: 'ISSUED',
      notes: `${edo.notes || ''} | Gia hạn đến ${newValidUntil} (Lý do: ${reason || 'Yêu cầu từ chủ hàng'})`,
    });
    await recordDocumentEvent({
      direction: 'IMPORT',
      fileRef: edo.blNumber,
      documentType: 'DO',
      action: 'EXTENDED',
      fromStatus: edo.status,
      toStatus: 'ISSUED',
      actor: { username: user },
      fieldChanges: [{ field: 'validUntil', old: edo.validUntil, new: newValidUntil }],
      note: reason || null,
    });
    return updated;
  }

  // Hủy eDO
  async cancelEdo(id, reason, user = 'shipping01') {
    const edo = await repo.findDo(id);
    if (!edo) throw new Error('Không tìm thấy eDO');

    const cancelledAt = repo.fromDb(new Date());
    const cancelReason = reason || 'Sai lệch thông tin / Yêu cầu hủy để cấp lại';
    const updated = await repo.updateDo(edo.id, {
      status: 'CANCELLED',
      cancelledAt,
      cancelReason,
      cancelledBy: user,
      notes: `Hủy bởi ${user} ngày ${cancelledAt}. Lý do: ${cancelReason}`,
    });
    await recordDocumentEvent({
      direction: 'IMPORT',
      fileRef: edo.blNumber,
      documentType: 'DO',
      action: 'CANCELLED',
      fromStatus: edo.status,
      toStatus: 'CANCELLED',
      actor: { username: user },
      note: cancelReason,
    });
    // Trạng thái e-D/O trên B/L được suy ra từ bảng delivery_orders nên không cần cập nhật lại B/L
    return updated;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 6. PORT GATE OUT INTEGRATION (TÍCH HỢP CỔNG CẢNG)
  // ═══════════════════════════════════════════════════════════════════════════
  async verifyEdoForGateOut(containerNumber, { transaction, bookingId } = {}) {
    const cleanNo = (containerNumber || '').toUpperCase().trim();
    // Cont xuất rớt tàu, chủ hàng lấy hàng về: căn cứ giao là lệnh lấy hàng về đã duyệt (không có e-D/O).
    const takeBack = await repo.sequelize.query(`SELECT t.request_id, t.pickup_deadline, b.booking_code
        FROM export_takeback_pickups t JOIN bookings b ON b.id=t.gate_booking_id
       WHERE upper(trim(t.container_no))=:container AND t.completed_at IS NULL
         AND b.status::text NOT IN ('canceled','rejected','expired')
         AND (CAST(:bookingId AS uuid) IS NULL OR t.gate_booking_id=CAST(:bookingId AS uuid))
       LIMIT 1`,
    {replacements:{container:cleanNo,bookingId:bookingId || null},type:QueryTypes.SELECT,transaction}).catch(() => []);
    if (takeBack.length) {
      return {
        canGateOut: true,
        status: 'TAKEBACK_APPROVED',
        reason: `Lấy hàng về theo lệnh ${takeBack[0].booking_code} (cont xuất rớt tàu, quyết định đã duyệt) - không dùng e-D/O.`,
        edo: { edoNumber: null, blNumber: null, consignee: null, validUntil: null, pickupDepot: null, takeBackBooking: takeBack[0].booking_code },
      };
    }
    const stays = await repo.sequelize.query(`SELECT DISTINCT v.bl_booking_no AS bl FROM container_visits v
      JOIN containers c ON c.id=v.container_id WHERE upper(trim(c.container_no))=:container
      AND v.visit_status='active' AND NULLIF(trim(v.bl_booking_no),'') IS NOT NULL
      AND (CAST(:bookingId AS uuid) IS NULL OR EXISTS(SELECT 1 FROM booking_containers bc
        WHERE bc.booking_id=CAST(:bookingId AS uuid) AND bc.container_visit_id=v.id AND bc.container_id=c.id))`,
    {replacements:{container:cleanNo,bookingId:bookingId || null},type:QueryTypes.SELECT,transaction});
    if (stays.length !== 1) return {canGateOut:false,status:'EDO_SOURCE_UNRESOLVED',reason:'Chưa xác định duy nhất B/L của đúng lượt lưu bãi để kiểm tra e-D/O.'};

    // 1. Tìm eDO liên quan đến container
    let matchedEdo = null;
    let matchedCont = null;

    const deliveryOrders = await repo.listDos({ transaction });
    for (const edo of deliveryOrders) {
      if (repo.norm(edo.blNumber) !== repo.norm(stays[0].bl)) continue;
      const cont = (edo.containers || []).find(c => c.containerNumber === cleanNo);
      if (cont) {
        // Repository order is newest first; never reuse a previous cancelled,
        // held or unrelated consignment to authorize this booked stay.
        matchedEdo = edo; matchedCont = cont; break;
      }
    }

    // Không có e-D/O hợp lệ thì không được giao container
    if (!matchedEdo) {
      return {
        canGateOut: false,
        reason: `Container ${cleanNo} chưa có e-D/O do Hãng tàu phát hành.`,
        status: 'EDO_NOT_FOUND',
      };
    }

    // 2. Kiểm tra trạng thái eDO
    if (matchedEdo.status === 'CANCELLED') {
      return {
        canGateOut: false,
        reason: 'Lệnh giao hàng eDO đã bị hủy bởi hãng tàu',
        status: 'EDO_CANCELLED',
      };
    }
    if (matchedEdo.status === 'HELD') return {canGateOut:false,status:'EDO_HELD',reason:matchedEdo.notes || 'Lệnh giao hàng e-D/O đang bị tạm giữ.'};
    if (!['ISSUED','EXPIRED'].includes(matchedEdo.status)) return {canGateOut:false,status:'EDO_NOT_RELEASED',reason:'Lệnh e-D/O chưa được phát hành hoặc chưa giải phóng hàng.'};

    // 3. Kiểm tra thời hạn hiệu lực
    const now = new Date();
    const validUntilDate = new Date(repo.toDb(matchedEdo.validUntil));
    if (!matchedEdo.validUntil || isNaN(validUntilDate.getTime())) return {canGateOut:false,status:'EDO_INVALID_VALIDITY',reason:'Lệnh e-D/O chưa có thời hạn hiệu lực hợp lệ.'};
    if (now > validUntilDate) {
      return {
        canGateOut: false,
        reason: `Lệnh giao hàng eDO đã hết hạn hiệu lực lúc ${matchedEdo.validUntil}`,
        status: 'EDO_EXPIRED',
      };
    }

    return {
      canGateOut: true,
      reason: 'Lệnh giao hàng eDO hợp lệ và còn hiệu lực. Đủ điều kiện ra cổng.',
      status: 'EDO_VALID',
      edo: {
        edoNumber: matchedEdo.edoNumber,
        blNumber: matchedEdo.blNumber,
        consignee: matchedEdo.consignee,
        validUntil: matchedEdo.validUntil,
        pickupDepot: matchedCont.pickupDepot,
      },
    };
  }
}

// Chuyến tàu, manifest, cut-off và SI được lưu trong DB: xem shippingLine.state.js
// These methods use repository rows only. Hydrating the unrelated document
// arrays would acquire another connection while the caller holds a transaction.
module.exports = wrapService(new ShippingLineService(), { skip: ['checkEdoEligibility', 'issueEdo'] });
module.exports.validateContainerNumberISO = validateContainerNumberISO;


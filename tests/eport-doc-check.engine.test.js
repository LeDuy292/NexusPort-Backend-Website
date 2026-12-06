'use strict';

const {
  ServiceType,
  DocumentType,
  DocErrorLevel,
  OrderDocStatus,
} = require('../src/modules/eport-doc-check/docCheck.constants');
const {
  evaluateDocuments,
  assertValidDocTransition,
  filterCheckResultForCustomer,
  validateIso6346,
} = require('../src/modules/eport-doc-check/docCheck.engine');

// Số container chuẩn ISO 6346 hợp lệ: MSCU1234567 -> check digit: tính trước
// MSKU9070323 là chuẩn ISO 6346 hợp lệ (check digit = 3)
const VALID_CONT = 'MSKU9070323';
const VALID_CONT_2 = 'CMAU1234569'; // check digit hợp lệ hay không sẽ kiểm bằng validateIso6346
const INVALID_CONT = 'MSKU9070329'; // sai check digit (đúng là 3)

function makeValidImportFixtures() {
  const order = {
    id: 'ord-1',
    serviceType: ServiceType.PICKUP_IMPORT_FULL,
    containerNos: [VALID_CONT],
    shippingLineCode: 'MAERSK',
    isoType: '45G1',
    isDangerousGoods: false,
    customerName: 'CONG TY TNHH MINH PHAT',
  };
  const docs = [
    { id: 'doc-edo', documentType: DocumentType.E_DO, mimeType: 'application/pdf', fileSizeBytes: 500000, isCurrent: true },
    { id: 'doc-cus', documentType: DocumentType.CUSTOMS_CLEARANCE, mimeType: 'application/pdf', fileSizeBytes: 300000, isCurrent: true },
  ];
  const extracted = {
    'doc-edo': {
      qualityOk: true,
      detectedType: DocumentType.E_DO,
      typeConfidence: 0.98,
      fields: {
        doNumber: { value: 'DO-2026-0001', confidence: 0.97 },
        shippingLine: { value: 'MAERSK', confidence: 0.98 },
        blNumber: { value: 'BL-MSK-9988', confidence: 0.96 },
        containerNo: { value: VALID_CONT, confidence: 0.99 },
        consigneeName: { value: 'CONG TY TNHH MINH PHAT', confidence: 0.95 },
        validUntil: { value: '2026-12-30', confidence: 0.96 },
      },
      qrPayloads: ['DO-2026-0001'],
      signatureDetected: true,
      stampDetected: true,
    },
    'doc-cus': {
      qualityOk: true,
      detectedType: DocumentType.CUSTOMS_CLEARANCE,
      typeConfidence: 0.97,
      fields: {
        declarationNo: { value: '105998877660', confidence: 0.96 },
        containerNo: { value: VALID_CONT, confidence: 0.99 },
        clearanceStatus: { value: 'CLEARED', confidence: 0.97 },
      },
      qrPayloads: ['105998877660'],
      signatureDetected: false,
      stampDetected: true,
    },
  };
  const lookups = {
    edo: {
      found: true,
      expired: false,
      cancelled: false,
      hold: false,
      data: {
        doNumber: 'DO-2026-0001',
        blNumber: 'BL-MSK-9988',
        containerNos: [VALID_CONT],
        shippingLine: 'MAERSK',
        consigneeName: 'CONG TY TNHH MINH PHAT',
        validUntil: '2026-12-30',
      },
    },
    customs: {
      found: true,
      cleared: true,
      hold: false,
      declarationNo: '105998877660',
      containerNos: [VALID_CONT],
    },
  };
  return { order, docs, extracted, lookups };
}

function makeValidExportFixtures(isDG = false) {
  const order = {
    id: 'ord-exp-1',
    serviceType: ServiceType.DROPOFF_EXPORT_FULL,
    containerNos: [VALID_CONT],
    shippingLineCode: 'MAERSK',
    isoType: '45G1',
    isDangerousGoods: isDG,
    customerName: 'CONG TY XUAT KHAU SAO MAI',
  };
  const docs = [
    { id: 'doc-bk', documentType: DocumentType.BOOKING, mimeType: 'application/pdf', fileSizeBytes: 400000, isCurrent: true },
    { id: 'doc-cus', documentType: DocumentType.CUSTOMS_CLEARANCE, mimeType: 'application/pdf', fileSizeBytes: 300000, isCurrent: true },
    { id: 'doc-vgm', documentType: DocumentType.VGM, mimeType: 'application/pdf', fileSizeBytes: 250000, isCurrent: true },
  ];
  const extracted = {
    'doc-bk': {
      qualityOk: true,
      detectedType: DocumentType.BOOKING,
      typeConfidence: 0.98,
      fields: {
        bookingNo: { value: 'BK-2026-001', confidence: 0.97 },
        shippingLine: { value: 'MAERSK', confidence: 0.98 },
        vesselVoyage: { value: 'MAERSK HANOI / V2612', confidence: 0.95 },
        portOfDischarge: { value: 'SGSIN', confidence: 0.96 },
        cutoffTime: { value: '2026-12-25T18:00:00Z', confidence: 0.95 },
      },
      qrPayloads: ['BK-2026-001'],
    },
    'doc-cus': {
      qualityOk: true,
      detectedType: DocumentType.CUSTOMS_CLEARANCE,
      typeConfidence: 0.97,
      fields: {
        declarationNo: { value: '305998877110', confidence: 0.96 },
        containerNo: { value: VALID_CONT, confidence: 0.99 },
        clearanceStatus: { value: 'CLEARED', confidence: 0.97 },
      },
    },
    'doc-vgm': {
      qualityOk: true,
      detectedType: DocumentType.VGM,
      typeConfidence: 0.96,
      fields: {
        containerNo: { value: VALID_CONT, confidence: 0.99 },
        vgmWeightKg: { value: '24500', confidence: 0.97 },
        declarantName: { value: 'NGUYEN VAN A', confidence: 0.95 },
        weighingMethod: { value: 'METHOD_1', confidence: 0.96 },
        declarationDate: { value: '2026-12-06', confidence: 0.95 },
      },
      signatureDetected: true,
      stampDetected: true,
    },
  };
  const lookups = {
    booking: {
      found: true,
      expired: false,
      cancelled: false,
      hold: false,
      data: {
        bookingNo: 'BK-2026-001',
        shippingLine: 'MAERSK',
        isDangerousGoods: isDG,
        maxGrossWeightKg: 32500,
        cutoffTime: '2026-12-25T18:00:00Z',
      },
    },
    customs: { found: true, cleared: true, hold: false },
  };
  return { order, docs, extracted, lookups };
}

describe('ePort AI Document Check - evaluateDocuments()', () => {
  const fixedNow = '2026-12-06T10:00:00Z';

  test('1. Đủ chứng từ chiều Nhập, đều hợp lệ -> không lỗi, DOC_VALID', () => {
    const { order, docs, extracted, lookups } = makeValidImportFixtures();
    const res = evaluateDocuments(order, docs, extracted, lookups, { now: fixedNow });
    expect(res.overallLevel).toBe(DocErrorLevel.NONE);
    expect(res.errors).toHaveLength(0);
    expect(res.nextStatus).toBe(OrderDocStatus.DOC_VALID);
  });

  test('2. Thiếu một chứng từ bắt buộc -> mức C (DOC_INVALID)', () => {
    const { order, docs, extracted, lookups } = makeValidImportFixtures();
    const res = evaluateDocuments(order, [docs[0]], extracted, lookups, { now: fixedNow });
    expect(res.overallLevel).toBe(DocErrorLevel.C_INVALID);
    expect(res.errors.some((e) => e.code === 'DOC-03' && e.documentType === DocumentType.CUSTOMS_CLEARANCE)).toBe(true);
    expect(res.nextStatus).toBe(OrderDocStatus.DOC_INVALID);
  });

  test('3. Hàng DG chiều Xuất không có tờ khai DG -> C (DOC-10); hàng thường không cần -> không lỗi', () => {
    const dg = makeValidExportFixtures(true);
    const resDg = evaluateDocuments(dg.order, dg.docs, dg.extracted, dg.lookups, { now: fixedNow });
    expect(resDg.overallLevel).toBe(DocErrorLevel.C_INVALID);
    expect(resDg.errors.some((e) => e.code === 'DOC-10')).toBe(true);

    const normal = makeValidExportFixtures(false);
    const resNormal = evaluateDocuments(normal.order, normal.docs, normal.extracted, normal.lookups, { now: fixedNow });
    expect(resNormal.overallLevel).toBe(DocErrorLevel.NONE);
    expect(resNormal.errors).toHaveLength(0);
  });

  test('4. e-D/O hết hạn -> C (DOC-04)', () => {
    const { order, docs, extracted, lookups } = makeValidImportFixtures();
    lookups.edo.data.validUntil = '2026-12-01';
    const res = evaluateDocuments(order, docs, extracted, lookups, { now: fixedNow });
    expect(res.overallLevel).toBe(DocErrorLevel.C_INVALID);
    expect(res.errors.some((e) => e.code === 'DOC-04')).toBe(true);
  });

  test('5. Số container trên D/O khác form -> C (DOC-07)', () => {
    const { order, docs, extracted, lookups } = makeValidImportFixtures();
    // Tạo 1 container ISO 6346 hợp lệ khác: MSKU9070339 -> check
    const otherCont = 'HLXU4021019';
    expect(validateIso6346(otherCont).valid).toBe(true);
    extracted['doc-edo'].fields.containerNo.value = otherCont;
    lookups.edo.data.containerNos = [otherCont];
    const res = evaluateDocuments(order, docs, extracted, lookups, { now: fixedNow });
    expect(res.overallLevel).toBe(DocErrorLevel.C_INVALID);
    expect(res.errors.some((e) => e.code === 'DOC-07' && e.field === 'containerNo')).toBe(true);
  });

  test('6. Số container sai check digit ISO 6346 -> C (DOC-15)', () => {
    const { order, docs, extracted, lookups } = makeValidImportFixtures();
    order.containerNos = [INVALID_CONT];
    const res = evaluateDocuments(order, docs, extracted, lookups, { now: fixedNow });
    expect(res.overallLevel).toBe(DocErrorLevel.C_INVALID);
    expect(res.errors.some((e) => e.code === 'DOC-15')).toBe(true);
  });

  test('7. Chỉ sai chính tả nhỏ tên công ty -> B_MINOR, PENDING_REVIEW', () => {
    const { order, docs, extracted, lookups } = makeValidImportFixtures();
    order.customerName = 'CONG TY TNHH MINH PHATT';
    const res = evaluateDocuments(order, docs, extracted, lookups, { now: fixedNow });
    expect(res.overallLevel).toBe(DocErrorLevel.B_MINOR);
    expect(res.errors.some((e) => e.code === 'DOC-11')).toBe(true);
    expect(res.nextStatus).toBe(OrderDocStatus.PENDING_REVIEW);
  });

  test('8. QR/số chứng từ không tồn tại trong hệ thống gốc -> D_SUSPECTED_FRAUD, lọc chi tiết cho khách', () => {
    const { order, docs, extracted, lookups } = makeValidImportFixtures();
    lookups.edo.found = false;
    const res = evaluateDocuments(order, docs, extracted, lookups, { now: fixedNow });
    expect(res.overallLevel).toBe(DocErrorLevel.D_SUSPECTED_FRAUD);
    expect(res.fraudSuspected).toBe(true);
    expect(res.nextStatus).toBe(OrderDocStatus.PENDING_REVIEW);
    expect(res.errors.some((e) => e.code === 'DOC-13')).toBe(true);

    const customerView = filterCheckResultForCustomer(res, 10);
    expect(customerView.errors.some((e) => e.code === 'DOC-13')).toBe(false);
    expect(customerView.customerNotice).toContain('Chứng từ đang được xác minh');
  });

  test('9. Trường quan trọng confidence = 0.8 (< 0.9) -> PENDING_REVIEW', () => {
    const { order, docs, extracted, lookups } = makeValidImportFixtures();
    extracted['doc-edo'].fields.doNumber.confidence = 0.8;
    const res = evaluateDocuments(order, docs, extracted, lookups, { now: fixedNow });
    expect(res.overallLevel).toBe(DocErrorLevel.NONE);
    expect(res.requiresManualReview).toBe(true);
    expect(res.lowConfidenceFields).toHaveLength(1);
    expect(res.nextStatus).toBe(OrderDocStatus.PENDING_REVIEW);
  });

  test('10. Nhiều lỗi C + một lỗi B -> mức C và trả về đầy đủ danh sách lỗi', () => {
    const { order, docs, extracted, lookups } = makeValidImportFixtures();
    lookups.edo.data.validUntil = '2026-12-01'; // DOC-04 (C)
    lookups.customs.cleared = false; // DOC-05 (C)
    order.customerName = 'CONG TY TNHH MINH PHATT'; // DOC-11 (B)
    const res = evaluateDocuments(order, docs, extracted, lookups, { now: fixedNow });
    expect(res.overallLevel).toBe(DocErrorLevel.C_INVALID);
    const codes = res.errors.map((e) => e.code);
    expect(codes).toContain('DOC-04');
    expect(codes).toContain('DOC-05');
    expect(codes).toContain('DOC-11');
  });

  test('11. Từ chối dịch vụ container rỗng (chỉ hỗ trợ Nhập & Xuất)', () => {
    const { order, docs, extracted, lookups } = makeValidImportFixtures();
    order.serviceType = 'PICKUP_EMPTY';
    expect(() => evaluateDocuments(order, docs, extracted, lookups)).toThrow(/chỉ hỗ trợ chiều Nhập/);
  });

  test('12. Máy trạng thái chặn chuyển trái phép (HTTP 409)', () => {
    expect(() => assertValidDocTransition(OrderDocStatus.DRAFT, OrderDocStatus.AWAITING_PAYMENT)).toThrow();
    try {
      assertValidDocTransition(OrderDocStatus.DOC_INVALID, OrderDocStatus.AWAITING_PAYMENT);
    } catch (err) {
      expect(err.statusCode).toBe(409);
    }
    expect(() => assertValidDocTransition(OrderDocStatus.DOC_VALID, OrderDocStatus.AWAITING_PAYMENT)).not.toThrow();
  });
});

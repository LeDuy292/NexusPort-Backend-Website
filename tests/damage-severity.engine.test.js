'use strict';

const {
  evaluateSeverity,
  assertValidTransition,
  computeBboxIoU,
  markPreExistingFindings,
  validateIso6346,
} = require('../src/modules/damage-inspection/severity.engine');

describe('evaluateSeverity — Rule Engine chấm mức độ hư hỏng container (Mục 3 & 11)', () => {
  test('1. Không có vết hư hỏng -> mức 0 (NONE)', () => {
    const res = evaluateSeverity([]);
    expect(res.level).toBe(0);
    expect(res.isSuspected).toBe(false);
    expect(res.triggeredRules).toEqual([]);
  });

  test('2. Chỉ trầy/rỉ sét nhẹ hoặc móp nhỏ (<20mm) -> mức 1 (MINOR)', () => {
    const res = evaluateSeverity([
      { damageType: 'CORROSION', face: 'LEFT', component: 'SIDE_PANEL', areaRatio: 0.03, confidence: 0.92 },
      { damageType: 'DENT', face: 'RIGHT', component: 'SIDE_PANEL', estimatedDepthMm: 10, confidence: 0.91 },
    ]);
    expect(res.level).toBe(1);
    expect(res.isSuspected).toBe(false);
  });

  test('3. Móp 30mm trên vách -> mức 2; móp 60mm (>50mm) -> mức 3', () => {
    const r30 = evaluateSeverity([
      { damageType: 'DENT', face: 'LEFT', component: 'SIDE_PANEL', estimatedDepthMm: 30, confidence: 0.92 },
    ]);
    expect(r30.level).toBe(2);
    expect(r30.isSuspected).toBe(false);

    const r60 = evaluateSeverity([
      { damageType: 'DENT', face: 'LEFT', component: 'SIDE_PANEL', estimatedDepthMm: 60, confidence: 0.92 },
    ]);
    expect(r60.level).toBe(3);
    expect(r60.isSuspected).toBe(false);
    expect(r60.triggeredRules.some((r) => r.startsWith('RULE_3_DEEP_DENT_OR_BENT'))).toBe(true);
  });

  test('4. Lỗ thủng nhỏ bất kỳ (HOLE / CUT_TEAR) -> mức 3', () => {
    const res = evaluateSeverity([
      { damageType: 'HOLE', face: 'ROOF', component: 'ROOF_PANEL', estimatedSizeMm: 15, confidence: 0.95 },
    ]);
    expect(res.level).toBe(3);
    expect(res.triggeredRules).toContain('RULE_1_HOLE_OR_CUT_TEAR:HOLE');
  });

  test('5. Corner post cong (bộ phận kết cấu chịu lực) -> mức 3', () => {
    const res = evaluateSeverity([
      { damageType: 'BENT', face: 'FRONT', component: 'CORNER_POST', estimatedDepthMm: 15, confidence: 0.9 },
    ]);
    expect(res.level).toBe(3);
    expect(res.triggeredRules).toContain('RULE_2_STRUCTURAL_DAMAGE:CORNER_POST:BENT');
  });

  test('6. 3 vết mức 2 trên cùng 1 bộ phận -> nâng lên mức 3 (Quy tắc 5b)', () => {
    const res = evaluateSeverity([
      { damageType: 'DENT', face: 'LEFT', component: 'SIDE_PANEL', estimatedDepthMm: 25, areaRatio: 0.05, confidence: 0.9 },
      { damageType: 'DENT', face: 'LEFT', component: 'SIDE_PANEL', estimatedDepthMm: 30, areaRatio: 0.05, confidence: 0.9 },
      { damageType: 'DENT', face: 'LEFT', component: 'SIDE_PANEL', estimatedDepthMm: 22, areaRatio: 0.05, confidence: 0.9 },
    ]);
    expect(res.level).toBe(3);
    expect(res.triggeredRules.some((r) => r.startsWith('RULE_5B_MODERATE_COUNT_OVER_LIMIT:SIDE_PANEL'))).toBe(true);
  });

  test('7. Tổng diện tích vết mức 2 trên 1 mặt > 30% -> nâng lên mức 3 (Quy tắc 5a)', () => {
    const res = evaluateSeverity([
      { damageType: 'CORROSION', face: 'DOOR', component: 'DOOR_PANEL', areaRatio: 0.18, confidence: 0.9 },
      { damageType: 'CORROSION', face: 'DOOR', component: 'DOOR_PANEL', areaRatio: 0.16, confidence: 0.9 },
    ]);
    expect(res.level).toBe(3);
    expect(res.triggeredRules.some((r) => r.startsWith('RULE_5A_MODERATE_AREA_OVER_LIMIT:DOOR'))).toBe(true);
  });

  test('8. Hư khóa cửa (DOOR_LOCK_DAMAGE) hoặc mất CSC_PLATE -> mức 3 (Quy tắc 4 & 6)', () => {
    const doorRes = evaluateSeverity([
      { damageType: 'DOOR_LOCK_DAMAGE', face: 'DOOR', component: 'DOOR_LOCKING_BAR', confidence: 0.93 },
    ]);
    expect(doorRes.level).toBe(3);
    expect(doorRes.triggeredRules.some((r) => r.startsWith('RULE_4_DOOR_LOCK_DAMAGE'))).toBe(true);

    const cscRes = evaluateSeverity([
      { damageType: 'MISSING_PART', face: 'DOOR', component: 'CSC_PLATE', confidence: 0.91 },
    ]);
    expect(cscRes.level).toBe(3);
    expect(cscRes.triggeredRules.some((r) => r.startsWith('RULE_6_CSC_PLATE_INVALID'))).toBe(true);
  });

  test('9. Vết thủng confidence 0.7 (0.60..0.85) -> mức 3 + isSuspected=true', () => {
    const res = evaluateSeverity([
      { damageType: 'HOLE', face: 'LEFT', component: 'SIDE_PANEL', confidence: 0.70 },
    ]);
    expect(res.level).toBe(3);
    expect(res.isSuspected).toBe(true);
    expect(res.evaluatedFindings[0].isSuspected).toBe(true);
  });

  test('10. Vết confidence 0.5 (<0.60) -> bỏ qua khi tính mức độ nhưng VẪN LƯU', () => {
    const res = evaluateSeverity([
      { damageType: 'HOLE', face: 'LEFT', component: 'SIDE_PANEL', confidence: 0.50 },
    ]);
    expect(res.level).toBe(0);
    expect(res.ignoredCount).toBe(1);
    expect(res.evaluatedFindings).toHaveLength(1);
    expect(res.evaluatedFindings[0].isIgnoredLowConf).toBe(true);
  });

  test('11. Cấu hình riêng hãng tàu ghi đè ngưỡng mặc định (dentDepthSevereMm = 35mm)', () => {
    const finding = [
      { damageType: 'DENT', face: 'RIGHT', component: 'SIDE_PANEL', estimatedDepthMm: 40, confidence: 0.92 },
    ];
    // Mặc định (50mm) -> mức 2
    expect(evaluateSeverity(finding).level).toBe(2);
    // Hãng tàu cấu hình nghiêm ngặt hơn (35mm) -> mức 3
    const strict = evaluateSeverity(finding, { dentDepthSevereMm: 35 });
    expect(strict.level).toBe(3);
  });
});

describe('Máy trạng thái DamageReport, IoU vết cũ/mới & ISO 6346', () => {
  test('Chuyển trạng thái hợp lệ và chặn chuyển không hợp lệ bằng HTTP 409', () => {
    expect(assertValidTransition('NEW', 'PENDING_VERIFICATION')).toBe(true);
    expect(assertValidTransition('PENDING_VERIFICATION', 'CONFIRMED_SEVERE')).toBe(true);
    expect(assertValidTransition('PENDING_VERIFICATION', 'DOWNGRADED')).toBe(true);
    expect(assertValidTransition('AWAITING_LINE_DECISION', 'UNDER_REPAIR')).toBe(true);
    expect(assertValidTransition('DISPUTED', 'AWAITING_LINE_DECISION', { previousStatus: 'AWAITING_LINE_DECISION' })).toBe(true);

    expect(() => assertValidTransition('CLOSED', 'PENDING_VERIFICATION')).toThrow();
    try {
      assertValidTransition('CLOSED', 'PENDING_VERIFICATION');
    } catch (e) {
      expect(e.statusCode).toBe(409);
    }
  });

  test('So sánh vết cũ/mới (isPreExisting) theo face + component + IoU >= 0.5', () => {
    const prev = [
      { face: 'LEFT', component: 'SIDE_PANEL', damageType: 'DENT', bbox: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 } },
    ];
    const curr = [
      // Trùng gần như hoàn toàn (IoU > 0.7) -> isPreExisting = true
      { face: 'LEFT', component: 'SIDE_PANEL', damageType: 'DENT', bbox: { x: 0.11, y: 0.11, w: 0.2, h: 0.2 } },
      // Vị trí khác hẳn (IoU = 0) -> isPreExisting = false
      { face: 'LEFT', component: 'SIDE_PANEL', damageType: 'DENT', bbox: { x: 0.6, y: 0.6, w: 0.2, h: 0.2 } },
    ];
    expect(computeBboxIoU(prev[0].bbox, curr[0].bbox)).toBeGreaterThanOrEqual(0.5);
    const tagged = markPreExistingFindings(curr, prev, 0.5);
    expect(tagged[0].isPreExisting).toBe(true);
    expect(tagged[1].isPreExisting).toBe(false);
  });

  test('Kiểm tra check-digit ISO 6346', () => {
    expect(validateIso6346('HLXU4021019').valid).toBe(true);
    expect(validateIso6346('HLXU4021010').valid).toBe(false);
  });
});

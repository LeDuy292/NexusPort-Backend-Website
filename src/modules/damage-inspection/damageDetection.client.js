'use strict';

/**
 * Adapter DamageDetectionClient — tách rời backend khỏi mô hình AI cụ thể.
 * Chỉ gọi AI service nội bộ (self-hosted FastAPI + YOLOv8n ONNX) hoặc Mock mode (AI_DAMAGE_MOCK=true).
 * Không gửi ảnh hay dữ liệu container ra API AI bên ngoài.
 */

const { YOLO_CLASS_TO_DOMAIN } = require('./damage.constants');

const DEFAULT_AI_TIMEOUT_MS = Number(process.env.AI_DAMAGE_TIMEOUT_MS || 5000);

function getInternalAiBaseUrl() {
  const raw = String(
    process.env.AI_SERVICE_URL ||
    process.env.RAILWAY_SERVICE_AI_SERVICE_URL ||
    'http://127.0.0.1:8000'
  ).trim().replace(/\/+$/, '');
  if (!raw) return 'http://127.0.0.1:8000';
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
}

/**
 * Trả dữ liệu giả lập có thể cấu hình cho demo / kiểm thử E2E các ca mức 0/1/2/3, ảnh mờ, nghi ngờ, timeout.
 */
function buildMockResponse({ gateTransactionId, images = [], mockScenario = 'NONE' }) {
  const scenario = String(mockScenario || 'NONE').toUpperCase();
  const faceList = images.length
    ? images.map((img) => ({ face: img.face || 'LEFT', qualityOk: true, qualityIssue: null }))
    : [{ face: 'LEFT', qualityOk: true, qualityIssue: null }];

  if (scenario === 'TIMEOUT') {
    return {
      ok: false,
      timedOut: true,
      error: 'AI damage-detect timeout (mock)',
      latencyMs: DEFAULT_AI_TIMEOUT_MS,
      modelVersion: 'mock-timeout',
      images: faceList,
      findings: [],
    };
  }

  if (scenario === 'BLUR') {
    return {
      ok: true,
      timedOut: false,
      latencyMs: 120,
      modelVersion: 'mock-damage-v1',
      images: faceList.map((f, i) => (i === 0 ? { ...f, qualityOk: false, qualityIssue: 'BLUR' } : f)),
      findings: [],
    };
  }

  const scenarios = {
    NONE: [],
    MINOR: [
      {
        face: 'LEFT',
        damageType: 'CORROSION',
        component: 'SIDE_PANEL',
        bbox: { x: 0.22, y: 0.35, w: 0.14, h: 0.12 },
        estimatedSizeMm: 80,
        estimatedDepthMm: null,
        areaRatio: 0.03,
        confidence: 0.91,
      },
    ],
    MODERATE: [
      {
        face: 'RIGHT',
        damageType: 'DENT',
        component: 'SIDE_PANEL',
        bbox: { x: 0.30, y: 0.28, w: 0.22, h: 0.18 },
        estimatedSizeMm: 180,
        estimatedDepthMm: 30,
        areaRatio: 0.08,
        confidence: 0.92,
      },
    ],
    SEVERE_HOLE: [
      {
        face: 'LEFT',
        damageType: 'HOLE',
        component: 'SIDE_PANEL',
        bbox: { x: 0.42, y: 0.30, w: 0.16, h: 0.14 },
        estimatedSizeMm: 140,
        estimatedDepthMm: null,
        areaRatio: 0.05,
        confidence: 0.94,
      },
    ],
    SEVERE_STRUCTURAL: [
      {
        face: 'FRONT',
        damageType: 'BENT',
        component: 'CORNER_POST',
        bbox: { x: 0.08, y: 0.15, w: 0.15, h: 0.55 },
        estimatedSizeMm: 420,
        estimatedDepthMm: 45,
        areaRatio: 0.12,
        confidence: 0.91,
      },
    ],
    SEVERE_SUSPECTED: [
      {
        face: 'DOOR',
        damageType: 'HOLE',
        component: 'DOOR_PANEL',
        bbox: { x: 0.36, y: 0.40, w: 0.12, h: 0.11 },
        estimatedSizeMm: 95,
        estimatedDepthMm: null,
        areaRatio: 0.04,
        confidence: 0.72,
      },
    ],
  };

  return {
    ok: true,
    timedOut: false,
    latencyMs: 185,
    gateTransactionId,
    modelVersion: 'mock-damage-v1',
    images: faceList,
    findings: scenarios[scenario] || scenarios.NONE,
  };
}

class DamageDetectionClient {
  constructor({ baseUrl, timeoutMs } = {}) {
    this.baseUrl = baseUrl || getInternalAiBaseUrl();
    this.timeoutMs = timeoutMs || DEFAULT_AI_TIMEOUT_MS;
  }

  /**
   * Gọi POST /internal/ai/damage-detect trên ai-service nội bộ (hoặc mock nếu AI_DAMAGE_MOCK=true / truyền mockScenario).
   */
  async detect({ gateTransactionId, images = [], mockScenario = null }) {
    const useMock =
      Boolean(mockScenario) ||
      String(process.env.AI_DAMAGE_MOCK || '').toLowerCase() === 'true';

    if (useMock) {
      return buildMockResponse({ gateTransactionId, images, mockScenario: mockScenario || 'NONE' });
    }

    const startedAt = Date.now();
    try {
      const res = await fetch(`${this.baseUrl}/internal/ai/damage-detect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gateTransactionId, images }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });

      const latencyMs = Date.now() - startedAt;
      if (!res.ok) {
        return {
          ok: false,
          timedOut: false,
          latencyMs,
          error: `AI service trả HTTP ${res.status}`,
          modelVersion: 'unavailable',
          images: images.map((img) => ({ face: img.face || 'LEFT', qualityOk: true, qualityIssue: null })),
          findings: [],
        };
      }

      const data = await res.json();
      const normalizedFindings = (data.findings || []).map((f) => {
        if (f.damageType) return f;
        const mapped = YOLO_CLASS_TO_DOMAIN[f.rawClass] || {
          damageType: 'DENT',
          defaultComponent: 'SIDE_PANEL',
          estimatedDepthMm: 25,
        };
        return {
          face: f.face || 'LEFT',
          damageType: mapped.damageType,
          component: f.component || mapped.defaultComponent,
          bbox: f.bbox,
          estimatedSizeMm: f.estimatedSizeMm ?? null,
          estimatedDepthMm: f.estimatedDepthMm ?? mapped.estimatedDepthMm,
          areaRatio: f.areaRatio ?? 0.05,
          confidence: Number(f.confidence ?? 0),
        };
      });

      return {
        ok: true,
        timedOut: false,
        latencyMs,
        modelVersion: data.modelVersion || 'yolov8n-container-damage-v1',
        images: data.images || images.map((img) => ({ face: img.face || 'LEFT', qualityOk: true, qualityIssue: null })),
        findings: normalizedFindings,
      };
    } catch (err) {
      const latencyMs = Date.now() - startedAt;
      const isTimeout = err?.name === 'TimeoutError' || /timeout|aborted/i.test(String(err?.message || ''));
      return {
        ok: false,
        timedOut: isTimeout,
        latencyMs,
        error: isTimeout ? `AI quá thời gian phản hồi (${this.timeoutMs}ms)` : (err?.message || 'AI service không phản hồi'),
        modelVersion: 'unavailable',
        images: images.map((img) => ({ face: img.face || 'LEFT', qualityOk: true, qualityIssue: null })),
        findings: [],
      };
    }
  }
}

module.exports = {
  DamageDetectionClient,
  buildMockResponse,
};

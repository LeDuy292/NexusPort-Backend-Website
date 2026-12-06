'use strict';

/**
 * NexusPort Enterprise AI Vision Service (Nhóm 1: IDP Chứng từ ePort & Giám định vỏ Container EIR)
 * - Tận dụng trực tiếp Azure AI Vision Image Analysis 4.0 (features=read,caption,tags) đã có sẵn.
 * - Hỗ trợ chuẩn ISO 6346 (tính check-digit và tự sửa lỗi OCR hay nhầm O↔0, I↔1, B↔8, S↔5, Z↔2).
 * - Thiết kế theo nguyên tắc Human-in-the-loop: trả về dữ liệu trích xuất + độ tin cậy + cảnh báo để nhân viên xác nhận.
 */

const ISO_CHAR_VALUES = {
  A: 10, B: 12, C: 13, D: 14, E: 15, F: 16, G: 17, H: 18, I: 19, J: 20,
  K: 21, L: 23, M: 24, N: 25, O: 26, P: 27, Q: 28, R: 29, S: 30, T: 31,
  U: 32, V: 34, W: 35, X: 36, Y: 37, Z: 38,
};

const DIGIT_FIX = { O: '0', Q: '0', D: '0', I: '1', L: '1', Z: '2', S: '5', G: '6', B: '8' };
const LETTER_FIX = { '0': 'O', '1': 'I', '2': 'Z', '5': 'S', '6': 'G', '8': 'B' };

function computeIso6346CheckDigit(code10) {
  let sum = 0;
  for (let i = 0; i < 10; i += 1) {
    const ch = code10[i];
    const val = ch >= '0' && ch <= '9' ? parseInt(ch, 10) : ISO_CHAR_VALUES[ch];
    if (val === undefined) return -1;
    sum += val * (1 << i);
  }
  const rem = sum % 11;
  return rem === 10 ? 0 : rem;
}

function validateAndFixIso6346(raw) {
  const clean = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length !== 11) {
    return { code: clean, valid: false, autoCorrected: false };
  }

  // Sửa cơ bản: 4 ký tự đầu phải là chữ, 7 ký tự sau phải là số
  let normalized = '';
  let changed = false;
  for (let i = 0; i < 4; i += 1) {
    const ch = clean[i];
    if (ch >= 'A' && ch <= 'Z') normalized += ch;
    else if (LETTER_FIX[ch]) { normalized += LETTER_FIX[ch]; changed = true; }
    else return { code: clean, valid: false, autoCorrected: false };
  }
  for (let i = 4; i < 11; i += 1) {
    const ch = clean[i];
    if (ch >= '0' && ch <= '9') normalized += ch;
    else if (DIGIT_FIX[ch]) { normalized += DIGIT_FIX[ch]; changed = true; }
    else return { code: clean, valid: false, autoCorrected: false };
  }

  // Kiểm tra check-digit chuẩn ISO 6346 (chỉ tự sửa lỗi rõ ràng chữ↔số như O↔0, B↔8, I↔1; không tự đoán đổi số gây nhầm sang container khác)
  const expected = computeIso6346CheckDigit(normalized.slice(0, 10));
  const actual = parseInt(normalized[10], 10);
  if (expected === actual) {
    return { code: normalized, valid: true, autoCorrected: changed, checkDigit: expected };
  }

  return {
    code: normalized,
    valid: false,
    autoCorrected: false,
    expectedCheckDigit: expected,
    actualCheckDigit: actual,
  };
}

function decodeBase64Document(imageBase64) {
  if (!imageBase64 || typeof imageBase64 !== 'string') {
    const err = new Error('Thiếu dữ liệu tệp đầu vào (imageBase64).');
    err.statusCode = 400;
    throw err;
  }
  const trimmed = imageBase64.trim();
  const isPdfDataUrl = /^data:application\/pdf/i.test(trimmed);
  const base64Part = trimmed.includes(',') ? trimmed.split(',').pop() : trimmed;
  const buf = Buffer.from(base64Part, 'base64');
  if (!buf || buf.length < 64) {
    const err = new Error('Dữ liệu tệp không hợp lệ hoặc quá nhỏ.');
    err.statusCode = 400;
    throw err;
  }
  if (buf.length > 8 * 1024 * 1024) {
    const err = new Error('Tệp vượt quá giới hạn 8MB. Vui lòng nén hoặc chọn tệp nhỏ hơn.');
    err.statusCode = 413;
    throw err;
  }
  const isPdfMagic = buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-';
  return { buffer: buf, isPdf: isPdfDataUrl || isPdfMagic };
}

function decodeBase64Image(imageBase64) {
  return decodeBase64Document(imageBase64).buffer;
}

function getAzureConfig() {
  const endpoint = String(process.env.AZURE_VISION_ENDPOINT || '').trim().replace(/\/+$/, '');
  const key = String(process.env.AZURE_VISION_KEY || '').trim();
  return { endpoint, key, configured: Boolean(endpoint && key) };
}

/**
 * Gọi Azure AI Vision Image Analysis 4.0.
 * Tự động fallback xuống features=read nếu region/tier không hỗ trợ caption/tags.
 */
async function analyzeWithAzureVision(imageBuffer, features = ['read', 'caption', 'tags']) {
  const { endpoint, key, configured } = getAzureConfig();
  if (!configured) {
    const err = new Error('Dịch vụ nhận diện AI hiện chưa sẵn sàng. Vui lòng thử lại sau.');
    err.statusCode = 503;
    throw err;
  }

  const callAnalyze = async (featList) => {
    const url = new URL(`${endpoint}/computervision/imageanalysis:analyze`);
    url.searchParams.set('api-version', '2024-02-01');
    url.searchParams.set('features', featList.join(','));
    url.searchParams.set('language', 'en');

    const res = await fetch(url.toString(), {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': key,
        'Content-Type': 'application/octet-stream',
      },
      body: imageBuffer,
      signal: AbortSignal.timeout(15000),
    });

    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  };

  let attempt = await callAnalyze(features);
  if (!attempt.ok && features.length > 1) {
    // Fallback sang read + tags nếu caption bị giới hạn theo region
    attempt = await callAnalyze(['read', 'tags']);
    if (!attempt.ok) {
      attempt = await callAnalyze(['read']);
    }
  }

  if (!attempt.ok) {
    const detail = attempt.data?.error?.message || `HTTP ${attempt.status}`;
    const err = new Error('Không thể xử lý ảnh tải lên. Vui lòng kiểm tra lại định dạng hoặc độ nét ảnh.');
    err.statusCode = 502;
    throw err;
  }

  const readBlocks = attempt.data?.readResult?.blocks || [];
  const lines = [];
  const wordConfs = [];
  for (const block of readBlocks) {
    for (const line of block.lines || []) {
      const text = String(line.text || '').trim();
      if (text) lines.push(text);
      for (const word of line.words || []) {
        if (typeof word.confidence === 'number') wordConfs.push(word.confidence);
      }
    }
  }

  const avgOcrConfidence = wordConfs.length
    ? Number((wordConfs.reduce((a, b) => a + b, 0) / wordConfs.length).toFixed(3))
    : 0;

  const caption = attempt.data?.captionResult?.text || '';
  const captionConfidence = typeof attempt.data?.captionResult?.confidence === 'number'
    ? Number(attempt.data.captionResult.confidence.toFixed(3))
    : 0;

  const tags = (attempt.data?.tagsResult?.values || []).map((t) => ({
    name: String(t.name || '').toLowerCase(),
    confidence: Number((t.confidence || 0).toFixed(3)),
  }));

  return {
    lines,
    rawText: lines.join('\n'),
    avgOcrConfidence,
    caption,
    captionConfidence,
    tags,
  };
}

function extractContainersFromText(rawText) {
  const results = [];
  const seen = new Set();
  // Cho phép khoảng trắng hoặc gạch nối giữa 4 chữ đầu và 7 số cuối (ví dụ: MSCU 123456 7 hoặc MSKU-9082103)
  const regex = /\b([A-Z0-9]{3}[UJZ])[\s\-]*([0-9OQDILZSGB]{6})[\s\-]*([0-9OQDILZSGB])\b/gi;
  let match;
  while ((match = regex.exec(rawText.toUpperCase())) !== null) {
    const candidate = `${match[1]}${match[2]}${match[3]}`;
    const check = validateAndFixIso6346(candidate);
    if (check.code && check.code.length === 11 && !seen.has(check.code)) {
      seen.add(check.code);
      results.push(check);
    }
  }
  // Ưu tiên mã hợp lệ ISO 6346 lên đầu
  results.sort((a, b) => Number(b.valid) - Number(a.valid));
  return results;
}

function extractIsoSizeFromText(rawText) {
  const upper = rawText.toUpperCase();
  if (/\b45[GH]1\b|\b45\s*(?:FT|'|HC)\b/.test(upper)) return '45HC';
  if (/\b45R1\b|\b40\s*RF\b|\b40'?\s*REEFER\b/.test(upper)) return '40RF';
  if (/\b22R1\b|\b20\s*RF\b|\b20'?\s*REEFER\b/.test(upper)) return '20RF';
  if (/\b45G1\b|\b40\s*HC\b|\b40'?\s*HIGH\s*CUBE\b/.test(upper)) return '40HC';
  if (/\b42G1\b|\b40\s*(?:GP|DC|FT|')\b/.test(upper)) return '40GP';
  if (/\b22G1\b|\b20\s*(?:GP|DC|FT|')\b/.test(upper)) return '20GP';
  return '';
}

function extractPlateFromText(rawText) {
  const upper = rawText.toUpperCase();
  const m = upper.match(/\b([0-9]{2})[\s\-._]*([A-Z]{1,2}[0-9]?)[\s\-._]*([0-9]{3})[\s\-._]*([0-9]{2})\b/);
  if (m) return `${m[1]}${m[2]}-${m[3]}.${m[4]}`;
  const m4 = upper.match(/\b([0-9]{2})[\s\-._]*([A-Z]{1,2})[\s\-._]*([0-9]{4})\b/);
  if (m4) return `${m4[1]}${m4[2]}-${m4[3]}`;
  return '';
}

function parseVnDate(str) {
  const m = String(str || '').match(/(\d{2})[/\-.](\d{2})[/\-.](\d{4})/);
  if (!m) return null;
  const [, dd, mm, yyyy] = m;
  const iso = `${yyyy}-${mm}-${dd}`;
  const dt = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(dt.getTime()) ? null : { iso, date: dt };
}

/**
 * Gọi Azure Computer Vision v3.2 Read API cho tệp PDF (hỗ trợ nhiều trang).
 */
async function analyzePdfWithAzureRead(pdfBuffer) {
  const { endpoint, key, configured } = getAzureConfig();
  if (!configured) {
    const err = new Error('Dịch vụ nhận diện AI hiện chưa sẵn sàng. Vui lòng thử lại sau.');
    err.statusCode = 503;
    throw err;
  }

  const submitUrl = `${endpoint}/vision/v3.2/read/analyze?pages=1-5`;
  const submitRes = await fetch(submitUrl, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': key,
      'Content-Type': 'application/pdf',
    },
    body: pdfBuffer,
    signal: AbortSignal.timeout(15000),
  });

  if (!submitRes.ok) {
    const errData = await submitRes.json().catch(() => ({}));
    const detail = errData?.error?.message || `HTTP ${submitRes.status}`;
    const err = new Error('Không thể xử lý tệp PDF tải lên. Vui lòng kiểm tra lại tệp.');
    err.statusCode = 502;
    throw err;
  }

  const operationLocation = submitRes.headers.get('operation-location') || submitRes.headers.get('Operation-Location');
  if (!operationLocation) {
    const err = new Error('Hệ thống chưa đọc được tệp PDF này. Vui lòng thử lại.');
    err.statusCode = 502;
    throw err;
  }

  let pollData = null;
  for (let i = 0; i < 18; i += 1) {
    await new Promise((r) => setTimeout(r, i === 0 ? 500 : 750));
    const pollRes = await fetch(operationLocation, {
      method: 'GET',
      headers: { 'Ocp-Apim-Subscription-Key': key },
      signal: AbortSignal.timeout(10000),
    });
    pollData = await pollRes.json().catch(() => ({}));
    if (pollData?.status === 'succeeded') break;
    if (pollData?.status === 'failed') {
      const err = new Error('Không thể đọc nội dung tệp PDF này. Vui lòng tải bản rõ nét hơn.');
      err.statusCode = 502;
      throw err;
    }
  }

  if (!pollData || pollData.status !== 'succeeded') {
    const err = new Error('Quá thời gian xử lý tệp PDF. Vui lòng thử lại hoặc dùng tệp nhẹ hơn.');
    err.statusCode = 504;
    throw err;
  }

  const readResults = pollData?.analyzeResult?.readResults || [];
  const lines = [];
  const wordConfs = [];
  for (const page of readResults) {
    for (const line of page.lines || []) {
      const text = String(line.text || '').trim();
      if (text) lines.push(text);
      for (const word of line.words || []) {
        if (typeof word.confidence === 'number') wordConfs.push(word.confidence);
      }
    }
  }

  const avgOcrConfidence = wordConfs.length
    ? Number((wordConfs.reduce((a, b) => a + b, 0) / wordConfs.length).toFixed(3))
    : 0;

  return {
    lines,
    rawText: lines.join('\n'),
    avgOcrConfidence,
    caption: '',
    captionConfidence: 0,
    tags: [],
    pagesCount: readResults.length,
  };
}

/**
 * 1. AI IDP: Trích xuất thông tin chứng từ ePort (B/L, eDO, Booking Note, Tờ khai Hải quan, Cà vẹt, GPLX/CCCD).
 * Hỗ trợ cả ảnh (JPG/PNG/WEBP) và PDF nhiều trang.
 */
async function extractDocument({ imageBase64, fileBase64, docType = 'AUTO' }) {
  const { buffer, isPdf } = decodeBase64Document(imageBase64 || fileBase64);
  const analysis = isPdf
    ? await analyzePdfWithAzureRead(buffer)
    : await analyzeWithAzureVision(buffer, ['read']);
  const { rawText, lines, avgOcrConfidence } = analysis;
  const upper = rawText.toUpperCase();
  const warnings = [];

  const containers = extractContainersFromText(rawText);
  const primaryContainer = containers[0] || null;
  if (primaryContainer && !primaryContainer.valid) {
    warnings.push(`Số container ${primaryContainer.code} chưa đúng quy chuẩn (chữ số cuối dự kiến là ${primaryContainer.expectedCheckDigit}). Vui lòng kiểm tra lại.`);
  } else if (primaryContainer && primaryContainer.autoCorrected) {
    warnings.push(`Hệ thống đã tự chuẩn hóa số container thành ${primaryContainer.code}.`);
  }

  // Số Booking / Reg
  const bookingMatch = upper.match(/(?:BOOKING\s*(?:NO|NUMBER|REF|#)?|BK\s*NO|MÃ\s*ĐẶT\s*CHỖ)\s*[:.#-]?\s*([A-Z0-9][A-Z0-9\-/]{4,24})/)
    || upper.match(/\b((?:BK|BKG|REG)[A-Z0-9\-]{4,20})\b/);

  // Số B/L
  const blMatch = upper.match(/(?:B\/L\s*(?:NO|NUMBER|#)?|BILL\s*OF\s*LADING\s*(?:NO|#)?|SỐ\s*VẬN\s*ĐƠN)\s*[:.#-]?\s*([A-Z0-9][A-Z0-9\-/]{4,24})/)
    || upper.match(/\b(BL[\-]?[A-Z0-9\-]{5,20})\b/);

  // Số eDO / D/O
  const edoMatch = upper.match(/(?:E[\-\s]?D\/?O|DELIVERY\s*ORDER|LỆNH\s*GIAO\s*HÀNG)\s*(?:NO|NUMBER|#)?\s*[:.#-]?\s*([A-Z0-9][A-Z0-9\-/]{4,24})/)
    || upper.match(/\b(EDO[\-]?[A-Z0-9\-]{4,20})\b/);

  // Số Tờ khai Hải quan (VN chuẩn 12 chữ số bắt đầu bằng 10 hoặc 30)
  const customsMatch = upper.match(/(?:TỜ\s*KHAI|DECLARATION\s*(?:NO|#)?|CUSTOMS\s*(?:NO|#)?|SỐ\s*TK)\s*[:.#-]?\s*(\d{10,14})/)
    || upper.match(/\b([13]0\d{10})\b/);

  // Số Seal (niêm phong)
  const sealMatch = upper.match(/(?:SEAL\s*(?:NO|NUMBER|#)?|SỐ\s*CHÌ|NIÊM\s*PHONG)\s*[:.#-]?\s*([A-Z0-9][A-Z0-9\-]{3,18})/)
    || upper.match(/\b(SL[\-][A-Z0-9]{4,12})\b/);

  // Số chuyến tàu (Voyage)
  const voyageMatch = upper.match(/(?:VOYAGE\s*(?:NO|#)?|CHUYẾN\s*TÀU|VOY\.?)\s*[:.#-]?\s*([A-Z0-9][A-Z0-9\-]{3,16})/);

  // Trọng lượng VGM / Gross Weight (kg)
  let grossWeightKg = null;
  const weightMatch = upper.match(/(?:VGM|GROSS\s*WEIGHT|TRỌNG\s*LƯỢNG|KHỐI\s*LƯỢNG|G\.W\.?)\s*[:.#-]?\s*([\d.,]{2,9})\s*(KG|KGS|MT|TẤN|TONS?)?/);
  if (weightMatch) {
    const rawNum = weightMatch[1].replace(/,/g, '');
    const parsed = parseFloat(rawNum);
    const unit = (weightMatch[2] || 'KG').toUpperCase();
    if (Number.isFinite(parsed) && parsed > 0) {
      grossWeightKg = Math.round(unit.startsWith('M') || unit.startsWith('T') ? parsed * 1000 : parsed);
    }
  }

  // Biển số & Tải trọng (Cà vẹt / Đăng kiểm)
  const plateNumber = extractPlateFromText(rawText);

  // CCCD / GPLX & Ngày hết hạn
  const idCardMatch = upper.match(/(?:CCCD|SỐ\s*CĂN\s*CƯỚC|ID\s*NO\.?)\s*[:.#-]?\s*(\d{9,12})/);
  const licenseMatch = upper.match(/(?:GPLX|SỐ\s*GIẤY\s*PHÉP|LICENSE\s*NO\.?)\s*[:.#-]?\s*(\d{10,12})/);
  const licenseClassMatch = upper.match(/(?:HẠNG|CLASS)\s*[:.-]?\s*(FC|CE|C1E|C|D|E|B2)\b/);

  let expiryDate = null;
  const expMatch = upper.match(/(?:CÓ\s*GIÁ\s*TRỊ\s*ĐẾN|HẠN\s*SỬ\s*DỤNG|EXPIRY|VALID\s*UNTIL|ĐẾN\s*NGÀY)\s*[:.-]?\s*(\d{2}[/\-.]\d{2}[/\-.]\d{4})/);
  if (expMatch) {
    const parsedDate = parseVnDate(expMatch[1]);
    if (parsedDate) {
      expiryDate = parsedDate.iso;
      const diffDays = Math.ceil((parsedDate.date.getTime() - Date.now()) / (24 * 3600 * 1000));
      if (diffDays < 0) {
        warnings.push(`Giấy tờ đã hết hạn từ ngày ${parsedDate.iso}!`);
      } else if (diffDays <= 30) {
        warnings.push(`Giấy tờ sắp hết hạn (còn ${diffDays} ngày — đến ${parsedDate.iso}).`);
      }
    }
  }

  const extracted = {
    containerNumber: primaryContainer?.code || '',
    containerIsoValid: primaryContainer ? primaryContainer.valid : null,
    containerNumbers: containers,
    containerIsoSize: extractIsoSizeFromText(rawText),
    carrierBookingNumber: bookingMatch ? bookingMatch[1] : '',
    billOfLadingNumber: blMatch ? blMatch[1] : '',
    deliveryOrderNumber: edoMatch ? edoMatch[1] : '',
    customsDeclarationNumber: customsMatch ? customsMatch[1] : '',
    sealNumber: sealMatch ? sealMatch[1] : '',
    voyageNumber: voyageMatch ? voyageMatch[1] : '',
    grossWeightKg,
    plateNumber,
    idCardNumber: idCardMatch ? idCardMatch[1] : '',
    licenseNumber: licenseMatch ? licenseMatch[1] : '',
    licenseClass: licenseClassMatch ? licenseClassMatch[1] : '',
    expiryDate,
  };

  const fieldsDetectedCount = Object.entries(extracted)
    .filter(([k, v]) => k !== 'containerNumbers' && k !== 'containerIsoValid' && v !== '' && v !== null)
    .length;

  if (fieldsDetectedCount === 0) {
    warnings.push('AI chưa tìm thấy mã chứng từ rõ ràng trong ảnh. Vui lòng chụp rõ nét hơn hoặc nhập thủ công.');
  }

  return {
    provider: 'nexusport-ai',
    sourceFormat: isPdf ? 'pdf' : 'image',
    pagesCount: analysis.pagesCount || 1,
    docType,
    confidence: avgOcrConfidence,
    fieldsDetectedCount,
    extracted,
    warnings,
    linesCount: lines.length,
    rawText: rawText.slice(0, 2000),
  };
}

function getAiServiceUrl() {
  const raw = String(
    process.env.AI_SERVICE_URL ||
    process.env.RAILWAY_SERVICE_AI_SERVICE_URL ||
    'http://127.0.0.1:8000'
  ).trim().replace(/\/+$/, '');
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  return `https://${raw}`;
}

async function callYoloContainerDamage(imageBase64, confThreshold = 0.25) {
  const baseUrl = getAiServiceUrl();
  if (!baseUrl) return null;
  try {
    const res = await fetch(`${baseUrl}/api/v1/inspect-container-damage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image_base64: imageBase64, conf_threshold: confThreshold }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    const payload = await res.json().catch(() => null);
    const data = payload?.data;
    if (!data || !data.available) return null;
    return data;
  } catch {
    return null;
  }
}

/**
 * 2. AI Giám định vỏ Container & Seal lập biên bản EIR tự động.
 * Kết hợp model YOLOv8n tự huấn luyện (phát hiện & khoanh vùng 5 loại hư hại vỏ container)
 * cùng Azure Vision Image Analysis 4.0 (OCR ISO 6346, Seal & kiểm tra ảnh có phải container).
 */
async function inspectContainerCondition({ imageBase64, expectedContainerNo = '', expectedSealNo = '' }) {
  const buffer = decodeBase64Image(imageBase64);
  const [azureOutcome, yoloResult] = await Promise.all([
    analyzeWithAzureVision(buffer, ['read', 'caption', 'tags']).catch((error) => ({ azureError: error })),
    callYoloContainerDamage(imageBase64, 0.25),
  ]);
  // Azure Vision chưa cấu hình hoặc lỗi: vẫn dùng mô hình YOLO phát hiện hư hỏng nếu dịch vụ AI nội bộ chạy được.
  const azureUnavailable = Boolean(azureOutcome?.azureError);
  if (azureUnavailable && !yoloResult?.available) throw azureOutcome.azureError;
  const analysis = azureUnavailable
    ? { rawText: '', avgOcrConfidence: 0, caption: '', captionConfidence: 0, tags: [] }
    : azureOutcome;
  const { rawText, avgOcrConfidence, caption, captionConfidence, tags } = analysis;

  const containers = extractContainersFromText(rawText);
  const primaryContainer = containers[0] || null;
  const detectedContainerNo = primaryContainer?.code || '';

  const upperText = rawText.toUpperCase();
  const sealMatch = upperText.match(/(?:SEAL\s*(?:NO|#)?|SL[\-])\s*[:.#-]?\s*([A-Z0-9\-]{4,16})/)
    || upperText.match(/\b(SL[\-][A-Z0-9]{4,12})\b/);
  const detectedSealNo = sealMatch ? sealMatch[1] : '';

  const visualText = `${caption.toLowerCase()} ${tags.map((t) => t.name).join(' ')}`;

  // Phân tích dấu hiệu hư hỏng từ caption + tags của Azure Vision
  const rules = [
    {
      damageType: 'Thủng',
      severity: 'severe',
      keywords: ['hole', 'puncture', 'torn', 'ripped', 'pierced', 'shattered', 'collapsed', 'crushed'],
      label: 'Phát hiện dấu hiệu thủng / rách hoặc biến dạng nặng trên bề mặt vỏ container',
    },
    {
      damageType: 'Biến dạng cấu trúc',
      severity: 'severe',
      keywords: ['wreck', 'wrecked', 'smashed', 'bent', 'deformed', 'collapsed', 'broken', 'damaged'],
      label: 'Phát hiện dấu hiệu biến dạng kết cấu / hư hại khung vỏ container',
    },
    {
      damageType: 'Đứt niêm phong',
      severity: 'severe',
      keywords: ['open door', 'opened', 'unsealed', 'broken lock', 'broken seal'],
      label: 'Phát hiện dấu hiệu cửa container mở hoặc niêm phong bất thường',
    },
    {
      damageType: 'Móp',
      severity: 'medium',
      keywords: ['dent', 'dented', 'battered', 'bumped', 'crumpled', 'impact'],
      label: 'Phát hiện dấu hiệu móp méo trên thân/vách container',
    },
    {
      damageType: 'Rỉ sét',
      severity: 'medium',
      keywords: ['rust', 'rusty', 'corroded', 'corrosion', 'oxidized', 'weathered', 'old'],
      label: 'Phát hiện dấu hiệu ăn mòn / rỉ sét bề mặt tôn vỏ container',
    },
    {
      damageType: 'Trầy xước',
      severity: 'light',
      keywords: ['scratch', 'scratched', 'peeling', 'chipped', 'scrape', 'dirty', 'stain', 'graffiti'],
      label: 'Phát hiện dấu hiệu trầy xước sơn hoặc bám bẩn bề mặt vỏ',
    },
  ];

  const findings = [];
  let matchedRule = null;
  for (const rule of rules) {
    const hitWords = rule.keywords.filter((kw) => visualText.includes(kw));
    if (hitWords.length > 0) {
      findings.push({
        damageType: rule.damageType,
        severity: rule.severity,
        reason: rule.label,
        matchedSignals: hitWords,
      });
      if (!matchedRule) matchedRule = rule;
    }
  }

  // Kiểm tra đối chiếu với container kỳ vọng & seal kỳ vọng
  const warnings = [];
  const normExpectedCont = String(expectedContainerNo || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  let containerMatchesExpected = null;
  if (normExpectedCont && detectedContainerNo) {
    containerMatchesExpected = normExpectedCont === detectedContainerNo;
    if (!containerMatchesExpected) {
      warnings.push(`Mã container AI đọc được (${detectedContainerNo}) khác với mã đang chọn (${normExpectedCont}).`);
    }
  }
  if (primaryContainer && !primaryContainer.valid) {
    warnings.push(`Số container ${detectedContainerNo} chưa đúng quy chuẩn — cần nhân viên đối chiếu trực tiếp.`);
  }

  const normExpectedSeal = String(expectedSealNo || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const normDetectedSeal = detectedSealNo.toUpperCase().replace(/[^A-Z0-9]/g, '');
  let sealStatus = 'NOT_VISIBLE';
  if (matchedRule?.damageType === 'Đứt niêm phong') {
    sealStatus = 'BROKEN_OR_MISSING';
  } else if (detectedSealNo) {
    if (normExpectedSeal && normExpectedSeal !== normDetectedSeal) {
      sealStatus = 'MISMATCH';
      warnings.push(`Số seal đọc được (${detectedSealNo}) không khớp số seal khai báo (${expectedSealNo}).`);
    } else {
      sealStatus = 'INTACT';
    }
  }

  // Kiểm tra xem ảnh có thực sự là ảnh chụp vỏ container / phương tiện tại cảng hay không
  const captionLower = caption.toLowerCase();
  const highConfTags = tags.filter((t) => (t.confidence || 0) >= 0.5).map((t) => t.name);
  const tagText = highConfTags.join(' ');
  const combinedVisual = `${captionLower} ${tagText}`;

  const nonContainerRegex = /\b(chart|graph|diagram|screenshot|webpage|website|web page|browser|slide|presentation|infographic|document|spreadsheet|table|poster|flyer|brochure|logo|icon|cartoon|anime|illustration|drawing|sketch|meme|selfie|portrait|food|dish|meal|drink|coffee|animal|cat|dog|pet|flower|bedroom|kitchen|living room|computer screen|monitor|ui|interface)\b/i;
  // Loại bỏ cụm "container ship" (tàu chở hàng ở nền slide/ảnh biển) khỏi tín hiệu vỏ container trực tiếp
  const visualWithoutShip = combinedVisual.replace(/\bcontainer\s+ship\b/gi, '');
  const hasStrongNonContainerCue =
    nonContainerRegex.test(captionLower) ||
    highConfTags.some((t) => /^(screenshot|chart|diagram|graph|document|webpage|website|graphic design|infographic|slide|presentation|cartoon|anime|illustration|selfie|food|animal|cat|dog|indoor|furniture)$/i.test(t));

  const hasContainerCue =
    Boolean(detectedContainerNo) ||
    /\b(shipping container|cargo container|intermodal|container|cargo|freight|truck|trailer|tractor|shipping|corrugated|steel|metal|door|seal|port|shipyard|yard|crane|warehouse|boxcar)\b/i.test(visualWithoutShip);

  // Không có Azure thì không kiểm tra được ảnh có phải vỏ container: chấp nhận ảnh và ghi chú rõ ở cảnh báo.
  const isValidContainerPhoto = azureUnavailable || Boolean(detectedContainerNo) || (hasContainerCue && !hasStrongNonContainerCue);
  if (azureUnavailable) {
    warnings.push('Chưa kiểm tra được ảnh có phải vỏ container và chưa đọc được mã container/seal (Azure Vision chưa sẵn sàng). Kết quả chỉ dựa trên mô hình phát hiện hư hỏng.');
  }

  if (!isValidContainerPhoto) {
    warnings.unshift(
      'Ảnh tải lên không phải ảnh chụp vỏ container thực tế. Vui lòng tải ảnh chụp trực tiếp thân, vách, cửa hoặc niêm phong container để AI giám định EIR.'
    );
    return {
      provider: 'nexusport-ai',
      condition: 'NOT_A_CONTAINER',
      isContainerPhoto: false,
      damageType: null,
      severity: null,
      detectedContainerNo: '',
      containerIsoValid: null,
      containerAutoCorrected: false,
      containerMatchesExpected: null,
      detectedSealNo: '',
      sealStatus: 'NOT_VISIBLE',
      visualCaption: caption,
      detectedTags: tags.slice(0, 12),
      findings: [],
      warnings,
      confidence: Number((captionConfidence || 0.75).toFixed(3)),
      suggestedDescription: '',
    };
  }

  const yoloDetections = Array.isArray(yoloResult?.detections) ? yoloResult.detections : [];
  const yoloPrimary = yoloResult?.primaryDamage || yoloDetections[0] || null;
  const yoloUsed = Boolean(yoloResult?.available);

  if (yoloDetections.length > 0) {
    // Đưa kết quả phát hiện từ model YOLOv8n tự huấn luyện lên đầu findings
    const grouped = new Map();
    for (const det of yoloDetections) {
      const key = `${det.labelVi}|${det.severity}`;
      if (!grouped.has(key)) {
        grouped.set(key, {
          damageType: det.damageType,
          labelVi: det.labelVi,
          severity: det.severity,
          count: 0,
          maxConf: det.confidence,
        });
      }
      const g = grouped.get(key);
      g.count += 1;
      g.maxConf = Math.max(g.maxConf, det.confidence);
    }
    for (const g of grouped.values()) {
      findings.unshift({
        damageType: g.damageType,
        severity: g.severity,
        reason: `Phát hiện ${g.count} vị trí ${g.labelVi.toLowerCase()} (độ tin cậy ${Math.round(g.maxConf * 100)}%)`,
        matchedSignals: [g.labelVi],
        source: 'nexusport-ai',
      });
    }
  }

  const condition = yoloPrimary || matchedRule ? 'DAMAGED' : 'SOUND';
  const severity = yoloPrimary ? yoloPrimary.severity : (matchedRule ? matchedRule.severity : 'light');
  const damageType = yoloPrimary ? yoloPrimary.damageType : (matchedRule ? matchedRule.damageType : 'Móp');

  const summaryParts = [];
  if (detectedContainerNo) {
    summaryParts.push(`Nhận diện số container ${detectedContainerNo} (${primaryContainer?.valid ? 'đúng chuẩn mã container' : 'cần đối chiếu lại mã số'}).`);
  }
  if (detectedSealNo) {
    summaryParts.push(`Ghi nhận số niêm phong (seal): ${detectedSealNo}.`);
  }
  if (yoloPrimary) {
    const detSummary = yoloDetections
      .slice(0, 4)
      .map((d) => `${d.labelVi} (${Math.round(d.confidence * 100)}%)`)
      .join(', ');
    summaryParts.push(
      `Phát hiện ${yoloDetections.length} vị trí hư hại trên vỏ container: ${detSummary} (loại hư hại chính: "${damageType}", mức độ: ${severity === 'severe' ? 'Nặng' : severity === 'medium' ? 'Vừa' : 'Nhẹ'}).`
    );
  } else if (matchedRule) {
    summaryParts.push(`Nhận định sơ bộ: ${matchedRule.label} (loại hư hại: "${matchedRule.damageType}", mức độ: ${severity === 'severe' ? 'Nặng' : severity === 'medium' ? 'Vừa' : 'Nhẹ'}).`);
  } else {
    summaryParts.push('Chưa phát hiện dấu hiệu thủng, móp nặng hay rỉ sét rõ rệt trên ảnh này. Nhân viên hiện trường vui lòng kiểm tra trực quan thêm các mặt khác và bổ sung mô tả nếu có trầy xước hoặc hư hại nhỏ.');
  }

  const overallConfidence = Number(
    (
      yoloPrimary
        ? Math.max(yoloPrimary.confidence, captionConfidence || 0)
        : (avgOcrConfidence > 0 && captionConfidence > 0
          ? (avgOcrConfidence + captionConfidence) / 2
          : Math.max(avgOcrConfidence, captionConfidence, 0.72))
    ).toFixed(3)
  );

  return {
    provider: 'nexusport-ai',
    yoloModel: null,
    condition, // 'SOUND' | 'DAMAGED' | 'NOT_A_CONTAINER'
    isContainerPhoto: true,
    damageType,
    severity, // 'light' | 'medium' | 'severe'
    detections: yoloDetections,
    detectedContainerNo,
    containerIsoValid: primaryContainer ? primaryContainer.valid : null,
    containerAutoCorrected: primaryContainer ? Boolean(primaryContainer.autoCorrected) : false,
    containerMatchesExpected,
    detectedSealNo,
    sealStatus,
    visualCaption: caption,
    detectedTags: tags.slice(0, 12),
    findings,
    warnings,
    confidence: overallConfidence,
    suggestedDescription: summaryParts.join(' '),
  };
}

module.exports = {
  validateAndFixIso6346,
  extractDocument,
  inspectContainerCondition,
};

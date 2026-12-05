'use strict';

const crypto = require('crypto');

const CAPTCHA_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const CAPTCHA_LENGTH = 5;
const CAPTCHA_TTL_MS = 5 * 60 * 1000; // 5 phút
const MAX_USED_NONCES = 5000;

// Chống dùng lại (replay) cùng một mã CAPTCHA sau khi đã kiểm tra
const usedNonces = new Map();

function getSecret() {
  return process.env.CAPTCHA_SECRET || process.env.JWT_SECRET || 'NexusPort_Captcha_Fallback_Secret_2026!';
}

function pruneExpiredNonces(now = Date.now()) {
  if (usedNonces.size < 200) return;
  for (const [nonce, exp] of usedNonces.entries()) {
    if (exp <= now) usedNonces.delete(nonce);
  }
  while (usedNonces.size > MAX_USED_NONCES) {
    const firstKey = usedNonces.keys().next().value;
    usedNonces.delete(firstKey);
  }
}

function hmacHex(input) {
  return crypto.createHmac('sha256', getSecret()).update(input).digest('hex');
}

function randomInt(min, max) {
  return crypto.randomInt(min, max + 1);
}

function generateCode(length = CAPTCHA_LENGTH) {
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += CAPTCHA_ALPHABET[crypto.randomInt(0, CAPTCHA_ALPHABET.length)];
  }
  return code;
}

function renderSvg(code) {
  const width = 164;
  const height = 48;
  const colors = ['#ff682c', '#f8fafc', '#fbbf24', '#38bdf8', '#fb923c', '#e2e8f0'];

  const noiseLines = [];
  for (let i = 0; i < 4; i += 1) {
    const x1 = randomInt(2, 28);
    const y1 = randomInt(6, height - 6);
    const cx = randomInt(45, width - 45);
    const cy = randomInt(4, height - 4);
    const x2 = randomInt(width - 28, width - 2);
    const y2 = randomInt(6, height - 6);
    const color = colors[randomInt(0, colors.length - 1)];
    noiseLines.push(
      `<path d="M${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}" fill="none" stroke="${color}" stroke-opacity="0.28" stroke-width="1.3" stroke-linecap="round"/>`
    );
  }

  const noiseDots = [];
  for (let i = 0; i < 18; i += 1) {
    const cx = randomInt(4, width - 4);
    const cy = randomInt(4, height - 4);
    const r = (randomInt(8, 16) / 10).toFixed(1);
    const color = colors[randomInt(0, colors.length - 1)];
    noiseDots.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" fill-opacity="0.32"/>`);
  }

  const stepX = (width - 28) / code.length;
  const chars = code.split('').map((ch, idx) => {
    const x = Math.round(18 + idx * stepX + randomInt(-2, 3));
    const y = randomInt(31, 36);
    const rot = randomInt(-18, 18);
    const size = randomInt(22, 26);
    const color = idx % 2 === 0 ? '#ffffff' : '#ff8a54';
    return `<text x="${x}" y="${y}" fill="${color}" font-family="'Courier New', Consolas, monospace" font-size="${size}" font-weight="800" transform="rotate(${rot} ${x} ${y})" letter-spacing="1">${ch}</text>`;
  });

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Mã xác thực CAPTCHA">`,
    `<defs><linearGradient id="cg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#141822"/><stop offset="100%" stop-color="#0b0d13"/></linearGradient></defs>`,
    `<rect width="${width}" height="${height}" rx="8" fill="url(#cg)"/>`,
    ...noiseLines,
    ...noiseDots,
    ...chars,
    `</svg>`,
  ].join('');
}

function isTurnstileEnabled() {
  return Boolean((process.env.TURNSTILE_SECRET_KEY || '').trim());
}

function getTurnstileSiteKey() {
  return (process.env.TURNSTILE_SITE_KEY || '').trim();
}

/**
 * Tạo thử thách CAPTCHA cho màn hình đăng nhập.
 * - Nếu đã cấu hình TURNSTILE_SECRET_KEY (+ TURNSTILE_SITE_KEY): ưu tiên Cloudflare Turnstile.
 * - Nếu chưa cấu hình (localhost/offline): tự động trả về SVG CAPTCHA self-hosted.
 */
function createCaptcha() {
  if (isTurnstileEnabled() && getTurnstileSiteKey()) {
    return {
      provider: 'turnstile',
      siteKey: getTurnstileSiteKey(),
    };
  }

  pruneExpiredNonces();
  const code = generateCode();
  const nonce = crypto.randomBytes(12).toString('hex');
  const exp = Date.now() + CAPTCHA_TTL_MS;
  const answerHash = hmacHex(`ans:${nonce}:${code}`);
  const payload = `${nonce}.${exp}.${answerHash}`;
  const sig = hmacHex(`sig:${payload}`);
  const captchaId = Buffer.from(`${payload}.${sig}`, 'utf8').toString('base64url');

  return {
    provider: 'svg',
    captchaId,
    svg: renderSvg(code),
    expiresInSeconds: Math.floor(CAPTCHA_TTL_MS / 1000),
  };
}

/**
 * Xác thực token Cloudflare Turnstile phía server qua Siteverify API.
 */
async function verifyTurnstileToken(token, remoteIp) {
  const secret = (process.env.TURNSTILE_SECRET_KEY || '').trim();
  const cleanToken = String(token || '').trim();

  if (!cleanToken) {
    const err = new Error('Vui lòng hoàn tất xác minh bảo mật Cloudflare Turnstile.');
    err.statusCode = 422;
    err.field = 'captcha';
    throw err;
  }

  let res;
  try {
    const body = new URLSearchParams({
      secret,
      response: cleanToken,
    });
    if (remoteIp) {
      body.set('remoteip', String(remoteIp));
    }
    res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: AbortSignal.timeout(8000),
    });
  } catch (networkErr) {
    console.error('[Turnstile] Network error calling siteverify:', networkErr.message);
    const err = new Error('Không thể kết nối máy chủ xác minh bảo mật. Vui lòng thử lại.');
    err.statusCode = 503;
    err.field = 'captcha';
    throw err;
  }

  const outcome = await res.json().catch(() => null);
  if (!res.ok || !outcome?.success) {
    const codes = Array.isArray(outcome?.['error-codes']) ? outcome['error-codes'].join(', ') : 'unknown';
    console.warn(`[Turnstile] Verification failed (${codes})`);
    const err = new Error('Xác minh bảo mật không hợp lệ hoặc đã hết hạn. Vui lòng xác minh lại.');
    err.statusCode = 422;
    err.field = 'captcha';
    throw err;
  }

  return true;
}

/**
 * Bộ xác thực thống nhất cho đăng nhập:
 * - Nếu bật TURNSTILE_SECRET_KEY trên server: bắt buộc xác thực Turnstile token.
 * - Ngược lại: dùng SVG CAPTCHA self-hosted.
 */
async function verifyLoginChallenge({ turnstileToken, captchaId, captchaAnswer, remoteIp }) {
  if (isTurnstileEnabled()) {
    return verifyTurnstileToken(turnstileToken, remoteIp);
  }
  return verifyCaptcha(captchaId, captchaAnswer);
}

/**
 * Xác thực mã CAPTCHA phía server (case-insensitive, một lần duy nhất).
 */
function verifyCaptcha(captchaId, rawAnswer) {
  const answer = String(rawAnswer || '').trim().toUpperCase();
  if (!captchaId || typeof captchaId !== 'string') {
    const err = new Error('Thiếu phiên xác thực CAPTCHA. Vui lòng tải lại mã và thử lại.');
    err.statusCode = 422;
    err.field = 'captcha';
    throw err;
  }
  if (!answer) {
    const err = new Error('Vui lòng nhập mã xác thực CAPTCHA.');
    err.statusCode = 422;
    err.field = 'captcha';
    throw err;
  }

  let decoded;
  try {
    decoded = Buffer.from(captchaId, 'base64url').toString('utf8');
  } catch {
    decoded = '';
  }

  const parts = decoded.split('.');
  if (parts.length !== 4) {
    const err = new Error('Mã CAPTCHA không hợp lệ. Vui lòng bấm làm mới và nhập lại.');
    err.statusCode = 422;
    err.field = 'captcha';
    throw err;
  }

  const [nonce, expStr, answerHash, sig] = parts;
  const exp = Number(expStr);
  const expectedSig = hmacHex(`sig:${nonce}.${expStr}.${answerHash}`);

  const sigBuf = Buffer.from(sig, 'utf8');
  const expSigBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expSigBuf.length || !crypto.timingSafeEqual(sigBuf, expSigBuf)) {
    const err = new Error('Phiên CAPTCHA không hợp lệ. Vui lòng làm mới mã.');
    err.statusCode = 422;
    err.field = 'captcha';
    throw err;
  }

  const now = Date.now();
  if (!Number.isFinite(exp) || exp < now) {
    const err = new Error('Mã CAPTCHA đã hết hạn. Vui lòng bấm làm mới và nhập lại.');
    err.statusCode = 422;
    err.field = 'captcha';
    throw err;
  }

  pruneExpiredNonces(now);
  if (usedNonces.has(nonce)) {
    const err = new Error('Mã CAPTCHA đã được sử dụng. Vui lòng nhập mã mới.');
    err.statusCode = 422;
    err.field = 'captcha';
    throw err;
  }

  // Đánh dấu đã dùng ngay để chống thử lại nhiều lần trên cùng 1 ảnh CAPTCHA
  usedNonces.set(nonce, exp);

  const actualHash = hmacHex(`ans:${nonce}:${answer}`);
  const actualBuf = Buffer.from(actualHash, 'utf8');
  const expectedBuf = Buffer.from(answerHash, 'utf8');
  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    const err = new Error('Mã CAPTCHA không chính xác. Vui lòng nhập mã mới.');
    err.statusCode = 422;
    err.field = 'captcha';
    throw err;
  }

  return true;
}

module.exports = {
  createCaptcha,
  verifyCaptcha,
  verifyTurnstileToken,
  verifyLoginChallenge,
  isTurnstileEnabled,
};

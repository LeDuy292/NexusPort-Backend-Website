'use strict';

/**
 * Login Brute-Force Guard (Anti-Credential-Stuffing / Lockout)
 * - Cho phép tối đa MAX_FAILED_ATTEMPTS lần nhập sai mật khẩu liên tiếp (mặc định 5).
 * - Khi vượt ngưỡng, tạm khóa đăng nhập trong LOCKOUT_DURATION_MS (mặc định 15 phút) và trả HTTP 429.
 * - Tự động xóa trạng thái khi đăng nhập thành công hoặc khi hết thời gian khóa.
 */

const MAX_FAILED_ATTEMPTS = Number(process.env.LOGIN_MAX_FAILED_ATTEMPTS || 5);
const LOCKOUT_DURATION_MS = Number(process.env.LOGIN_LOCKOUT_MINUTES || 15) * 60 * 1000;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const MAX_TRACKED_KEYS = 5000;

// key -> { count: number, firstFailAt: number, lockedUntil: number }
const attemptStore = new Map();

function normalizeKey(username, ip) {
  const userPart = String(username || '').trim().toLowerCase() || 'unknown';
  const ipPart = String(ip || '').trim() || 'unknown';
  return `${userPart}::${ipPart}`;
}

function pruneStore(now = Date.now()) {
  if (attemptStore.size < 500) return;
  for (const [k, rec] of attemptStore.entries()) {
    const expiredLock = !rec.lockedUntil || rec.lockedUntil <= now;
    const expiredWindow = now - rec.firstFailAt > ATTEMPT_WINDOW_MS;
    if (expiredLock && expiredWindow) {
      attemptStore.delete(k);
    }
  }
  while (attemptStore.size > MAX_TRACKED_KEYS) {
    const first = attemptStore.keys().next().value;
    attemptStore.delete(first);
  }
}

function assertNotLocked(username, ip) {
  const now = Date.now();
  const key = normalizeKey(username, ip);
  const rec = attemptStore.get(key);
  if (!rec) return;

  if (rec.lockedUntil && rec.lockedUntil > now) {
    const remainSec = Math.ceil((rec.lockedUntil - now) / 1000);
    const remainMin = Math.max(1, Math.ceil(remainSec / 60));
    const err = new Error(
      `Tài khoản tạm thời bị khóa do nhập sai mật khẩu quá ${MAX_FAILED_ATTEMPTS} lần. Vui lòng thử lại sau ${remainMin} phút.`
    );
    err.statusCode = 429;
    err.retryAfterSeconds = remainSec;
    throw err;
  }

  // Hết thời gian khóa -> reset bộ đếm
  if (rec.lockedUntil && rec.lockedUntil <= now) {
    attemptStore.delete(key);
  }
}

function recordFailedAttempt(username, ip) {
  const now = Date.now();
  pruneStore(now);
  const key = normalizeKey(username, ip);
  let rec = attemptStore.get(key);

  if (!rec || now - rec.firstFailAt > ATTEMPT_WINDOW_MS) {
    rec = { count: 1, firstFailAt: now, lockedUntil: 0 };
  } else {
    rec.count += 1;
  }

  if (rec.count >= MAX_FAILED_ATTEMPTS) {
    rec.lockedUntil = now + LOCKOUT_DURATION_MS;
  }

  attemptStore.set(key, rec);
  const remainingAttempts = Math.max(0, MAX_FAILED_ATTEMPTS - rec.count);
  return {
    attempts: rec.count,
    remainingAttempts,
    locked: rec.lockedUntil > now,
    lockoutMinutes: Math.round(LOCKOUT_DURATION_MS / 60000),
  };
}

function clearFailedAttempts(username, ip) {
  const key = normalizeKey(username, ip);
  attemptStore.delete(key);
}

module.exports = {
  assertNotLocked,
  recordFailedAttempt,
  clearFailedAttempts,
  MAX_FAILED_ATTEMPTS,
};

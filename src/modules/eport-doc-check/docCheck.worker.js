'use strict';

/**
 * Worker nền định kỳ cho AI Kiểm tra Chứng từ ePort:
 * 1. Hết hạn đơn DOC_INVALID quá 48h không khắc phục → EXPIRED.
 * 2. Tự kiểm tra lại các đơn DOC_INVALID do lỗi trạng thái bên ngoài (DOC-04 hết hạn D/O,
 *    DOC-05 chưa thông quan, DOC-06 hãng tàu hold) theo chu kỳ recheckIntervalMinutes.
 */

const { pool } = require('./docCheck.db');
const { getActiveRuleConfig, triggerAutoRecheckForOrder } = require('./docCheck.service');

let workerTimer = null;

async function runDocCheckMaintenanceCycle() {
  try {
    const cfg = await getActiveRuleConfig();

    // 1. Chuyển DOC_INVALID quá hạn (mặc định 48 giờ) -> EXPIRED
    await pool.query(
      `UPDATE eport_doc_orders
       SET status = 'EXPIRED', version = version + 1, updated_at = NOW()
       WHERE status = 'DOC_INVALID'
         AND doc_invalid_since IS NOT NULL
         AND doc_invalid_since < NOW() - ($1::int * INTERVAL '1 hour')`,
      [cfg.invalidExpireHours || 48]
    );

    // 2. Tự kiểm tra lại các đơn DOC_INVALID chỉ do lỗi bên ngoài (DOC-04, DOC-05, DOC-06)
    const candidates = await pool.query(
      `SELECT DISTINCT o.id
       FROM eport_doc_orders o
       JOIN eport_document_check_errors e ON e.check_run_id = o.last_check_run_id
       WHERE o.status = 'DOC_INVALID'
         AND e.code IN ('DOC-04', 'DOC-05', 'DOC-06')
         AND o.updated_at < NOW() - ($1::int * INTERVAL '1 minute')
       LIMIT 10`,
      [cfg.recheckIntervalMinutes || 15]
    );

    for (const row of candidates.rows) {
      await triggerAutoRecheckForOrder(row.id).catch((err) => {
        console.warn(`[ePortDocWorker] Auto recheck failed for orderId=${row.id}:`, err.message);
      });
    }
  } catch (err) {
    console.warn('[ePortDocWorker] Maintenance cycle error:', err.message);
  }
}

function startEportDocCheckWorker() {
  if (workerTimer) return;
  const intervalMs = Number(process.env.EPORT_DOC_WORKER_INTERVAL_MS || 5 * 60 * 1000);
  workerTimer = setInterval(runDocCheckMaintenanceCycle, intervalMs);
  if (typeof workerTimer.unref === 'function') workerTimer.unref();
  console.log(`[ePortDocWorker] Started (interval=${intervalMs}ms)`);
}

function stopEportDocCheckWorker() {
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
}

module.exports = {
  startEportDocCheckWorker,
  stopEportDocCheckWorker,
  runDocCheckMaintenanceCycle,
};

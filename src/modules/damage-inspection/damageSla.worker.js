'use strict';

/**
 * Job nền kiểm tra SLA (Mục 6.10):
 * - Giám sát cổng chưa xác minh sau SLA (mặc định 5 phút) -> nhắc lại realtime + gợi ý hướng xe sang bãi chờ.
 * - Hãng tàu chưa phản hồi sau SLA hợp đồng -> nhắc lại định kỳ.
 */

const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../config/database');
const socketConfig = require('../../config/socket');

let timer = null;

async function runSlaCheckOnce() {
  try {
    const io = typeof socketConfig.getIO === 'function' ? socketConfig.getIO() : null;

    // 1. Ca chờ giám sát xác minh quá hạn SLA (5 phút)
    const overdueVerify = await sequelize.query(
      `UPDATE damage_reports
       SET sla_verify_reminded_at = NOW(), updated_at = NOW()
       WHERE status = 'PENDING_VERIFICATION'
         AND sla_verify_due_at IS NOT NULL
         AND sla_verify_due_at <= NOW()
         AND (sla_verify_reminded_at IS NULL OR sla_verify_reminded_at <= NOW() - INTERVAL '5 minutes')
       RETURNING id, code, container_no, lane_code, sla_verify_due_at`,
      { type: QueryTypes.SELECT }
    );

    for (const r of overdueVerify) {
      if (io) {
        io.emit('damage.sla_verify_overdue', {
          reportId: r.id,
          code: r.code,
          containerNo: r.container_no,
          laneCode: r.lane_code,
          suggestion: 'Quá hạn SLA xác minh — cân nhắc hướng xe sang bãi chờ để tránh ùn tắc làn cổng.',
          emittedAt: new Date().toISOString(),
        });
      }
    }

    // 2. Ca chờ hãng tàu quyết định quá hạn SLA
    const overdueLine = await sequelize.query(
      `UPDATE damage_reports
       SET sla_line_reminded_at = NOW(), updated_at = NOW()
       WHERE status = 'AWAITING_LINE_DECISION'
         AND sla_line_due_at IS NOT NULL
         AND sla_line_due_at <= NOW()
         AND (sla_line_reminded_at IS NULL OR sla_line_reminded_at <= NOW() - INTERVAL '60 minutes')
       RETURNING id, code, container_no, shipping_line_id, sla_line_due_at`,
      { type: QueryTypes.SELECT }
    );

    for (const r of overdueLine) {
      if (io) {
        io.emit('damage.sla_line_overdue', {
          reportId: r.id,
          code: r.code,
          containerNo: r.container_no,
          shippingLineId: r.shipping_line_id,
          message: `Nhắc lại: Container ${r.container_no} (${r.code}) đang chờ hãng tàu quyết định xử lý tại khu cách ly.`,
          emittedAt: new Date().toISOString(),
        });
      }
    }

    return { overdueVerifyCount: overdueVerify.length, overdueLineCount: overdueLine.length };
  } catch (err) {
    console.warn('[DamageSlaWorker] runSlaCheckOnce warning:', err.message);
    return { overdueVerifyCount: 0, overdueLineCount: 0 };
  }
}

function startDamageSlaWorker(intervalMs = 60000) {
  if (timer) return;
  timer = setInterval(() => {
    void runSlaCheckOnce();
  }, intervalMs);
  if (typeof timer.unref === 'function') timer.unref();
}

function stopDamageSlaWorker() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

module.exports = {
  runSlaCheckOnce,
  startDamageSlaWorker,
  stopDamageSlaWorker,
};

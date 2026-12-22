'use strict';

/**
 * Container lạnh phải được rút điện trước khi nâng ra khỏi ô bãi.
 *  - Phiên cấp điện đang ACTIVE (đã cắm điện): chặn, yêu cầu kết thúc phiên trên trang Quản lý cont lạnh.
 *  - Phiên AWAITING_POWER (mới giữ ổ, chưa cắm): tự hủy giữ chỗ và trả ổ cắm, không chặn.
 */

const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../config/database');

async function powerSessionsFor(containerNo) {
  return sequelize.query(
    `SELECT s.id, s.session_status::text AS status, s.request_id, p.id AS plug_id, p.plug_code
       FROM reefer_power_sessions s
       JOIN containers c ON c.id = s.container_id
       LEFT JOIN reefer_plugs p ON p.id = s.plug_id
      WHERE UPPER(c.container_no) = :no AND s.session_status IN ('AWAITING_POWER', 'ACTIVE')`,
    { replacements: { no: String(containerNo || '').trim().toUpperCase() }, type: QueryTypes.SELECT },
  );
}

async function releaseReservation(session) {
  await sequelize.transaction(async (transaction) => {
    await sequelize.query(
      `UPDATE reefer_power_sessions SET session_status = 'CANCELLED', is_active = FALSE, ended_at = now(),
              termination_reason = 'Container được nâng khỏi ô trước khi cắm điện', updated_at = now()
        WHERE id = :id AND session_status = 'AWAITING_POWER'`,
      { replacements: { id: session.id }, transaction },
    );
    await sequelize.query(
      `UPDATE reefer_plugs SET usage_status = 'AVAILABLE', is_available = (technical_status = 'HEALTHY'), updated_at = now()
        WHERE id = :plug AND usage_status = 'RESERVED'`,
      { replacements: { plug: session.plug_id }, transaction },
    );
    if (session.request_id) {
      await sequelize.query(
        `UPDATE reefer_power_requests SET status = 'CANCELLED', cancelled_reason = 'Container rời ô trước khi cắm điện', updated_at = now()
          WHERE id = :id AND status = 'ASSIGNED'`,
        { replacements: { id: session.request_id }, transaction },
      );
    }
  });
}

/** Gọi trước mọi thao tác nâng container ra khỏi ô bãi. */
async function assertReeferUnplugged(containerNo) {
  if (!containerNo) return;
  const sessions = await powerSessionsFor(containerNo);
  const active = sessions.find((s) => s.status === 'ACTIVE');
  if (active) {
    const err = new Error(
      `Container lạnh ${String(containerNo).toUpperCase()} đang cắm điện tại ổ ${active.plug_code || '—'}. `
      + 'Hãy rút điện (kết thúc phiên cấp điện trên trang Quản lý cont lạnh) trước khi nâng container.',
    );
    err.statusCode = 409;
    err.code = 'REEFER_STILL_PLUGGED';
    err.details = { sessionId: active.id, plugCode: active.plug_code, actionUrl: '/yard/reefer' };
    throw err;
  }
  for (const s of sessions.filter((x) => x.status === 'AWAITING_POWER')) {
    await releaseReservation(s);
  }
}

module.exports = { assertReeferUnplugged };

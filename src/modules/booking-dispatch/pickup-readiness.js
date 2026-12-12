'use strict';
const { QueryTypes } = require('sequelize');
const { sequelize } = require('../../config/database');
const { fail } = require('./dispatch.policy');
async function requirePickupReady(bookingId, transaction) {
  const [row] = await sequelize.query('SELECT pickup_yard_block_reason(:bookingId) AS reason', {
    replacements: { bookingId }, transaction, type: QueryTypes.SELECT, logging: false,
  });
  if (row?.reason) throw fail(row.reason);
}
module.exports = { requirePickupReady };

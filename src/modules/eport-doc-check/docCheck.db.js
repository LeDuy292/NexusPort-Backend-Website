'use strict';

const { sequelize } = require('../../config/database');

const pool = {
  async query(text, params = []) {
    const [rows] = await sequelize.query(text, { bind: params });
    return { rows: Array.isArray(rows) ? rows : [] };
  },
};

module.exports = { pool, sequelize };

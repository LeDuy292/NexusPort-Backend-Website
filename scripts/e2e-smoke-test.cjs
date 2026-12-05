'use strict';

/**
 * NexusPort End-to-End Smoke Test (chạy trong ~10 giây trước mỗi đợt deploy/demo).
 * Chạy: npm run test:smoke
 *
 * Có thể ghi đè URL qua biến môi trường:
 *   SMOKE_EXPRESS_URL, SMOKE_CSHARP_URL, SMOKE_NODE_URL, SMOKE_AI_URL
 */

const assert = require('assert');

const EXPRESS_URL = (process.env.SMOKE_EXPRESS_URL || 'https://nexusport-backend-website-production-67b41ba0.up.railway.app').replace(/\/+$/, '');
const CSHARP_URL  = (process.env.SMOKE_CSHARP_URL  || 'https://csharp-core-production-a0956d84.up.railway.app').replace(/\/+$/, '');
const NODE_URL    = (process.env.SMOKE_NODE_URL    || 'https://node-core-production-dad3b405.up.railway.app').replace(/\/+$/, '');
const AI_URL      = (process.env.SMOKE_AI_URL      || 'https://ai-service-production-64985f77.up.railway.app').replace(/\/+$/, '');

const results = [];

async function check(name, fn) {
  const start = Date.now();
  try {
    const detail = await fn();
    const ms = Date.now() - start;
    results.push({ name, ok: true, ms, detail: detail || 'OK' });
    console.log(`  [PASS] ${name} (${ms}ms)${detail ? ` — ${detail}` : ''}`);
  } catch (err) {
    const ms = Date.now() - start;
    results.push({ name, ok: false, ms, detail: err.message });
    console.log(`  [FAIL] ${name} (${ms}ms) — ${err.message}`);
  }
}

async function fetchJson(url, options = {}) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(15000) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, ok: res.ok, json, text };
}

async function main() {
  console.log('\n=== NexusPort E2E Production Smoke Test ===\n');

  // 1. Health checks across all 4 services
  await check('Express Gateway /health', async () => {
    const r = await fetchJson(`${EXPRESS_URL}/health`);
    assert.strictEqual(r.status, 200, `HTTP ${r.status}`);
    assert.strictEqual(r.json?.success, true);
    return `env=${r.json?.environment}`;
  });

  await check('C# Core /health', async () => {
    const r = await fetchJson(`${CSHARP_URL}/health`);
    assert.strictEqual(r.status, 200, `HTTP ${r.status}`);
    assert.strictEqual(r.json?.status, 'Healthy');
    return r.json?.service;
  });

  await check('Node Core /api/v1/health', async () => {
    const r = await fetchJson(`${NODE_URL}/api/v1/health`);
    assert.strictEqual(r.status, 200, `HTTP ${r.status}`);
    assert.strictEqual(r.json?.data?.status, 'Healthy');
    return `v${r.json?.data?.version}`;
  });

  await check('AI Smart Gate Service /health', async () => {
    const r = await fetchJson(`${AI_URL}/health`);
    assert.strictEqual(r.status, 200, `HTTP ${r.status}`);
    assert.strictEqual(r.json?.status, 'healthy');
    return `ocr_ready=${r.json?.recognition_ready}`;
  });

  // 2. Auth flow & cross-service JWT verification
  let adminToken = '';
  await check('Auth Login (admin)', async () => {
    const r = await fetchJson(`${EXPRESS_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: process.env.SMOKE_ADMIN_PASSWORD || 'NexusPort@2026' }),
    });
    assert.strictEqual(r.status, 200, `HTTP ${r.status}: ${r.json?.message}`);
    adminToken = r.json?.data?.token;
    assert(adminToken, 'Missing JWT token');
    return `role=${r.json?.data?.user?.role}`;
  });

  await check('Auth Login (demo_hd_manager)', async () => {
    const r = await fetchJson(`${EXPRESS_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'demo_hd_manager', password: process.env.SMOKE_HD_PASSWORD || 'Demo!ApWJ7PrbDdRduA7' }),
    });
    assert.strictEqual(r.status, 200, `HTTP ${r.status}: ${r.json?.message}`);
    return `role=${r.json?.data?.user?.role}`;
  });

  await check('Auth Login (ship-msc)', async () => {
    const r = await fetchJson(`${EXPRESS_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'ship-msc', password: process.env.SMOKE_SHIP_PASSWORD || 'NexusPort@2026' }),
    });
    assert.strictEqual(r.status, 200, `HTTP ${r.status}: ${r.json?.message}`);
    return `role=${r.json?.data?.user?.role}`;
  });

  await check('Auth Login (demo_hd_driver01)', async () => {
    const r = await fetchJson(`${EXPRESS_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'demo_hd_driver01', password: process.env.SMOKE_DRIVER_PASSWORD || 'NexusPort@2026' }),
    });
    assert.strictEqual(r.status, 200, `HTTP ${r.status}: ${r.json?.message}`);
    return `verified=${r.json?.data?.user?.emailVerified}`;
  });

  // 3. Authenticated domain endpoints across Express, C# Core, and Node Core
  const authHeader = { Authorization: `Bearer ${adminToken}` };

  await check('Express Admin Reports API (/api/admin/reports)', async () => {
    const r = await fetchJson(`${EXPRESS_URL}/api/admin/reports?days=30`, { headers: authHeader });
    assert.strictEqual(r.status, 200, `HTTP ${r.status}: ${r.json?.message}`);
    assert(Array.isArray(r.json?.data?.yardBlocks), 'Missing yardBlocks');
    return `blocks=${r.json.data.yardBlocks.length}, bookings=${r.json.data.totals?.bookings}`;
  });

  await check('C# Core ServiceCatalog API (/api/v1/ServiceCatalog)', async () => {
    const r = await fetchJson(`${CSHARP_URL}/api/v1/ServiceCatalog`, { headers: authHeader });
    assert.strictEqual(r.status, 200, `HTTP ${r.status}`);
    const count = Array.isArray(r.json) ? r.json.length : (r.json?.items?.length ?? r.json?.data?.length ?? 0);
    return `services=${count}`;
  });

  await check('C# Core Driver List API (/api/v1/Driver)', async () => {
    const r = await fetchJson(`${CSHARP_URL}/api/v1/Driver?includeDocuments=false&includePhotos=false`, { headers: authHeader });
    assert.strictEqual(r.status, 200, `HTTP ${r.status}`);
    const count = Array.isArray(r.json) ? r.json.length : 0;
    return `drivers=${count}`;
  });

  await check('Node Core Shipping Lines API (/api/v1/containers/shipping-lines)', async () => {
    const r = await fetchJson(`${NODE_URL}/api/v1/containers/shipping-lines`, { headers: authHeader });
    assert.strictEqual(r.status, 200, `HTTP ${r.status}`);
    const list = Array.isArray(r.json?.data) ? r.json.data : Array.isArray(r.json) ? r.json : [];
    return `shippingLines=${list.length}`;
  });

  const passed = results.filter((r) => r.ok).length;
  const failed = results.length - passed;
  console.log(`\n=== SUMMARY: ${passed}/${results.length} PASSED, ${failed} FAILED ===\n`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Smoke test crashed:', err);
  process.exit(1);
});

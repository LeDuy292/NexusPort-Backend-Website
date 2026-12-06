'use strict';

// Upgrade the active drawing/road graph without relocating any container or slot.
const fs = require('node:fs');
const path = require('node:path');
const design = require('../../node-core/src/shared/yard/tien-sa-plan.json');

function validateGeometry(blocks, slots, plan = design) {
  const areas = new Map(plan.areas.map(a => [a.code, a]));
  for (const block of blocks) {
    const area = areas.get(block.code);
    if (!area) throw Error(`Unknown active block: ${block.code}`);
    for (const [field, value] of [['bay_modules', area.planning.bayModules], ['row_count', area.planning.rows], ['tier_count', area.planning.tiers]]) {
      if (Number(block[field]) !== Number(value)) throw Error(`Geometry changed for ${block.code}.${field}; needs a relocation plan`);
    }
  }
  if (blocks.length !== areas.size) throw Error('Active block directory differs from the drawing');
  const byId = new Map(blocks.map(b => [b.id, b.code]));
  for (const slot of slots) {
    const area = areas.get(byId.get(slot.block_id));
    if (!area) continue;
    const start = Math.floor((Number(slot.bay) - 1) / 2);
    const span = Number(slot.bay) % 2 === 0 ? 2 : 1;
    if (start < 0 || start + span > area.planning.bayModules || slot.row_no < 1 || slot.row_no > area.planning.rows || slot.tier < 1 || slot.tier > area.planning.tiers)
      throw Error(`Slot outside current geometry: ${area.code}.${slot.bay}.${slot.row_no}.${slot.tier}`);
  }
}

async function main() {
  const { sequelize: db } = require('../../src/config/database');
  const apply = process.argv.includes('--apply');
  try {
    await db.transaction(async transaction => {
      const query = async (sql, replacements = {}) => (await db.query(sql, { transaction, replacements }))[0];
      await query("SET LOCAL lock_timeout='10s'");
      if (apply) await query('LOCK TABLE smart_yard_maps,yard_blocks,yard_slots,container_positions IN SHARE ROW EXCLUSIVE MODE');
      const versions = new Set((await query('SELECT version FROM nexusport_schema_versions')).map(r => r.version.split('_').slice(0,2).join('_')));
      const missing = fs.readdirSync(path.join(__dirname, '../migrations')).filter(f => f.endsWith('.sql') && !versions.has(f.split('_').slice(0,2).join('_'))).sort();
      // All other prerequisites must already exist; new unrelated migrations need review.
      if (missing.some(f => f !== '20261206_085_complete_trip_on_gate_out.sql')) throw Error(`Unreviewed prerequisite migrations: ${missing.join(', ')}`);
      const maps = await query('SELECT * FROM smart_yard_maps WHERE is_active');
      if (maps.length !== 1) throw Error('Expected exactly one active yard map');
      const blocks = await query('SELECT * FROM yard_blocks WHERE is_active ORDER BY code');
      const slots = await query('SELECT * FROM yard_slots WHERE block_id IN (SELECT id FROM yard_blocks WHERE is_active)');
      validateGeometry(blocks, slots);
      const progress = await query('SELECT * FROM driver_route_progress WHERE current_node_id IS NOT NULL');
      const nodeIds = new Set(design.nodes.map(n => n.id));
      const removedProgress = progress.filter(p => !nodeIds.has(p.current_node_id));
      if (removedProgress.length) throw Error('Live driver progress references a node absent from the new graph');
      const conditions = await query('SELECT * FROM smart_yard_conditions WHERE map_id=:mapId', {mapId:maps[0].id});
      const liveConditions = conditions.filter(c => (!c.valid_until || new Date(c.valid_until) > new Date()) && (c.restricted || Number(c.congestion)>0));
      if (liveConditions.length) throw Error('Live road restrictions need explicit mapping to the new graph');
      const positions = await query('SELECT * FROM container_positions WHERE is_current ORDER BY id');
      const report = {previousVersion:maps[0].version, nextVersion:design.version, blocks:blocks.length, slots:slots.length, physicalPositions:positions.length, pendingMigrations:missing};
      if (!apply) { console.log(JSON.stringify({...report, dryRun:true})); return; }
      const legacyTrips = await query("SELECT * FROM transport_trips WHERE status IN ('Gate Out Completed','Vehicle Returned')");
      const backupDir = path.resolve(__dirname, '../../../db-backups');
      fs.mkdirSync(backupDir, {recursive:true});
      const backup = path.join(backupDir, `yard-plan-sync-${new Date().toISOString().replace(/[:.]/g,'-')}.json`);
      fs.writeFileSync(backup, JSON.stringify({report, maps, blocks, slots, positions, progress, conditions, legacyTrips}), {flag:'wx'});
      for (const file of missing) {
        const sql = fs.readFileSync(path.join(__dirname,'../migrations',file),'utf8').replace(/^BEGIN;\s*/, '').replace(/COMMIT;\s*$/, '');
        await query(sql);
      }
      if (maps[0].version !== design.version || maps[0].map_data?.layout?.drawingVersion !== design.version) {
        const map = {version:design.version, nodes:design.nodes, edges:design.edges, layout:{drawingVersion:design.version, blocks:design.areas.map(a => ({code:a.code,label:a.code,x:a.x,y:a.y,width:a.width,height:a.height,bays:a.planning.bayModules*2-1,rows:a.planning.rows,tiers:a.planning.tiers})),slots:[]}};
        await query('UPDATE smart_yard_maps SET is_active=false WHERE is_active');
        await query(`INSERT INTO smart_yard_maps(version,name,map_data,is_active) VALUES(:version,'Tiên Sa · basic yard corridors',CAST(:data AS jsonb),true)
          ON CONFLICT(version) DO UPDATE SET map_data=EXCLUDED.map_data,is_active=true,updated_at=now()`, {version:design.version,data:JSON.stringify(map)});
      }
      await query('UPDATE yard_blocks SET layout_version=:version WHERE is_active AND layout_version IS DISTINCT FROM :version', {version:design.version});
      const after = await query('SELECT * FROM container_positions WHERE is_current ORDER BY id');
      if (JSON.stringify(after)!==JSON.stringify(positions)) throw Error('Physical placements changed during sync');
      console.log(JSON.stringify({...report, applied:true, backup}));
    });
  } finally { await db.close(); }
}
module.exports = { validateGeometry };
if (require.main === module) main().catch(e => {console.error(e.message);process.exitCode=1;});

'use strict';
// Explicit, audited repair for a receipt that predates the export gate link.
// A dry run executes the same validation and rolls back every change.
const {createRequire}=require('node:module');
const path=require('node:path');
const req=createRequire(path.resolve(__dirname,'../../node-core/package.json'));
req('dotenv').config({path:path.resolve(__dirname,'../../node-core/.env'),quiet:true});
const args=process.argv.slice(2);
const value=flag=>args[args.indexOf(flag)+1];
const id=args.includes('--export-container')?value('--export-container'):'';
const voyage=args.includes('--voyage')?value('--voyage'):'';
if(!/^[0-9a-f-]{36}$/i.test(id)||!voyage)throw Error('Required: --export-container <uuid> --voyage <voyage-number> [--apply]');
const raw=process.env.DATABASE_URL;
if(!raw)throw Error('DATABASE_URL missing');
const url=new URL(raw);url.searchParams.delete('sslmode');url.searchParams.delete('uselibpqcompat');
const ssl=process.env.DB_SSL==='true'||process.env.DB_SSL_MODE==='require'||(raw.includes('sslmode=')&&!raw.includes('sslmode=disable'));
const client=new (req('pg').Client)({connectionString:url.toString(),ssl:ssl?{rejectUnauthorized:false}:false,connectionTimeoutMillis:10000});
(async()=>{try{
  await client.connect();await client.query('BEGIN');
  const before=(await client.query(`SELECT e.id,e.container_no,e.status,e.gate_in_at,e.customs_cleared,b.voyage_id,v.voyage_number
    FROM export_booking_containers e JOIN export_bookings b ON b.id=e.export_booking_id
    JOIN export_voyages v ON v.id=b.voyage_id WHERE e.id=$1 AND v.voyage_number=$2`,[id,voyage])).rows[0];
  if(!before)throw Error('Container không thuộc chuyến được chỉ định.');
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',['terminal-call:export:'+before.voyage_id]);
  await client.query('SELECT reconcile_export_intake($1,NULL)',[id]);
  const after=(await client.query('SELECT status,gate_in_at,customs_cleared FROM export_booking_containers WHERE id=$1',[id])).rows[0];
  const changed=before.status!==after.status||String(before.gate_in_at)!==String(after.gate_in_at);
  if(changed)await client.query('UPDATE terminal_vessel_calls SET version=version+1 WHERE call_key=$1',['export:'+before.voyage_id]);
  console.log(JSON.stringify({mode:args.includes('--apply')?'apply':'dry-run',before,after,changed},null,2));
  await client.query(args.includes('--apply')?'COMMIT':'ROLLBACK');
}catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{await client.end();}})()
  .catch(error=>{console.error(error.message);process.exitCode=1});

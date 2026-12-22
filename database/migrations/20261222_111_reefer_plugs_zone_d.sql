BEGIN;

-- Khu D là khu cont lạnh: mỗi ô của các block khu D có một ổ cắm điện 380V-3 pha.
-- Mã ổ cắm theo mẫu sẵn có PLG-<block>-<bay 2 số>-<row 2 số>-<tier> (ví dụ PLG-D01-02-04-1).
-- Idempotent: ô đã có ổ cắm (theo slot_id) hoặc mã đã tồn tại thì bỏ qua.
INSERT INTO reefer_plugs (id, slot_id, plug_code, is_available, is_power_on, usage_status, technical_status, voltage_type, created_at, updated_at)
SELECT gen_random_uuid(), ys.id,
       'PLG-' || upper(yb.code) || '-' || lpad(ys.bay::text, 2, '0') || '-' || lpad(ys.row_no::text, 2, '0') || '-' || ys.tier,
       true, false, 'AVAILABLE', 'HEALTHY', '380V-3Ph-32A', now(), now()
FROM yard_slots ys
JOIN yard_blocks yb ON yb.id = ys.block_id
WHERE yb.zone::text = 'D'
  AND NOT EXISTS (SELECT 1 FROM reefer_plugs rp WHERE rp.slot_id = ys.id)
ON CONFLICT DO NOTHING;

UPDATE yard_slots ys SET has_reefer_plug = true
FROM yard_blocks yb
WHERE yb.id = ys.block_id AND yb.zone::text = 'D' AND ys.has_reefer_plug IS DISTINCT FROM true
  AND EXISTS (SELECT 1 FROM reefer_plugs rp WHERE rp.slot_id = ys.id);

INSERT INTO nexusport_schema_versions(version,description) VALUES('20261222_111','Zone D is the reefer zone: one 380V-3Ph reefer plug per slot') ON CONFLICT DO NOTHING;
COMMIT;

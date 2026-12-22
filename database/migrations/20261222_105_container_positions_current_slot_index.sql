BEGIN;
-- Sơ đồ bãi tra "container đang nằm ở ô" cho từng ô (~9.000 ô); thiếu index nên mỗi ô phải quét cả bảng.
CREATE INDEX IF NOT EXISTS ix_container_positions_current_slot
  ON container_positions (slot_id, placed_at DESC) WHERE is_current;
INSERT INTO nexusport_schema_versions(version, description) VALUES ('20261222_105',
  'Index current container positions by slot for the yard layout snapshot')
ON CONFLICT DO NOTHING;
COMMIT;

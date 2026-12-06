'use strict';

function parseYardPosition(value) {
  if (typeof value !== 'string') return null;
  const parts = /^([a-z][a-z0-9]*)[.\-_]B?(\d+)[.\-_]R?(\d+)[.\-_]T?(\d+)$/i.exec(value.trim());
  if (!parts) return null;
  const [bay, row, tier] = parts.slice(2).map(Number);
  if (![bay, row, tier].every(n => Number.isSafeInteger(n) && n > 0)) return null;
  return { block: parts[1].toUpperCase(), bay, row, tier };
}

const formatYardPosition = (block, bay, row, tier) =>
  `${block}.${String(Number(bay)).padStart(2, '0')}.${String(Number(row)).padStart(2, '0')}.${Number(tier)}`;

function normalizeYardPosition(value) {
  const slot = parseYardPosition(value);
  if (slot) return formatYardPosition(slot.block, slot.bay, slot.row, slot.tier);
  if (typeof value !== 'string') return value;
  const label = /^(?:Block|Khu)\s+([A-Z][A-Z0-9]*)\s*[·•–_-]\s*Bay\s*(\d+)\s*\(R?(\d+)\s*[-/_]\s*T?(\d+)\)$/i.exec(value.trim());
  return label ? formatYardPosition(...label.slice(1)) : value;
}

module.exports = { formatYardPosition, normalizeYardPosition };

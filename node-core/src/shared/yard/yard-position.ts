export function formatYardPosition(block: string, bay: number, row: number, tier: number): string {
  return `${block.toUpperCase()}.${String(bay).padStart(2, '0')}.${String(row).padStart(2, '0')}.${tier}`;
}

export function normalizeYardPosition(value: string): string {
  const parts = /^([a-z][a-z0-9]*)[.\-_]B?(\d+)[.\-_]R?(\d+)[.\-_]T?(\d+)$/i.exec(value.trim());
  if (!parts) return value;
  const [bay, row, tier] = parts.slice(2).map(Number);
  if (![bay, row, tier].every(n => Number.isSafeInteger(n) && n > 0)) return value;
  return formatYardPosition(parts[1], bay, row, tier);
}

export function normalizeDestinationKey(value?: string | null): string | null {
  if (!value) return value ?? null;
  const separator = value.indexOf('|');
  return separator < 0 ? value : value.slice(0, separator + 1) + normalizeYardPosition(value.slice(separator + 1));
}

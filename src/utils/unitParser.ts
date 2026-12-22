export const UNIT_OPTIONS = [
  'g',
  'gm',
  'kg',
  'ml',
  'litre',
  'liter',
  'pound',
  'lb',
  'half pound',
  '1/2 pound',
  '1 pound',
  '2 pound',
  'pack',
  'piece',
  'jar',
  'bottle',
  'box',
  'bag',
  'bunch',
  'dozen',
  'plate',
  'slice',
  'loaf',
  'tray',
  'cup',
  'tub',
] as const;

export type UnitOption = (typeof UNIT_OPTIONS)[number];

export interface ParsedUnit {
  qty: string;
  unit: UnitOption;
}

/**
 * Parses an existing unit string like "250g pack", "250 g", "1 kg", "500ml"
 * back into { qty, unit }. Defaults to { qty: '', unit: 'pack' } if unparseable.
 */
export function parseUnitValue(raw: string | undefined | null): ParsedUnit {
  const text = (raw || '').trim();
  if (!text) return { qty: '', unit: 'pack' };

  const numMatch = text.match(/^(\d+(?:\.\d+)?)\s*(.*)$/);
  if (!numMatch) {
    const exactUnit = UNIT_OPTIONS.find((u) => u.toLowerCase() === text.toLowerCase());
    return { qty: '', unit: exactUnit || 'pack' };
  }

  const qty = numMatch[1];
  const rest = numMatch[2].trim().toLowerCase();

  if (!rest) {
    return { qty, unit: 'pack' };
  }

  // Match first token (e.g. "g pack" -> "g")
  const tokens = rest.split(/[\s,/-]+/).filter(Boolean);
  for (const token of tokens) {
    const found = UNIT_OPTIONS.find((u) => u.toLowerCase() === token);
    if (found) {
      return { qty, unit: found };
    }
  }

  // Fallback substring match for joined strings
  const matched = UNIT_OPTIONS.find((u) => rest.startsWith(u.toLowerCase()));
  return { qty, unit: matched || 'pack' };
}

/**
 * Combines Quantity + Unit into "{Quantity} {Unit}", e.g. "250 g", "1 kg", "500 ml".
 */
export function formatUnitValue(qty: string, unit: string): string {
  const cleanQty = qty.trim();
  const cleanUnit = unit.trim();
  if (!cleanQty) return cleanUnit;
  if (!cleanUnit) return cleanQty;
  return `${cleanQty} ${cleanUnit}`;
}

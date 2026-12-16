import { ApiError } from '../utils/ApiError.js';
import { UNITS } from '../config/constants.js';

/**
 * Validates and normalises a conversion table. Ensures the base unit is present with factor 1,
 * factors are positive integers, and units are unique.
 */
export function normaliseConversions(baseUnit, conversions = []) {
  if (!UNITS.includes(baseUnit)) throw ApiError.badRequest(`Invalid base unit "${baseUnit}"`);
  const map = new Map();
  map.set(baseUnit, 1);
  for (const c of conversions) {
    if (!UNITS.includes(c.unit)) throw ApiError.badRequest(`Invalid unit "${c.unit}"`);
    const factor = Number(c.factor);
    if (!Number.isInteger(factor) || factor < 1) {
      throw ApiError.badRequest(`Conversion factor for "${c.unit}" must be a whole number of at least 1`);
    }
    if (c.unit === baseUnit && factor !== 1) {
      throw ApiError.badRequest(`The base unit "${baseUnit}" must have a factor of 1`);
    }
    if (c.unit !== baseUnit && factor === 1) {
      throw ApiError.badRequest(`"${c.unit}" must contain more than one ${baseUnit}; otherwise use the base unit`);
    }
    if (map.has(c.unit) && c.unit !== baseUnit) throw ApiError.badRequest(`Duplicate unit "${c.unit}"`);
    map.set(c.unit, factor);
  }
  return [...map.entries()].map(([unit, factor]) => ({ unit, factor })).sort((a, b) => a.factor - b.factor);
}

/** Converts `quantity` of `unit` into base units for a medicine. */
export function toBaseUnits(medicine, quantity, unit) {
  const q = Number(quantity);
  if (!Number.isInteger(q) || q < 1) throw ApiError.badRequest('Quantity must be a whole number greater than zero');
  const u = unit || medicine.baseUnit;
  const conv = medicine.unitConversions.find((c) => c.unit === u);
  if (!conv) {
    throw ApiError.badRequest(`"${u}" is not a configured unit for ${medicine.name}. Allowed: ${medicine.unitConversions.map((c) => c.unit).join(', ')}`);
  }
  const base = q * conv.factor;
  if (!Number.isSafeInteger(base)) throw ApiError.badRequest('Quantity is too large');
  return { baseQuantity: base, factor: conv.factor, unit: u, unitQuantity: q };
}

/** Breaks base quantity into a readable package breakdown, e.g. "5 box, 3 strip, 2 tablet". */
export function describeQuantity(medicine, baseQty) {
  const convs = [...medicine.unitConversions].sort((a, b) => b.factor - a.factor);
  let rest = baseQty;
  const parts = [];
  for (const c of convs) {
    const n = Math.floor(rest / c.factor);
    if (n > 0) {
      parts.push(`${n} ${c.unit}${n > 1 ? 's' : ''}`);
      rest -= n * c.factor;
    }
  }
  return parts.join(', ') || `0 ${medicine.baseUnit}s`;
}

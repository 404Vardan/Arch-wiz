// Direct-mapped cache: 4 sets, one 4-byte line per set.

export const CACHE_SETS = 4;

export interface CacheLine { valid: boolean; tag: number; data: string }

export interface AddressFields { offset: number; index: number; tag: number }

export const INITIAL_CACHE: CacheLine[] = [
  { valid: true, tag: 0x401, data: 'ADD x3, x1, x2' },
  { valid: true, tag: 0x402, data: 'SUB x4, x1, x2' },
  { valid: false, tag: 0, data: '[EMPTY BLOCK]' },
  { valid: true, tag: 0x550, data: 'LW x5, 0(x1)' }
];

export function splitAddress(address: number): AddressFields {
  return { offset: address & 0b11, index: (address >>> 2) & 0b11, tag: address >>> 4 };
}

export interface CacheAccess { hit: boolean; evicted: boolean; lines: CacheLine[] }

/** Looks an address up, refilling its set on a miss. */
export function accessCache(lines: CacheLine[], address: number): CacheAccess {
  const { index, tag } = splitAddress(address);
  const line = lines[index];
  if (line.valid && line.tag === tag) return { hit: true, evicted: false, lines };
  const block = '0x' + ((address & ~0b11) >>> 0).toString(16).toUpperCase().padStart(6, '0');
  const next = [...lines];
  next[index] = { valid: true, tag, data: `M[${block}]` };
  return { hit: false, evicted: line.valid, lines: next };
}

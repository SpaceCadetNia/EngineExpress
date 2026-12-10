// Content identity. A recipe, a field spec or any other plain JSON description gets a stable hash, so
// derived data (baked meshes, textures) can be cached and looked up by what produced it.
// Not cryptographic: it identifies content, it does not protect it.

/** UTF-16 string -> u32 (FNV-1a over code units). */
export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * JSON with object keys sorted at every level, so equal content always serialises the same way.
 * Rejects values JSON cannot represent faithfully (undefined, functions, NaN, Infinity) instead of
 * silently dropping them, because a silent change would change the identity.
 */
export function stableStringify(value: unknown): string {
  if (value === null) return 'null';
  switch (typeof value) {
    case 'boolean':
      return value ? 'true' : 'false';
    case 'number':
      if (!Number.isFinite(value)) throw new Error(`stableStringify: non-finite number ${value}`);
      return JSON.stringify(value);
    case 'string':
      return JSON.stringify(value);
    case 'object': {
      if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
      const obj = value as Record<string, unknown>;
      const keys = Object.keys(obj).sort();
      const parts: string[] = [];
      for (const k of keys) {
        if (obj[k] === undefined) throw new Error(`stableStringify: undefined at key "${k}"`);
        parts.push(`${JSON.stringify(k)}:${stableStringify(obj[k])}`);
      }
      return `{${parts.join(',')}}`;
    }
    default:
      throw new Error(`stableStringify: cannot serialise ${typeof value}`);
  }
}

/** 64-bit content hash of any JSON value, as 16 hex characters. Two independent 32-bit lanes. */
export function contentHash(value: unknown): string {
  const s = stableStringify(value);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

/**
 * 64-bit hash of a typed array's raw bytes, as 16 hex characters: identity for large generated data
 * (meshes, textures) where serialising to JSON first would be far too slow. Added in random.content@1.1.
 */
export function hashArray(data: Float32Array | Uint32Array | Uint8Array | Int32Array, seed = 0): string {
  const words = data instanceof Uint8Array ? data : new Uint32Array(data.buffer, data.byteOffset, data.byteLength >>> 2);
  let h1 = (0xdeadbeef ^ seed) >>> 0;
  let h2 = (0x41c6ce57 ^ seed) >>> 0;
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    h1 = Math.imul(h1 ^ w, 2654435761);
    h2 = Math.imul(h2 ^ w, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

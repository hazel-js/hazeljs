/**
 * Lossless decimal-string encoding for bigint values crossing the agent JSON boundary.
 *
 * Encoding: { "__hazel_bigint": "<decimal-string>" }
 * Example: 9007199254740993n → { "__hazel_bigint": "9007199254740993" }
 */

export const BIGINT_JSON_KEY = '__hazel_bigint' as const;

export type BigIntJson = { [BIGINT_JSON_KEY]: string };

export function isBigIntJson(value: unknown): value is BigIntJson {
  return (
    typeof value === 'object' &&
    value !== null &&
    BIGINT_JSON_KEY in value &&
    typeof (value as BigIntJson)[BIGINT_JSON_KEY] === 'string' &&
    Object.keys(value as object).length === 1
  );
}

export function encodeBigInt(value: bigint): BigIntJson {
  return { [BIGINT_JSON_KEY]: value.toString(10) };
}

export function decodeBigInt(value: BigIntJson): bigint {
  const s = value[BIGINT_JSON_KEY];
  if (!/^-?\d+$/.test(s)) {
    throw new Error(`Invalid bigint decimal string: ${s}`);
  }
  return BigInt(s);
}

/** Deep-encode bigints in a JSON-compatible structure. */
export function encodeJsonValue(value: unknown): unknown {
  if (typeof value === 'bigint') return encodeBigInt(value);
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(encodeJsonValue);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = encodeJsonValue(v);
    }
    return out;
  }
  return value;
}

/** Deep-decode bigint encodings (and ISO timestamps stay strings unless schema maps them). */
export function decodeJsonValue(value: unknown): unknown {
  if (isBigIntJson(value)) return decodeBigInt(value);
  if (Array.isArray(value)) return value.map(decodeJsonValue);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = decodeJsonValue(v);
    }
    return out;
  }
  return value;
}

export function stringifyWithBigInt(value: unknown, space?: number): string {
  return JSON.stringify(encodeJsonValue(value), null, space);
}

export function parseWithBigInt<T = unknown>(text: string): T {
  return decodeJsonValue(JSON.parse(text)) as T;
}

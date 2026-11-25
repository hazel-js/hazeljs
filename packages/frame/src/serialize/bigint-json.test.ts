import {
  BIGINT_JSON_KEY,
  decodeBigInt,
  encodeBigInt,
  parseWithBigInt,
  stringifyWithBigInt,
} from './bigint-json';

describe('bigint JSON encoding', () => {
  it('round-trips values above Number.MAX_SAFE_INTEGER', () => {
    const huge = BigInt(Number.MAX_SAFE_INTEGER) + 2n;
    const encoded = encodeBigInt(huge);
    expect(encoded).toEqual({ [BIGINT_JSON_KEY]: huge.toString(10) });
    expect(decodeBigInt(encoded)).toBe(huge);

    const payload = { grossSalesOre: huge, storeId: 'STH' };
    const text = stringifyWithBigInt(payload);
    expect(text).toContain('"__hazel_bigint"');
    expect(text).toContain(`"${huge.toString(10)}"`);
    // Must not be a bare JSON number (which would lose precision)
    expect(text).not.toMatch(/"grossSalesOre"\s*:\s*\d+/);
    const back = parseWithBigInt<typeof payload>(text);
    expect(back.grossSalesOre).toBe(huge);
    expect(back.storeId).toBe('STH');
  });
});

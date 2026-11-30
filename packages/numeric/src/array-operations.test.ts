import {
  all,
  any,
  argmax,
  argmin,
  array,
  asarray,
  countNonzero,
  createGenerator,
  cumprod,
  diag,
  expandDims,
  flip,
  fromBuffer,
  fromIterable,
  fromTypedArray,
  hstack,
  identity,
  linspace,
  logspace,
  moveAxis,
  nanMax,
  nanMean,
  nanMin,
  nanSum,
  pad,
  product,
  random,
  repeat,
  roll,
  split,
  stack,
  stats,
  std,
  swapAxes,
  tile,
  variance,
  vstack,
} from './index';

describe('array creation', () => {
  it('isolates copied typed arrays and shares an explicit view', () => {
    const source = new Int32Array([1, 2, 3, 4]);
    const view = fromTypedArray(source, { shape: [2, 2], copy: false });
    const copy = fromTypedArray(source);
    view.set([0, 1], 9);
    expect(source[1]).toBe(9);
    expect(view.toArray()).toEqual([
      [1, 9],
      [3, 4],
    ]);
    expect(copy.toArray()).toEqual([1, 2, 3, 4]);
    expect(asarray(view)).toBe(view);
  });

  it('converts typed arrays with an explicit copy and rejects incompatible views', () => {
    const source = new Int32Array([1, -2]);
    expect(fromTypedArray(source, { dtype: 'int64', copy: true }).toArray()).toEqual([1n, -2n]);
    expect(
      fromTypedArray(new BigInt64Array([1n, -2n]), {
        dtype: 'float64',
        copy: true,
      }).toArray()
    ).toEqual([1, -2]);
    expect(() => fromTypedArray(source, { dtype: 'float64', copy: false })).toThrow(
      'dtype mismatch'
    );
    expect(() => fromTypedArray(source, { shape: [2, 2] })).toThrow('buffer length');
  });

  it('reads an offset buffer as a view or an independent copy', () => {
    const source = new Float64Array([0, 1.5, 2.5]);
    const options = {
      dtype: 'float64' as const,
      shape: 2,
      byteOffset: Float64Array.BYTES_PER_ELEMENT,
    };
    const view = fromBuffer(source.buffer, options);
    const copy = fromBuffer(source.buffer, { ...options, copy: true });
    source[1] = 3.5;
    expect(view.toArray()).toEqual([3.5, 2.5]);
    expect(copy.toArray()).toEqual([1.5, 2.5]);
  });

  it('builds evenly spaced samples and offset diagonals', () => {
    expect(fromIterable(new Set([3, 1, 2])).toArray()).toEqual([3, 1, 2]);
    expect(linspace(0, 4, 4, { endpoint: false }).toArray()).toEqual([0, 1, 2, 3]);
    expect(linspace(3, 4, 0).toArray()).toEqual([]);
    expect(linspace(3, 4, 1).toArray()).toEqual([3]);
    expect(logspace(0, 2, 3, { base: 2 }).toArray()).toEqual([1, 2, 4]);
    expect(identity(2).toArray()).toEqual([
      [1, 0],
      [0, 1],
    ]);
    expect(diag([7, 8], { k: -1 }).toArray()).toEqual([
      [0, 0, 0],
      [7, 0, 0],
      [0, 8, 0],
    ]);
  });
});

describe('array manipulation', () => {
  const matrix = array([
    [1, 2, 3],
    [4, 5, 6],
  ]);

  it('reorders axes and inserts a singleton dimension', () => {
    const transposed = [
      [1, 4],
      [2, 5],
      [3, 6],
    ];
    expect(swapAxes(matrix, 0, -1).toArray()).toEqual(transposed);
    expect(moveAxis(matrix, -1, 0).toArray()).toEqual(transposed);
    expect(expandDims(matrix, -1).shape).toEqual([2, 3, 1]);
    expect(() => expandDims(matrix, 3)).toThrow('expandDims axis');
  });

  it('splits along rows or columns and rejects unequal sections', () => {
    expect(split(matrix, 2).map((part) => part.toArray())).toEqual([[[1, 2, 3]], [[4, 5, 6]]]);
    expect(split(matrix, [1], { axis: 1 }).map((part) => part.toArray())).toEqual([
      [[1], [4]],
      [
        [2, 3],
        [5, 6],
      ],
    ]);
    expect(() => split(matrix, 2, { axis: 1 })).toThrow('equal size');
  });

  it('stacks vectors as columns, one vector, or rows', () => {
    const vectors = [array([1, 2]), array([3, 4])];
    expect(stack(vectors, { axis: 1 }).toArray()).toEqual([
      [1, 3],
      [2, 4],
    ]);
    expect(hstack(vectors).toArray()).toEqual([1, 2, 3, 4]);
    expect(vstack(vectors).toArray()).toEqual([
      [1, 2],
      [3, 4],
    ]);
  });

  it('distinguishes repeating elements from tiling a pattern', () => {
    const vector = array([1, 2]);
    expect(repeat(vector, 2).toArray()).toEqual([1, 1, 2, 2]);
    expect(repeat(matrix, 2, { axis: 1 }).toArray()).toEqual([
      [1, 1, 2, 2, 3, 3],
      [4, 4, 5, 5, 6, 6],
    ]);
    expect(tile(vector, [2, 2]).toArray()).toEqual([
      [1, 2, 1, 2],
      [1, 2, 1, 2],
    ]);
    expect(tile(matrix, 2).toArray()).toEqual([
      [1, 2, 3, 1, 2, 3],
      [4, 5, 6, 4, 5, 6],
    ]);
  });

  it('rolls, flips, and pads while preserving the input', () => {
    expect(roll(matrix, -1).toArray()).toEqual([
      [2, 3, 4],
      [5, 6, 1],
    ]);
    expect(flip(matrix, { axis: 1 }).toArray()).toEqual([
      [3, 2, 1],
      [6, 5, 4],
    ]);
    expect(flip(array([1, 2, 3])).toArray()).toEqual([3, 2, 1]);
    expect(
      pad(
        matrix,
        [
          [1, 0],
          [0, 1],
        ],
        { constantValue: -1 }
      ).toArray()
    ).toEqual([
      [-1, -1, -1, -1],
      [1, 2, 3, -1],
      [4, 5, 6, -1],
    ]);
    expect(pad(array([2]), 1).toArray()).toEqual([0, 2, 0]);
    expect(() => pad(matrix, [[1, 1]])).toThrow('rank mismatch');
    expect(matrix.toArray()).toEqual([
      [1, 2, 3],
      [4, 5, 6],
    ]);
  });
});

describe('reductions and descriptive statistics', () => {
  it('computes products and sample dispersion by axis', () => {
    const matrix = array([
      [1, 3],
      [2, 6],
    ]);
    expect(product(matrix).item()).toBe(36);
    expect(product(matrix, { axis: 1, keepDims: true }).toArray()).toEqual([[3], [12]]);
    expect(cumprod(matrix, { axis: 1 }).toArray()).toEqual([
      [1, 3],
      [2, 12],
    ]);
    expect(cumprod(array([1, 2, 3])).toArray()).toEqual([1, 2, 6]);
    expect(variance(matrix, { axis: 1, ddof: 1 }).toArray()).toEqual([2, 8]);
    expect(std(matrix, { axis: 1 }).toArray()).toEqual([1, 2]);
  });

  it('finds the first extrema and reduces truthiness across rows', () => {
    const matrix = array([
      [0, 0],
      [2, 2],
      [0, 3],
    ]);
    expect(argmin(matrix).item()).toBe(0);
    expect(argmax(array([1, 3, 3, 2])).item()).toBe(1);
    expect(countNonzero(matrix)).toBe(3);
    expect(any(matrix).item()).toBe(true);
    expect(any(array([0])).item()).toBe(false);
    expect(all(matrix).item()).toBe(false);
    expect(all(array([2, 3])).item()).toBe(true);
    expect(any(matrix, { axis: 1 }).toArray()).toEqual([false, true, true]);
    expect(all(matrix, { axis: 1 }).toArray()).toEqual([false, true, false]);
  });

  it('reduces mixed and entirely missing values', () => {
    const mixed = array([NaN, 2, 6]);
    const missing = array([NaN]);
    expect(nanSum(mixed).item()).toBe(8);
    expect(nanMean(mixed).item()).toBe(4);
    expect(nanMin(mixed).item()).toBe(2);
    expect(nanMax(mixed).item()).toBe(6);
    expect(nanSum(missing).item()).toBe(0);
    expect(nanMean(missing).item()).toBeNaN();
    expect(nanMin(missing).item()).toBeNaN();
    expect(nanMax(missing).item()).toBeNaN();
  });

  it('interpolates quantiles and computes covariance and correlation', () => {
    const a = array([3, 1, 2]);
    const b = array([6, 2, 4]);
    expect(stats.describe(a, { ddof: 1 })).toEqual({
      count: 3,
      mean: 2,
      median: 2,
      min: 1,
      max: 3,
      variance: 1,
      std: 1,
    });
    expect(stats.quantile(a, 0.25).item()).toBe(1.5);
    expect(stats.percentile(a, 50).item()).toBe(2);
    expect(stats.quantile(array([]), 0.5).item()).toBeNaN();
    expect(() => stats.quantile(a, 2)).toThrow('quantile q');
    expect(stats.cov(a, b)).toBeCloseTo(4 / 3);
    expect(stats.cov(a, array([1]))).toBeNaN();

    expect(stats.corrcoef(a, b)).toBeCloseTo(1);
    expect(stats.corrcoef(a, array([1, 1, 1]))).toBeNaN();
  });
});

describe('seeded array sampling', () => {
  it('replays normal and uniform draws with the same seed', () => {
    const options = { seed: 22, shape: [2, 2] };
    const generator = createGenerator(options);
    expect(generator.state()).toEqual({ seed: 22, counter: 0 });
    expect(generator.normal(options).toArray()).toEqual(random.normal(options).toArray());
    expect(generator.state().counter).toBe(4);
    expect(generator.normal({ shape: 3, mean: 5, std: 0 }).toArray()).toEqual([5, 5, 5]);
    expect(random.uniform({ ...options, low: 2, high: 2 }).toArray()).toEqual([
      [2, 2],
      [2, 2],
    ]);
  });

  it('keeps sampled integers within the half-open interval', () => {
    const generator = createGenerator({ seed: 22 });
    const integers = generator.integers({ low: -2, high: 1, shape: 12 });
    expect(integers.dtype).toBe('int32');
    expect([...integers.values()].every((value) => [-2, -1, 0].includes(Number(value)))).toBe(true);
    expect(() => generator.integers({ low: 2, high: 2, shape: 1 })).toThrow('high > low');
  });

  it('permutes and samples without mutating the population', () => {
    const generator = createGenerator({ seed: 22 });
    const population = array([
      [1, 2],
      [3, 4],
    ]);
    expect([...generator.permutation(4).values()].sort()).toEqual([0, 1, 2, 3]);
    const shuffled = generator.shuffle(population);
    expect(shuffled.shape).toEqual([2, 2]);
    expect([...shuffled.values()].sort()).toEqual([1, 2, 3, 4]);
    expect(population.toArray()).toEqual([
      [1, 2],
      [3, 4],
    ]);
    expect([...generator.choice(population, { size: 4, replace: false }).values()].sort()).toEqual([
      1, 2, 3, 4,
    ]);
    expect(generator.choice(array([9]), { size: 3 }).toArray()).toEqual([9, 9, 9]);
    expect(() => generator.choice(population, { size: 5, replace: false })).toThrow('population');
  });
});

import {
  array,
  zeros,
  ones,
  full,
  arange,
  linspace,
  eye,
  add,
  multiply,
  matmul,
  dot,
  sum,
  mean,
  allClose,
  isClose,
  createGenerator,
  stats,
  broadcastTo,
  slice,
  select,
  greater,
  sqrt,
  sin,
  exp,
  outer,
  trace,
  norm,
  concatenate,
  flip,
  pad,
  tile,
  explain,
  listBackends,
  numeric,
  DTypeError,
  equal,
  ShapeError,
} from './index';

describe('@hazeljs/numeric Phase 1', () => {
  test('array creation and metadata', () => {
    const matrix = array([
      [1, 2, 3],
      [4, 5, 6],
    ]);
    expect(matrix.shape).toEqual([2, 3]);
    expect(matrix.ndim).toBe(2);
    expect(matrix.size).toBe(6);
    expect(matrix.dtype).toBe('float64');
    expect(matrix.toArray()).toEqual([
      [1, 2, 3],
      [4, 5, 6],
    ]);
  });

  test('zeros ones full arange linspace eye', () => {
    expect(zeros([2, 2]).toArray()).toEqual([
      [0, 0],
      [0, 0],
    ]);
    expect(ones([2], { dtype: 'float32' }).dtype).toBe('float32');
    expect(full([2], 7).toArray()).toEqual([7, 7]);
    expect(arange(0, 5).toArray()).toEqual([0, 1, 2, 3, 4]);
    expect(linspace(0, 1, 5).size).toBe(5);
    expect(eye(2).toArray()).toEqual([
      [1, 0],
      [0, 1],
    ]);
  });

  test('broadcasting add', () => {
    const matrix = array([
      [1, 2, 3],
      [4, 5, 6],
    ]);
    const vector = array([10, 20, 30]);
    const result = add(matrix, vector);
    expect(result.toArray()).toEqual([
      [11, 22, 33],
      [14, 25, 36],
    ]);
  });

  test('method chaining mul add div', () => {
    const a = array([1, 2, 3]);
    const b = array([4, 5, 6]);
    const d = a.mul(10).add(b).div(2);
    expect(allClose(d, array([7, 12.5, 18]))).toBe(true);
  });

  test('reshape transpose contiguous view', () => {
    const a = arange(0, 12);
    const matrix = a.reshape(3, 4);
    expect(matrix.shape).toEqual([3, 4]);
    expect(matrix.ownsData).toBe(false);
    const t = matrix.transpose();
    expect(t.shape).toEqual([4, 3]);
    expect(Number(t.get(0, 1))).toBe(4);
  });

  test('reductions', () => {
    const a = array([
      [1, 2, 3],
      [4, 5, 6],
    ]);
    expect(Number(sum(a).get())).toBe(21);
    expect(Number(mean(a).get())).toBe(3.5);
    expect(sum(a, { axis: 0 }).toArray()).toEqual([5, 7, 9]);
  });

  test('matmul and dot', () => {
    const A = array([
      [1, 2],
      [3, 4],
    ]);
    const B = array([
      [5, 6],
      [7, 8],
    ]);
    expect(matmul(A, B).toArray()).toEqual([
      [19, 22],
      [43, 50],
    ]);
    expect(Number(dot(array([1, 2, 3]), array([4, 5, 6])).get())).toBe(32);
  });

  test('indexing slice and boolean select', () => {
    const a = array([
      [1, 2, 3],
      [4, 5, 6],
      [7, 8, 9],
    ]);
    expect(Number(a.get(1, 2))).toBe(6);
    const sl = slice(a, [0, 2], [1, 3]);
    expect(sl.shape).toEqual([2, 2]);
    expect(sl.toArray()).toEqual([
      [2, 3],
      [5, 6],
    ]);
    const mask = greater(a, 5);
    expect(select(a, mask).toArray()).toEqual([6, 7, 8, 9]);
  });

  test('seeded RNG reproducibility', () => {
    const g1 = createGenerator({ seed: 42 });
    const g2 = createGenerator({ seed: 42 });
    const a = g1.uniform({ shape: [100] });
    const b = g2.uniform({ shape: [100] });
    expect(allClose(a, b)).toBe(true);
  });

  test('seeded streams use the same sequence for seeds with equal low 32 bits', () => {
    const seed = Number.MAX_SAFE_INTEGER - 1;
    const a = createGenerator({ seed }).uniform({ shape: 16 });
    const b = createGenerator({ seed: seed >>> 0 }).uniform({ shape: 16 });
    expect(a.toArray()).toEqual(b.toArray());
  });

  test('nested construction rejects ragged shapes and infers mixed float inputs consistently', () => {
    expect(() => array([[[1, 2]], [[3]]])).toThrow(ShapeError);
    expect(array([1.5, 2n]).toArray()).toEqual([1.5, 2]);
    expect(array([2n, 1.5]).toArray()).toEqual([2, 1.5]);
  });

  test('negative-step slices normalize missing and explicit endpoints', () => {
    const values = array([0, 1, 2, 3, 4]);
    expect(values.slice([null, null, -1]).toArray()).toEqual([4, 3, 2, 1, 0]);
    expect(values.slice([-2, -5, -2]).toArray()).toEqual([3, 1]);
    expect(values.slice([null, -1, -1]).toArray()).toEqual([]);
    expect(() => values.get(0.5)).toThrow(ShapeError);
    expect(() => values.set([NaN], 1)).toThrow(ShapeError);
  });

  test('bigint comparisons are exact and lossy float conversions fail explicitly', () => {
    const lower = 9007199254740992n;
    const higher = lower + 1n;
    const values = array([lower, higher]);
    expect(equal(values, lower).toArray()).toEqual([true, false]);
    expect(equal(values, Number(lower)).toArray()).toEqual([true, false]);
    expect(values.gt(lower).toArray()).toEqual([false, true]);
    expect(() => values.astype('float64')).toThrow(DTypeError);
    expect(() => array([16777217n]).astype('float32')).toThrow(DTypeError);
    expect(() => sum(values)).toThrow(DTypeError);
    expect(() => values.add(0.5)).toThrow(DTypeError);
  });

  test('stats.describe', () => {
    const values = array([10, 20, 30, 40, 50]);
    const summary = stats.describe(values);
    expect(summary.count).toBe(5);
    expect(summary.mean).toBe(30);
    expect(summary.median).toBe(30);
    expect(summary.min).toBe(10);
    expect(summary.max).toBe(50);
    expect(summary.variance).toBe(200);
  });

  test('isClose allClose', () => {
    expect(allClose(array([1, 2]), add(array([1, 2]), 1e-12), { atol: 1e-9 })).toBe(true);
    expect(Number(isClose(1, 1.0000001, { rtol: 1e-5 }).get())).toBe(1);
  });

  test('broadcastTo view', () => {
    const v = array([1, 2, 3]);
    const b = broadcastTo(v, [2, 3]);
    expect(b.shape).toEqual([2, 3]);
    expect(b.toArray()).toEqual([
      [1, 2, 3],
      [1, 2, 3],
    ]);
  });

  test('empty arrays and 0-d', () => {
    const z = zeros([0, 3]);
    expect(z.size).toBe(0);
    const s = array(3.5);
    expect(s.ndim).toBe(0);
    expect(s.get()).toBe(3.5);
  });

  test('multiply scalar', () => {
    expect(multiply(array([1, 2, 3]), 2).toArray()).toEqual([2, 4, 6]);
  });

  test('math and linalg helpers', () => {
    expect(allClose(sqrt(array([4, 9])), array([2, 3]))).toBe(true);
    expect(Number(sin(array([0])).get(0))).toBeCloseTo(0);
    expect(Number(exp(array([0])).get(0))).toBeCloseTo(1);
    expect(outer(array([1, 2]), array([3, 4])).toArray()).toEqual([
      [3, 4],
      [6, 8],
    ]);
    expect(Number(trace(eye(3)).get())).toBe(3);
    expect(Number(norm(array([3, 4])).get())).toBeCloseTo(5);
    expect(concatenate([array([1, 2]), array([3])], { axis: 0 }).toArray()).toEqual([1, 2, 3]);
    expect(flip(array([1, 2, 3])).toArray()).toEqual([3, 2, 1]);
    expect(pad(array([1]), 1).toArray()).toEqual([0, 1, 0]);
    expect(tile(array([1, 2]), 2).toArray()).toEqual([1, 2, 1, 2]);
  });

  test('execution explain', () => {
    expect(listBackends()).toContain('typescript');
    expect(
      explain({ operation: 'matmul', shape: [64, 64], dtype: 'float64' }).selectedBackend
    ).toBe('typescript');
    numeric.configure({ backend: 'typescript' });
  });
});

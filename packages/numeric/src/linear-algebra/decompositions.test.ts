import {
  allClose,
  array,
  cholesky,
  configure,
  dot,
  DTypeError,
  execute,
  explain,
  eye,
  getBackend,
  lu,
  matmul,
  NumericError,
  qr,
  registerBackend,
  ShapeError,
  solve,
  zeros,
} from '../index';

describe('Phase 2 linear algebra', () => {
  it('solves vector and matrix systems with pivoting and does not mutate either input', () => {
    const a = array([
      [0, 2],
      [3, 4],
    ]);
    const b = array([
      [4, 6],
      [10, 9],
    ]);
    const vector = solve(a, array([4, 10]));
    expect(vector.shape).toEqual([2]);
    expect(vector.toArray()).toEqual([2 / 3, 2]);
    const solution = solve(a, b);
    expect(
      allClose(
        solution,
        array([
          [2 / 3, -1],
          [2, 3],
        ])
      )
    ).toBe(true);
    expect(allClose(matmul(a, solution), b)).toBe(true);
    expect(a.toArray()).toEqual([
      [0, 2],
      [3, 4],
    ]);
    expect(b.toArray()).toEqual([
      [4, 6],
      [10, 9],
    ]);
  });

  it('factors a rectangular, noncontiguous input and exposes its row permutation', () => {
    const a = array([
      [0, 4, 1],
      [2, 8, 7],
    ]).transpose();
    const { l, u, permutation } = lu(a);
    const rows = a.toArray() as number[][];
    expect(l.shape).toEqual([3, 2]);
    expect(u.shape).toEqual([2, 2]);
    expect(permutation[0]).toBe(1);
    expect(allClose(matmul(l, u), array(Array.from(permutation, (index) => rows[index])))).toBe(
      true
    );
  });

  const inputs = [
    [
      [1, 2],
      [3, 4],
      [5, 6],
    ],
    [
      [1, 2, 3],
      [4, 5, 6],
    ],
    [
      [1, 2],
      [2, 4],
      [0, 0],
    ],
  ];
  it.each(inputs.map((values) => ({ values })))(
    'reduced QR reconstructs $values with orthogonal columns',
    ({ values }) => {
      const a = array(values);
      const k = Math.min(...a.shape);
      const { q, r } = qr(a);
      expect(q.shape).toEqual([a.shape[0], k]);
      expect(r.shape).toEqual([k, a.shape[1]]);
      expect(allClose(matmul(q, r), a)).toBe(true);
      expect(allClose(matmul(q.transpose(), q), eye(k))).toBe(true);
      for (let i = 0; i < r.shape[0]; i++) {
        for (let j = 0; j < i; j++) expect(r.get(i, j)).toBe(0);
      }
    }
  );

  it('computes the lower triangular Cholesky factor', () => {
    const a = array([
      [4, 12, -16],
      [12, 37, -43],
      [-16, -43, 98],
    ]);
    const l = cholesky(a);
    expect(l.toArray()).toEqual([
      [2, 0, 0],
      [6, 1, 0],
      [-8, 5, 3],
    ]);
    expect(allClose(matmul(l, l.transpose()), a)).toBe(true);
  });

  it('handles empty systems, validates shapes, and rejects ill-defined factors', () => {
    expect(solve(zeros([0, 0]), zeros([0, 3])).shape).toEqual([0, 3]);
    expect(qr(zeros([3, 0])).q.shape).toEqual([3, 0]);
    expect(() => solve(zeros([2, 3]), zeros([2]))).toThrow(ShapeError);
    expect(() => solve(eye(2), zeros([3]))).toThrow(ShapeError);
    expect(() =>
      solve(
        array([
          [1, 2],
          [2, 4],
        ]),
        array([1, 2])
      )
    ).toThrow(/nonsingular/);
    expect(() => qr(array([[Infinity]]))).toThrow(NumericError);
    expect(() =>
      cholesky(
        array([
          [1, 0],
          [2, 1],
        ])
      )
    ).toThrow(/symmetric/);
    expect(() =>
      cholesky(
        array([
          [1, 2],
          [2, 1],
        ])
      )
    ).toThrow(/positive-definite/);
  });

  it('rejects lossy BigInt conversion before executing float kernels', () => {
    const odd = array([9007199254740993n]);
    expect(() => dot(odd, array([1n]))).toThrow(DTypeError);
    expect(() => solve(eye(1), odd)).toThrow(DTypeError);
    expect(dot(array([9007199254740994n]), array([1n])).get()).toBe(9007199254740994);
  });
});

describe('backend planner', () => {
  it('dispatches public operations and reports the selected backend and input bytes', () => {
    const name = 'test-solver';
    const fallback = getBackend('typescript');
    const run = jest.fn((operation, inputs) => fallback.execute(operation, inputs));
    registerBackend({
      name,
      supports: ({ op, shapes }) => op === 'solve' && shapes?.[0][0] === 2,
      capabilities: () => ({ ...fallback.capabilities(), name }),
      execute: run,
    });
    const a = eye(2);
    const b = array([1, 2]);
    try {
      configure({ backend: 'auto' });
      expect(
        explain({ operation: 'solve', shapes: [a.shape, b.shape], dtypes: [a.dtype, b.dtype] })
      ).toMatchObject({ selectedBackend: name, estimatedMemoryBytes: 48 });
      expect(solve(a, b).toArray()).toEqual([1, 2]);
      expect(run).toHaveBeenCalledTimes(1);
      expect(solve(a, b, { backend: 'typescript' }).toArray()).toEqual([1, 2]);
      expect(execute('matmul', [a, b]).toArray()).toEqual([1, 2]);
      expect(run).toHaveBeenCalledTimes(1);
      configure({ backend: name });
      expect(() => matmul(a, b)).toThrow(/does not support/);
      expect(() => execute('solve', [a], { backend: 'typescript' })).toThrow(ShapeError);
      expect(() => configure({ backend: 'missing-backend' })).toThrow(/unavailable/);
    } finally {
      configure({ backend: 'auto' });
    }
  });
});

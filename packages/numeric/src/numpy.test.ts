import * as np from './index';

const matrix = () =>
  np.array([
    [3, 1, 2],
    [6, 5, 4],
  ]);

test('sorts strided arrays by axis and returns stable zero-based indices', () => {
  const a = matrix().transpose();
  expect(np.sort(a, { axis: 0 }).toArray()).toEqual([
    [1, 4],
    [2, 5],
    [3, 6],
  ]);
  expect(a.argsort({ axis: 0 }).toArray()).toEqual([
    [1, 2],
    [2, 1],
    [0, 0],
  ]);
  expect(np.sort(a, { axis: null }).toArray()).toEqual([1, 2, 3, 4, 5, 6]);
  expect(a.toArray()).toEqual([
    [3, 6],
    [1, 5],
    [2, 4],
  ]);
  expect(np.argsort(np.array([NaN, 2, 2, 1]), { descending: true }).toArray()).toEqual([
    1, 2, 3, 0,
  ]);
  expect(np.sort(np.zeros([3, 0])).shape).toEqual([3, 0]);
  expect(() => np.sort(a, { axis: 2 })).toThrow(np.ShapeError);
});

test('retains dtype and exact bigint values in sorting and unique', () => {
  const low = 9007199254740993n;
  const a = np.array([low + 1n, low, low]);
  expect(np.sort(a).toArray()).toEqual([low, low, low + 1n]);
  expect(np.unique(a).toArray()).toEqual([low, low + 1n]);
  expect(
    np
      .unique(
        np.array([
          [NaN, 2],
          [1, NaN],
        ])
      )
      .toArray()
  ).toEqual([1, 2, NaN]);
  expect(np.unique(np.zeros(0, { dtype: 'int32' })).dtype).toBe('int32');
});

test('infers one reshape dimension and squeezes chosen singleton axes', () => {
  const a = np.reshape(matrix(), [1, -1, 1, 2]);
  expect(a.shape).toEqual([1, 3, 1, 2]);
  expect(np.squeeze(a, [0, -2]).shape).toEqual([3, 2]);
  expect(np.ravel(np.transpose(matrix(), [-1, 0])).toArray()).toEqual([3, 6, 1, 5, 2, 4]);
  expect(np.zeros(0).reshape([-1, 2]).shape).toEqual([0, 2]);
  expect(() => a.reshape([-1, -1])).toThrow(np.ShapeError);
  expect(() => np.zeros(0).reshape([-1, 0])).toThrow(np.ShapeError);
  expect(() => a.squeeze(4)).toThrow(np.ShapeError);
});

test('broadcasts conditional selection, including empty axes and bigint branches', () => {
  expect(np.where(np.array([[true], [false]]), matrix(), np.array([10, 20, 30])).toArray()).toEqual(
    [
      [3, 1, 2],
      [10, 20, 30],
    ]
  );
  expect(np.where(np.zeros([0, 3]), 1, 2).shape).toEqual([0, 3]);
  expect(np.where(np.array([0, NaN]), 9007199254740993n, 2n).toArray()).toEqual([
    2n,
    9007199254740993n,
  ]);
});

test('keeps existing scan defaults and supports flattened and per-axis NumPy scans', () => {
  const a = matrix();
  expect(np.cumsum(a).toArray()).toEqual([3, 4, 6, 12, 17, 21]);
  expect(np.cumsum(a, { axis: 0 }).toArray()).toEqual([
    [3, 1, 2],
    [9, 6, 6],
  ]);
  expect(np.cumulativeSum(a).toArray()).toEqual([
    [3, 4, 6],
    [6, 11, 15],
  ]);
  expect(np.cumprod(a, { axis: -1 }).toArray()).toEqual([
    [3, 3, 6],
    [6, 30, 120],
  ]);
  expect(np.cumulativeProduct(a).shape).toEqual(a.shape);
  expect(np.cumprod(a, { axis: null }).shape).toEqual([6]);
});

test('exposes typed creation and method-style reductions and products', () => {
  const a = np.array([2, 4], { dtype: 'int32' });
  expect(np.zeros_like(a).dtype).toBe('int32');
  expect(np.onesLike(a).toArray()).toEqual([1, 1]);
  expect(np.full_like(a, 7).toArray()).toEqual([7, 7]);
  expect(a.dot(a).get()).toBe(20);
  expect(a.dot(a).item()).toBe(20);
  expect(a.prod().get()).toBe(8);
  expect(a.var().get()).toBe(1);
  expect(a.std().get()).toBe(1);
  expect(matrix().matmul(np.ones(3)).toArray()).toEqual([6, 15]);
  expect(matrix().T.tolist()).toEqual([
    [3, 6],
    [1, 5],
    [2, 4],
  ]);
  expect(matrix().T.item(-2)).toBe(2);
  expect(matrix().item(1, 0)).toBe(6);
  expect(() => a.item()).toThrow(np.ShapeError);
  expect(np.prod(matrix(), { keepDims: true }).shape).toEqual([1, 1]);
  expect(matrix().std({ keepDims: true }).shape).toEqual([1, 1]);
});

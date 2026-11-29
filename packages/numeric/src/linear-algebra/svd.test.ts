import {
  allClose,
  array,
  eye,
  matmul,
  multiply,
  NumericError,
  ShapeError,
  svd,
  zeros,
} from '../index';
import type { NDArray } from '../index';

function expectDecomposition(a: NDArray): NDArray {
  const { u, s, vt } = svd(a);
  const k = Math.min(...a.shape);
  expect(u.shape).toEqual([a.shape[0], k]);
  expect(s.shape).toEqual([k]);
  expect(vt.shape).toEqual([k, a.shape[1]]);
  const opts = { atol: 1e-13, rtol: 1e-12 };
  expect(allClose(matmul(multiply(u, s), vt), a, opts)).toBe(true);
  expect(allClose(matmul(u.transpose(), u), eye(k), opts)).toBe(true);
  expect(allClose(matmul(vt, vt.transpose()), eye(k), opts)).toBe(true);
  return s;
}

describe('reduced SVD', () => {
  it('reconstructs both orientations and sorts known singular values', () => {
    const a = array(
      [
        [0, 3],
        [0, 4],
        [-2, 0],
      ],
      { dtype: 'float32' }
    );
    for (const matrix of [a, a.transpose()]) {
      const s = expectDecomposition(matrix);
      expect(s.dtype).toBe('float64');
      expect(s.toArray()).toEqual([5, 2]);
    }
    expect(a.toArray()).toEqual([
      [0, 3],
      [0, 4],
      [-2, 0],
    ]);
  });

  it('provides orthonormal factors when singular values are repeated or zero', () => {
    const rankOne = array([
      [3, 6, 9],
      [4, 8, 12],
    ]);
    const s = expectDecomposition(rankOne);
    expect(Number(s.get(0))).toBeCloseTo(5 * Math.sqrt(14), 12);
    expect(Number(s.get(1))).toBeCloseTo(0, 12);
    expect(expectDecomposition(zeros([4, 2])).toArray()).toEqual([0, 0]);
    expect(expectDecomposition(eye(3)).toArray()).toEqual([1, 1, 1]);
  });

  it('handles subnormal columns without losing orthogonality', () => {
    const a = array([
      [0.9, Number.MIN_VALUE],
      [0.83, 2 * Number.MIN_VALUE],
    ]);
    const s = expectDecomposition(a);
    expect(s.get(0)).toBe(Math.hypot(0.9, 0.83));
    expect(s.get(1)).toBe(Number.MIN_VALUE);
  });

  it('accepts empty matrices and rejects nonmatrices and nonrepresentable outputs', () => {
    for (const [m, n] of [
      [5, 0],
      [0, 5],
    ]) {
      const { u, s, vt } = svd(zeros([m, n]));
      expect(u.shape).toEqual([m, 0]);
      expect(s.shape).toEqual([0]);
      expect(vt.shape).toEqual([0, n]);
    }
    expect(() => svd(array([1, 2]))).toThrow(ShapeError);
    expect(() => svd(array([[NaN]]))).toThrow(NumericError);
    expect(() => svd(array([[Number.MAX_VALUE, Number.MAX_VALUE]]))).toThrow(NumericError);
  });
});

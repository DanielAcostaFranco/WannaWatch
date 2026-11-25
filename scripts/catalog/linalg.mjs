// Small dense/sparse linear algebra for building movie vectors without native dependencies.

// Deterministic PRNG so builds are reproducible.
export function rng(seed = 42) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export function gaussian(random) {
  const u = Math.max(random(), 1e-12)
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random())
}

// Sparse matrix in CSR form. rows: array of Map(col -> value).
export function toCSR(rows, cols) {
  let nnz = 0
  for (const row of rows) nnz += row.size
  const indptr = new Int32Array(rows.length + 1)
  const indices = new Int32Array(nnz)
  const data = new Float32Array(nnz)
  let k = 0
  rows.forEach((row, i) => {
    indptr[i] = k
    for (const [j, v] of row) { indices[k] = j; data[k] = v; k++ }
  })
  indptr[rows.length] = k
  return { n: rows.length, m: cols, indptr, indices, data }
}

// Y (n x l) = A (n x m) * X (m x l); X, Y row-major Float64Array.
export function mul(A, X, l) {
  const Y = new Float64Array(A.n * l)
  for (let i = 0; i < A.n; i++) {
    const yi = i * l
    for (let k = A.indptr[i]; k < A.indptr[i + 1]; k++) {
      const v = A.data[k], xj = A.indices[k] * l
      for (let c = 0; c < l; c++) Y[yi + c] += v * X[xj + c]
    }
  }
  return Y
}

// Z (m x l) = A^T (m x n) * Y (n x l)
export function mulT(A, Y, l) {
  const Z = new Float64Array(A.m * l)
  for (let i = 0; i < A.n; i++) {
    const yi = i * l
    for (let k = A.indptr[i]; k < A.indptr[i + 1]; k++) {
      const v = A.data[k], zj = A.indices[k] * l
      for (let c = 0; c < l; c++) Z[zj + c] += v * Y[yi + c]
    }
  }
  return Z
}

// In-place modified Gram-Schmidt on the columns of Y (n x l). Returns Y with orthonormal columns.
export function orthonormalize(Y, n, l) {
  for (let c = 0; c < l; c++) {
    for (let p = 0; p < c; p++) {
      let dot = 0
      for (let i = 0; i < n; i++) dot += Y[i * l + c] * Y[i * l + p]
      for (let i = 0; i < n; i++) Y[i * l + c] -= dot * Y[i * l + p]
    }
    let norm = 0
    for (let i = 0; i < n; i++) norm += Y[i * l + c] ** 2
    norm = Math.sqrt(norm) || 1
    for (let i = 0; i < n; i++) Y[i * l + c] /= norm
  }
  return Y
}

// Symmetric eigen-decomposition (cyclic Jacobi) of a small l x l matrix. Returns { values, vectors } sorted desc;
// vectors are columns of a row-major l x l array.
export function eigSym(S, l) {
  const a = Float64Array.from(S)
  const v = new Float64Array(l * l)
  for (let i = 0; i < l; i++) v[i * l + i] = 1
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0
    for (let p = 0; p < l; p++) for (let q = p + 1; q < l; q++) off += a[p * l + q] ** 2
    if (off < 1e-20) break
    for (let p = 0; p < l; p++) {
      for (let q = p + 1; q < l; q++) {
        const apq = a[p * l + q]
        if (Math.abs(apq) < 1e-15) continue
        const theta = (a[q * l + q] - a[p * l + p]) / (2 * apq)
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1))
        const c = 1 / Math.sqrt(t * t + 1), s = t * c
        for (let k = 0; k < l; k++) {
          const akp = a[k * l + p], akq = a[k * l + q]
          a[k * l + p] = c * akp - s * akq
          a[k * l + q] = s * akp + c * akq
        }
        for (let k = 0; k < l; k++) {
          const apk = a[p * l + k], aqk = a[q * l + k]
          a[p * l + k] = c * apk - s * aqk
          a[q * l + k] = s * apk + c * aqk
        }
        for (let k = 0; k < l; k++) {
          const vkp = v[k * l + p], vkq = v[k * l + q]
          v[k * l + p] = c * vkp - s * vkq
          v[k * l + q] = s * vkp + c * vkq
        }
      }
    }
  }
  const order = Array.from({ length: l }, (_, i) => i).sort((x, y) => a[y * l + y] - a[x * l + x])
  return {
    values: order.map(i => a[i * l + i]),
    vectors: order.map(i => Array.from({ length: l }, (_, k) => v[k * l + i])),
  }
}

// Randomized truncated SVD (Halko et al.): top-k left singular vectors scaled by singular values.
export function randomizedSVD(A, k, { oversample = 16, powerIters = 3, seed = 7 } = {}) {
  const l = k + oversample
  const random = rng(seed)
  const omega = new Float64Array(A.m * l)
  for (let i = 0; i < omega.length; i++) omega[i] = gaussian(random)
  let Y = orthonormalize(mul(A, omega, l), A.n, l)
  for (let it = 0; it < powerIters; it++) {
    const Z = orthonormalize(mulT(A, Y, l), A.m, l)
    Y = orthonormalize(mul(A, Z, l), A.n, l)
  }
  // B = Q^T A  (l x m);  B B^T (l x l) = Q^T A A^T Q
  const AtQ = mulT(A, Y, l) // m x l  == B^T
  const BBt = new Float64Array(l * l)
  for (let j = 0; j < A.m; j++) {
    const r = j * l
    for (let p = 0; p < l; p++) {
      const x = AtQ[r + p]
      if (!x) continue
      for (let q = p; q < l; q++) BBt[p * l + q] += x * AtQ[r + q]
    }
  }
  for (let p = 0; p < l; p++) for (let q = 0; q < p; q++) BBt[p * l + q] = BBt[q * l + p]
  const { values, vectors } = eigSym(BBt, l)
  const sigma = values.slice(0, k).map(x => Math.sqrt(Math.max(x, 0)))
  // U = Q * Ub ; embedding = U * sigma
  const out = new Float64Array(A.n * k)
  for (let i = 0; i < A.n; i++) {
    for (let c = 0; c < k; c++) {
      let s = 0
      const vec = vectors[c]
      for (let p = 0; p < l; p++) s += Y[i * l + p] * vec[p]
      out[i * k + c] = s * sigma[c]
    }
  }
  return { embedding: out, sigma }
}

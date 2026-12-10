// 4x4 matrices, column-major in a Float32Array-compatible layout (the WGSL and Metal convention), so a
// matrix built here can be copied straight into a GPU buffer. Functions return new arrays; hot loops can
// pass `out` to reuse one.

export type Mat4 = Float64Array;

export function identity(out: Mat4 = new Float64Array(16)): Mat4 {
  out.fill(0);
  out[0] = out[5] = out[10] = out[15] = 1;
  return out;
}

/** a * b (apply b first, then a). */
export function multiply(a: Mat4, b: Mat4, out: Mat4 = new Float64Array(16)): Mat4 {
  const r = new Float64Array(16);
  for (let c = 0; c < 4; c++) {
    for (let row = 0; row < 4; row++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += (a[k * 4 + row] as number) * (b[c * 4 + k] as number);
      r[c * 4 + row] = s;
    }
  }
  out.set(r);
  return out;
}

export function translation(x: number, y: number, z: number): Mat4 {
  const m = identity();
  m[12] = x;
  m[13] = y;
  m[14] = z;
  return m;
}

export function scaling(x: number, y: number = x, z: number = x): Mat4 {
  const m = identity();
  m[0] = x;
  m[5] = y;
  m[10] = z;
  return m;
}

export function rotationX(a: number): Mat4 {
  const m = identity();
  const c = Math.cos(a);
  const s = Math.sin(a);
  m[5] = c;
  m[6] = s;
  m[9] = -s;
  m[10] = c;
  return m;
}

export function rotationY(a: number): Mat4 {
  const m = identity();
  const c = Math.cos(a);
  const s = Math.sin(a);
  m[0] = c;
  m[2] = -s;
  m[8] = s;
  m[10] = c;
  return m;
}

export function rotationZ(a: number): Mat4 {
  const m = identity();
  const c = Math.cos(a);
  const s = Math.sin(a);
  m[0] = c;
  m[1] = s;
  m[4] = -s;
  m[5] = c;
  return m;
}

/** Translate, then rotate (Euler XYZ, radians, applied X then Y then Z), then scale, as one matrix. */
export function compose(
  position: readonly [number, number, number],
  rotation: readonly [number, number, number] = [0, 0, 0],
  scale: readonly [number, number, number] = [1, 1, 1],
): Mat4 {
  let m = translation(position[0], position[1], position[2]);
  m = multiply(m, rotationZ(rotation[2]));
  m = multiply(m, rotationY(rotation[1]));
  m = multiply(m, rotationX(rotation[0]));
  return multiply(m, scaling(scale[0], scale[1], scale[2]));
}

export function transformPoint(m: Mat4, x: number, y: number, z: number): [number, number, number] {
  return [
    (m[0] as number) * x + (m[4] as number) * y + (m[8] as number) * z + (m[12] as number),
    (m[1] as number) * x + (m[5] as number) * y + (m[9] as number) * z + (m[13] as number),
    (m[2] as number) * x + (m[6] as number) * y + (m[10] as number) * z + (m[14] as number),
  ];
}

/**
 * The 3x3 inverse-transpose of m's upper-left block, column-major in 9 numbers: transforms normals
 * correctly under non-uniform scale.
 */
export function normalMatrix(m: Mat4): Float64Array {
  const a = m[0] as number, b = m[4] as number, c = m[8] as number;
  const d = m[1] as number, e = m[5] as number, f = m[9] as number;
  const g = m[2] as number, h = m[6] as number, i = m[10] as number;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const D = -(b * i - c * h), E = a * i - c * g, F = -(a * h - b * g);
  const G = b * f - c * e, H = -(a * f - c * d), I = a * e - b * d;
  const det = a * A + b * B + c * C;
  const k = det !== 0 ? 1 / det : 0;
  // inverse = adjugate / det; inverse-transpose = cofactor matrix / det. Column-major output.
  return new Float64Array([A * k, B * k, C * k, D * k, E * k, F * k, G * k, H * k, I * k]);
}

export function transformNormal(n: Float64Array, x: number, y: number, z: number): [number, number, number] {
  const rx = (n[0] as number) * x + (n[3] as number) * y + (n[6] as number) * z;
  const ry = (n[1] as number) * x + (n[4] as number) * y + (n[7] as number) * z;
  const rz = (n[2] as number) * x + (n[5] as number) * y + (n[8] as number) * z;
  const l = Math.hypot(rx, ry, rz) || 1;
  return [rx / l, ry / l, rz / l];
}

/** Right-handed look-at view matrix (camera looks down -Z). */
export function lookAt(eye: readonly number[], target: readonly number[], up: readonly number[] = [0, 1, 0]): Mat4 {
  let zx = (eye[0] as number) - (target[0] as number);
  let zy = (eye[1] as number) - (target[1] as number);
  let zz = (eye[2] as number) - (target[2] as number);
  let l = Math.hypot(zx, zy, zz) || 1;
  zx /= l; zy /= l; zz /= l;
  let xx = (up[1] as number) * zz - (up[2] as number) * zy;
  let xy = (up[2] as number) * zx - (up[0] as number) * zz;
  let xz = (up[0] as number) * zy - (up[1] as number) * zx;
  l = Math.hypot(xx, xy, xz) || 1;
  xx /= l; xy /= l; xz /= l;
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  const ex = eye[0] as number, ey = eye[1] as number, ez = eye[2] as number;
  return new Float64Array([
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * ex + xy * ey + xz * ez), -(yx * ex + yy * ey + yz * ez), -(zx * ex + zy * ey + zz * ez), 1,
  ]);
}

/** Perspective projection with depth in [0, 1] (WebGPU, Metal, Vulkan convention). */
export function perspective(fovY: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan(fovY / 2);
  const m = new Float64Array(16);
  m[0] = f / aspect;
  m[5] = f;
  m[10] = far / (near - far);
  m[11] = -1;
  m[14] = (near * far) / (near - far);
  return m;
}

/** Orthographic projection with depth in [0, 1]. */
export function orthographic(left: number, right: number, bottom: number, top: number, near: number, far: number): Mat4 {
  const m = identity();
  m[0] = 2 / (right - left);
  m[5] = 2 / (top - bottom);
  m[10] = 1 / (near - far);
  m[12] = -(right + left) / (right - left);
  m[13] = -(top + bottom) / (top - bottom);
  m[14] = near / (near - far);
  return m;
}

/** General 4x4 inverse (cofactor expansion). Returns a zero matrix if m is singular. */
export function invert(m: Mat4): Mat4 {
  const a = (i: number) => m[i] as number;
  const b00 = a(0) * a(5) - a(1) * a(4), b01 = a(0) * a(6) - a(2) * a(4), b02 = a(0) * a(7) - a(3) * a(4);
  const b03 = a(1) * a(6) - a(2) * a(5), b04 = a(1) * a(7) - a(3) * a(5), b05 = a(2) * a(7) - a(3) * a(6);
  const b06 = a(8) * a(13) - a(9) * a(12), b07 = a(8) * a(14) - a(10) * a(12), b08 = a(8) * a(15) - a(11) * a(12);
  const b09 = a(9) * a(14) - a(10) * a(13), b10 = a(9) * a(15) - a(11) * a(13), b11 = a(10) * a(15) - a(11) * a(14);
  const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  const out = new Float64Array(16);
  if (det === 0) return out;
  const k = 1 / det;
  out[0] = (a(5) * b11 - a(6) * b10 + a(7) * b09) * k;
  out[1] = (a(2) * b10 - a(1) * b11 - a(3) * b09) * k;
  out[2] = (a(13) * b05 - a(14) * b04 + a(15) * b03) * k;
  out[3] = (a(10) * b04 - a(9) * b05 - a(11) * b03) * k;
  out[4] = (a(6) * b08 - a(4) * b11 - a(7) * b07) * k;
  out[5] = (a(0) * b11 - a(2) * b08 + a(3) * b07) * k;
  out[6] = (a(14) * b02 - a(12) * b05 - a(15) * b01) * k;
  out[7] = (a(8) * b05 - a(10) * b02 + a(11) * b01) * k;
  out[8] = (a(4) * b10 - a(5) * b08 + a(7) * b06) * k;
  out[9] = (a(1) * b08 - a(0) * b10 - a(3) * b06) * k;
  out[10] = (a(12) * b04 - a(13) * b02 + a(15) * b00) * k;
  out[11] = (a(9) * b02 - a(8) * b04 - a(11) * b00) * k;
  out[12] = (a(5) * b07 - a(4) * b09 - a(6) * b06) * k;
  out[13] = (a(0) * b09 - a(1) * b07 + a(2) * b06) * k;
  out[14] = (a(13) * b01 - a(12) * b03 - a(14) * b00) * k;
  out[15] = (a(8) * b03 - a(9) * b01 + a(10) * b00) * k;
  return out;
}

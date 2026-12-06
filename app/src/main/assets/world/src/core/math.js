/**
 * Minimal, allocation-friendly linear algebra used by the engine.
 * Matrices are column-major Float32Arrays so they can be uploaded to WebGL
 * without conversion.
 */

export const EPSILON = 1e-6;
export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

export const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const smoothstep = (edge0, edge1, x) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};
export const degToRad = (deg) => deg * DEG2RAD;
export const radToDeg = (rad) => rad * RAD2DEG;

export class Vec3 {
  constructor(x = 0, y = 0, z = 0) {
    this.x = x;
    this.y = y;
    this.z = z;
  }

  set(x, y, z) {
    this.x = x;
    this.y = y;
    this.z = z;
    return this;
  }

  copy(v) {
    this.x = v.x;
    this.y = v.y;
    this.z = v.z;
    return this;
  }

  setScalar(s) {
    this.x = this.y = this.z = s;
    return this;
  }

  clone() {
    return new Vec3(this.x, this.y, this.z);
  }

  add(v) {
    return new Vec3(this.x + v.x, this.y + v.y, this.z + v.z);
  }

  sub(v) {
    return new Vec3(this.x - v.x, this.y - v.y, this.z - v.z);
  }

  mul(v) {
    return new Vec3(this.x * v.x, this.y * v.y, this.z * v.z);
  }

  scale(s) {
    return new Vec3(this.x * s, this.y * s, this.z * s);
  }

  negate() {
    return new Vec3(-this.x, -this.y, -this.z);
  }

  addScaled(v, s) {
    return new Vec3(this.x + v.x * s, this.y + v.y * s, this.z + v.z * s);
  }

  dot(v) {
    return this.x * v.x + this.y * v.y + this.z * v.z;
  }

  cross(v) {
    return new Vec3(
      this.y * v.z - this.z * v.y,
      this.z * v.x - this.x * v.z,
      this.x * v.y - this.y * v.x
    );
  }

  lengthSq() {
    return this.x * this.x + this.y * this.y + this.z * this.z;
  }

  length() {
    return Math.sqrt(this.lengthSq());
  }

  distanceTo(v) {
    return this.sub(v).length();
  }

  normalize() {
    const len = this.length();
    return len > EPSILON ? this.scale(1 / len) : new Vec3(0, 0, 0);
  }

  lerp(v, t) {
    return new Vec3(lerp(this.x, v.x, t), lerp(this.y, v.y, t), lerp(this.z, v.z, t));
  }

  equals(v, epsilon = EPSILON) {
    return (
      Math.abs(this.x - v.x) <= epsilon &&
      Math.abs(this.y - v.y) <= epsilon &&
      Math.abs(this.z - v.z) <= epsilon
    );
  }

  isFinite() {
    return Number.isFinite(this.x) && Number.isFinite(this.y) && Number.isFinite(this.z);
  }

  toArray(out = [], offset = 0) {
    out[offset] = this.x;
    out[offset + 1] = this.y;
    out[offset + 2] = this.z;
    return out;
  }

  static fromArray(array, offset = 0) {
    return new Vec3(array[offset], array[offset + 1], array[offset + 2]);
  }

  static lerp(a, b, t) {
    return a.lerp(b, t);
  }

  static min(a, b) {
    return new Vec3(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.min(a.z, b.z));
  }

  static max(a, b) {
    return new Vec3(Math.max(a.x, b.x), Math.max(a.y, b.y), Math.max(a.z, b.z));
  }
}

export class Quat {
  constructor(x = 0, y = 0, z = 0, w = 1) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.w = w;
  }

  set(x, y, z, w) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.w = w;
    return this;
  }

  copy(q) {
    this.x = q.x;
    this.y = q.y;
    this.z = q.z;
    this.w = q.w;
    return this;
  }

  clone() {
    return new Quat(this.x, this.y, this.z, this.w);
  }

  identity() {
    return this.set(0, 0, 0, 1);
  }

  length() {
    return Math.hypot(this.x, this.y, this.z, this.w);
  }

  normalize() {
    const len = this.length();
    if (len < EPSILON) return new Quat();
    return new Quat(this.x / len, this.y / len, this.z / len, this.w / len);
  }

  /** Hamilton product: this * q. */
  multiply(q) {
    const ax = this.x;
    const ay = this.y;
    const az = this.z;
    const aw = this.w;
    const bx = q.x;
    const by = q.y;
    const bz = q.z;
    const bw = q.w;
    return new Quat(
      aw * bx + ax * bw + ay * bz - az * by,
      aw * by - ax * bz + ay * bw + az * bx,
      aw * bz + ax * by - ay * bx + az * bw,
      aw * bw - ax * bx - ay * by - az * bz
    );
  }

  conjugate() {
    return new Quat(-this.x, -this.y, -this.z, this.w);
  }

  /** Rotate a vector by this unit quaternion. */
  rotateVec3(v) {
    const qx = this.x;
    const qy = this.y;
    const qz = this.z;
    const qw = this.w;
    // t = 2 * cross(q.xyz, v); v' = v + qw * t + cross(q.xyz, t)
    const tx = 2 * (qy * v.z - qz * v.y);
    const ty = 2 * (qz * v.x - qx * v.z);
    const tz = 2 * (qx * v.y - qy * v.x);
    return new Vec3(
      v.x + qw * tx + (qy * tz - qz * ty),
      v.y + qw * ty + (qz * tx - qx * tz),
      v.z + qw * tz + (qx * ty - qy * tx)
    );
  }

  equals(q, epsilon = EPSILON) {
    return (
      Math.abs(this.x - q.x) <= epsilon &&
      Math.abs(this.y - q.y) <= epsilon &&
      Math.abs(this.z - q.z) <= epsilon &&
      Math.abs(this.w - q.w) <= epsilon
    );
  }

  static fromAxisAngle(axis, angle) {
    const a = axis.normalize();
    const half = angle * 0.5;
    const s = Math.sin(half);
    return new Quat(a.x * s, a.y * s, a.z * s, Math.cos(half));
  }

  /**
   * Intrinsic XYZ Euler angles. Rotation is applied around X, then Y, then Z
   * in the local frame, equivalent to q = qx * qy * qz.
   */
  static fromEuler(x, y, z) {
    const qx = Quat.fromAxisAngle(new Vec3(1, 0, 0), x);
    const qy = Quat.fromAxisAngle(new Vec3(0, 1, 0), y);
    const qz = Quat.fromAxisAngle(new Vec3(0, 0, 1), z);
    return qx.multiply(qy).multiply(qz);
  }

  static slerp(a, b, t) {
    let bx = b.x;
    let by = b.y;
    let bz = b.z;
    let bw = b.w;
    let cosHalf = a.x * bx + a.y * by + a.z * bz + a.w * bw;
    if (cosHalf < 0) {
      bx = -bx;
      by = -by;
      bz = -bz;
      bw = -bw;
      cosHalf = -cosHalf;
    }
    if (cosHalf > 0.9995) {
      return new Quat(
        lerp(a.x, bx, t),
        lerp(a.y, by, t),
        lerp(a.z, bz, t),
        lerp(a.w, bw, t)
      ).normalize();
    }
    const half = Math.acos(clamp(cosHalf, -1, 1));
    const sinHalf = Math.sin(half);
    const wa = Math.sin((1 - t) * half) / sinHalf;
    const wb = Math.sin(t * half) / sinHalf;
    return new Quat(
      a.x * wa + bx * wb,
      a.y * wa + by * wb,
      a.z * wa + bz * wb,
      a.w * wa + bw * wb
    ).normalize();
  }
}

export class Mat4 {
  constructor() {
    this.elements = new Float32Array(16);
    this.identity();
  }

  identity() {
    const e = this.elements;
    e.fill(0);
    e[0] = e[5] = e[10] = e[15] = 1;
    return this;
  }

  copy(m) {
    this.elements.set(m.elements);
    return this;
  }

  clone() {
    return new Mat4().copy(this);
  }

  /** Returns this * b. */
  multiply(b) {
    return Mat4.multiplyMatrices(this, b);
  }

  multiplyScalar(s) {
    for (let i = 0; i < 16; i++) this.elements[i] *= s;
    return this;
  }

  transpose() {
    const e = this.elements;
    let tmp;
    tmp = e[1]; e[1] = e[4]; e[4] = tmp;
    tmp = e[2]; e[2] = e[8]; e[8] = tmp;
    tmp = e[3]; e[3] = e[12]; e[12] = tmp;
    tmp = e[6]; e[6] = e[9]; e[9] = tmp;
    tmp = e[7]; e[7] = e[13]; e[13] = tmp;
    tmp = e[11]; e[11] = e[14]; e[14] = tmp;
    return this;
  }

  invert() {
    const inv = Mat4.invert(this);
    if (!inv) throw new Error('Mat4 is not invertible');
    this.elements.set(inv.elements);
    return this;
  }

  transformPoint(v) {
    const e = this.elements;
    const x = v.x;
    const y = v.y;
    const z = v.z;
    const w = e[3] * x + e[7] * y + e[11] * z + e[15] || 1;
    return new Vec3(
      (e[0] * x + e[4] * y + e[8] * z + e[12]) / w,
      (e[1] * x + e[5] * y + e[9] * z + e[13]) / w,
      (e[2] * x + e[6] * y + e[10] * z + e[14]) / w
    );
  }

  transformDirection(v) {
    const e = this.elements;
    return new Vec3(
      e[0] * v.x + e[4] * v.y + e[8] * v.z,
      e[1] * v.x + e[5] * v.y + e[9] * v.z,
      e[2] * v.x + e[6] * v.y + e[10] * v.z
    );
  }

  getPosition() {
    const e = this.elements;
    return new Vec3(e[12], e[13], e[14]);
  }

  /** Determinant of the upper-left 3x3. */
  determinant3() {
    const e = this.elements;
    return (
      e[0] * (e[5] * e[10] - e[6] * e[9]) -
      e[4] * (e[1] * e[10] - e[2] * e[9]) +
      e[8] * (e[1] * e[6] - e[2] * e[5])
    );
  }

  /**
   * Normal matrix: transpose(inverse(upper-left 3x3)), column-major, 9 floats.
   */
  toNormalMatrix(out = new Float32Array(9)) {
    const e = this.elements;
    const a00 = e[0], a01 = e[1], a02 = e[2];
    const a10 = e[4], a11 = e[5], a12 = e[6];
    const a20 = e[8], a21 = e[9], a22 = e[10];
    const b01 = a22 * a11 - a12 * a21;
    const b11 = -a22 * a10 + a12 * a20;
    const b21 = a21 * a10 - a11 * a20;
    let det = a00 * b01 + a01 * b11 + a02 * b21;
    if (Math.abs(det) < 1e-12) {
      out.set([1, 0, 0, 0, 1, 0, 0, 0, 1]);
      return out;
    }
    det = 1 / det;
    const i0 = b01 * det;
    const i1 = (-a22 * a01 + a02 * a21) * det;
    const i2 = (a12 * a01 - a02 * a11) * det;
    const i3 = b11 * det;
    const i4 = (a22 * a00 - a02 * a20) * det;
    const i5 = (-a12 * a00 + a02 * a10) * det;
    const i6 = b21 * det;
    const i7 = (-a21 * a00 + a01 * a20) * det;
    const i8 = (a11 * a00 - a01 * a10) * det;
    // transpose of the inverse, written column-major
    out[0] = i0; out[1] = i3; out[2] = i6;
    out[3] = i1; out[4] = i4; out[5] = i7;
    out[6] = i2; out[7] = i5; out[8] = i8;
    return out;
  }

  static identity() {
    return new Mat4();
  }

  static fromTranslation(v) {
    const m = new Mat4();
    m.elements[12] = v.x;
    m.elements[13] = v.y;
    m.elements[14] = v.z;
    return m;
  }

  static fromScale(v) {
    const m = new Mat4();
    m.elements[0] = v.x;
    m.elements[5] = v.y;
    m.elements[10] = v.z;
    return m;
  }

  static fromQuat(q) {
    const m = new Mat4();
    const x = q.x, y = q.y, z = q.z, w = q.w;
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    const e = m.elements;
    e[0] = 1 - (yy + zz);
    e[1] = xy + wz;
    e[2] = xz - wy;
    e[4] = xy - wz;
    e[5] = 1 - (xx + zz);
    e[6] = yz + wx;
    e[8] = xz + wy;
    e[9] = yz - wx;
    e[10] = 1 - (xx + yy);
    return m;
  }

  static compose(position, quaternion, scale = new Vec3(1, 1, 1)) {
    const m = Mat4.fromQuat(quaternion);
    const e = m.elements;
    e[0] *= scale.x;
    e[1] *= scale.x;
    e[2] *= scale.x;
    e[4] *= scale.y;
    e[5] *= scale.y;
    e[6] *= scale.y;
    e[8] *= scale.z;
    e[9] *= scale.z;
    e[10] *= scale.z;
    e[12] = position.x;
    e[13] = position.y;
    e[14] = position.z;
    return m;
  }

  static multiplyMatrices(a, b) {
    const ae = a.elements;
    const be = b.elements;
    const te = new Float32Array(16);
    const a00 = ae[0], a01 = ae[1], a02 = ae[2], a03 = ae[3];
    const a10 = ae[4], a11 = ae[5], a12 = ae[6], a13 = ae[7];
    const a20 = ae[8], a21 = ae[9], a22 = ae[10], a23 = ae[11];
    const a30 = ae[12], a31 = ae[13], a32 = ae[14], a33 = ae[15];

    let b0 = be[0], b1 = be[1], b2 = be[2], b3 = be[3];
    te[0] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
    te[1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
    te[2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
    te[3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;

    b0 = be[4]; b1 = be[5]; b2 = be[6]; b3 = be[7];
    te[4] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
    te[5] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
    te[6] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
    te[7] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;

    b0 = be[8]; b1 = be[9]; b2 = be[10]; b3 = be[11];
    te[8] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
    te[9] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
    te[10] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
    te[11] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;

    b0 = be[12]; b1 = be[13]; b2 = be[14]; b3 = be[15];
    te[12] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
    te[13] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
    te[14] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
    te[15] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;

    const out = new Mat4();
    out.elements = te;
    return out;
  }

  static perspective(fovYRadians, aspect, near, far) {
    const m = new Mat4();
    const f = 1 / Math.tan(fovYRadians / 2);
    const nf = 1 / (near - far);
    const e = m.elements;
    e[0] = f / aspect;
    e[5] = f;
    e[10] = (far + near) * nf;
    e[11] = -1;
    e[14] = 2 * far * near * nf;
    e[15] = 0;
    return m;
  }

  static ortho(left, right, bottom, top, near, far) {
    const m = new Mat4();
    const e = m.elements;
    const lr = 1 / (left - right);
    const bt = 1 / (bottom - top);
    const nf = 1 / (near - far);
    e[0] = -2 * lr;
    e[5] = -2 * bt;
    e[10] = 2 * nf;
    e[12] = (left + right) * lr;
    e[13] = (top + bottom) * bt;
    e[14] = (far + near) * nf;
    return m;
  }

  /** Right-handed look-at view matrix. */
  static lookAt(eye, target, up) {
    const z = eye.sub(target).normalize(); // camera looks down -Z
    let x = up.cross(z);
    if (x.lengthSq() < 1e-10) {
      x = new Vec3(0, 0, 1).cross(z);
    }
    x = x.normalize();
    const y = z.cross(x);
    const m = new Mat4();
    const e = m.elements;
    e[0] = x.x; e[4] = x.y; e[8] = x.z;
    e[1] = y.x; e[5] = y.y; e[9] = y.z;
    e[2] = z.x; e[6] = z.y; e[10] = z.z;
    e[12] = -x.dot(eye);
    e[13] = -y.dot(eye);
    e[14] = -z.dot(eye);
    return m;
  }

  static invert(m) {
    const a = m.elements;
    const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
    const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
    const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
    const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];

    const b00 = a00 * a11 - a01 * a10;
    const b01 = a00 * a12 - a02 * a10;
    const b02 = a00 * a13 - a03 * a10;
    const b03 = a01 * a12 - a02 * a11;
    const b04 = a01 * a13 - a03 * a11;
    const b05 = a02 * a13 - a03 * a12;
    const b06 = a20 * a31 - a21 * a30;
    const b07 = a20 * a32 - a22 * a30;
    const b08 = a20 * a33 - a23 * a30;
    const b09 = a21 * a32 - a22 * a31;
    const b10 = a21 * a33 - a23 * a31;
    const b11 = a22 * a33 - a23 * a32;

    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (Math.abs(det) < 1e-12) return null;
    det = 1 / det;

    const out = new Mat4();
    const e = out.elements;
    e[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
    e[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
    e[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
    e[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
    e[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
    e[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
    e[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
    e[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
    e[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
    e[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
    e[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
    e[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
    e[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
    e[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
    e[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
    e[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
    return out;
  }
}

/** Six normalized frustum planes packed into a Float32Array(24). */
export class Frustum {
  constructor() {
    this.planes = new Float32Array(24);
  }

  setFromMatrix(matrix) {
    const m = matrix.elements;
    const p = this.planes;
    // Each plane is (a, b, c, d), pointing inward.
    const rows = [
      [m[3] + m[0], m[7] + m[4], m[11] + m[8], m[15] + m[12]], // left
      [m[3] - m[0], m[7] - m[4], m[11] - m[8], m[15] - m[12]], // right
      [m[3] + m[1], m[7] + m[5], m[11] + m[9], m[15] + m[13]], // bottom
      [m[3] - m[1], m[7] - m[5], m[11] - m[9], m[15] - m[13]], // top
      [m[3] + m[2], m[7] + m[6], m[11] + m[10], m[15] + m[14]], // near
      [m[3] - m[2], m[7] - m[6], m[11] - m[10], m[15] - m[14]], // far
    ];
    for (let i = 0; i < 6; i++) {
      const plane = rows[i];
      const len = Math.hypot(plane[0], plane[1], plane[2]) || 1;
      p[i * 4] = plane[0] / len;
      p[i * 4 + 1] = plane[1] / len;
      p[i * 4 + 2] = plane[2] / len;
      p[i * 4 + 3] = plane[3] / len;
    }
    return this;
  }

  intersectsSphere(center, radius) {
    const p = this.planes;
    for (let i = 0; i < 6; i++) {
      const d =
        p[i * 4] * center.x +
        p[i * 4 + 1] * center.y +
        p[i * 4 + 2] * center.z +
        p[i * 4 + 3];
      if (d < -radius) return false;
    }
    return true;
  }
}

/** Axis-aligned bounding box helper (used for scene shadow fitting). */
export class Box3 {
  constructor() {
    this.min = new Vec3(Infinity, Infinity, Infinity);
    this.max = new Vec3(-Infinity, -Infinity, -Infinity);
  }

  makeEmpty() {
    this.min.set(Infinity, Infinity, Infinity);
    this.max.set(-Infinity, -Infinity, -Infinity);
    return this;
  }

  isEmpty() {
    return this.max.x < this.min.x;
  }

  expandByPoint(p) {
    this.min = Vec3.min(this.min, p);
    this.max = Vec3.max(this.max, p);
    return this;
  }

  expandBySphere(center, radius) {
    this.expandByPoint(new Vec3(center.x - radius, center.y - radius, center.z - radius));
    this.expandByPoint(new Vec3(center.x + radius, center.y + radius, center.z + radius));
    return this;
  }

  getCenter() {
    return this.min.add(this.max).scale(0.5);
  }

  getBoundingSphere() {
    if (this.isEmpty()) return { center: new Vec3(), radius: 0 };
    const center = this.getCenter();
    return { center, radius: center.distanceTo(this.max) };
  }
}

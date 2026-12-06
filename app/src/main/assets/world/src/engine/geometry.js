import { Box3 } from '../core/math.js';

/**
 * CPU-side indexed triangle geometry. The renderer creates and caches the GPU
 * buffers lazily, so a geometry can be shared by any number of meshes.
 */
export class BufferGeometry {
  constructor({ position, normal, uv, indices = null, name = 'geometry' } = {}) {
    if (!position || position.length === 0 || position.length % 3 !== 0) {
      throw new Error(`${name}: position must be a non-empty multiple of 3`);
    }
    const vertexCount = position.length / 3;
    if (!normal || normal.length !== position.length) {
      throw new Error(`${name}: normal length must match position`);
    }
    if (!uv || uv.length !== vertexCount * 2) {
      throw new Error(`${name}: uv length must be vertexCount * 2`);
    }
    this.name = name;
    this.position = position;
    this.normal = normal;
    this.uv = uv;
    this.indices = indices;
    this.vertexCount = vertexCount;
    this.triangleCount = indices ? indices.length / 3 : vertexCount / 3;
    this.boundingSphere = this.computeBoundingSphere();
  }

  computeBoundingSphere() {
    const pos = this.position;
    const box = new Box3();
    for (let i = 0; i < pos.length; i += 3) {
      box.expandByPoint({ x: pos[i], y: pos[i + 1], z: pos[i + 2] });
    }
    return box.getBoundingSphere();
  }
}

/**
 * Flip triangles whose winding disagrees with their vertex normals. Handy for
 * procedural primitives where getting every face's index order right is easy
 * to get wrong.
 */
export function ensureWinding(position, normal, indices) {
  const a = [0, 0, 0];
  const b = [0, 0, 0];
  const c = [0, 0, 0];
  const n = [0, 0, 0];
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i];
    const ib = indices[i + 1];
    const ic = indices[i + 2];
    for (let k = 0; k < 3; k++) {
      a[k] = position[ia * 3 + k];
      b[k] = position[ib * 3 + k];
      c[k] = position[ic * 3 + k];
      n[k] = normal[ia * 3 + k] + normal[ib * 3 + k] + normal[ic * 3 + k];
    }
    const abx = b[0] - a[0];
    const aby = b[1] - a[1];
    const abz = b[2] - a[2];
    const acx = c[0] - a[0];
    const acy = c[1] - a[1];
    const acz = c[2] - a[2];
    const fx = aby * acz - abz * acy;
    const fy = abz * acx - abx * acz;
    const fz = abx * acy - aby * acx;
    if (fx * n[0] + fy * n[1] + fz * n[2] < 0) {
      indices[i + 1] = ic;
      indices[i + 2] = ib;
    }
  }
  return indices;
}

import { BufferGeometry, ensureWinding } from './geometry.js';
import { Vec3 } from '../core/math.js';

function makeIndexed(position, normal, uv, indices, name) {
  ensureWinding(position, normal, indices);
  return new BufferGeometry({
    position: new Float32Array(position),
    normal: new Float32Array(normal),
    uv: new Float32Array(uv),
    indices: indices.every((i) => i < 65535)
      ? new Uint16Array(indices)
      : new Uint32Array(indices),
    name,
  });
}

function quad(position, normal, uv, indices, p, u, v, n) {
  const base = position.length / 3;
  const corners = [
    [p.x, p.y, p.z],
    [p.x + u.x, p.y + u.y, p.z + u.z],
    [p.x + u.x + v.x, p.y + u.y + v.y, p.z + u.z + v.z],
    [p.x + v.x, p.y + v.y, p.z + v.z],
  ];
  const uvs = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ];
  for (let i = 0; i < 4; i++) {
    position.push(...corners[i]);
    normal.push(n.x, n.y, n.z);
    uv.push(...uvs[i]);
  }
  indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

export function box(width = 1, height = 1, depth = 1) {
  const hx = width / 2;
  const hy = height / 2;
  const hz = depth / 2;
  const position = [];
  const normal = [];
  const uv = [];
  const indices = [];
  const V = (x, y, z) => new Vec3(x, y, z);
  const faces = [
    // p, u, v, outward normal
    [V(hx, -hy, hz), V(0, 0, -depth), V(0, height, 0), V(1, 0, 0)],
    [V(-hx, -hy, -hz), V(0, 0, depth), V(0, height, 0), V(-1, 0, 0)],
    [V(-hx, hy, hz), V(width, 0, 0), V(0, 0, -depth), V(0, 1, 0)],
    [V(-hx, -hy, -hz), V(width, 0, 0), V(0, 0, depth), V(0, -1, 0)],
    [V(-hx, -hy, hz), V(width, 0, 0), V(0, height, 0), V(0, 0, 1)],
    [V(hx, -hy, -hz), V(-width, 0, 0), V(0, height, 0), V(0, 0, -1)],
  ];
  for (const [p, u, v, n] of faces) quad(position, normal, uv, indices, p, u, v, n);
  return makeIndexed(position, normal, uv, indices, 'box');
}

export function plane(width = 1, depth = 1, widthSegments = 1, depthSegments = 1) {
  const sx = Math.max(1, Math.floor(widthSegments));
  const sz = Math.max(1, Math.floor(depthSegments));
  const position = [];
  const normal = [];
  const uv = [];
  const indices = [];
  for (let iz = 0; iz <= sz; iz++) {
    for (let ix = 0; ix <= sx; ix++) {
      const x = -width / 2 + (width * ix) / sx;
      const z = -depth / 2 + (depth * iz) / sz;
      position.push(x, 0, z);
      normal.push(0, 1, 0);
      uv.push(ix / sx, iz / sz);
    }
  }
  for (let iz = 0; iz < sz; iz++) {
    for (let ix = 0; ix < sx; ix++) {
      const a = iz * (sx + 1) + ix;
      const b = a + 1;
      const c = a + sx + 1;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  return makeIndexed(position, normal, uv, indices, 'plane');
}

export function sphere(radius = 1, widthSegments = 32, heightSegments = 16) {
  const sx = Math.max(3, Math.floor(widthSegments));
  const sy = Math.max(2, Math.floor(heightSegments));
  const position = [];
  const normal = [];
  const uv = [];
  const indices = [];
  for (let iy = 0; iy <= sy; iy++) {
    const v = iy / sy;
    const phi = v * Math.PI;
    const y = Math.cos(phi);
    const r = Math.sin(phi);
    for (let ix = 0; ix <= sx; ix++) {
      const u = ix / sx;
      const theta = u * Math.PI * 2;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      position.push(x * radius, y * radius, z * radius);
      normal.push(x, y, z);
      uv.push(u, 1 - v);
    }
  }
  for (let iy = 0; iy < sy; iy++) {
    for (let ix = 0; ix < sx; ix++) {
      const a = iy * (sx + 1) + ix;
      const b = a + sx + 1;
      const c = a + 1;
      const d = b + 1;
      indices.push(a, b, c, c, b, d);
    }
  }
  return makeIndexed(position, normal, uv, indices, 'sphere');
}

export function cylinder(
  radiusTop = 1,
  radiusBottom = 1,
  height = 1,
  radialSegments = 32,
  heightSegments = 1
) {
  const seg = Math.max(3, Math.floor(radialSegments));
  const hSeg = Math.max(1, Math.floor(heightSegments));
  const position = [];
  const normal = [];
  const uv = [];
  const indices = [];
  const slope = (radiusBottom - radiusTop) / height;

  // Side wall, top to bottom.
  for (let iy = 0; iy <= hSeg; iy++) {
    const v = iy / hSeg;
    const y = height / 2 - height * v;
    const radius = radiusTop + (radiusBottom - radiusTop) * v;
    for (let ix = 0; ix <= seg; ix++) {
      const u = ix / seg;
      const theta = u * Math.PI * 2;
      const c = Math.cos(theta);
      const s = Math.sin(theta);
      position.push(c * radius, y, s * radius);
      normal.push(...new Vec3(c, slope, s).normalize().toArray());
      uv.push(u, 1 - v);
    }
  }
  for (let iy = 0; iy < hSeg; iy++) {
    for (let ix = 0; ix < seg; ix++) {
      const a = iy * (seg + 1) + ix;
      const b = a + seg + 1;
      const c = a + 1;
      const d = b + 1;
      indices.push(a, b, c, c, b, d);
    }
  }

  const addCap = (y, radius, dir) => {
    if (radius <= 0) return;
    const center = position.length / 3;
    position.push(0, y, 0);
    normal.push(0, dir, 0);
    uv.push(0.5, 0.5);
    const ringStart = position.length / 3;
    for (let i = 0; i <= seg; i++) {
      const theta = (i / seg) * Math.PI * 2;
      const c = Math.cos(theta);
      const s = Math.sin(theta);
      position.push(c * radius, y, s * radius);
      normal.push(0, dir, 0);
      uv.push(c * 0.5 + 0.5, s * 0.5 + 0.5);
    }
    for (let i = 0; i < seg; i++) {
      indices.push(center, ringStart + i, ringStart + i + 1);
    }
  };

  addCap(height / 2, radiusTop, 1);
  addCap(-height / 2, radiusBottom, -1);

  return makeIndexed(position, normal, uv, indices, 'cylinder');
}

export function torus(
  radius = 1,
  tube = 0.3,
  radialSegments = 24,
  tubularSegments = 64
) {
  const rad = Math.max(3, Math.floor(radialSegments));
  const tub = Math.max(3, Math.floor(tubularSegments));
  const position = [];
  const normal = [];
  const uv = [];
  const indices = [];

  for (let j = 0; j <= rad; j++) {
    const v = (j / rad) * Math.PI * 2;
    const cv = Math.cos(v);
    const sv = Math.sin(v);
    for (let i = 0; i <= tub; i++) {
      const u = (i / tub) * Math.PI * 2;
      const cu = Math.cos(u);
      const su = Math.sin(u);
      const ring = radius + tube * cv;
      position.push(ring * cu, tube * sv, ring * su);
      normal.push(cv * cu, sv, cv * su);
      uv.push(i / tub, j / rad);
    }
  }
  for (let j = 0; j < rad; j++) {
    for (let i = 0; i < tub; i++) {
      const a = j * (tub + 1) + i;
      const b = a + tub + 1;
      const c = a + 1;
      const d = b + 1;
      indices.push(a, b, c, c, b, d);
    }
  }
  return makeIndexed(position, normal, uv, indices, 'torus');
}

/**
 * Flat-shaded icosahedron. Subdivision produces more facets while preserving
 * the faceted, gem-like look.
 */
export function icosahedron(radius = 1, detail = 0) {
  const t = (1 + Math.sqrt(5)) / 2;
  const base = [
    new Vec3(-1, t, 0), new Vec3(1, t, 0), new Vec3(-1, -t, 0), new Vec3(1, -t, 0),
    new Vec3(0, -1, t), new Vec3(0, 1, t), new Vec3(0, -1, -t), new Vec3(0, 1, -t),
    new Vec3(t, 0, -1), new Vec3(t, 0, 1), new Vec3(-t, 0, -1), new Vec3(-t, 0, 1),
  ].map((v) => v.normalize());
  let faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  const vertices = base.map((v) => v.scale(radius));
  const levels = Math.max(0, Math.min(4, Math.floor(detail)));
  for (let level = 0; level < levels; level++) {
    const cache = new Map();
    const midpoint = (i, j) => {
      const key = i < j ? `${i}_${j}` : `${j}_${i}`;
      if (cache.has(key)) return cache.get(key);
      const m = vertices[i].add(vertices[j]).normalize().scale(radius);
      vertices.push(m);
      const index = vertices.length - 1;
      cache.set(key, index);
      return index;
    };
    const next = [];
    for (const [a, b, c] of faces) {
      const ab = midpoint(a, b);
      const bc = midpoint(b, c);
      const ca = midpoint(c, a);
      next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    faces = next;
  }

  const position = [];
  const normal = [];
  const uv = [];
  for (const [a, b, c] of faces) {
    let va = vertices[a].clone();
    let vb = vertices[b].clone();
    let vc = vertices[c].clone();
    let n = vb.sub(va).cross(vc.sub(va));
    // Ensure the face points away from the center.
    const centroid = va.add(vb).add(vc).scale(1 / 3);
    if (n.dot(centroid) < 0) {
      [vb, vc] = [vc, vb];
      n = vb.sub(va).cross(vc.sub(va));
    }
    n = n.normalize();
    for (const v of [va, vb, vc]) {
      position.push(v.x, v.y, v.z);
      normal.push(n.x, n.y, n.z);
      uv.push(
        Math.atan2(v.z, v.x) / (Math.PI * 2) + 0.5,
        0.5 - Math.asin(Math.max(-1, Math.min(1, v.y / radius))) / Math.PI
      );
    }
  }
  return new BufferGeometry({
    position: new Float32Array(position),
    normal: new Float32Array(normal),
    uv: new Float32Array(uv),
    indices: null,
    name: 'icosahedron',
  });
}

/**
 * Tube swept along a (2,3) torus knot using parallel-transport frames.
 */
export function torusKnot(
  radius = 1,
  tube = 0.25,
  tubularSegments = 220,
  radialSegments = 18
) {
  const tub = Math.max(8, Math.floor(tubularSegments));
  const rad = Math.max(3, Math.floor(radialSegments));
  const p = 2;
  const q = 3;
  const scale = radius / 3;

  const curve = (t) =>
    new Vec3(
      (2 + Math.cos(q * t)) * Math.cos(p * t),
      -Math.sin(q * t),
      (2 + Math.cos(q * t)) * Math.sin(p * t)
    ).scale(scale);

  const tangent = (t) =>
    new Vec3(
      -q * Math.sin(q * t) * Math.cos(p * t) -
        p * (2 + Math.cos(q * t)) * Math.sin(p * t),
      -q * Math.cos(q * t),
      -q * Math.sin(q * t) * Math.sin(p * t) +
        p * (2 + Math.cos(q * t)) * Math.cos(p * t)
    ).normalize();

  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const twoPi = Math.PI * 2;

  let normal = null;
  for (let i = 0; i <= tub; i++) {
    const t = (i / tub) * twoPi;
    const center = curve(t);
    const tan = tangent(t);
    if (!normal) {
      const helper = Math.abs(tan.y) < 0.9 ? new Vec3(0, 1, 0) : new Vec3(1, 0, 0);
      normal = tan.cross(helper).normalize();
    } else {
      normal = normal.sub(tan.scale(normal.dot(tan))).normalize();
    }
    const binormal = tan.cross(normal).normalize();
    for (let j = 0; j <= rad; j++) {
      const v = (j / rad) * twoPi;
      const cv = Math.cos(v);
      const sv = Math.sin(v);
      const offset = normal.scale(cv * tube).add(binormal.scale(sv * tube));
      positions.push(center.x + offset.x, center.y + offset.y, center.z + offset.z);
      const n = normal.scale(cv).add(binormal.scale(sv)).normalize();
      normals.push(n.x, n.y, n.z);
      uvs.push(i / tub, j / rad);
    }
  }
  for (let i = 0; i < tub; i++) {
    for (let j = 0; j < rad; j++) {
      const a = i * (rad + 1) + j;
      const b = a + rad + 1;
      const c = a + 1;
      const d = b + 1;
      indices.push(a, b, c, c, b, d);
    }
  }
  return makeIndexed(positions, normals, uvs, indices, 'torus-knot');
}

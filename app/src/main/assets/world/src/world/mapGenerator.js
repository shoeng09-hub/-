/**
 * mapGenerator.js — Aurora3D 世界地图地形生成器
 *
 * 零依赖，原生 ES Module，可直接在浏览器 / Node 中使用。
 *
 * 输入示例：
 *   generateTerrain({ terrainType: 'mountains', seed: 12345 })
 *   generateTerrain({ terrainType: 'plains', seed: 67890, width: 100, depth: 100 })
 *   generateTerrain({ terrainType: 'ocean', seed: 2026, segments: 96 })
 *
 * 输出：
 *   {
 *     vertices: Float32Array,   // position, 每 3 个数一个 xyz
 *     normals:  Float32Array,
 *     uvs:      Float32Array,
 *     indices:  Uint16Array | Uint32Array,
 *     heights:  Float32Array,   // 每个格点的高度
 *     width, depth, segments, waterLevel, ...
 *   }
 *
 * 坐标约定与 Aurora3D 保持一致：X 向右、Y 向上、Z 向前。
 * 地形铺在 XZ 平面，Y 为高度。
 */

const TAU = Math.PI * 2;

/* ------------------------------------------------------------------ */
/* 可复现随机数                                                       */
/* ------------------------------------------------------------------ */

/** mulberry32：32 位快速可复现 PRNG。 */
export function mulberry32(seed = 1) {
  let state = seed >>> 0;
  return function random() {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------ */
/* 2D Perlin Noise                                                    */
/* ------------------------------------------------------------------ */

const FADE = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const LERP = (a, b, t) => a + (b - a) * t;

const GRAD2 = [
  [1, 1], [-1, 1], [1, -1], [-1, -1],
  [1, 0], [-1, 0], [0, 1], [0, -1],
];

/**
 * 创建一个带种子的 2D Perlin 噪声函数。
 * 返回函数返回约 [-1, 1] 的连续噪声值。
 */
export function createPerlin2D(seed = 1) {
  const rng = mulberry32(seed);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  // Fisher-Yates 洗牌
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = p[i];
    p[i] = p[j];
    p[j] = tmp;
  }
  const perm = new Uint8Array(512);
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];

  const grad = (hash, x, y) => {
    const g = GRAD2[hash & 7];
    return g[0] * x + g[1] * y;
  };

  return function perlin2(x, y) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const X = xi & 255;
    const Y = yi & 255;
    const u = FADE(xf);
    const v = FADE(yf);

    const aa = perm[X + perm[Y]];
    const ab = perm[X + perm[Y + 1]];
    const ba = perm[X + 1 + perm[Y]];
    const bb = perm[X + 1 + perm[Y + 1]];

    const x1 = LERP(grad(aa, xf, yf), grad(ba, xf - 1, yf), u);
    const x2 = LERP(grad(ab, xf, yf - 1), grad(bb, xf - 1, yf - 1), u);
    return LERP(x1, x2, v);
  };
}

/**
 * 分形布朗运动（fBm）。
 * 返回值约 [-1, 1]；ridged=true 时返回 0..1 的山脊状噪声。
 */
export function fbm2(perlin, x, y, {
  octaves = 5,
  frequency = 1,
  persistence = 0.5,
  lacunarity = 2,
  ridged = false,
} = {}) {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let f = frequency;

  for (let i = 0; i < octaves; i++) {
    let n = perlin(x * f, y * f);
    if (ridged) {
      n = 1 - Math.abs(n);
      n *= n;
    } else {
      n = (n + 1) * 0.5; // [-1,1] -> [0,1]
    }
    sum += n * amp;
    norm += amp;
    amp *= persistence;
    f *= lacunarity;
  }

  return sum / Math.max(norm, 1e-8);
}

/* ------------------------------------------------------------------ */
/* 地形参数                                                           */
/* ------------------------------------------------------------------ */

const PROFILES = {
  mountains: {
    baseHeight: -2.0,
    amplitude: 18.0,
    noiseScale: 2.2,
    octaves: 6,
    persistence: 0.52,
    lacunarity: 2.1,
    ridged: true,
    waterLevel: -1.0,
  },
  plains: {
    baseHeight: -0.6,
    amplitude: 2.6,
    noiseScale: 1.5,
    octaves: 4,
    persistence: 0.45,
    lacunarity: 2.0,
    ridged: false,
    waterLevel: -0.9,
  },
  ocean: {
    baseHeight: -3.2,
    amplitude: 1.8,
    noiseScale: 1.9,
    octaves: 4,
    persistence: 0.5,
    lacunarity: 2.0,
    ridged: false,
    waterLevel: 0,
  },
};

const TYPE_ALIASES = {
  mountain: 'mountains',
  mountains: 'mountains',
  山脉: 'mountains',
  plain: 'plains',
  plains: 'plains',
  平原: 'plains',
  ocean: 'ocean',
  sea: 'ocean',
  海洋: 'ocean',
};

function finiteOr(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function normalizeParams(params = {}) {
  if (typeof params === 'string') params = JSON.parse(params);
  const rawType = String(params.terrainType ?? params.type ?? 'plains').toLowerCase();
  const terrainType = TYPE_ALIASES[rawType] || TYPE_ALIASES[rawType.trim()] || 'plains';
  const profile = PROFILES[terrainType];

  // AI 偶尔会返回 0、字符串、NaN 或过大的地形参数；统一兜底并限幅，
  // 避免生成 NaN 高度或超大网格导致 WebGL 场景“爆炸”。
  const width = clamp(finiteOr(params.width, 80), 8, 240);
  const depth = clamp(finiteOr(params.depth, 80), 8, 240);
  const segments = clamp(
    Math.floor(finiteOr(params.segments ?? params.resolution, 128)),
    8,
    256
  );
  const seed = (() => {
    const n = Number(params.seed ?? 12345);
    return Number.isFinite(n) ? n >>> 0 : 12345;
  })();

  return {
    terrainType,
    seed,
    width,
    depth,
    segments,
    heightScale: clamp(finiteOr(params.heightScale, profile.amplitude), 1, 40),
    baseHeight: clamp(finiteOr(params.baseHeight, profile.baseHeight), -10, 10),
    noiseScale: clamp(finiteOr(params.noiseScale, profile.noiseScale), 0.5, 6),
    octaves: clamp(Math.floor(finiteOr(params.octaves, profile.octaves)), 1, 8),
    persistence: clamp(finiteOr(params.persistence, profile.persistence), 0.1, 0.9),
    lacunarity: clamp(finiteOr(params.lacunarity, profile.lacunarity), 1.2, 3),
    ridged: params.ridged != null ? Boolean(params.ridged) : profile.ridged,
    waterLevel: clamp(finiteOr(params.waterLevel, profile.waterLevel), -5, 5),
  };
}

/* ------------------------------------------------------------------ */
/* 地形生成                                                           */
/* ------------------------------------------------------------------ */

/**
 * 根据 JSON 参数生成地形网格数据。
 * @param {object|string} input { terrainType, seed, width?, depth?, segments?, heightScale?, ... }
 * @returns {object} 可供 BufferGeometry 使用的顶点/法线/UV/索引数据
 */
export function generateTerrain(input = {}) {
  const p = normalizeParams(input);
  const perlin = createPerlin2D(p.seed);

  // 给噪声坐标加一个种子偏移，避免不同种子生成的图案中心完全对称。
  const rng = mulberry32(p.seed ^ 0x9e3779b9);
  const offsetX = rng() * 2000 - 1000;
  const offsetZ = rng() * 2000 - 1000;

  const halfW = p.width * 0.5;
  const halfD = p.depth * 0.5;

  // 统一用 0..1 的高度系数，再映射到 baseHeight + amplitude。
  const sampleNoise = (x, z) => {
    const nx = ((x + halfW) / p.width) * p.noiseScale + offsetX;
    const nz = ((z + halfD) / p.depth) * p.noiseScale + offsetZ;
    return fbm2(perlin, nx, nz, {
      octaves: p.octaves,
      frequency: 1,
      persistence: p.persistence,
      lacunarity: p.lacunarity,
      ridged: p.ridged,
    });
  };

  const heightAt = (x, z) => p.baseHeight + sampleNoise(x, z) * p.heightScale;

  const cols = p.segments + 1;
  const vertexCount = cols * cols;
  const stepX = p.width / p.segments;
  const stepZ = p.depth / p.segments;

  const vertices = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const heights = new Float32Array(vertexCount);

  let minHeight = Infinity;
  let maxHeight = -Infinity;

  for (let iz = 0; iz < cols; iz++) {
    const z = -halfD + iz * stepZ;
    for (let ix = 0; ix < cols; ix++) {
      const x = -halfW + ix * stepX;
      const y = heightAt(x, z);
      const vi = iz * cols + ix;
      const o = vi * 3;

      vertices[o] = x;
      vertices[o + 1] = y;
      vertices[o + 2] = z;
      uvs[vi * 2] = ix / p.segments;
      uvs[vi * 2 + 1] = iz / p.segments;
      heights[vi] = y;
      if (y < minHeight) minHeight = y;
      if (y > maxHeight) maxHeight = y;
    }
  }

  // 用高度场中心差分计算平滑法线。
  for (let iz = 0; iz < cols; iz++) {
    for (let ix = 0; ix < cols; ix++) {
      const vi = iz * cols + ix;
      const left = heights[iz * cols + (ix > 0 ? ix - 1 : ix)];
      const right = heights[iz * cols + (ix < p.segments ? ix + 1 : ix)];
      const up = heights[(iz > 0 ? iz - 1 : iz) * cols + ix];
      const down = heights[(iz < p.segments ? iz + 1 : iz) * cols + ix];

      const dx = (ix > 0 && ix < p.segments) ? stepX * 2 : stepX;
      const dz = (iz > 0 && iz < p.segments) ? stepZ * 2 : stepZ;
      const nx = (left - right) / Math.max(dx, 1e-6);
      const nz = (up - down) / Math.max(dz, 1e-6);
      const inv = 1 / Math.hypot(nx, 1, nz);
      const o = vi * 3;
      normals[o] = nx * inv;
      normals[o + 1] = inv;
      normals[o + 2] = nz * inv;
    }
  }

  const indices = [];
  for (let iz = 0; iz < p.segments; iz++) {
    for (let ix = 0; ix < p.segments; ix++) {
      const a = iz * cols + ix;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      // 与 Aurora3D plane() 的绕序一致。
      indices.push(a, c, b, b, c, d);
    }
  }

  const indexArray = vertexCount > 65535
    ? new Uint32Array(indices)
    : new Uint16Array(indices);

  return {
    terrainType: p.terrainType,
    seed: p.seed,
    width: p.width,
    depth: p.depth,
    segments: p.segments,
    baseHeight: p.baseHeight,
    heightScale: p.heightScale,
    waterLevel: p.waterLevel,
    minHeight,
    maxHeight,
    vertices,
    normals,
    uvs,
    indices: indexArray,
    heights,
    grid: {
      cols,
      rows: cols,
      stepX,
      stepZ,
      halfWidth: halfW,
      halfDepth: halfD,
    },
    /** 查询任意世界 XZ 坐标处的连续地形高度，供事件点 / 相机落点使用。 */
    sampleHeight: heightAt,
    /** 将网格数据转换为 Aurora3D BufferGeometry 的构造参数。 */
    toBufferGeometryData() {
      return {
        position: vertices,
        normal: normals,
        uv: uvs,
        indices: indexArray,
        name: `terrain-${p.terrainType}-${p.seed}`,
      };
    },
  };
}

/**
 * 地形材质建议。Aurora3D 的 Material 可以直接使用这些颜色。
 */
export function terrainMaterialPreset(terrainType = 'plains') {
  const type = TYPE_ALIASES[String(terrainType).toLowerCase()] || 'plains';
  switch (type) {
    case 'mountains':
      return { color: '#5f7354', roughness: 0.94, metalness: 0.03 };
    case 'ocean':
      return { color: '#28485f', roughness: 0.82, metalness: 0.08 };
    default:
      return { color: '#6f8a57', roughness: 0.92, metalness: 0.03 };
  }
}

export { TAU };
export default generateTerrain;

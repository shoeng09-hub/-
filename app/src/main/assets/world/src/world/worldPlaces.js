import { BufferGeometry, ensureWinding } from '../engine/geometry.js';
import { Mesh, Node } from '../engine/node.js';
import { Material } from '../engine/material.js';
import { box, cylinder, icosahedron } from '../engine/primitives.js';
import { Vec3 } from '../core/math.js';
import { mulberry32 } from '../core/random.js';

const TAU = Math.PI * 2;
const MAX_HOUSES_PER_PLACE = 3;

/** 地点归一化：同一地点的不同写法（如“青石城”和“青石城·议事台”）合并。 */
function placeKey(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .split(/[·•・.|｜]/)[0]
    .replace(/[\s\-—_（）()【】\[\]，,。.!！?？:：;；'"“”‘’]/g, '');
}

/** 人物归一化：同一个人在不同地点只保留一座房屋。 */
function ownerKey(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[\s·•・.|｜\-—_（）()【】\[\]，,。.!！?？:：;；'"“”‘’]/g, '');
}

/** 单位三棱柱屋顶：底面在 y=0，屋脊在 y=1。 */
function createRoofGeometry() {
  const position = [];
  const normal = [];
  const uv = [];
  const indices = [];

  const tri = (a, b, c, n) => {
    const base = position.length / 3;
    position.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) normal.push(...n);
    uv.push(0, 0, 1, 0, 0.5, 1);
    indices.push(base, base + 1, base + 2);
  };
  const quad = (a, b, c, d, n) => {
    tri(a, b, c, n);
    tri(a, c, d, n);
  };

  const A = [-0.5, 0, -0.5];
  const B = [-0.5, 0, 0.5];
  const C = [-0.5, 1, 0];
  const D = [0.5, 0, -0.5];
  const E = [0.5, 0, 0.5];
  const F = [0.5, 1, 0];

  tri(A, B, C, [-1, 0, 0]);
  tri(D, F, E, [1, 0, 0]);
  quad(A, D, F, C, [0, -0.45, -1]);
  quad(B, C, F, E, [0, -0.45, 1]);
  quad(A, B, E, D, [0, -1, 0]);

  ensureWinding(position, normal, indices);
  return new BufferGeometry({
    position: new Float32Array(position),
    normal: new Float32Array(normal),
    uv: new Float32Array(uv),
    indices: new Uint16Array(indices),
    name: 'house-roof',
  });
}

const ROOF = createRoofGeometry();
const BASE = box(1, 1, 1);

const WALL = new Material({ name: 'house-wall', color: '#8b6a47', roughness: 0.92, metalness: 0.02 });
const ROOF_MAT = new Material({ name: 'house-roof', color: '#5d3b32', roughness: 0.85, metalness: 0.05 });

function createHouse(width, height, depth, roofHeight) {
  const group = new Node('house');

  const base = new Mesh(BASE, WALL, {
    name: 'house-base',
    castShadow: true,
    receiveShadow: true,
  });
  base.scale.set(width, height, depth);
  base.position.y = height / 2;
  group.add(base);

  const roof = new Mesh(ROOF, ROOF_MAT, {
    name: 'house-roof',
    castShadow: false,
    receiveShadow: true,
  });
  roof.scale.set(width * 1.08, roofHeight, depth * 1.08);
  roof.position.y = height;
  group.add(roof);

  return { group, height, roofHeight };
}

function eventPlace(event) {
  return {
    type: event.placeType
      || (event.type === 'city' ? 'village'
        : event.type === 'mountain' ? 'mountain'
          : event.type === 'island' ? 'island'
            : event.type === 'mystery' ? 'ruin'
              : event.type === 'discovery' ? 'tower'
                : 'nature'),
    name: event.placeName || event.title || '无名之地',
    x: Number(event.x ?? event.position?.x ?? event.position?.[0] ?? event.coord?.[0] ?? 0),
    z: Number(event.z ?? event.position?.z ?? event.position?.[2] ?? event.coord?.[2] ?? 0),
  };
}

function addVillage(root, terrain, event, labels, houses, rng) {
  const place = eventPlace(event);
  const surfaceY = Math.max(terrain.sampleHeight(place.x, place.z), terrain.waterLevel + 0.1);
  const owners = Array.isArray(event.houseOwners) && event.houseOwners.length
    ? event.houseOwners
    : ['村民·甲', '村民·乙', '村民·丙', '村民·丁', '村民·戊', '村民·己'];
  const count = Math.min(owners.length, MAX_HOUSES_PER_PLACE);

  const plaza = new Mesh(
    cylinder(1.4, 1.5, 0.35, 18),
    new Material({ name: 'village-plaza', color: '#6e675a', roughness: 0.95 }),
    { name: 'village-plaza', castShadow: false, receiveShadow: true }
  );
  plaza.position.set(place.x, surfaceY + 0.18, place.z);
  root.add(plaza);

  for (let i = 0; i < count; i++) {
    const angle = (i / count) * TAU + rng() * 0.5;
    const radius = 5.2 + rng() * 3.2;
    const x = place.x + Math.cos(angle) * radius;
    const z = place.z + Math.sin(angle) * radius;
    const y = Math.max(terrain.sampleHeight(x, z), terrain.waterLevel + 0.1);
    if (y <= terrain.waterLevel + 0.05) continue;

    const width = 2.2 + rng() * 0.9;
    const depth = 2.0 + rng() * 0.8;
    const height = 1.5 + rng() * 0.6;
    const roofHeight = 1.0 + rng() * 0.45;
    const house = createHouse(width, height, depth, roofHeight);
    house.group.position.set(x, y, z);
    house.group.setRotationEuler(0, -angle + Math.PI / 2, 0);
    root.add(house.group);

    const houseInfo = {
      x,
      z,
      y,
      height,
      roofHeight,
      owner: owners[i],
      placeName: place.name,
      group: house.group,
    };
    houses.push(houseInfo);
    labels.push({
      position: new Vec3(x, y + height + roofHeight + 0.8, z),
      text: `${owners[i]}家`,
      kind: 'house',
      maxDistance: 70,
      house: houseInfo,
    });
  }

  labels.push({
    position: new Vec3(place.x, surfaceY + 4.2, place.z),
    text: place.name,
    kind: 'place',
    maxDistance: 240,
  });
}

function findPeak(terrain, x, z, radius = 16) {
  let best = { x, z, y: terrain.sampleHeight(x, z) };
  for (let dz = -radius; dz <= radius; dz += 2) {
    for (let dx = -radius; dx <= radius; dx += 2) {
      const px = x + dx;
      const pz = z + dz;
      const py = terrain.sampleHeight(px, pz);
      if (py > best.y) best = { x: px, z: pz, y: py };
    }
  }
  return best;
}

function addMountainPlace(root, terrain, event, labels) {
  const place = eventPlace(event);
  const peak = findPeak(terrain, place.x, place.z);
  const cairn = new Node('peak-cairn');
  cairn.position.set(peak.x, peak.y, peak.z);
  const rockMat = new Material({ name: 'cairn-rock', color: '#6d7476', roughness: 0.95 });
  for (let i = 0; i < 3; i++) {
    const rock = new Mesh(icosahedron(0.5 - i * 0.1, 0), rockMat, {
      name: `cairn-${i}`,
      castShadow: false,
      receiveShadow: true,
    });
    rock.position.set((i - 1) * 0.35, 0.25 + i * 0.38, 0);
    rock.scale.set(0.75, 0.55, 0.75);
    cairn.add(rock);
  }
  root.add(cairn);
  labels.push({
    position: new Vec3(peak.x, peak.y + 2.2, peak.z),
    text: place.name,
    kind: 'mountain',
    maxDistance: 260,
  });
}

function addIslandPlace(root, terrain, event, labels, houses, rng) {
  const place = eventPlace(event);
  const y = Math.max(terrain.waterLevel + 1.2, terrain.sampleHeight(place.x, place.z) + 0.2);
  const island = new Mesh(
    icosahedron(1, 1),
    new Material({ name: 'island-sand', color: '#8d7b55', roughness: 0.95 }),
    { name: 'island', castShadow: false, receiveShadow: true }
  );
  island.position.set(place.x, y, place.z);
  island.scale.set(11, 2.2, 8);
  root.add(island);

  const grass = new Mesh(
    icosahedron(1, 1),
    new Material({ name: 'island-grass', color: '#486b4e', roughness: 0.92 }),
    { name: 'island-grass', castShadow: false, receiveShadow: true }
  );
  grass.position.set(place.x, y + 1.1, place.z);
  grass.scale.set(8.6, 1.1, 6.2);
  root.add(grass);

  const house = createHouse(2.4, 1.7, 2.1, 1.1);
  house.group.position.set(place.x + 1.5, y + 2.0, place.z - 0.8);
  house.group.setRotationEuler(0, 0.4, 0);
  root.add(house.group);

  const houseInfo = {
    x: place.x + 1.5,
    z: place.z - 0.8,
    y: y + 2.0,
    height: 1.7,
    roofHeight: 1.1,
    owner: `${place.name}居民`,
    placeName: place.name,
    group: house.group,
  };
  houses.push(houseInfo);

  labels.push({
    position: new Vec3(place.x, y + 4.6, place.z),
    text: place.name,
    kind: 'island',
    maxDistance: 260,
  });
  labels.push({
    position: new Vec3(place.x + 1.5, y + 5.2, place.z - 0.8),
    text: '岛上小屋',
    kind: 'house',
    maxDistance: 80,
    house: houseInfo,
  });
}

function addRuinPlace(root, terrain, event, labels, rng) {
  const place = eventPlace(event);
  const y = Math.max(terrain.sampleHeight(place.x, place.z), terrain.waterLevel + 0.1);
  const stone = new Material({ name: 'ruin-stone', color: '#6e665b', roughness: 0.98 });
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * TAU;
    const height = 1.2 + rng() * 2.8;
    const pillar = new Mesh(box(0.65, 1, 0.65), stone, {
      name: `ruin-pillar-${i}`,
      castShadow: false,
      receiveShadow: true,
    });
    pillar.scale.set(1, height, 1);
    pillar.position.set(
      place.x + Math.cos(angle) * 4.2,
      y + height / 2,
      place.z + Math.sin(angle) * 4.2
    );
    pillar.setRotationEuler((rng() - 0.5) * 0.3, angle, (rng() - 0.5) * 0.3);
    root.add(pillar);
  }
  labels.push({
    position: new Vec3(place.x, y + 3.4, place.z),
    text: place.name,
    kind: 'place',
    maxDistance: 240,
  });
}

function addTowerPlace(root, terrain, event, labels) {
  const place = eventPlace(event);
  const y = Math.max(terrain.sampleHeight(place.x, place.z), terrain.waterLevel + 0.1);
  const tower = new Mesh(
    cylinder(0.8, 1.25, 6, 12),
    new Material({ name: 'tower-stone', color: '#5f6b72', roughness: 0.7, metalness: 0.15 }),
    { name: 'tower', castShadow: false, receiveShadow: true }
  );
  tower.position.set(place.x, y + 3, place.z);
  root.add(tower);

  const orb = new Mesh(
    icosahedron(0.55, 1),
    new Material({
      name: 'tower-orb',
      color: '#102329',
      emissive: '#6df5d4',
      emissiveIntensity: 3,
      roughness: 0.2,
    }),
    { name: 'tower-orb', castShadow: false, receiveShadow: false }
  );
  orb.position.set(place.x, y + 6.6, place.z);
  root.add(orb);

  labels.push({
    position: new Vec3(place.x, y + 7.6, place.z),
    text: place.name,
    kind: 'place',
    maxDistance: 260,
  });
}

/**
 * 根据事件的 placeType / type 生成村落、山峰、岛屿、遗迹和观测塔。
 * 返回 { root, labels }；labels 交给 WorldLabelLayer 显示。
 */
export function buildWorldPlaces(scene, terrain, events, { seed = terrain?.seed ?? 1 } = {}) {
  const root = new Node('world-places');
  scene.add(root);
  const labels = [];
  const houses = [];
  const rng = mulberry32((seed ^ 0x9a71ce) >>> 0);

  // 按地点归并事件：同一地点只生成一组房屋/场景，避免重复村落和重复房屋。
  const entries = new Map();
  const ordered = [];
  for (const event of events || []) {
    if (!event) continue;
    const place = eventPlace(event);
    const key = placeKey(place.name);
    let entry = entries.get(key);
    if (!entry) {
      entry = {
        place,
        event: { ...event, placeType: place.type, placeName: place.name },
        owners: [],
      };
      entries.set(key, entry);
      ordered.push(entry);
    } else if (entry.place.type !== 'village' && place.type === 'village') {
      // 同一地点既有普通事件又有村落事件时，优先按村落生成房屋。
      entry.place = place;
      entry.event = { ...event, placeType: place.type, placeName: place.name };
    }
    if (Array.isArray(event.houseOwners)) {
      for (const owner of event.houseOwners) {
        if (typeof owner === 'string' && owner.trim()) entry.owners.push(owner.trim());
      }
    }
  }

  // 全局去重房屋主人：一个人只保留一座房屋，每个村落最多三座。
  const usedOwners = new Set();
  for (const entry of ordered) {
    const place = entry.place;
    switch (place.type) {
      case 'village':
      case 'city':
      case 'town': {
        const owners = [];
        for (const owner of entry.owners) {
          const key = ownerKey(owner);
          if (!key || usedOwners.has(key)) continue;
          usedOwners.add(key);
          owners.push(owner);
          if (owners.length >= MAX_HOUSES_PER_PLACE) break;
        }
        if (owners.length === 0) {
          let fallback = `${place.name}居民`;
          let suffix = 2;
          while (usedOwners.has(ownerKey(fallback))) {
            fallback = `${place.name}居民${suffix++}`;
          }
          usedOwners.add(ownerKey(fallback));
          owners.push(fallback);
        }
        addVillage(
          root,
          terrain,
          { ...entry.event, houseOwners: owners },
          labels,
          houses,
          rng
        );
        break;
      }
      case 'mountain':
        addMountainPlace(root, terrain, entry.event, labels);
        break;
      case 'island':
        addIslandPlace(root, terrain, entry.event, labels, houses, rng);
        break;
      case 'ruin':
        addRuinPlace(root, terrain, entry.event, labels, rng);
        break;
      case 'tower':
      case 'observatory':
        addTowerPlace(root, terrain, entry.event, labels);
        break;
      default:
        if (place.name) {
          labels.push({
            position: new Vec3(
              place.x,
              Math.max(terrain.sampleHeight(place.x, place.z), terrain.waterLevel + 0.1) + 2.2,
              place.z
            ),
            text: place.name,
            kind: 'place',
            maxDistance: 220,
          });
        }
        break;
    }
  }

  return { root, labels, houses };
}

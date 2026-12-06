import { Mesh, Node } from '../engine/node.js';
import { Material } from '../engine/material.js';
import { cylinder, icosahedron } from '../engine/primitives.js';
import { ParticleSystem } from '../engine/particles.js';
import { Quat, Vec3 } from '../core/math.js';
import { mulberry32 } from '../core/random.js';

function material(name, color, roughness, metalness = 0) {
  return new Material({ name, color, roughness, metalness });
}

function quaternionFromY(start, end) {
  const dir = end.sub(start).normalize();
  const up = new Vec3(0, 1, 0);
  const dot = Math.max(-1, Math.min(1, up.dot(dir)));
  if (dot > 0.9999) return new Quat();
  if (dot < -0.9999) return Quat.fromAxisAngle(new Vec3(1, 0, 0), Math.PI);
  const axis = up.cross(dir).normalize();
  return Quat.fromAxisAngle(axis, Math.acos(dot));
}

/**
 * 给世界地图补充树木、岩石和空气粒子。
 * 所有物体都根据 terrain.sampleHeight() 贴合地形。
 */
export function addWorldScenery(scene, terrain, {
  seed = terrain?.seed ?? 1,
  trees = 22,
  rocks = 12,
} = {}) {
  const root = new Node('world-scenery');
  scene.add(root);

  const trunkGeometry = cylinder(0.09, 0.15, 1.25, 6);
  const leafGeometry = icosahedron(0.72, 0);
  const rockGeometry = icosahedron(0.62, 0);

  const trunkMaterial = material('tree-trunk', '#3a2a1e', 1, 0);
  const leafMaterials = [
    material('tree-leaf-a', '#2f5a3d', 0.95, 0.02),
    material('tree-leaf-b', '#3c6b47', 0.92, 0.02),
    material('tree-leaf-c', '#254832', 0.98, 0),
  ];
  const rockMaterials = [
    material('rock-a', '#4b5357', 0.95, 0.05),
    material('rock-b', '#3c4448', 1, 0.03),
  ];

  const rng = mulberry32((seed ^ 0x51f15e) >>> 0);
  const halfW = terrain.width * 0.42;
  const halfD = terrain.depth * 0.42;

  for (let i = 0; i < trees; i++) {
    const x = (rng() * 2 - 1) * halfW;
    const z = (rng() * 2 - 1) * halfD;
    const y = terrain.sampleHeight(x, z);
    if (y <= terrain.waterLevel + 0.2) continue;

    const group = new Node(`tree-${i}`);
    group.position.set(x, y, z);
    group.setRotationEuler(0, rng() * Math.PI * 2, 0);
    const scale = 0.65 + rng() * 0.9;
    group.scale.set(scale, scale * (0.8 + rng() * 0.45), scale);

    const trunk = new Mesh(trunkGeometry, trunkMaterial, {
      name: `tree-trunk-${i}`,
      castShadow: false,
      receiveShadow: true,
    });
    trunk.position.y = 0.63;
    group.add(trunk);

    const leaves = new Mesh(
      leafGeometry,
      leafMaterials[Math.floor(rng() * leafMaterials.length) % leafMaterials.length],
      { name: `tree-leaves-${i}`, castShadow: false, receiveShadow: true }
    );
    leaves.position.y = 1.55;
    leaves.scale.set(0.9 + rng() * 0.35, 0.75 + rng() * 0.55, 0.9 + rng() * 0.35);
    leaves.setRotationEuler(rng() * 0.3, rng() * Math.PI * 2, rng() * 0.3);
    group.add(leaves);

    root.add(group);
  }

  for (let i = 0; i < rocks; i++) {
    const x = (rng() * 2 - 1) * halfW;
    const z = (rng() * 2 - 1) * halfD;
    const y = terrain.sampleHeight(x, z);
    if (y <= terrain.waterLevel + 0.05) continue;

    const rock = new Mesh(
      rockGeometry,
      rockMaterials[Math.floor(rng() * rockMaterials.length) % rockMaterials.length],
      { name: `rock-${i}`, castShadow: false, receiveShadow: true }
    );
    const scale = 0.35 + rng() * 1.1;
    rock.position.set(x, y + scale * 0.25, z);
    rock.scale.set(scale * (0.8 + rng() * 0.6), scale * (0.5 + rng() * 0.6), scale);
    rock.setRotationEuler(rng() * 0.5, rng() * Math.PI * 2, rng() * 0.5);
    root.add(rock);
  }

  const particles = new ParticleSystem({
    count: 180,
    colorA: '#7ff6ff',
    colorB: '#ffd2a1',
    innerRadius: 12,
    outerRadius: Math.max(terrain.width, terrain.depth) * 0.65,
    minY: 3,
    maxY: 30,
    seed: (seed ^ 0xbadc0de) >>> 0,
    name: 'world-dust',
  });
  scene.addParticleSystem(particles);
  root.userData = { particles };

  return root;
}

/**
 * 按时间顺序把事件用发光路径连起来，避免地点看起来互不相关。
 * 路径每一段都贴合地形高度。
 */
export function addEventRoutes(scene, markers, terrain, routeColor = '#44d7e8') {
  const root = new Node('world-routes');
  scene.add(root);

  const ordered = [...markers].sort(
    (a, b) => (Number(a.event?.time) || 0) - (Number(b.event?.time) || 0)
  );
  if (ordered.length < 2) return root;

  const routeMaterial = new Material({
    name: 'event-route',
    color: '#06141a',
    emissive: routeColor,
    emissiveIntensity: 1.25,
    roughness: 0.5,
    metalness: 0.2,
  });

  const segmentGeometryCache = new Map();

  for (let i = 0; i < ordered.length - 1; i++) {
    const from = ordered[i];
    const to = ordered[i + 1];
    if (from.event?.id === to.event?.id) continue;

    const steps = 5;
    for (let s = 0; s < steps; s++) {
      const t0 = s / steps;
      const t1 = (s + 1) / steps;
      const x0 = from.x + (to.x - from.x) * t0;
      const z0 = from.z + (to.z - from.z) * t0;
      const x1 = from.x + (to.x - from.x) * t1;
      const z1 = from.z + (to.z - from.z) * t1;
      const y0 = Math.max(terrain.sampleHeight(x0, z0), terrain.waterLevel + 0.3) + 0.35;
      const y1 = Math.max(terrain.sampleHeight(x1, z1), terrain.waterLevel + 0.3) + 0.35;
      const start = new Vec3(x0, y0, z0);
      const end = new Vec3(x1, y1, z1);
      const length = start.distanceTo(end);
      if (length < 0.02) continue;

      const key = length.toFixed(2);
      let geometry = segmentGeometryCache.get(key);
      if (!geometry) {
        geometry = cylinder(0.035, 0.035, length, 5);
        segmentGeometryCache.set(key, geometry);
      }

      const mesh = new Mesh(geometry, routeMaterial, {
        name: `route-${i}-${s}`,
        castShadow: false,
        receiveShadow: false,
      });
      mesh.position.copy(start.lerp(end, 0.5));
      mesh.quaternion = quaternionFromY(start, end);
      root.add(mesh);
    }
  }

  return root;
}

import { Node, Mesh, Scene, DirectionalLight, PointLight } from '../engine/node.js';
import { Material } from '../engine/material.js';
import { Texture } from '../engine/texture.js';
import { ParticleSystem } from '../engine/particles.js';
import {
  cylinder,
  icosahedron,
  plane,
  sphere,
  torus,
  torusKnot,
} from '../engine/primitives.js';
import { Quat, Vec3 } from '../core/math.js';
import { hexToLinear } from '../core/color.js';
import { mulberry32 } from '../core/random.js';

const TAU = Math.PI * 2;

export function createShowcase(gl) {
  const scene = new Scene('showcase');
  scene.environment.skyTop = hexToLinear('#060b1a');
  scene.environment.skyHorizon = hexToLinear('#1c4050');
  scene.environment.groundColor = hexToLinear('#05080d');
  scene.environment.ambientSky = hexToLinear('#9cc4dd').scale(0.38);
  scene.environment.ambientGround = hexToLinear('#202a38').scale(0.65);
  scene.environment.fogColor = hexToLinear('#0e1f29');
  scene.environment.fogDensity = 0.0085;
  scene.environment.exposure = 1.05;
  scene.environment.bloomStrength = 0.55;
  scene.environment.bloomThreshold = 1.1;
  scene.environment.bloomKnee = 0.45;
  scene.environment.vignette = 0.38;
  scene.environment.grain = 0.012;

  const sun = new DirectionalLight({
    direction: new Vec3(0.46, -0.82, -0.36),
    color: '#ffdcb4',
    intensity: 3.3,
    castShadow: true,
  });
  scene.setDirectionalLight(sun);

  const cyanLight = new PointLight({
    color: '#32e6ff',
    intensity: 11,
    range: 11,
  });
  const magentaLight = new PointLight({
    color: '#ff43b4',
    intensity: 9,
    range: 10,
  });
  const warmLight = new PointLight({
    color: '#ff9d57',
    intensity: 5.5,
    range: 8,
  });
  scene.addPointLight(cyanLight);
  scene.addPointLight(magentaLight);
  scene.addPointLight(warmLight);

  // --- Materials -----------------------------------------------------------
  const gridTexture = Texture.grid(gl, 256);
  const materials = {
    ground: new Material({
      name: 'grid-ground',
      color: '#ffffff',
      roughness: 0.88,
      metalness: 0.12,
      map: gridTexture,
      uvScale: [80, 80],
    }),
    platform: new Material({
      name: 'platform',
      color: '#2a3644',
      roughness: 0.38,
      metalness: 0.4,
    }),
    dais: new Material({
      name: 'dais',
      color: '#334252',
      roughness: 0.28,
      metalness: 0.55,
    }),
    gold: new Material({
      name: 'brushed-gold',
      color: '#f3b968',
      roughness: 0.32,
      metalness: 1,
    }),
    chrome: new Material({
      name: 'chrome',
      color: '#d9e2ec',
      roughness: 0.07,
      metalness: 1,
    }),
    copper: new Material({
      name: 'copper',
      color: '#c87955',
      roughness: 0.3,
      metalness: 1,
    }),
    halo: new Material({
      name: 'halo',
      color: '#2b3039',
      metalness: 0.8,
      roughness: 0.25,
      emissive: '#ffb977',
      emissiveIntensity: 1.15,
    }),
    edge: new Material({
      name: 'edge-glow',
      color: '#0b1c20',
      metalness: 0.4,
      roughness: 0.3,
      emissive: '#30f0cf',
      emissiveIntensity: 0.7,
    }),
    crystalTeal: new Material({
      name: 'crystal-teal',
      color: '#092629',
      roughness: 0.24,
      metalness: 0.2,
      emissive: '#1fe6c9',
      emissiveIntensity: 1.45,
    }),
    crystalMagenta: new Material({
      name: 'crystal-magenta',
      color: '#2a0b26',
      roughness: 0.24,
      metalness: 0.25,
      emissive: '#ff46bd',
      emissiveIntensity: 1.3,
    }),
    glowCyan: new Material({
      name: 'glow-cyan',
      color: '#06171a',
      roughness: 1,
      emissive: '#4cf7ff',
      emissiveIntensity: 4,
    }),
    glowMagenta: new Material({
      name: 'glow-magenta',
      color: '#1c0716',
      roughness: 1,
      emissive: '#ff56c7',
      emissiveIntensity: 3.2,
    }),
    glowWarm: new Material({
      name: 'glow-warm',
      color: '#1c1207',
      roughness: 1,
      emissive: '#ffb266',
      emissiveIntensity: 2.6,
    }),
  };

  // --- Geometry ------------------------------------------------------------
  const geometries = {
    ground: plane(400, 400, 1, 1),
    platform: cylinder(6.4, 6.4, 0.5, 80),
    dais: cylinder(3.55, 3.7, 0.16, 64),
    knot: torusKnot(1.35, 0.32, 260, 20),
    halo: torus(2.2, 0.019, 8, 160),
    edge: torus(6.08, 0.018, 8, 180),
    sphereHigh: sphere(1, 48, 28),
    sphereLow: sphere(1, 20, 14),
    crystalA: icosahedron(1, 0),
    crystalB: icosahedron(1, 1),
  };

  // --- Static stage --------------------------------------------------------
  const ground = new Mesh(geometries.ground, materials.ground, {
    name: 'ground',
    castShadow: false,
    receiveShadow: true,
  });
  ground.position.y = -0.5;
  scene.add(ground);

  const platform = new Mesh(geometries.platform, materials.platform, {
    name: 'platform',
    castShadow: true,
    receiveShadow: true,
  });
  platform.position.y = -0.25;
  scene.add(platform);

  const dais = new Mesh(geometries.dais, materials.dais, {
    name: 'dais',
    castShadow: true,
    receiveShadow: true,
  });
  dais.position.y = 0.08;
  scene.add(dais);

  const edge = new Mesh(geometries.edge, materials.edge, {
    name: 'platform-edge',
    castShadow: false,
    receiveShadow: false,
  });
  edge.position.y = 0.01;
  scene.add(edge);

  // --- Hero ----------------------------------------------------------------
  const hero = new Node('hero');
  hero.position.y = 2.5;
  scene.add(hero);

  const knot = new Mesh(geometries.knot, materials.gold, { name: 'torus-knot' });
  hero.add(knot);

  const halo = new Mesh(geometries.halo, materials.halo, {
    name: 'halo',
    castShadow: false,
  });
  halo.position.y = 0.02;
  halo.setRotationEuler(1.15, 0.2, 0.12);
  hero.add(halo);

  // --- Crystal ring --------------------------------------------------------
  const rng = mulberry32(0xc0ffee);
  const ring = new Node('crystal-ring');
  scene.add(ring);
  const crystals = [];
  const crystalCount = 9;
  for (let i = 0; i < crystalCount; i++) {
    const angle = (i / crystalCount) * TAU + 0.18;
    const radius = 4.55 + rng() * 0.35;
    const height = 0.78 + rng() * 0.42;
    const width = 0.28 + rng() * 0.14;
    const teal = i % 3 !== 0;
    const mesh = new Mesh(
      rng() > 0.55 ? geometries.crystalA : geometries.crystalB,
      teal ? materials.crystalTeal : materials.crystalMagenta,
      { name: `crystal-${i}`, castShadow: true, receiveShadow: true }
    );
    mesh.scale.set(width, height, width * (0.8 + rng() * 0.35));
    mesh.position.set(
      Math.cos(angle) * radius,
      height + 0.15 + rng() * 0.35,
      Math.sin(angle) * radius
    );
    mesh.quaternion = Quat.fromEuler(
      (rng() - 0.5) * 0.35,
      rng() * TAU,
      (rng() - 0.5) * 0.35
    );
    mesh.userData = {
      baseY: mesh.position.y,
      phase: rng() * TAU,
      spin: (rng() - 0.5) * 0.35,
      leanX: (rng() - 0.5) * 0.3,
      leanZ: (rng() - 0.5) * 0.3,
    };
    ring.add(mesh);
    crystals.push(mesh);
  }

  // --- Orbiting spheres ----------------------------------------------------
  const orbits = new Node('orbits');
  scene.add(orbits);
  const orbData = [
    { radius: 2.75, height: 3.35, speed: 0.3, phase: 1.3, scale: 0.3, material: materials.chrome },
    { radius: 3.65, height: 2.5, speed: -0.22, phase: 4.15, scale: 0.22, material: materials.copper },
    { radius: 4.15, height: 4.1, speed: 0.18, phase: 5.4, scale: 0.16, material: materials.chrome },
  ];
  const orbs = orbData.map((data, index) => {
    const mesh = new Mesh(
      index === 1 ? geometries.sphereLow : geometries.sphereHigh,
      data.material,
      { name: `orb-${index}`, castShadow: true, receiveShadow: true }
    );
    mesh.scale.setScalar(data.scale);
    mesh.userData = data;
    orbits.add(mesh);
    return mesh;
  });

  // Floating light sources (their glow is amplified by bloom).
  const glowCyan = new Mesh(geometries.sphereLow, materials.glowCyan, {
    name: 'glow-cyan',
    castShadow: false,
    receiveShadow: false,
  });
  glowCyan.scale.setScalar(0.085);
  scene.add(glowCyan);

  const glowMagenta = new Mesh(geometries.sphereLow, materials.glowMagenta, {
    name: 'glow-magenta',
    castShadow: false,
    receiveShadow: false,
  });
  glowMagenta.scale.setScalar(0.075);
  scene.add(glowMagenta);

  const glowWarm = new Mesh(geometries.sphereLow, materials.glowWarm, {
    name: 'glow-warm',
    castShadow: false,
    receiveShadow: false,
  });
  glowWarm.scale.setScalar(0.06);
  scene.add(glowWarm);

  // A pedestal accent in the very centre.
  const centerPlinth = new Mesh(cylinder(0.7, 0.95, 0.4, 48), materials.dais, {
    name: 'center-plinth',
    castShadow: true,
    receiveShadow: true,
  });
  centerPlinth.position.y = 0.26;
  scene.add(centerPlinth);

  // --- Particles -----------------------------------------------------------
  scene.addParticleSystem(
    new ParticleSystem({
      count: 560,
      colorA: '#7ff6ff',
      colorB: '#ffd2a1',
      innerRadius: 2.2,
      outerRadius: 12,
      minY: 0.2,
      maxY: 7,
      seed: 0xbadc0de,
    })
  );

  const state = {
    scene,
    sun,
    hero,
    knot,
    halo,
    ring,
    crystals,
    orbits,
    orbs,
    cyanLight,
    magentaLight,
    warmLight,
    glowCyan,
    glowMagenta,
    glowWarm,
    edge,
    platform,
    cameraTarget: new Vec3(0, 2.7, 0),
  };

  animateShowcase(state, 0);
  return state;
}

export function animateShowcase(state, time) {
  const {
    knot,
    halo,
    hero,
    ring,
    crystals,
    orbs,
    cyanLight,
    magentaLight,
    warmLight,
    glowCyan,
    glowMagenta,
    glowWarm,
    edge,
  } = state;

  hero.position.y = 2.5 + Math.sin(time * 0.6) * 0.08;
  knot.quaternion = Quat.fromAxisAngle(new Vec3(0, 1, 0), time * 0.32).multiply(
    Quat.fromAxisAngle(new Vec3(1, 0.25, 0), 0.42 + Math.sin(time * 0.22) * 0.08)
  );
  halo.quaternion = Quat.fromEuler(
    1.15 + Math.sin(time * 0.24) * 0.05,
    0.25 + time * 0.14,
    0.12
  );

  ring.quaternion = Quat.fromAxisAngle(new Vec3(0, 1, 0), time * 0.055);
  for (const crystal of crystals) {
    const data = crystal.userData;
    crystal.position.y = data.baseY + Math.sin(data.phase + time * 0.7) * 0.13;
    crystal.quaternion = Quat.fromEuler(
      data.leanX,
      data.phase + time * (0.22 + data.spin),
      data.leanZ
    );
  }

  for (const orb of orbs) {
    const data = orb.userData;
    const angle = data.phase + time * data.speed;
    orb.position.set(
      Math.cos(angle) * data.radius,
      data.height + Math.sin(time * 0.55 + data.phase) * 0.18,
      Math.sin(angle) * data.radius
    );
    orb.quaternion = Quat.fromAxisAngle(new Vec3(0, 1, 0), angle);
  }

  const cyanAngle = time * 0.16 + 0.9;
  cyanLight.position.set(
    Math.cos(cyanAngle) * 4.5,
    1.45 + Math.sin(time * 0.4) * 0.15,
    Math.sin(cyanAngle) * 4.5
  );
  glowCyan.position.copy(cyanLight.position);

  const magentaAngle = cyanAngle + 2.55;
  magentaLight.position.set(
    Math.cos(magentaAngle) * 4.15,
    2.15 + Math.sin(time * 0.5 + 1.2) * 0.18,
    Math.sin(magentaAngle) * 4.15
  );
  glowMagenta.position.copy(magentaLight.position);

  warmLight.position.set(0, 4.9 + Math.sin(time * 0.4) * 0.12, 0);
  glowWarm.position.copy(warmLight.position);

  edge.quaternion = Quat.fromAxisAngle(new Vec3(0, 1, 0), time * 0.035);
}

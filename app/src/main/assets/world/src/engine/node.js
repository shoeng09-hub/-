import { Box3, Mat4, Quat, Vec3 } from '../core/math.js';
import { DirectionalLight, PointLight } from './lights.js';
import { hexToLinear } from '../core/color.js';

let nextNodeId = 1;

/** Scene-graph node with position / quaternion / scale transforms. */
export class Node {
  constructor(name = '') {
    this.id = nextNodeId++;
    this.name = name;
    this.position = new Vec3();
    this.quaternion = new Quat();
    this.scale = new Vec3(1, 1, 1);
    this.localMatrix = new Mat4();
    this.worldMatrix = new Mat4();
    this.visible = true;
    this.parent = null;
    this.children = [];
  }

  add(...nodes) {
    for (const node of nodes) {
      if (node === this) throw new Error('A node cannot be its own child');
      if (node.parent) node.parent.remove(node);
      node.parent = this;
      this.children.push(node);
    }
    return this;
  }

  remove(node) {
    const index = this.children.indexOf(node);
    if (index !== -1) {
      this.children.splice(index, 1);
      node.parent = null;
    }
    return this;
  }

  setRotationEuler(x, y, z) {
    this.quaternion = Quat.fromEuler(x, y, z);
    return this;
  }

  traverse(callback) {
    callback(this);
    for (const child of this.children) child.traverse(callback);
  }

  updateWorldMatrix(parentWorld = null) {
    this.localMatrix = Mat4.compose(this.position, this.quaternion, this.scale);
    if (parentWorld) {
      this.worldMatrix = parentWorld.multiply(this.localMatrix);
    } else {
      this.worldMatrix = this.localMatrix.clone();
    }
    for (const child of this.children) {
      child.updateWorldMatrix(this.worldMatrix);
    }
    return this;
  }
}

/** Renderable node. Shadows and frustum culling can be toggled per mesh. */
export class Mesh extends Node {
  constructor(geometry, material, { name = 'mesh', castShadow = true, receiveShadow = true } = {}) {
    super(name);
    this.isMesh = true;
    this.geometry = geometry;
    this.material = material;
    this.castShadow = castShadow;
    this.receiveShadow = receiveShadow;
    this.frustumCulled = true;
  }

  getWorldBoundingSphere() {
    const local = this.geometry.boundingSphere;
    const world = this.worldMatrix;
    const center = world.transformPoint(local.center);
    const e = world.elements;
    const sx = Math.hypot(e[0], e[1], e[2]);
    const sy = Math.hypot(e[4], e[5], e[6]);
    const sz = Math.hypot(e[8], e[9], e[10]);
    return { center, radius: local.radius * Math.max(sx, sy, sz) };
  }
}

/** Root container plus lights, environment settings and bounds. */
export class Scene extends Node {
  constructor(name = 'scene') {
    super(name);
    this.isScene = true;
    this.directionalLight = null;
    this.pointLights = [];
    this.particles = [];
    this.environment = {
      skyTop: hexToLinear('#060a18'),
      skyHorizon: hexToLinear('#1d3a4a'),
      groundColor: hexToLinear('#080b10'),
      ambientSky: hexToLinear('#7897b8').scale(0.32),
      ambientGround: hexToLinear('#171d2a').scale(0.5),
      fogColor: hexToLinear('#16222d'),
      fogDensity: 0.012,
      exposure: 1.05,
      bloomStrength: 0.9,
      bloomThreshold: 1.0,
      bloomKnee: 0.45,
      vignette: 0.4,
      grain: 0.012,
    };
  }

  setDirectionalLight(light) {
    this.directionalLight = light;
    return this;
  }

  addPointLight(light) {
    this.pointLights.push(light);
    return this;
  }

  addParticleSystem(system) {
    this.particles.push(system);
    return this;
  }

  traverseMeshes(callback) {
    const visit = (node) => {
      if (!node.visible) return;
      if (node.isMesh) callback(node);
      for (const child of node.children) visit(child);
    };
    visit(this);
  }

  /** AABB of all shadow casters. */
  computeShadowBounds() {
    const box = new Box3();
    this.traverseMeshes((mesh) => {
      if (!mesh.castShadow) return;
      const sphere = mesh.getWorldBoundingSphere();
      box.expandBySphere(sphere.center, sphere.radius);
    });
    return box;
  }

  /**
   * Tight union sphere of shadow-caster bounding spheres. Used to fit the
   * directional shadow camera (tighter than sphere -> AABB -> sphere).
   */
  computeShadowSphere() {
    let center = null;
    let radius = 0;
    this.traverseMeshes((mesh) => {
      if (!mesh.castShadow) return;
      const sphere = mesh.getWorldBoundingSphere();
      if (!center) {
        center = sphere.center.clone();
        radius = sphere.radius;
        return;
      }
      const distance = center.distanceTo(sphere.center);
      if (distance + sphere.radius <= radius) return;
      if (distance + radius <= sphere.radius) {
        center.copy(sphere.center);
        radius = sphere.radius;
        return;
      }
      const newRadius = (radius + distance + sphere.radius) / 2;
      const t = distance > 1e-6 ? (newRadius - radius) / distance : 0;
      center = center.lerp(sphere.center, t);
      radius = newRadius;
    });
    return center ? { center, radius } : null;
  }
}

export { DirectionalLight, PointLight };

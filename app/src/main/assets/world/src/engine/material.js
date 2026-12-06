import { Vec3, clamp } from '../core/math.js';
import { hexToLinear } from '../core/color.js';

const toLinear = (value, fallback) => {
  if (value == null) return fallback;
  if (value instanceof Vec3) return value.clone();
  if (typeof value === 'string') return hexToLinear(value);
  if (Array.isArray(value) && value.length === 3) return new Vec3(...value);
  throw new Error('Color must be a Vec3, [r, g, b], or hex string');
};

/** Physically based metallic-roughness material. */
export class Material {
  constructor({
    name = 'material',
    color = new Vec3(1, 1, 1),
    metalness = 0,
    roughness = 0.5,
    emissive = new Vec3(0, 0, 0),
    emissiveIntensity = 1,
    map = null,
    uvScale = [1, 1],
  } = {}) {
    this.name = name;
    this.color = toLinear(color, new Vec3(1, 1, 1));
    this.metalness = clamp(metalness, 0, 1);
    this.roughness = clamp(roughness, 0.035, 1);
    this.emissive = toLinear(emissive, new Vec3(0, 0, 0)).scale(emissiveIntensity);
    this.map = map;
    this.uvScale = [uvScale[0] ?? 1, uvScale[1] ?? 1];
  }

  clone() {
    const m = new Material({
      color: this.color,
      metalness: this.metalness,
      roughness: this.roughness,
      emissive: this.emissive,
      map: this.map,
      uvScale: this.uvScale,
      name: this.name,
    });
    m.emissive = this.emissive.clone();
    return m;
  }
}

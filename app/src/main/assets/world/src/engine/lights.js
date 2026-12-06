import { Vec3 } from '../core/math.js';
import { hexToLinear } from '../core/color.js';

const colorOf = (value) => {
  if (value instanceof Vec3) return value.clone();
  if (typeof value === 'string') return hexToLinear(value);
  if (Array.isArray(value)) return new Vec3(...value);
  return new Vec3(1, 1, 1);
};

/**
 * Directional light. `direction` points from the light into the scene, i.e.
 * straight down for a sun overhead.
 */
export class DirectionalLight {
  constructor({
    direction = new Vec3(-0.4, -1, -0.3),
    color = new Vec3(1, 1, 1),
    intensity = 3,
    castShadow = true,
  } = {}) {
    this.direction = direction.normalize();
    this.color = colorOf(color);
    this.intensity = intensity;
    this.castShadow = castShadow;
  }

  get colorScaled() {
    return this.color.scale(this.intensity);
  }
}

export class PointLight {
  constructor({
    position = new Vec3(),
    color = new Vec3(1, 1, 1),
    intensity = 10,
    range = 10,
    enabled = true,
  } = {}) {
    this.position = position;
    this.color = colorOf(color);
    this.intensity = intensity;
    this.range = Math.max(0.001, range);
    this.enabled = enabled;
  }

  get colorScaled() {
    return this.color.scale(this.intensity);
  }
}

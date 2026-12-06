import { Vec3 } from '../core/math.js';
import { mulberry32 } from '../core/random.js';
import { hexToLinear } from '../core/color.js';

/**
 * Static point-cloud container. The vertex shader adds an animated drift, so
 * no per-frame CPU work is required.
 */
export class ParticleSystem {
  constructor({
    count = 400,
    colorA = '#6df3ff',
    colorB = '#ffd9a0',
    innerRadius = 2,
    outerRadius = 11,
    minY = 0.15,
    maxY = 7,
    seed = 1337,
    name = 'particles',
  } = {}) {
    this.name = name;
    this.count = Math.max(1, Math.floor(count));
    this.visible = true;
    this.colorA = typeof colorA === 'string' ? hexToLinear(colorA) : new Vec3(...colorA);
    this.colorB = typeof colorB === 'string' ? hexToLinear(colorB) : new Vec3(...colorB);

    const rng = mulberry32(seed);
    const position = new Float32Array(this.count * 3);
    const seeds = new Float32Array(this.count * 3);
    const size = new Float32Array(this.count);
    for (let i = 0; i < this.count; i++) {
      const angle = rng() * Math.PI * 2;
      const radius = innerRadius + (outerRadius - innerRadius) * Math.sqrt(rng());
      position[i * 3] = Math.cos(angle) * radius;
      position[i * 3 + 1] = minY + (maxY - minY) * rng();
      position[i * 3 + 2] = Math.sin(angle) * radius;
      seeds[i * 3] = rng();
      seeds[i * 3 + 1] = rng();
      seeds[i * 3 + 2] = rng();
      size[i] = 0.6 + rng() * 1.7;
    }
    this.position = position;
    this.seeds = seeds;
    this.size = size;
  }
}

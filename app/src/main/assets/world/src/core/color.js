import { Vec3 } from './math.js';

/** Convert one sRGB channel (0..1) to linear light. */
export function srgbToLinear(channel) {
  return channel <= 0.04045
    ? channel / 12.92
    : Math.pow((channel + 0.055) / 1.055, 2.4);
}

export function linearToSrgb(channel) {
  return channel <= 0.0031308
    ? channel * 12.92
    : 1.055 * Math.pow(channel, 1 / 2.4) - 0.055;
}

/** Parse #rgb / #rrggbb into linear RGB. */
export function hexToLinear(hex) {
  let value = String(hex).replace('#', '').trim();
  if (value.length === 3) {
    value = value
      .split('')
      .map((c) => c + c)
      .join('');
  }
  if (!/^[0-9a-fA-F]{6}$/.test(value)) {
    throw new Error(`Invalid color: ${hex}`);
  }
  const int = parseInt(value, 16);
  return new Vec3(
    srgbToLinear(((int >> 16) & 255) / 255),
    srgbToLinear(((int >> 8) & 255) / 255),
    srgbToLinear((int & 255) / 255)
  );
}

/** Linear RGB -> "#rrggbb" (useful for debug UI). */
export function linearToHex(color) {
  const toByte = (c) => {
    const v = Math.round(Math.min(1, Math.max(0, linearToSrgb(c))) * 255);
    return v.toString(16).padStart(2, '0');
  };
  return `#${toByte(color.x)}${toByte(color.y)}${toByte(color.z)}`;
}

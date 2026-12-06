export const skyVertex = /* glsl */ `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const skyFragment = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;

uniform mat4 uInverseViewProjection;
uniform vec3 uCameraPosition;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform vec3 uGroundColor;
uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform float uTime;

out vec4 fragColor;

float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec4 farPoint = uInverseViewProjection * vec4(ndc, 1.0, 1.0);
  vec3 dir = normalize(farPoint.xyz / farPoint.w - uCameraPosition);

  float elevation = dir.y;
  float skyMix = pow(clamp(elevation, 0.0, 1.0), 0.55);
  vec3 color = mix(uSkyHorizon, uSkyTop, skyMix);

  if (elevation < 0.0) {
    color = mix(uSkyHorizon, uGroundColor, clamp(-elevation * 5.0, 0.0, 1.0));
  }

  vec3 sunDir = normalize(-uSunDirection);
  float sunDot = max(dot(dir, sunDir), 0.0);

  // Broad warm glow + tighter halo + sun disc (HDR, picked up by bloom).
  color += uSunColor * pow(sunDot, 5.0) * 0.055;
  color += uSunColor * pow(sunDot, 90.0) * 0.6;
  float disc = smoothstep(0.99935, 0.99975, sunDot);
  color += uSunColor * disc * 8.0;

  // Subtle aurora band hugging the horizon.
  float azimuth = atan(dir.z, dir.x);
  float band = 0.5 + 0.5 * sin(azimuth * 3.0 + uTime * 0.035);
  float aurora = exp(-abs(elevation - 0.1) * 16.0) * band;
  color += vec3(0.025, 0.12, 0.13) * aurora * smoothstep(-0.15, 0.25, elevation);

  // Sparse stars, only above the horizon.
  vec3 cell = floor(dir * 460.0);
  float star = step(0.9985, hash13(cell));
  star *= smoothstep(0.03, 0.35, elevation);
  float twinkle = 0.7 + 0.3 * sin(uTime * 1.3 + hash13(cell + 7.0) * 40.0);
  color += vec3(0.72, 0.85, 1.0) * star * 0.38 * twinkle;

  // Gentle ground haze at the horizon line.
  color += uSkyHorizon * exp(-abs(elevation) * 28.0) * 0.08;

  fragColor = vec4(color, 1.0);
}
`;

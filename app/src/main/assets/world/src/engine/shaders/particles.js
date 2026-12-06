export const particleVertex = /* glsl */ `#version 300 es
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aSeed;
layout(location = 2) in float aSize;

uniform mat4 uView;
uniform mat4 uViewProjection;
uniform float uTime;
uniform float uPixelRatio;
uniform vec3 uColorA;
uniform vec3 uColorB;

out vec3 vColor;
out float vAlpha;

void main() {
  vec3 p = aPosition;
  float t = uTime * (0.08 + aSeed.x * 0.09);
  p.x += sin(t + aSeed.y * 6.2831) * (0.12 + aSeed.z * 0.5);
  p.z += cos(t * 0.83 + aSeed.z * 6.2831) * (0.12 + aSeed.x * 0.5);
  p.y += sin(t * 0.61 + aSeed.x * 6.2831) * 0.28;

  vec4 viewPos = uView * vec4(p, 1.0);
  gl_Position = uViewProjection * vec4(p, 1.0);

  float dist = max(-viewPos.z, 0.1);
  gl_PointSize = clamp(aSize * uPixelRatio * 34.0 / dist, 1.0, 8.0);
  vColor = mix(uColorA, uColorB, aSeed.y) * (0.5 + aSeed.x * 0.8);
  vAlpha = 0.18 + 0.55 * aSeed.z;
}
`;

export const particleFragment = /* glsl */ `#version 300 es
precision highp float;

in vec3 vColor;
in float vAlpha;
out vec4 fragColor;

void main() {
  vec2 coord = gl_PointCoord - 0.5;
  float d = length(coord) * 2.0;
  float alpha = 1.0 - smoothstep(0.0, 1.0, d);
  alpha = pow(alpha, 1.6) * vAlpha;
  if (alpha < 0.002) discard;
  fragColor = vec4(vColor * alpha, alpha);
}
`;

const fullscreenVertex = /* glsl */ `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const tonemapVertex = fullscreenVertex;

export const tonemapFragment = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;

uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform vec2 uSceneTexel;
uniform vec2 uResolution;
uniform float uExposure;
uniform float uBloomStrength;
uniform float uVignette;
uniform float uGrain;
uniform float uTime;

out vec4 fragColor;

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  // 4-tap supersample resolve of the internally super-sampled scene target.
  vec2 o = uSceneTexel * 0.5;
  vec3 color = texture(uScene, vUv).rgb * 0.36;
  color += texture(uScene, vUv + vec2(o.x, o.y)).rgb * 0.16;
  color += texture(uScene, vUv + vec2(-o.x, o.y)).rgb * 0.16;
  color += texture(uScene, vUv + vec2(o.x, -o.y)).rgb * 0.16;
  color += texture(uScene, vUv + vec2(-o.x, -o.y)).rgb * 0.16;

  if (uBloomStrength > 0.0) {
    color += texture(uBloom, vUv).rgb * uBloomStrength;
  }
  color *= uExposure;
  color = aces(color);

  vec2 centered = vUv - 0.5;
  float vig = 1.0 - smoothstep(0.42, 0.95, length(centered) * 1.35);
  color *= mix(1.0, vig, uVignette);

  color = pow(color, vec3(1.0 / 2.2));
  float noise = hash12(gl_FragCoord.xy + fract(uTime) * 173.0) - 0.5;
  color += noise * uGrain;
  fragColor = vec4(color, 1.0);
}
`;

export const brightnessVertex = fullscreenVertex;

export const brightnessFragment = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
uniform sampler2D uSource;
uniform float uThreshold;
uniform float uKnee;
out vec4 fragColor;

void main() {
  vec3 c = texture(uSource, vUv).rgb;
  float brightness = max(c.r, max(c.g, c.b));
  float soft = clamp(brightness - uThreshold + uKnee, 0.0, 2.0 * uKnee);
  soft = soft * soft / (4.0 * uKnee + 1e-4);
  float contribution = max(soft, brightness - uThreshold) / max(brightness, 1e-4);
  fragColor = vec4(c * contribution, 1.0);
}
`;

export const blurVertex = fullscreenVertex;

export const blurFragment = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
uniform sampler2D uSource;
uniform vec2 uDirection;
out vec4 fragColor;

void main() {
  vec3 result = texture(uSource, vUv).rgb * 0.227027;
  vec2 o1 = uDirection * 1.384615;
  vec2 o2 = uDirection * 3.230769;
  result += texture(uSource, vUv + o1).rgb * 0.316216;
  result += texture(uSource, vUv - o1).rgb * 0.316216;
  result += texture(uSource, vUv + o2).rgb * 0.070270;
  result += texture(uSource, vUv - o2).rgb * 0.070270;
  fragColor = vec4(result, 1.0);
}
`;

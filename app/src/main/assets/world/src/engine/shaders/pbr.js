export const pbrVertex = /* glsl */ `#version 300 es
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUV;

uniform mat4 uModel;
uniform mat4 uViewProjection;
uniform mat3 uNormalMatrix;

out vec3 vWorldPosition;
out vec3 vNormal;
out vec2 vUV;

void main() {
  vec4 world = uModel * vec4(aPosition, 1.0);
  vWorldPosition = world.xyz;
  vNormal = uNormalMatrix * aNormal;
  vUV = aUV;
  gl_Position = uViewProjection * world;
}
`;

export const pbrFragment = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2D;

const int MAX_POINT_LIGHTS = 4;
const float PI = 3.14159265359;

in vec3 vWorldPosition;
in vec3 vNormal;
in vec2 vUV;

uniform vec3 uCameraPosition;
uniform vec3 uBaseColor;
uniform float uMetalness;
uniform float uRoughness;
uniform vec3 uEmissive;
uniform sampler2D uAlbedoMap;
uniform bool uHasAlbedoMap;
uniform vec2 uUvScale;

uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform int uPointCount;
uniform vec3 uPointPositions[MAX_POINT_LIGHTS];
uniform vec3 uPointColors[MAX_POINT_LIGHTS];
uniform float uPointRanges[MAX_POINT_LIGHTS];

uniform vec3 uAmbientSky;
uniform vec3 uAmbientGround;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform vec3 uFogColor;
uniform float uFogDensity;

uniform sampler2D uShadowMap;
uniform mat4 uShadowMatrix;
uniform float uShadowEnabled;

out vec4 fragColor;

float distributionGGX(float NdotH, float roughness) {
  float a = roughness * roughness;
  float a2 = a * a;
  float d = NdotH * NdotH * (a2 - 1.0) + 1.0;
  return a2 / max(PI * d * d, 1e-5);
}

float geometrySchlickGGX(float NdotV, float roughness) {
  float r = roughness + 1.0;
  float k = (r * r) / 8.0;
  return NdotV / (NdotV * (1.0 - k) + k);
}

float geometrySmith(float NdotV, float NdotL, float roughness) {
  return geometrySchlickGGX(NdotV, roughness) * geometrySchlickGGX(NdotL, roughness);
}

vec3 fresnelSchlick(float cosTheta, vec3 F0) {
  return F0 + (1.0 - F0) * pow(1.0 - cosTheta, 5.0);
}

vec3 skyProbe(vec3 dir) {
  float h = clamp(dir.y, -1.0, 1.0);
  if (h >= 0.0) {
    return mix(uSkyHorizon, uSkyTop, pow(h, 0.55));
  }
  return mix(uSkyHorizon, uAmbientGround, clamp(-h * 4.0, 0.0, 1.0));
}

vec3 envBRDFApprox(vec3 F0, float roughness, float NdotV) {
  vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022);
  vec4 c1 = vec4(1.0, 0.0425, 1.04, -0.04);
  vec4 r = roughness * c0 + c1;
  float a004 = min(r.x * r.x, exp2(-9.28 * NdotV)) * r.x + r.y;
  vec2 AB = vec2(-1.04, 1.04) * a004 + r.zw;
  return F0 * AB.x + AB.y;
}

float sampleShadow(vec3 worldPos, vec3 N, vec3 L) {
  if (uShadowEnabled < 0.5) return 1.0;
  vec4 lightSpace = uShadowMatrix * vec4(worldPos + N * 0.035, 1.0);
  vec3 proj = lightSpace.xyz / lightSpace.w;
  vec2 uv = proj.xy * 0.5 + 0.5;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 || proj.z > 1.0) {
    return 1.0;
  }
  float current = proj.z * 0.5 + 0.5;
  float bias = max(0.0018 * (1.0 - dot(N, L)), 0.00045);
  vec2 texel = 1.0 / vec2(textureSize(uShadowMap, 0));
  float sum = 0.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      float closest = texture(uShadowMap, uv + vec2(float(x), float(y)) * texel).r;
      sum += current - bias > closest ? 0.0 : 1.0;
    }
  }
  return sum / 9.0;
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCameraPosition - vWorldPosition);
  if (dot(N, V) < 0.0) N = -N;

  vec3 albedo = uBaseColor;
  if (uHasAlbedoMap) {
    albedo *= texture(uAlbedoMap, vUV * uUvScale).rgb;
  }

  float roughness = clamp(uRoughness, 0.035, 1.0);
  vec3 F0 = mix(vec3(0.04), albedo, uMetalness);
  float NdotV = max(dot(N, V), 1e-4);

  vec3 Lo = vec3(0.0);

  // Sun.
  vec3 L = normalize(-uSunDirection);
  vec3 H = normalize(V + L);
  float NdotL = max(dot(N, L), 0.0);
  float NdotH = max(dot(N, H), 0.0);
  float VdotH = max(dot(V, H), 0.0);
  float shadow = sampleShadow(vWorldPosition, N, L);
  vec3 F = fresnelSchlick(VdotH, F0);
  float D = distributionGGX(NdotH, roughness);
  float G = geometrySmith(NdotV, NdotL, roughness);
  vec3 specular = (D * G * F) / max(4.0 * NdotV * NdotL, 1e-5);
  vec3 kd = (vec3(1.0) - F) * (1.0 - uMetalness);
  Lo += (kd * albedo / PI + specular) * uSunColor * NdotL * shadow;

  // Point lights.
  for (int i = 0; i < MAX_POINT_LIGHTS; i++) {
    if (i >= uPointCount) break;
    vec3 toLight = uPointPositions[i] - vWorldPosition;
    float dist = length(toLight);
    vec3 Lp = toLight / max(dist, 1e-4);
    vec3 Hp = normalize(V + Lp);
    float NdL = max(dot(N, Lp), 0.0);
    float NdH = max(dot(N, Hp), 0.0);
    float VdH = max(dot(V, Hp), 0.0);
    float range = uPointRanges[i];
    float attenuation = 1.0 / (1.0 + (dist * dist) / (range * range));
    attenuation *= 1.0 - smoothstep(range * 0.2, range * 1.6, dist);
    vec3 Fp = fresnelSchlick(VdH, F0);
    float Dp = distributionGGX(NdH, roughness);
    float Gp = geometrySmith(NdotV, NdL, roughness);
    vec3 specP = (Dp * Gp * Fp) / max(4.0 * NdotV * NdL, 1e-5);
    vec3 kdP = (vec3(1.0) - Fp) * (1.0 - uMetalness);
    Lo += (kdP * albedo / PI + specP) * uPointColors[i] * attenuation * NdL;
  }

  // Hemisphere diffuse ambient.
  float hemi = dot(N, vec3(0.0, 1.0, 0.0)) * 0.5 + 0.5;
  vec3 ambientDiffuse = mix(uAmbientGround, uAmbientSky, hemi) * albedo * (1.0 - uMetalness);

  // Cheap analytic sky probe for reflections.
  vec3 R = reflect(-V, N);
  // A touch of sky fill keeps metals from going pitch black in a dark scene.
  vec3 envColor = skyProbe(R) + uAmbientSky * 1.4;
  vec3 ambientSpecular = envColor * envBRDFApprox(F0, roughness, NdotV);

  vec3 color = Lo + ambientDiffuse + ambientSpecular + uEmissive;

  float distToCamera = length(uCameraPosition - vWorldPosition);
  float fog = 1.0 - exp(-uFogDensity * uFogDensity * distToCamera * distToCamera);
  color = mix(color, uFogColor, clamp(fog, 0.0, 0.92));

  fragColor = vec4(color, 1.0);
}
`;

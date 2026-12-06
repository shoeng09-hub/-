import { Frustum, Mat4, Vec3, clamp } from '../core/math.js';
import { Shader } from './shader.js';
import { Framebuffer, ShadowMap } from './framebuffer.js';
import { pbrVertex, pbrFragment } from './shaders/pbr.js';
import { skyVertex, skyFragment } from './shaders/sky.js';
import { shadowVertex, shadowFragment } from './shaders/shadow.js';
import {
  tonemapVertex,
  tonemapFragment,
  brightnessVertex,
  brightnessFragment,
  blurVertex,
  blurFragment,
} from './shaders/post.js';
import { particleVertex, particleFragment } from './shaders/particles.js';

const MAX_POINT_LIGHTS = 4;
const FALLBACK_SKY = {
  skyTop: new Vec3(0.01, 0.015, 0.035),
  skyHorizon: new Vec3(0.05, 0.09, 0.12),
  groundColor: new Vec3(0.01, 0.012, 0.02),
  ambientSky: new Vec3(0.08, 0.1, 0.14),
  ambientGround: new Vec3(0.02, 0.025, 0.035),
  fogColor: new Vec3(0.03, 0.045, 0.06),
  fogDensity: 0.012,
  exposure: 1,
  bloomStrength: 0.8,
  bloomThreshold: 1,
  bloomKnee: 0.45,
  vignette: 0.35,
  grain: 0.01,
};

export class Renderer {
  constructor(canvas, { shadowMapSize = 2048, supersample = 1.35, hdr = true } = {}) {
    if (!canvas || typeof canvas.getContext !== 'function') {
      throw new Error('Renderer requires a <canvas> element');
    }
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: true,
      stencil: false,
      preserveDrawingBuffer: true,
    });
    if (!gl) throw new Error('This browser does not support WebGL2.');

    this.canvas = canvas;
    this.gl = gl;
    this.supersample = supersample;
    this.options = { shadows: true, bloom: true };
    this.info = { drawCalls: 0, triangles: 0, points: 0, shadowPass: false };
    this.pixelRatio = 1;
    this.internalScale = 1;
    this.cssWidth = 1;
    this.cssHeight = 1;
    this.contextLost = false;

    this.hdrSupported = hdr && Boolean(gl.getExtension('EXT_color_buffer_float'));
    this.colorFormat = this.hdrSupported ? gl.RGBA16F : gl.RGBA8;
    this.colorType = this.hdrSupported ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    this.maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    this.shadowMapSize = Math.min(shadowMapSize, this.maxTextureSize);

    this.programs = {
      pbr: new Shader(gl, pbrVertex, pbrFragment, 'pbr'),
      shadow: new Shader(gl, shadowVertex, shadowFragment, 'shadow'),
      sky: new Shader(gl, skyVertex, skyFragment, 'sky'),
      particles: new Shader(gl, particleVertex, particleFragment, 'particles'),
      tonemap: new Shader(gl, tonemapVertex, tonemapFragment, 'tonemap'),
      brightness: new Shader(gl, brightnessVertex, brightnessFragment, 'brightness'),
      blur: new Shader(gl, blurVertex, blurFragment, 'blur'),
    };

    this.fullscreenVao = gl.createVertexArray();
    this.whiteTexture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.whiteTexture);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([255, 255, 255, 255])
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindTexture(gl.TEXTURE_2D, null);

    this.geometryCache = new WeakMap();
    this.gpuGeometries = [];
    this.particleCache = new WeakMap();
    this.gpuParticleSystems = [];

    this.shadowMap = new ShadowMap(gl, this.shadowMapSize);
    this.shadowMatrix = Mat4.identity();
    this.lightFrustum = new Frustum();

    this.sceneFramebuffer = null;
    this.bloomA = null;
    this.bloomB = null;
    this.renderWidth = 1;
    this.renderHeight = 1;

    this._normalMatrix = new Float32Array(9);
    this._resetState();
    this.resize(this.cssWidth, this.cssHeight, 1);

    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      this.contextLost = true;
    });
  }

  _resetState() {
    const gl = this.gl;
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.frontFace(gl.CCW);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 1);
  }

  resize(cssWidth, cssHeight, pixelRatio = 1) {
    const gl = this.gl;
    const width = Math.max(1, Math.floor(cssWidth * pixelRatio));
    const height = Math.max(1, Math.floor(cssHeight * pixelRatio));
    this.cssWidth = Math.max(1, cssWidth);
    this.cssHeight = Math.max(1, cssHeight);
    this.pixelRatio = pixelRatio;

    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }

    const ss = pixelRatio <= 1.35 ? this.supersample : 1;
    const maxPixels = 7_000_000;
    const budget = Math.min(1, Math.sqrt(maxPixels / (width * height * ss * ss)));
    const scale = ss * budget;
    const rw = Math.max(1, Math.min(this.maxTextureSize, Math.round(width * scale)));
    const rh = Math.max(1, Math.min(this.maxTextureSize, Math.round(height * scale)));
    const bw = Math.max(1, Math.floor(rw / 2));
    const bh = Math.max(1, Math.floor(rh / 2));

    if (
      this.sceneFramebuffer &&
      this.sceneFramebuffer.width === rw &&
      this.sceneFramebuffer.height === rh &&
      this.bloomA.width === bw
    ) {
      this.internalScale = this.sceneFramebuffer.width / width;
      return;
    }

    this._disposeTargets();
    this.sceneFramebuffer = new Framebuffer(gl, {
      width: rw,
      height: rh,
      internalFormat: this.colorFormat,
      type: this.colorType,
      depth: true,
      name: 'scene',
    });
    this.bloomA = new Framebuffer(gl, {
      width: bw,
      height: bh,
      internalFormat: this.colorFormat,
      type: this.colorType,
      depth: false,
      name: 'bloom-a',
    });
    this.bloomB = new Framebuffer(gl, {
      width: bw,
      height: bh,
      internalFormat: this.colorFormat,
      type: this.colorType,
      depth: false,
      name: 'bloom-b',
    });
    this.renderWidth = rw;
    this.renderHeight = rh;
    this.internalScale = rw / width;

    // Clear bloom targets so disabled bloom never samples undefined memory.
    gl.clearColor(0, 0, 0, 1);
    for (const target of [this.bloomA, this.bloomB]) {
      target.bind();
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  _disposeTargets() {
    this.sceneFramebuffer?.dispose();
    this.bloomA?.dispose();
    this.bloomB?.dispose();
    this.sceneFramebuffer = this.bloomA = this.bloomB = null;
  }

  _getGeometry(geometry) {
    const cached = this.geometryCache.get(geometry);
    if (cached) return cached;
    const gl = this.gl;
    const entry = {
      vao: gl.createVertexArray(),
      buffers: [],
      indexCount: geometry.indices ? geometry.indices.length : 0,
      vertexCount: geometry.vertexCount,
      indexType:
        geometry.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
    };
    gl.bindVertexArray(entry.vao);
    const addAttribute = (data, location, size) => {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
      entry.buffers.push(buffer);
    };
    addAttribute(geometry.position, 0, 3);
    addAttribute(geometry.normal, 1, 3);
    addAttribute(geometry.uv, 2, 2);
    if (geometry.indices) {
      entry.indexBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, entry.indexBuffer);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geometry.indices, gl.STATIC_DRAW);
    }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.geometryCache.set(geometry, entry);
    this.gpuGeometries.push(entry);
    return entry;
  }

  _drawGeometry(entry) {
    const gl = this.gl;
    gl.bindVertexArray(entry.vao);
    if (entry.indexCount) {
      gl.drawElements(gl.TRIANGLES, entry.indexCount, entry.indexType, 0);
    } else {
      gl.drawArrays(gl.TRIANGLES, 0, entry.vertexCount);
    }
    gl.bindVertexArray(null);
    this.info.drawCalls++;
  }

  _getParticleSystem(system) {
    const cached = this.particleCache.get(system);
    if (cached) return cached;
    const gl = this.gl;
    const entry = { vao: gl.createVertexArray(), buffers: [], count: system.count };
    gl.bindVertexArray(entry.vao);
    const addAttribute = (data, location, size) => {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
      entry.buffers.push(buffer);
    };
    addAttribute(system.position, 0, 3);
    addAttribute(system.seeds, 1, 3);
    addAttribute(system.size, 2, 1);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.particleCache.set(system, entry);
    this.gpuParticleSystems.push(entry);
    return entry;
  }

  _drawFullscreen() {
    const gl = this.gl;
    gl.bindVertexArray(this.fullscreenVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    this.info.drawCalls++;
  }

  _fitShadowCamera(scene) {
    const light = scene.directionalLight;
    const sphere = scene.computeShadowSphere() || { center: new Vec3(0, 1, 0), radius: 6 };
    const radius = Math.max(sphere.radius * 1.08, 4);
    const dir = light.direction;
    const eye = sphere.center.sub(dir.scale(radius * 2.2));
    const up = Math.abs(dir.y) > 0.95 ? new Vec3(0, 0, 1) : new Vec3(0, 1, 0);
    const view = Mat4.lookAt(eye, sphere.center, up);
    const projection = Mat4.ortho(
      -radius,
      radius,
      -radius,
      radius,
      0.1,
      radius * 4.5
    );
    const viewProjection = projection.multiply(view);
    this.lightFrustum.setFromMatrix(viewProjection);
    this.shadowMatrix = viewProjection;
    return viewProjection;
  }

  _renderShadowPass(scene) {
    const gl = this.gl;
    const light = scene.directionalLight;
    if (!this.options.shadows || !light || !light.castShadow) {
      this.info.shadowPass = false;
      return;
    }

    const viewProjection = this._fitShadowCamera(scene);
    const shader = this.programs.shadow.use();
    shader.mat4('uLightViewProjection', viewProjection);

    this.shadowMap.bind();
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 3.0);

    scene.traverseMeshes((mesh) => {
      if (!mesh.castShadow) return;
      if (mesh.frustumCulled) {
        const sphere = mesh.getWorldBoundingSphere();
        if (!this.lightFrustum.intersectsSphere(sphere.center, sphere.radius)) {
          return;
        }
      }
      shader.mat4('uModel', mesh.worldMatrix);
      this._drawGeometry(this._getGeometry(mesh.geometry));
      this.info.triangles += mesh.geometry.triangleCount;
    });

    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.info.shadowPass = true;
  }

  _renderSky(scene, camera, time) {
    const gl = this.gl;
    const env = scene.environment;
    const light = scene.directionalLight;
    const shader = this.programs.sky.use();
    shader.mat4('uInverseViewProjection', camera.inverseViewProjection);
    shader.vec3('uCameraPosition', camera.position);
    shader.vec3('uSkyTop', env.skyTop);
    shader.vec3('uSkyHorizon', env.skyHorizon);
    shader.vec3('uGroundColor', env.groundColor);
    shader.vec3(
      'uSunDirection',
      light ? light.direction : new Vec3(-0.4, -1, -0.3)
    );
    shader.vec3(
      'uSunColor',
      light ? light.color.scale(clamp(light.intensity * 0.55, 0.5, 2)) : new Vec3(1, 1, 1)
    );
    shader.float('uTime', time);

    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    this._drawFullscreen();
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
  }

  _renderMeshes(scene, camera, shadowsEnabled) {
    const gl = this.gl;
    const shader = this.programs.pbr.use();
    const env = scene.environment;
    const light = scene.directionalLight;

    shader.mat4('uViewProjection', camera.viewProjection);
    shader.vec3('uCameraPosition', camera.position);

    if (light) {
      shader.vec3('uSunDirection', light.direction);
      shader.vec3('uSunColor', light.colorScaled);
    } else {
      shader.vec3('uSunDirection', new Vec3(-0.4, -1, -0.3));
      shader.vec3('uSunColor', new Vec3(0, 0, 0));
    }

    const pointLights = scene.pointLights.filter((l) => l.enabled).slice(0, MAX_POINT_LIGHTS);
    shader.int('uPointCount', pointLights.length);
    for (let i = 0; i < pointLights.length; i++) {
      shader.vec3(`uPointPositions[${i}]`, pointLights[i].position);
      shader.vec3(`uPointColors[${i}]`, pointLights[i].colorScaled);
      shader.float(`uPointRanges[${i}]`, pointLights[i].range);
    }

    shader.vec3('uAmbientSky', env.ambientSky);
    shader.vec3('uAmbientGround', env.ambientGround);
    shader.vec3('uSkyTop', env.skyTop);
    shader.vec3('uSkyHorizon', env.skyHorizon);
    shader.vec3('uFogColor', env.fogColor);
    shader.float('uFogDensity', env.fogDensity);
    shader.int('uShadowMap', 0);
    shader.int('uAlbedoMap', 1);
    shader.float('uShadowEnabled', shadowsEnabled ? 1 : 0);
    shader.mat4('uShadowMatrix', this.shadowMatrix);
    shader.texture('uShadowMap', this.shadowMap.texture, 0);
    shader.texture('uAlbedoMap', this.whiteTexture, 1);

    scene.traverseMeshes((mesh) => {
      if (mesh.frustumCulled) {
        const sphere = mesh.getWorldBoundingSphere();
        if (!camera.frustum.intersectsSphere(sphere.center, sphere.radius)) {
          return;
        }
      }
      const material = mesh.material;
      shader.mat4('uModel', mesh.worldMatrix);
      shader.mat3('uNormalMatrix', mesh.worldMatrix.toNormalMatrix(this._normalMatrix));
      shader.vec3('uBaseColor', material.color);
      shader.float('uMetalness', material.metalness);
      shader.float('uRoughness', material.roughness);
      shader.vec3('uEmissive', material.emissive);
      shader.int('uHasAlbedoMap', material.map ? 1 : 0);
      shader.vec2('uUvScale', material.uvScale[0], material.uvScale[1]);
      shader.texture('uAlbedoMap', material.map || this.whiteTexture, 1);
      this._drawGeometry(this._getGeometry(mesh.geometry));
      this.info.triangles += mesh.geometry.triangleCount;
    });
  }

  _renderParticles(scene, camera, time) {
    if (!scene.particles.length) return;
    const gl = this.gl;
    const shader = this.programs.particles.use();
    shader.mat4('uView', camera.viewMatrix);
    shader.mat4('uViewProjection', camera.viewProjection);
    shader.float('uTime', time);
    shader.float('uPixelRatio', this.pixelRatio * this.internalScale);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);

    for (const system of scene.particles) {
      if (!system.visible) continue;
      shader.vec3('uColorA', system.colorA);
      shader.vec3('uColorB', system.colorB);
      const entry = this._getParticleSystem(system);
      gl.bindVertexArray(entry.vao);
      gl.drawArrays(gl.POINTS, 0, entry.count);
      gl.bindVertexArray(null);
      this.info.drawCalls++;
      this.info.points += entry.count;
    }

    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
  }

  _renderBloom(scene) {
    const gl = this.gl;
    const env = scene.environment;
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);

    this.bloomA.bind();
    const bright = this.programs.brightness.use();
    bright.texture('uSource', this.sceneFramebuffer.texture, 0);
    bright.float('uThreshold', env.bloomThreshold);
    bright.float('uKnee', env.bloomKnee);
    this._drawFullscreen();

    const blur = this.programs.blur.use();
    const texelX = 1 / this.bloomA.width;
    const texelY = 1 / this.bloomA.height;
    const passes = [
      [this.bloomA, this.bloomB, texelX, 0],
      [this.bloomB, this.bloomA, 0, texelY],
      [this.bloomA, this.bloomB, texelX * 2, 0],
      [this.bloomB, this.bloomA, 0, texelY * 2],
    ];
    for (const [source, target, dx, dy] of passes) {
      target.bind();
      blur.use();
      blur.texture('uSource', source.texture, 0);
      blur.vec2('uDirection', dx, dy);
      this._drawFullscreen();
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
  }

  _renderTonemap(scene, time) {
    const gl = this.gl;
    const env = scene.environment;
    const useBloom = this.options.bloom;
    const shader = this.programs.tonemap.use();
    shader.texture('uScene', this.sceneFramebuffer.texture, 0);
    shader.texture('uBloom', this.bloomA.texture, 1);
    shader.vec2('uSceneTexel', 1 / this.sceneFramebuffer.width, 1 / this.sceneFramebuffer.height);
    shader.vec2('uResolution', this.canvas.width, this.canvas.height);
    shader.float('uExposure', env.exposure);
    shader.float('uBloomStrength', useBloom ? env.bloomStrength : 0);
    shader.float('uVignette', env.vignette);
    shader.float('uGrain', env.grain);
    shader.float('uTime', time);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    this._drawFullscreen();

    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
  }

  render(scene, camera, time = 0) {
    if (this.contextLost) return;
    const gl = this.gl;
    this.info.drawCalls = 0;
    this.info.triangles = 0;
    this.info.points = 0;

    scene.updateWorldMatrix();
    const shadowsEnabled = Boolean(
      this.options.shadows && scene.directionalLight && scene.directionalLight.castShadow
    );

    this._renderShadowPass(scene);

    this.sceneFramebuffer.bind();
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    this._renderSky(scene, camera, time);
    this._renderMeshes(scene, camera, shadowsEnabled);
    this._renderParticles(scene, camera, time);

    if (this.options.bloom) {
      this._renderBloom(scene);
    }
    this._renderTonemap(scene, time);
  }

  dispose() {
    const gl = this.gl;
    this._disposeTargets();
    this.shadowMap.dispose();
    for (const program of Object.values(this.programs)) program.dispose();
    for (const entry of this.gpuGeometries) {
      gl.deleteVertexArray(entry.vao);
      for (const buffer of entry.buffers) gl.deleteBuffer(buffer);
      if (entry.indexBuffer) gl.deleteBuffer(entry.indexBuffer);
    }
    for (const entry of this.gpuParticleSystems) {
      gl.deleteVertexArray(entry.vao);
      for (const buffer of entry.buffers) gl.deleteBuffer(buffer);
    }
    gl.deleteTexture(this.whiteTexture);
    gl.deleteVertexArray(this.fullscreenVao);
  }
}

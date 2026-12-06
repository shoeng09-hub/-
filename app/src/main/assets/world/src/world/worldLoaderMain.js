import { Renderer } from '../engine/renderer.js';
import { Camera } from '../engine/camera.js';
import { OrbitControls } from '../engine/orbit-controls.js';
import { Scene, DirectionalLight, PointLight } from '../engine/node.js';
import { Vec3 } from '../core/math.js';
import { hexToLinear } from '../core/color.js';
import { WorldLoader } from './worldLoader.js';
import { WorldLabelLayer } from './worldLabels.js';

const canvas = document.getElementById('viewport');
const loading = document.getElementById('loading');
const errorPanel = document.getElementById('error-panel');
const errorTitle = errorPanel.querySelector('h2');
const errorMessage = document.getElementById('error-message');
const panel = document.getElementById('world-panel-content');

function showFatal(title, message) {
  if (loading) {
    loading.classList.add('is-hidden');
    loading.hidden = true;
    loading.setAttribute('aria-hidden', 'true');
  }
  if (errorTitle) errorTitle.textContent = title;
  if (errorMessage) errorMessage.textContent = message;
  if (errorPanel) errorPanel.hidden = false;
}

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const params = new URLSearchParams(window.location.search);
const lowQuality = params.get('quality') === 'low';
const worldUrl = params.get('world') || './world-data.json';

let renderer;
try {
  renderer = new Renderer(canvas, {
    shadowMapSize: lowQuality ? 1024 : 1536,
    supersample: lowQuality ? 1 : 1.25,
  });
} catch (error) {
  console.error(error);
  showFatal('无法启动 WebGL2', error?.message || String(error));
}

if (renderer) {
  boot(renderer).catch((error) => {
    console.error(error);
    try {
      renderer.dispose();
    } catch (ignored) {
    }
    showFatal('世界数据载入失败', error?.message || String(error));
  });
}

async function boot(rendererInstance) {
  const scene = new Scene('ai-world');
  scene.environment.skyTop = hexToLinear('#050b15');
  scene.environment.skyHorizon = hexToLinear('#1d3b4b');
  scene.environment.groundColor = hexToLinear('#05080c');
  scene.environment.ambientSky = hexToLinear('#7e9eb8').scale(0.34);
  scene.environment.ambientGround = hexToLinear('#171d24').scale(0.55);
  scene.environment.fogColor = hexToLinear('#0d1b24');
  scene.environment.fogDensity = 0.0042;
  scene.environment.exposure = 1.05;
  scene.environment.bloomStrength = 0.72;
  scene.environment.bloomThreshold = 1.05;
  scene.environment.bloomKnee = 0.42;
  scene.environment.vignette = 0.36;
  scene.environment.grain = 0.01;

  scene.setDirectionalLight(new DirectionalLight({
    direction: new Vec3(0.42, -0.82, -0.3),
    color: '#ffdcb4',
    intensity: 3.1,
    castShadow: true,
  }));
  scene.addPointLight(new PointLight({
    position: new Vec3(0, 26, 0),
    color: '#69c9ff',
    intensity: 7,
    range: 70,
  }));

  const cameraTarget = new Vec3(0, 5, 0);
  const camera = new Camera({
    fov: 42,
    near: 0.2,
    far: 500,
    position: new Vec3(42, 32, 52),
    target: cameraTarget,
  });
  const controls = new OrbitControls(camera, canvas, {
    target: cameraTarget,
    minRadius: 12,
    maxRadius: 180,
    minPolar: 0.18,
    maxPolar: Math.PI / 2 - 0.04,
    autoRotate: !reduceMotion,
    autoRotateSpeed: 0.04,
    damping: 4,
  });

  const storyTitle = document.getElementById('world-story-title');
  const storyText = document.getElementById('world-story-text');
  const storySync = document.getElementById('world-story-sync');
  const setStory = (title, text) => {
    if (storyTitle) storyTitle.textContent = title;
    if (storyText) storyText.textContent = text;
  };
  const setSync = (chapter) => {
    if (!storySync) return;
    const n = Number(chapter) || 0;
    storySync.textContent = n > 0 ? `截至第 ${n} 章` : '尚未标注章节';
  };

  let loader;
  const labelLayer = new WorldLabelLayer(
    document.getElementById('world-labels'),
    (spec) => {
      if (spec.house && loader) loader.focusHouse(spec.house);
    }
  );
  loader = new WorldLoader({
    scene,
    camera,
    controls,
    panel,
    labelLayer,
    onFocus: (event, marker) => {
      const time = Number(event.time);
      const timeLabel = Number.isFinite(time)
        ? `T+${String(Math.round(time)).padStart(3, '0')}`
        : '事件';
      setStory(
        `${timeLabel} · ${event.title || marker.id}`,
        `${event.placeName || '未知地点'}｜${marker.typeLabel}｜${event.description || '暂无事件简介。'}`
      );
      console.info('[WorldLoader] focus', {
        id: marker.id,
        title: event.title,
        target: [marker.x, marker.surfaceY, marker.z],
      });
    },
    onHouseFocus: (house) => {
      setStory(
        `${house.placeName} · ${house.owner}家`,
        `这里是 ${house.placeName} 中 ${house.owner} 的房子。`
      );
    },
  });

  let world;
  if (worldUrl === 'local' || worldUrl === 'localStorage') {
    const raw = localStorage.getItem('aiWorldJson');
    if (!raw) throw new Error('没有找到剧情页保存的世界 JSON');
    world = loader.load(JSON.parse(raw));
  } else {
    try {
      world = await loader.loadFromUrl(worldUrl);
    } catch (error) {
      // App 内置页面有 world-data.json；普通浏览器打开时回退到示例世界。
      if (worldUrl === './src/world/sample-world.json') throw error;
      console.warn('[WorldLoader] dynamic world unavailable, fallback to sample', error);
      world = await loader.loadFromUrl('./src/world/sample-world.json');
    }
  }

  setSync(world.throughChapter);
  setStory(world.worldName, world.story || '这是一个由 AI 生成的世界。');

  const worldPanel = document.querySelector('.world-panel');
  const collapseButton = document.getElementById('world-collapse');
  if (worldPanel && collapseButton) {
    collapseButton.addEventListener('click', () => {
      const collapsed = worldPanel.classList.toggle('is-collapsed');
      collapseButton.textContent = collapsed ? '⌄' : '⌃';
      collapseButton.setAttribute('aria-expanded', String(!collapsed));
    });
  }

  const resetButton = document.getElementById('world-reset');
  if (resetButton) {
    resetButton.addEventListener('click', () => {
      loader.selected = null;
      loader.selectedHouse = null;
      loader.fly = null;
      controls.autoRotate = !reduceMotion;
      controls.reset();
      loader.renderPanel();
      setStory(world.worldName, world.story || '这是一个由 AI 生成的世界。');
    });
  }

  const setSize = () => {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    rendererInstance.resize(width, height, dpr);
    camera.fov = width / height < 0.7 ? 48 : 42;
    camera.setAspect(width / height);
    camera.update();
  };

  window.addEventListener('resize', setSize);
  setSize();

  let paused = false;
  let time = 0;
  let last = performance.now();
  let firstFrame = true;

  window.addEventListener('keydown', (event) => {
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') {
      return;
    }
    if (event.code === 'Space') {
      event.preventDefault();
      paused = !paused;
    }
  });

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    showFatal('图形上下文丢失', 'GPU 上下文被系统回收，页面恢复后将重新加载。');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    window.location.reload();
  });

  const frame = (now) => {
    const rawDt = (now - last) / 1000;
    const dt = Math.min(Math.max(rawDt, 0), 0.05);
    last = now;
    if (!paused) time += dt;

    loader.update(dt);
    controls.update(dt);
    loader.updateLabels(window.innerWidth, window.innerHeight);
    rendererInstance.render(scene, camera, time);

    if (firstFrame) {
      firstFrame = false;
      if (loading) {
        loading.classList.add('is-hidden');
        loading.setAttribute('aria-hidden', 'true');
        window.setTimeout(() => {
          loading.hidden = true;
        }, 900);
      }
      requestAnimationFrame(() => document.body.classList.add('is-ready'));
    }
    requestAnimationFrame(frame);
  };

  window.world = {
    renderer: rendererInstance,
    scene,
    camera,
    controls,
    loader,
    focusEvent: (key) => loader.focusEvent(key),
  };

  requestAnimationFrame(frame);
}

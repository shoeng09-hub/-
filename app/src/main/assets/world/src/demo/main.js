import { Renderer } from '../engine/renderer.js';
import { Camera } from '../engine/camera.js';
import { OrbitControls } from '../engine/orbit-controls.js';
import { Vec3 } from '../core/math.js';
import { createShowcase, animateShowcase } from './scene.js';

const canvas = document.getElementById('viewport');
const loading = document.getElementById('loading');
const errorPanel = document.getElementById('error-panel');
const errorTitle = errorPanel.querySelector('h2');
const errorMessage = document.getElementById('error-message');
const statsEls = {
  fps: document.getElementById('stat-fps'),
  ms: document.getElementById('stat-ms'),
  draws: document.getElementById('stat-draws'),
  tris: document.getElementById('stat-tris'),
  resolution: document.getElementById('render-res'),
};

const compactNumber = (value) => {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(Math.round(value));
};

function showFatal(title, message) {
  loading.classList.add('is-hidden');
  loading.hidden = true;
  loading.setAttribute('aria-hidden', 'true');
  errorTitle.textContent = title;
  errorMessage.textContent = message;
  errorPanel.hidden = false;
}

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const params = new URLSearchParams(window.location.search);
const lowQuality = params.get('quality') === 'low';

let renderer;
try {
  renderer = new Renderer(canvas, {
    shadowMapSize: lowQuality ? 1024 : 2048,
    supersample: lowQuality ? 1 : 1.35,
  });
} catch (error) {
  console.error(error);
  showFatal('无法启动 WebGL2', error?.message || String(error));
}

if (renderer) boot(renderer);

function boot(rendererInstance) {
  let showcase;
  try {
    showcase = createShowcase(rendererInstance.gl);
  } catch (error) {
    console.error(error);
    rendererInstance.dispose();
    showFatal('场景构建失败', error?.message || String(error));
    return;
  }

  const scene = showcase.scene;
  if (lowQuality) rendererInstance.options.bloom = false;

  const camera = new Camera({
    fov: 40,
    near: 0.1,
    far: 240,
    position: new Vec3(9.5, 7.3, 14.3),
    target: showcase.cameraTarget,
  });

  const controls = new OrbitControls(camera, canvas, {
    target: showcase.cameraTarget,
    minRadius: 6,
    maxRadius: 32,
    minPolar: 0.22,
    maxPolar: Math.PI / 2 - 0.05,
    autoRotate: !reduceMotion,
    autoRotateSpeed: 0.05,
    damping: 6,
  });

  let paused = false;
  let time = 0;
  let last = performance.now();
  let statTimer = 0;
  let frameCount = 0;
  let firstFrame = true;

  const setSize = () => {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    rendererInstance.resize(width, height, dpr);
    camera.fov = width / height < 0.7 ? 48 : 40;
    camera.setAspect(width / height);
    camera.update();
    statsEls.resolution.textContent = `${rendererInstance.renderWidth}×${rendererInstance.renderHeight}`;
  };

  try {
    setSize();
  } catch (error) {
    console.error(error);
    rendererInstance.dispose();
    showFatal('渲染目标创建失败', error?.message || String(error));
    return;
  }
  window.addEventListener('resize', setSize);

  const pauseButton = document.querySelector('[data-action="pause"]');
  const pauseIcon = pauseButton.querySelector('svg');
  const pauseLabel = pauseButton.querySelector('span');

  const actions = {
    rotate: {
      button: document.querySelector('[data-action="rotate"]'),
      isActive: () => controls.autoRotate,
      set: (value) => {
        controls.autoRotate = value;
      },
    },
    shadows: {
      button: document.querySelector('[data-action="shadows"]'),
      isActive: () => rendererInstance.options.shadows,
      set: (value) => {
        rendererInstance.options.shadows = value;
      },
    },
    bloom: {
      button: document.querySelector('[data-action="bloom"]'),
      isActive: () => rendererInstance.options.bloom,
      set: (value) => {
        rendererInstance.options.bloom = value;
      },
    },
    pause: {
      button: pauseButton,
      isActive: () => paused,
      set: (value) => {
        paused = value;
        pauseButton.setAttribute('aria-pressed', String(paused));
        pauseButton.classList.toggle('is-active', paused);
        pauseLabel.textContent = paused ? '继续' : '暂停';
        pauseButton.title = paused ? '继续动画 (Space)' : '暂停动画 (Space)';
        pauseIcon.innerHTML = paused
          ? '<path d="M9 6l9 6-9 6z" />'
          : '<path d="M9 6v12M15 6v12" />';
      },
    },
    reset: {
      button: document.querySelector('[data-action="reset"]'),
      run: () => controls.reset(),
    },
  };

  const syncAction = (name) => {
    const action = actions[name];
    if (!action || !action.isActive) return;
    const active = action.isActive();
    action.button.classList.toggle('is-active', active);
    action.button.setAttribute('aria-pressed', String(active));
  };

  for (const [name, action] of Object.entries(actions)) {
    action.button.addEventListener('click', () => {
      if (name === 'reset') {
        action.run();
        return;
      }
      action.set(!action.isActive());
      syncAction(name);
    });
    syncAction(name);
  }

  window.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') {
      return;
    }
    if (event.repeat) return;
    const key = event.key.toLowerCase();
    if (event.code === 'Space') {
      event.preventDefault();
      actions.pause.set(!paused);
    } else if (key === 'a') {
      actions.rotate.set(!controls.autoRotate);
      syncAction('rotate');
    } else if (key === 's') {
      actions.shadows.set(!rendererInstance.options.shadows);
      syncAction('shadows');
    } else if (key === 'b') {
      actions.bloom.set(!rendererInstance.options.bloom);
      syncAction('bloom');
    } else if (key === 'r') {
      controls.reset();
    } else if (key === 'h') {
      document.body.classList.toggle('ui-hidden');
    }
  });

  document.addEventListener('visibilitychange', () => {
    last = performance.now();
  });

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    showFatal('图形上下文丢失', 'GPU 上下文被系统回收，恢复后将自动重新加载场景。');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    window.location.reload();
  });

  const frame = (now) => {
    const rawDt = (now - last) / 1000;
    const dt = Math.min(Math.max(rawDt, 0), 0.05);
    last = now;

    if (!paused) time += dt;
    animateShowcase(showcase, time);
    controls.update(dt);
    rendererInstance.render(scene, camera, time);

    frameCount++;
    statTimer += Math.min(rawDt, 0.5);
    if (statTimer >= 0.4) {
      const fps = frameCount / statTimer;
      statsEls.fps.textContent = String(Math.round(fps));
      statsEls.ms.textContent = (1000 / Math.max(fps, 1)).toFixed(1);
      statsEls.draws.textContent = String(rendererInstance.info.drawCalls);
      statsEls.tris.textContent = compactNumber(rendererInstance.info.triangles);
      statTimer = 0;
      frameCount = 0;
    }

    if (firstFrame) {
      firstFrame = false;
      loading.classList.add('is-hidden');
      loading.setAttribute('aria-hidden', 'true');
      window.setTimeout(() => {
        loading.hidden = true;
      }, 950);
      requestAnimationFrame(() => document.body.classList.add('is-ready'));
    }

    requestAnimationFrame(frame);
  };

  window.aurora = { renderer: rendererInstance, scene, camera, controls, showcase };
  requestAnimationFrame(frame);
}

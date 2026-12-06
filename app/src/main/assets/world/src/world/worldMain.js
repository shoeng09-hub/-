import { Renderer } from '../engine/renderer.js';
import { Camera } from '../engine/camera.js';
import { OrbitControls } from '../engine/orbit-controls.js';
import { Scene, Mesh, Node, DirectionalLight, PointLight } from '../engine/node.js';
import { Material } from '../engine/material.js';
import { BufferGeometry } from '../engine/geometry.js';
import { sphere, cylinder, torus, plane } from '../engine/primitives.js';
import { Vec3 } from '../core/math.js';
import { hexToLinear } from '../core/color.js';
import { generateTerrain, terrainMaterialPreset } from './mapGenerator.js';
import { addWorldScenery, addEventRoutes } from './worldDecor.js';
import { buildWorldPlaces } from './worldPlaces.js';
import { WorldLabelLayer } from './worldLabels.js';
import { parseWorldJson } from './worldLoader.js';
import { WORLD_EVENTS, EVENT_TYPES, WORLD_META } from './events.js';

const canvas = document.getElementById('viewport');
const loading = document.getElementById('loading');
const errorPanel = document.getElementById('error-panel');
const errorTitle = errorPanel.querySelector('h2');
const errorMessage = document.getElementById('error-message');
const timelineInput = document.getElementById('world-time');
const timelineLabel = document.getElementById('world-time-label');
const eventCount = document.getElementById('world-event-count');
const eventList = document.getElementById('world-events');
const worldPanel = document.querySelector('.world-panel');
const collapseButton = document.getElementById('world-collapse');
const resetButton = document.getElementById('world-reset');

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
const fallbackSeed = Number(params.get('seed') || 20261128) >>> 0;
const fallbackTerrain = params.get('terrain') || 'mountains';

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
    showFatal('世界地图构建失败', error?.message || String(error));
  });
}

/** 时间轴版优先读取当前剧情生成的世界；没有时回退到示例世界。 */
async function loadTimelineWorld() {
  const explicit = params.get('world');
  const urls = explicit ? [explicit, './world-data.json'] : ['./world-data.json'];
  for (const url of urls) {
    try {
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok) continue;
      return parseWorldJson(await response.json());
    } catch (error) {
      console.warn('[WorldTimeline] load failed', url, error);
    }
  }
  return parseWorldJson({
    worldName: WORLD_META.name,
    story: WORLD_META.story,
    seed: fallbackSeed,
    terrainType: fallbackTerrain,
    events: WORLD_EVENTS,
  });
}

async function boot(rendererInstance) {
  const worldSpec = await loadTimelineWorld();
  const storyEvents = worldSpec.events;
  const scene = new Scene('world-map');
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

  const sun = new DirectionalLight({
    direction: new Vec3(0.42, -0.82, -0.3),
    color: '#ffdcb4',
    intensity: 3.1,
    castShadow: true,
  });
  scene.setDirectionalLight(sun);

  scene.addPointLight(new PointLight({
    position: new Vec3(0, 26, 0),
    color: '#69c9ff',
    intensity: 7,
    range: 70,
  }));

  // --- Terrain -------------------------------------------------------------
  const terrainData = generateTerrain({
    terrainType: worldSpec.terrainType,
    seed: worldSpec.seed,
    width: worldSpec.width,
    depth: worldSpec.depth,
    segments: lowQuality ? Math.min(worldSpec.segments, 96) : worldSpec.segments,
    heightScale: worldSpec.heightScale,
    baseHeight: worldSpec.baseHeight,
    waterLevel: worldSpec.waterLevel,
  });

  const terrainPreset = terrainMaterialPreset(terrainData.terrainType);
  const terrainMesh = new Mesh(
    new BufferGeometry(terrainData.toBufferGeometryData()),
    new Material({
      name: 'world-terrain',
      ...terrainPreset,
    }),
    {
      name: 'world-terrain',
      castShadow: !lowQuality,
      receiveShadow: true,
    }
  );
  scene.add(terrainMesh);

  // 海洋地形额外铺一层水面，事件点会浮在水面之上。
  if (terrainData.terrainType === 'ocean') {
    const water = new Mesh(
      plane(terrainData.width, terrainData.depth, 1, 1),
      new Material({
        name: 'ocean-water',
        color: '#123d52',
        roughness: 0.18,
        metalness: 0.12,
      }),
      { name: 'ocean-water', castShadow: false, receiveShadow: false }
    );
    water.position.y = terrainData.waterLevel;
    scene.add(water);
  }

  // --- Event markers -------------------------------------------------------
  const markerRoot = new Node('world-events');
  scene.add(markerRoot);

  const markers = storyEvents.map((event, index) => {
    const type = EVENT_TYPES[event.type] || EVENT_TYPES.nature;
    const eventX = Number(
      event.x ?? event.position?.x ?? event.position?.[0] ?? event.coord?.[0] ?? 0
    );
    const eventZ = Number(
      event.z ?? event.position?.z ?? event.position?.[2] ?? event.coord?.[2] ?? 0
    );
    const providedY = Number(
      event.y ?? event.position?.y ?? event.position?.[1] ?? event.coord?.[1]
    );
    const surfaceY = Number.isFinite(providedY)
      ? providedY
      : Math.max(
          terrainData.sampleHeight(eventX, eventZ),
          terrainData.waterLevel + 0.1
        );

    const group = new Node(`event-${event.id}`);
    group.position.set(eventX, surfaceY, eventZ);

    const beam = new Mesh(
      cylinder(0.055, 0.055, 5.2, 8),
      new Material({
        name: `beam-${event.id}`,
        color: '#081111',
        emissive: type.color,
        emissiveIntensity: 2.0,
        roughness: 0.4,
        metalness: 0.15,
      }),
      { name: `beam-${event.id}`, castShadow: false, receiveShadow: false }
    );
    beam.position.y = 2.6;
    group.add(beam);

    const orb = new Mesh(
      sphere(0.28, 18, 12),
      new Material({
        name: `orb-${event.id}`,
        color: '#0a1113',
        emissive: type.color,
        emissiveIntensity: 4.2,
        roughness: 0.22,
        metalness: 0.3,
      }),
      { name: `orb-${event.id}`, castShadow: false, receiveShadow: false }
    );
    orb.position.y = 5.35;
    group.add(orb);

    const ring = new Mesh(
      torus(0.68, 0.022, 8, 48),
      new Material({
        name: `ring-${event.id}`,
        color: '#0a1113',
        emissive: type.color,
        emissiveIntensity: 2.8,
        roughness: 0.35,
        metalness: 0.1,
      }),
      { name: `ring-${event.id}`, castShadow: false, receiveShadow: false }
    );
    ring.position.y = 0.14;
    ring.setRotationEuler(Math.PI / 2, 0, 0);
    group.add(ring);

    markerRoot.add(group);

    return {
      event,
      type,
      x: eventX,
      z: eventZ,
      group,
      beam,
      orb,
      ring,
      phase: index * 0.73,
      surfaceY,
    };
  });

  // 场景补充：树、岩石、空气粒子，以及按时间连接事件的发光路线。
  addWorldScenery(scene, terrainData, {
    seed: worldSpec.seed,
    trees: lowQuality ? 14 : 22,
    rocks: lowQuality ? 7 : 12,
  });
  addEventRoutes(scene, markers, terrainData);

  const places = buildWorldPlaces(scene, terrainData, storyEvents, { seed: worldSpec.seed });
  const houses = places.houses;
  const labelLayer = new WorldLabelLayer(
    document.getElementById('world-labels'),
    (spec) => {
      if (spec.house) focusHouse(spec.house);
    }
  );
  labelLayer.setLabels(places.labels);

  const storyTitle = document.getElementById('world-story-title');
  const storyText = document.getElementById('world-story-text');
  if (storyTitle) storyTitle.textContent = worldSpec.worldName;
  if (storyText) storyText.textContent = worldSpec.story || '这是一个由 AI 生成的世界。';

  const panelTitle = document.getElementById('world-panel-title');
  const panelSubtitle = document.getElementById('world-subtitle');
  if (panelTitle) panelTitle.textContent = worldSpec.worldName;
  if (panelSubtitle) {
    const through = Number(worldSpec.throughChapter) || 0;
    const chapterLabel = through > 0 ? `截至第 ${through} 章` : '尚未标注章节';
    panelSubtitle.textContent = `${worldSpec.terrainType} · ${chapterLabel} · 拖动时间轴查看剧情事件`;
  }

  // --- Camera & controls ---------------------------------------------------
  const cameraTarget = new Vec3(0, terrainData.terrainType === 'ocean' ? 3 : 5, 0);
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

  const maxTimeline = Math.max(
    100,
    ...storyEvents.map((event) => Number(event.time) || 0)
  );
  timelineInput.max = String(Math.ceil(maxTimeline));
  timelineInput.value = timelineInput.max;

  let currentTime = Number(timelineInput.value);
  let selected = null;
  let selectedHouse = null;
  let time = 0;
  let paused = false;
  let last = performance.now();
  let firstFrame = true;

  const formatTime = (value) => `T+${String(Math.round(value)).padStart(3, '0')}`;

  function renderStory() {
    if (!storyTitle || !storyText) return;
    if (selected) {
      const event = selected.event;
      storyTitle.textContent = `${formatTime(event.time)} · ${event.title || selected.id}`;
      storyText.textContent = `${event.placeName || '未知地点'}｜${selected.type.label}｜${event.description || '暂无事件简介。'}`;
      return;
    }
    if (selectedHouse) {
      storyTitle.textContent = `${selectedHouse.placeName} · ${selectedHouse.owner}家`;
      storyText.textContent = `这里是 ${selectedHouse.placeName} 中 ${selectedHouse.owner} 的房子。`;
      return;
    }
    storyTitle.textContent = worldSpec.worldName;
    storyText.textContent = worldSpec.story || '这是一个由 AI 生成的世界。';
  }

  function focusHouse(house) {
    selected = null;
    selectedHouse = house;
    controls.autoRotate = false;
    controls.desiredTarget.copy(new Vec3(
      house.x,
      house.y + house.height + house.roofHeight * 0.5,
      house.z
    ));
    controls.desiredRadius = 16;
    controls.desiredPhi = Math.min(controls.maxPolar, 1.08);
    renderStory();
    syncEventButtons();
  }

  function setSelected(marker) {
    selected = marker;
    selectedHouse = null;
    if (!marker) {
      renderStory();
      syncEventButtons();
      return;
    }
    const target = new Vec3(
      marker.x,
      marker.surfaceY + 2.6,
      marker.z
    );
    controls.autoRotate = false;
    controls.desiredTarget.copy(target);
    controls.desiredRadius = 24;
    controls.desiredPhi = Math.min(controls.maxPolar, 1.02);
    renderStory();
    syncEventButtons();
  }

  function syncEventButtons() {
    if (!eventList) return;
    const activeId = selected ? selected.id : null;
    for (const button of eventList.querySelectorAll('.world-event')) {
      button.classList.toggle('is-active', button.dataset.eventId === activeId);
    }
  }

  function renderTimeline() {
    const visible = storyEvents.filter((event) => event.time <= currentTime + 1e-6);
    const visibleIds = new Set(visible.map((event) => event.id));

    for (const marker of markers) {
      marker.group.visible = visibleIds.has(marker.event.id);
    }
    if (selected && !visibleIds.has(selected.event.id)) {
      selected = null;
    }

    eventList.textContent = '';
    if (visible.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'world-empty';
      empty.textContent = '当前时间还没有事件，拖动时间轴往后看看。';
      eventList.appendChild(empty);
    } else {
      for (const marker of markers) {
        if (!visibleIds.has(marker.event.id)) continue;
        const event = marker.event;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'world-event' + (selected === marker ? ' is-active' : '');
        button.dataset.eventId = event.id;

        const timeEl = document.createElement('span');
        timeEl.className = 'world-event-time';
        timeEl.textContent = formatTime(event.time);

        const titleEl = document.createElement('span');
        titleEl.className = 'world-event-title';
        titleEl.textContent = event.title;

        const typeEl = document.createElement('span');
        typeEl.className = 'world-event-type';
        typeEl.textContent = marker.type.label;

        button.append(timeEl, titleEl, typeEl);
        button.addEventListener('click', () => {
          setSelected(marker);
        });
        eventList.appendChild(button);
      }
    }

    timelineLabel.textContent = `${formatTime(currentTime)} / ${formatTime(maxTimeline)}`;
    eventCount.textContent = `可见 ${visible.length} / ${storyEvents.length} 个事件`;
    renderStory();
    console.info('[WorldTimeline]', {
      time: currentTime,
      visible: visible.map((event) => `${event.id}:${event.title}`),
    });
  }

  timelineInput.addEventListener('input', () => {
    currentTime = Number(timelineInput.value);
    renderTimeline();
  });
  timelineInput.addEventListener('change', renderTimeline);

  if (worldPanel && collapseButton) {
    collapseButton.addEventListener('click', () => {
      const collapsed = worldPanel.classList.toggle('is-collapsed');
      collapseButton.textContent = collapsed ? '⌄' : '⌃';
      collapseButton.setAttribute('aria-expanded', String(!collapsed));
    });
  }

  resetButton.addEventListener('click', () => {
    selected = null;
    selectedHouse = null;
    controls.autoRotate = !reduceMotion;
    controls.reset();
    timelineInput.value = timelineInput.max;
    currentTime = Number(timelineInput.max);
    renderTimeline();
  });

  // --- 3D marker picking ---------------------------------------------------
  let pointerDown = null;
  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    pointerDown = {
      x: event.clientX,
      y: event.clientY,
      time: performance.now(),
    };
  });
  canvas.addEventListener('pointerup', (event) => {
    if (!pointerDown || event.button !== 0) return;
    const dx = event.clientX - pointerDown.x;
    const dy = event.clientY - pointerDown.y;
    const dt = performance.now() - pointerDown.time;
    pointerDown = null;
    if (Math.hypot(dx, dy) > 8 || dt > 500) return;
    const hit = pickEvent(event.clientX, event.clientY);
    if (hit) {
      setSelected(hit);
      return;
    }
    const house = pickHouse(event.clientX, event.clientY);
    if (house) focusHouse(house);
  });
  canvas.addEventListener('pointercancel', () => {
    pointerDown = null;
  });

  function pickEvent(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    let best = null;
    let bestDistance = 42;
    const e = camera.viewProjection.elements;

    for (const marker of markers) {
      if (!marker.group.visible) continue;
      // 光球、光柱中段、光柱底部都算事件的可点击区域。
      for (const height of [5.35, 2.6, 0.25]) {
        const x = marker.x;
        const y = marker.surfaceY + height;
        const z = marker.z;
        const w = e[3] * x + e[7] * y + e[11] * z + e[15];
        if (w <= 0) continue;
        const ndc = camera.viewProjection.transformPoint(new Vec3(x, y, z));
        if (ndc.z < -1 || ndc.z > 1) continue;
        const sx = (ndc.x * 0.5 + 0.5) * rect.width;
        const sy = (-ndc.y * 0.5 + 0.5) * rect.height;
        const distance = Math.hypot(px - sx, py - sy);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = marker;
        }
      }
    }
    return best;
  }

  function pickHouse(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    let best = null;
    let bestDistance = 32;
    const e = camera.viewProjection.elements;
    for (const house of houses) {
      const x = house.x;
      const y = house.y + house.height + house.roofHeight * 0.6;
      const z = house.z;
      const w = e[3] * x + e[7] * y + e[11] * z + e[15];
      if (w <= 0) continue;
      const ndc = camera.viewProjection.transformPoint(new Vec3(x, y, z));
      if (ndc.z < -1 || ndc.z > 1) continue;
      const sx = (ndc.x * 0.5 + 0.5) * rect.width;
      const sy = (-ndc.y * 0.5 + 0.5) * rect.height;
      const distance = Math.hypot(px - sx, py - sy);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = house;
      }
    }
    return best;
  }

  function updateMarkers(dt) {
    for (const marker of markers) {
      if (!marker.group.visible) continue;
      marker.orb.position.y = 5.35 + Math.sin(time * 1.8 + marker.phase) * 0.13;
      marker.ring.position.y = 0.14 + Math.sin(time * 1.4 + marker.phase) * 0.04;
      const active = selected === marker;
      const pulse = active ? 1.18 + Math.sin(time * 5.5) * 0.08 : 1;
      marker.group.scale.setScalar(pulse);
      marker.ring.setRotationEuler(Math.PI / 2, time * 0.18 + marker.phase, 0);
    }
  }

  function setSize() {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    rendererInstance.resize(width, height, dpr);
    camera.fov = width / height < 0.7 ? 48 : 42;
    camera.setAspect(width / height);
    camera.update();
  }

  window.addEventListener('resize', setSize);
  try {
    setSize();
  } catch (error) {
    console.error(error);
    rendererInstance.dispose();
    showFatal('渲染目标创建失败', error?.message || String(error));
    return;
  }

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

    updateMarkers(dt);
    controls.update(dt);
    labelLayer.update(camera, window.innerWidth, window.innerHeight);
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
    terrain: terrainData,
    markers,
    world: worldSpec,
    setSelected,
    renderTimeline,
  };

  renderTimeline();
  requestAnimationFrame(frame);
}

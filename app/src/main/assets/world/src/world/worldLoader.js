import { BufferGeometry } from '../engine/geometry.js';
import { Material } from '../engine/material.js';
import { Mesh, Node } from '../engine/node.js';
import { sphere, cylinder, torus, plane } from '../engine/primitives.js';
import { Vec3 } from '../core/math.js';
import { generateTerrain, terrainMaterialPreset } from './mapGenerator.js';
import { addWorldScenery, addEventRoutes } from './worldDecor.js';
import { buildWorldPlaces } from './worldPlaces.js';

const TYPE_STYLES = {
  nature: { label: '自然', color: '#6df5d4' },
  city: { label: '城邦', color: '#ffd166' },
  battle: { label: '战争', color: '#ff6b6b' },
  discovery: { label: '发现', color: '#76b7ff' },
  mystery: { label: '秘境', color: '#c792ff' },
};

function numberOr(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function eventX(event) {
  return numberOr(
    event.x ?? event.position?.x ?? event.position?.[0] ?? event.coord?.[0],
    0
  );
}

function eventZ(event) {
  return numberOr(
    event.z ?? event.position?.z ?? event.position?.[2] ?? event.coord?.[2],
    0
  );
}

function eventY(event) {
  return numberOr(
    event.y ?? event.position?.y ?? event.position?.[1] ?? event.coord?.[1],
    NaN
  );
}

/** 解析 AI 返回的世界 JSON，兼容顶层字段和嵌套的 terrain 字段。 */
export function parseWorldJson(input) {
  const raw = typeof input === 'string' ? JSON.parse(input) : (input || {});
  const nested = raw.world && typeof raw.world === 'object' ? raw.world : {};
  const terrain = typeof raw.terrain === 'object' && raw.terrain
    ? raw.terrain
    : (typeof nested.terrain === 'object' && nested.terrain ? nested.terrain : {});
  const terrainType = raw.terrainType
    ?? (typeof raw.terrain === 'string' ? raw.terrain : null)
    ?? terrain.type
    ?? nested.terrainType
    ?? 'plains';
  const seed = numberOr(raw.seed ?? terrain.seed ?? nested.seed, 12345) >>> 0;
  const worldName = raw.worldName ?? raw.name ?? raw.title ?? nested.name ?? '未命名世界';
  const events = Array.isArray(raw.events)
    ? raw.events
    : (Array.isArray(nested.events) ? nested.events : []);

  return {
    worldName: String(worldName),
    story: String(raw.story ?? raw.description ?? nested.story ?? ''),
    seed,
    terrainType: String(terrainType),
    width: numberOr(raw.width ?? terrain.width, 120),
    depth: numberOr(raw.depth ?? terrain.depth, 120),
    segments: numberOr(raw.segments ?? raw.resolution ?? terrain.segments, 128),
    heightScale: raw.heightScale ?? terrain.heightScale,
    baseHeight: raw.baseHeight ?? terrain.baseHeight,
    waterLevel: raw.waterLevel ?? terrain.waterLevel,
    throughChapter: numberOr(
      raw.throughChapter ?? raw.generatedChapter ?? nested.throughChapter,
      0
    ),
    events: events.filter((event) => event && typeof event === 'object'),
    raw,
  };
}

/**
 * 把 AI 世界 JSON 装载进 Aurora3D 场景。
 *
 * 用法：
 *   const loader = new WorldLoader({ scene, camera, controls, panel: '#world-panel' });
 *   await loader.loadFromUrl('./src/world/sample-world.json');
 *
 * 每帧：
 *   loader.update(dt);
 *   controls.update(dt);
 *   renderer.render(scene, camera, time);
 */
export class WorldLoader {
  constructor({
    scene,
    camera = null,
    controls = null,
    panel = null,
    labelLayer = null,
    onFocus = null,
    onHouseFocus = null,
  } = {}) {
    if (!scene) throw new Error('WorldLoader: scene is required');
    this.scene = scene;
    this.camera = camera;
    this.controls = controls;
    this.labelLayer = labelLayer;
    this.panel = typeof panel === 'string'
      ? (typeof document !== 'undefined' ? document.querySelector(panel) : null)
      : panel;
    this.onFocus = onFocus;
    this.onHouseFocus = onHouseFocus;

    this.world = null;
    this.markers = [];
    this.houses = [];
    this.selected = null;
    this.selectedHouse = null;
    this.fly = null;
    this.elapsed = 0;
    this._pickDown = null;

    this._onPointerDown = (event) => {
      this.fly = null;
      this._pickDown = {
        x: event.clientX,
        y: event.clientY,
        time: performance.now(),
      };
    };
    this._onPointerUp = (event) => {
      if (!this._pickDown || event.button !== 0) return;
      const dx = event.clientX - this._pickDown.x;
      const dy = event.clientY - this._pickDown.y;
      const dt = performance.now() - this._pickDown.time;
      this._pickDown = null;
      if (Math.hypot(dx, dy) > 8 || dt > 500) return;
      const eventHit = this.pickEvent(event.clientX, event.clientY);
      if (eventHit) {
        this.focusEvent(eventHit.id);
        return;
      }
      const house = this.pickHouse(event.clientX, event.clientY);
      if (house) this.focusHouse(house);
    };
    if (controls?.domElement?.addEventListener) {
      controls.domElement.addEventListener('pointerdown', this._onPointerDown, {
        passive: true,
      });
      controls.domElement.addEventListener('pointerup', this._onPointerUp, {
        passive: true,
      });
    }
  }

  /** 同步装载对象或 JSON 字符串。 */
  load(input) {
    const spec = parseWorldJson(input);
    this.clearWorld();

    const terrain = generateTerrain({
      terrainType: spec.terrainType,
      seed: spec.seed,
      width: spec.width,
      depth: spec.depth,
      segments: spec.segments,
      heightScale: spec.heightScale,
      baseHeight: spec.baseHeight,
      waterLevel: spec.waterLevel,
    });

    const terrainMesh = new Mesh(
      new BufferGeometry(terrain.toBufferGeometryData()),
      new Material({
        name: `world-${spec.seed}`,
        ...terrainMaterialPreset(terrain.terrainType),
      }),
      {
        name: 'world-terrain',
        castShadow: true,
        receiveShadow: true,
      }
    );
    this.scene.add(terrainMesh);
    this.terrainMesh = terrainMesh;

    if (terrain.terrainType === 'ocean') {
      const water = new Mesh(
        plane(terrain.width, terrain.depth, 1, 1),
        new Material({
          name: 'world-water',
          color: '#123d52',
          roughness: 0.18,
          metalness: 0.12,
        }),
        { name: 'world-water', castShadow: false, receiveShadow: false }
      );
      water.position.y = terrain.waterLevel;
      this.scene.add(water);
      this.waterMesh = water;
    }

    this.markerRoot = new Node('world-event-markers');
    this.scene.add(this.markerRoot);

    const beamGeometry = cylinder(0.055, 0.055, 5.2, 8);
    const orbGeometry = sphere(0.28, 18, 12);
    const ringGeometry = torus(0.68, 0.022, 8, 48);

    this.markers = spec.events.map((event, index) => {
      const style = TYPE_STYLES[event.type] || TYPE_STYLES.nature;
      const color = event.color || style.color;
      const x = eventX(event);
      const z = eventZ(event);
      const providedY = eventY(event);
      const surfaceY = Number.isFinite(providedY)
        ? providedY
        : Math.max(
            terrain.sampleHeight(x, z),
            terrain.waterLevel + 0.1
          );

      const group = new Node(`event-${event.id ?? index}`);
      group.position.set(x, surfaceY, z);

      const beam = new Mesh(
        beamGeometry,
        new Material({
          name: `event-beam-${index}`,
          color: '#081111',
          emissive: color,
          emissiveIntensity: 2,
          roughness: 0.4,
          metalness: 0.15,
        }),
        { name: `event-beam-${index}`, castShadow: false, receiveShadow: false }
      );
      beam.position.y = 2.6;
      group.add(beam);

      const orb = new Mesh(
        orbGeometry,
        new Material({
          name: `event-orb-${index}`,
          color: '#0a1113',
          emissive: color,
          emissiveIntensity: 4.2,
          roughness: 0.22,
          metalness: 0.3,
        }),
        { name: `event-orb-${index}`, castShadow: false, receiveShadow: false }
      );
      orb.position.y = 5.35;
      group.add(orb);

      const ring = new Mesh(
        ringGeometry,
        new Material({
          name: `event-ring-${index}`,
          color: '#0a1113',
          emissive: color,
          emissiveIntensity: 2.8,
          roughness: 0.35,
          metalness: 0.1,
        }),
        { name: `event-ring-${index}`, castShadow: false, receiveShadow: false }
      );
      ring.position.y = 0.14;
      ring.setRotationEuler(Math.PI / 2, 0, 0);
      group.add(ring);

      this.markerRoot.add(group);

      return {
        id: event.id ?? `event-${index}`,
        index,
        event,
        typeLabel: style.label,
        color,
        x,
        z,
        surfaceY,
        group,
        beam,
        orb,
        ring,
        phase: index * 0.73,
      };
    });

    // 同一份世界 JSON 也能得到完整的场景密度：树、岩石、粒子、事件路线。
    this.sceneryRoot = addWorldScenery(this.scene, terrain, {
      seed: spec.seed,
      trees: 22,
      rocks: 12,
    });
    this.routeRoot = addEventRoutes(this.scene, this.markers, terrain);

    // 按事件地点生成村落、山峰、岛屿、遗迹和观测塔，并把地名/房屋主人交给 HTML 标签层。
    const places = buildWorldPlaces(
      this.scene,
      terrain,
      this.markers.map((marker) => marker.event),
      { seed: spec.seed }
    );
    this.placeRoot = places.root;
    this.labels = places.labels;
    this.houses = places.houses || [];
    if (this.labelLayer) this.labelLayer.setLabels(this.labels);

    this.world = {
      worldName: spec.worldName,
      story: spec.story,
      seed: spec.seed,
      terrainType: terrain.terrainType,
      throughChapter: spec.throughChapter,
      terrain,
      events: spec.events,
      markers: this.markers,
      labels: this.labels,
    };
    this.renderPanel();
    return this.world;
  }

  /** 从 URL 载入 AI JSON；本地 HTTP 服务偶尔慢一拍时自动重试。 */
  async loadFromUrl(url) {
    let lastError = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const target = attempt === 0
          ? url
          : `${url}${url.includes('?') ? '&' : '?'}retry=${attempt}`;
        const response = await fetch(target, { cache: 'no-store' });
        if (!response.ok) {
          throw new Error(`无法载入世界 JSON：HTTP ${response.status}`);
        }
        return this.load(await response.json());
      } catch (error) {
        lastError = error;
        if (attempt < 2) {
          await new Promise((resolve) => setTimeout(resolve, 350));
        }
      }
    }
    const detail = lastError && lastError.message ? lastError.message : String(lastError);
    throw new Error(`世界数据载入失败（已自动重试 3 次）：${detail}`);
  }

  /** 点击事件时开始相机飞行。 */
  focusEvent(key) {
    const marker = typeof key === 'number'
      ? this.markers[key]
      : this.markers.find((item) => item.id === key || item.event.id === key);
    if (!marker) return false;

    this.selected = marker;
    this.selectedHouse = null;
    if (this.controls) {
      this.controls.autoRotate = false;
      this.fly = {
        elapsed: 0,
        duration: 1.25,
        from: this.controls.target.clone(),
        to: new Vec3(marker.x, marker.surfaceY + 2.6, marker.z),
        fromRadius: this.controls.radius,
        toRadius: 24,
        fromPhi: this.controls.phi,
        toPhi: Math.min(this.controls.maxPolar, 1.02),
      };
    }
    // 只同步选中态，不重建列表；否则点完一个事件列表会跳回顶部。
    this.syncEventButtons();
    if (this.onFocus) this.onFocus(marker.event, marker);
    return true;
  }

  /** 点击房屋：镜头飞到房子上方，并把房屋主人信息交给顶部剧情栏。 */
  focusHouse(house) {
    if (!house) return false;
    this.selected = null;
    this.selectedHouse = house;
    this.syncEventButtons();
    if (this.controls) {
      this.controls.autoRotate = false;
      this.fly = {
        elapsed: 0,
        duration: 1.0,
        from: this.controls.target.clone(),
        to: new Vec3(house.x, house.y + house.height + house.roofHeight * 0.5, house.z),
        fromRadius: this.controls.radius,
        toRadius: 16,
        fromPhi: this.controls.phi,
        toPhi: Math.min(this.controls.maxPolar, 1.08),
      };
    }
    if (this.onHouseFocus) this.onHouseFocus(house);
    return true;
  }

  /** 屏幕空间事件拾取：光球、光柱中段、光柱底部都算点击区域。 */
  pickEvent(clientX, clientY) {
    if (!this.camera || !this.controls?.domElement) return null;
    const canvas = this.controls.domElement;
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    let best = null;
    let bestDistance = 42;
    const e = this.camera.viewProjection.elements;
    for (const marker of this.markers) {
      if (!marker.group.visible) continue;
      for (const height of [5.35, 2.6, 0.25]) {
        const x = marker.x;
        const y = marker.surfaceY + height;
        const z = marker.z;
        const w = e[3] * x + e[7] * y + e[11] * z + e[15];
        if (w <= 0) continue;
        const ndc = this.camera.viewProjection.transformPoint(new Vec3(x, y, z));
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

  /** 屏幕空间房屋拾取。 */
  pickHouse(clientX, clientY) {
    if (!this.camera || !this.controls?.domElement) return null;
    const canvas = this.controls.domElement;
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    let best = null;
    let bestDistance = 32;
    const e = this.camera.viewProjection.elements;
    for (const house of this.houses) {
      const x = house.x;
      const y = house.y + house.height + house.roofHeight * 0.6;
      const z = house.z;
      const w = e[3] * x + e[7] * y + e[11] * z + e[15];
      if (w <= 0) continue;
      const ndc = this.camera.viewProjection.transformPoint(new Vec3(x, y, z));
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

  /**
   * 每帧在 controls.update(dt) 之前调用。
   * 负责相机目标/半径/俯仰角的平滑插值，以及事件点脉冲动画。
   */
  update(dt = 0) {
    this.elapsed += Math.max(0, dt);

    if (this.fly && this.controls) {
      const fly = this.fly;
      fly.elapsed += Math.max(0, dt);
      const t = Math.min(1, fly.elapsed / fly.duration);
      const ease = t * t * (3 - 2 * t);
      const target = fly.from.lerp(fly.to, ease);
      this.controls.target.copy(target);
      this.controls.desiredTarget.copy(target);
      this.controls.radius = fly.fromRadius + (fly.toRadius - fly.fromRadius) * ease;
      this.controls.desiredRadius = this.controls.radius;
      this.controls.phi = fly.fromPhi + (fly.toPhi - fly.fromPhi) * ease;
      this.controls.desiredPhi = this.controls.phi;
      if (t >= 1) this.fly = null;
    }

    for (const marker of this.markers) {
      marker.orb.position.y = 5.35 + Math.sin(this.elapsed * 1.8 + marker.phase) * 0.13;
      marker.ring.position.y = 0.14 + Math.sin(this.elapsed * 1.4 + marker.phase) * 0.04;
      marker.ring.setRotationEuler(Math.PI / 2, this.elapsed * 0.18 + marker.phase, 0);
      const active = marker === this.selected;
      marker.group.scale.setScalar(
        active ? 1.18 + Math.sin(this.elapsed * 5.5) * 0.08 : 1
      );
    }
  }

  /** 在 controls.update() 之后调用，让 HTML 地名标签跟随相机。 */
  updateLabels(width, height) {
    if (!this.labelLayer || !this.camera) return;
    this.labelLayer.update(this.camera, width, height);
  }

  /** 筛选/高亮事件；不传则恢复全部可见。 */
  setVisibleEventIds(ids) {
    const set = ids ? new Set(ids) : null;
    for (const marker of this.markers) {
      marker.group.visible = !set || set.has(marker.id);
    }
  }

  /** 只同步事件按钮的选中态，不重建列表，保证浏览下一个事件时位置不丢失。 */
  syncEventButtons() {
    const panel = this.panel;
    if (!panel) return;
    const activeId = this.selected ? this.selected.id : null;
    for (const button of panel.querySelectorAll('.world-event')) {
      button.classList.toggle('is-active', button.dataset.eventId === activeId);
    }
  }

  renderPanel() {
    const panel = this.panel;
    if (!panel) return;
    panel.textContent = '';
    if (!this.world) return;

    const head = document.createElement('div');
    head.className = 'world-panel-head';

    const kicker = document.createElement('p');
    kicker.className = 'world-kicker';
    const k1 = document.createElement('span');
    k1.textContent = 'AI World';
    const dot = document.createElement('i');
    const k2 = document.createElement('span');
    k2.textContent = 'Events';
    kicker.append(k1, dot, k2);

    const title = document.createElement('h1');
    title.textContent = this.world.worldName;

    const subtitle = document.createElement('p');
    subtitle.className = 'world-subtitle';
    const through = Number(this.world.throughChapter) || 0;
    const chapterLabel = through > 0 ? `截至第 ${through} 章` : '尚未标注章节';
    subtitle.textContent = `${this.world.terrainType} · seed ${this.world.seed} · ${chapterLabel} · ${this.markers.length} 个事件`;

    head.append(kicker, title, subtitle);
    panel.appendChild(head);

    const list = document.createElement('div');
    list.className = 'world-events';
    if (this.markers.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'world-empty';
      empty.textContent = '这个世界还没有事件。';
      list.appendChild(empty);
    } else {
      for (const marker of this.markers) {
        const event = marker.event;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'world-event' + (this.selected === marker ? ' is-active' : '');
        button.dataset.eventId = marker.id;
        if (event.description) button.title = String(event.description);

        const time = document.createElement('span');
        time.className = 'world-event-time';
        time.textContent = `T+${String(Math.round(numberOr(event.time, 0))).padStart(3, '0')}`;

        const titleEl = document.createElement('span');
        titleEl.className = 'world-event-title';
        titleEl.textContent = event.title || marker.id;

        const typeEl = document.createElement('span');
        typeEl.className = 'world-event-type';
        typeEl.textContent = marker.typeLabel;

        button.append(time, titleEl, typeEl);
        button.addEventListener('click', () => this.focusEvent(marker.id));
        list.appendChild(button);
      }
    }
    panel.appendChild(list);
  }

  clearWorld() {
    this.fly = null;
    this.selected = null;
    this.selectedHouse = null;
    if (this.waterMesh) {
      this.scene.remove(this.waterMesh);
      this.waterMesh = null;
    }
    if (this.terrainMesh) {
      this.scene.remove(this.terrainMesh);
      this.terrainMesh = null;
    }
    if (this.markerRoot) {
      this.scene.remove(this.markerRoot);
      this.markerRoot = null;
    }
    if (this.sceneryRoot) {
      const particles = this.sceneryRoot.userData?.particles;
      if (particles && Array.isArray(this.scene.particles)) {
        const index = this.scene.particles.indexOf(particles);
        if (index >= 0) this.scene.particles.splice(index, 1);
      }
      this.scene.remove(this.sceneryRoot);
      this.sceneryRoot = null;
    }
    if (this.routeRoot) {
      this.scene.remove(this.routeRoot);
      this.routeRoot = null;
    }
    if (this.placeRoot) {
      this.scene.remove(this.placeRoot);
      this.placeRoot = null;
    }
    if (this.labelLayer) this.labelLayer.clear();
    this.labels = [];
    this.houses = [];
    this.markers = [];
    this.world = null;
  }

  dispose() {
    this.clearWorld();
    if (this.controls?.domElement?.removeEventListener) {
      this.controls.domElement.removeEventListener('pointerdown', this._onPointerDown);
      this.controls.domElement.removeEventListener('pointerup', this._onPointerUp);
    }
    if (this.panel) this.panel.textContent = '';
  }
}

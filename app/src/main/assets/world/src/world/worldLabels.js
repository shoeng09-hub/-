import { Vec3 } from '../core/math.js';

/**
 * 3D 世界标签层：把世界坐标投影到屏幕，用 HTML 显示地名 / 房屋归属。
 * 不参与 WebGL 绘制，pointer-events 为 none，不会拦截相机操作。
 */
export class WorldLabelLayer {
  constructor(container, onSelect = null) {
    this.container = typeof container === 'string'
      ? (typeof document !== 'undefined' ? document.querySelector(container) : null)
      : container;
    this.onSelect = onSelect;
    this.items = [];
    this.width = 1;
    this.height = 1;
  }

  setLabels(labels) {
    this.items = [];
    if (!this.container) return;
    // 部分 Android WebView 没有 replaceChildren，用兼容写法清空。
    this.container.textContent = '';
    for (const spec of labels || []) {
      if (!spec || !spec.position) continue;
      const el = document.createElement('div');
      el.className = `world-label world-label-${spec.kind || 'place'}`;
      const dot = document.createElement('span');
      dot.className = 'world-label-dot';
      const text = document.createElement('span');
      text.className = 'world-label-text';
      text.textContent = spec.text || '';
      el.append(dot, text);
      if (spec.house || spec.onSelect) {
        el.style.pointerEvents = 'auto';
        el.style.cursor = 'pointer';
        el.addEventListener('click', (event) => {
          event.stopPropagation();
          if (spec.onSelect) spec.onSelect(spec);
          else if (this.onSelect) this.onSelect(spec);
        });
      }
      this.container.appendChild(el);
      this.items.push({
        element: el,
        position: spec.position.clone(),
        kind: spec.kind || 'place',
        maxDistance: spec.maxDistance ?? (spec.kind === 'house' ? 95 : 230),
      });
    }
  }

  update(camera, width, height) {
    if (!this.container || !camera) return;
    this.width = width;
    this.height = height;
    const e = camera.viewProjection.elements;
    const camPos = camera.position;

    for (const item of this.items) {
      const p = item.position;
      const w = e[3] * p.x + e[7] * p.y + e[11] * p.z + e[15];
      const distance = camPos.distanceTo(p);
      if (w <= 0 || distance > item.maxDistance) {
        item.element.style.display = 'none';
        continue;
      }
      const ndc = camera.viewProjection.transformPoint(p);
      if (ndc.z < -1 || ndc.z > 1) {
        item.element.style.display = 'none';
        continue;
      }
      const x = (ndc.x * 0.5 + 0.5) * width;
      const y = (-ndc.y * 0.5 + 0.5) * height;
      if (x < -120 || x > width + 120 || y < -80 || y > height + 80) {
        item.element.style.display = 'none';
        continue;
      }
      item.element.style.display = '';
      item.element.style.transform = `translate(-50%, -50%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
  }

  clear() {
    this.items = [];
    if (this.container) this.container.textContent = '';
  }
}

import { Vec3, clamp, damp, degToRad } from '../core/math.js';

/**
 * Damped orbit / pan / zoom controls with mouse, wheel, trackpad and touch.
 * The camera is positioned on a sphere around `target`.
 */
export class OrbitControls {
  constructor(
    camera,
    domElement,
    {
      target = camera.target,
      minRadius = 3,
      maxRadius = 40,
      minPolar = 0.18,
      maxPolar = Math.PI / 2 - 0.03,
      autoRotate = true,
      autoRotateSpeed = 0.075,
      damping = 7,
    } = {}
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.enabled = true;
    this.autoRotate = autoRotate;
    this.autoRotateSpeed = autoRotateSpeed;
    this.damping = damping;
    this.minRadius = minRadius;
    this.maxRadius = maxRadius;
    this.minPolar = minPolar;
    this.maxPolar = maxPolar;

    this.target = target.clone();
    this.initialTarget = target.clone();
    this.desiredTarget = target.clone();

    const offset = camera.position.sub(target);
    this.radius = clamp(offset.length(), minRadius, maxRadius);
    this.theta = Math.atan2(offset.x, offset.z);
    this.phi = Math.acos(clamp(offset.y / Math.max(this.radius, 1e-4), -1, 1));
    this.desiredRadius = this.radius;
    this.desiredTheta = this.theta;
    this.desiredPhi = clamp(this.phi, minPolar, maxPolar);
    this.initialRadius = this.radius;
    this.initialTheta = this.theta;
    this.initialPhi = this.phi;
    this.initialPosition = camera.position.clone();

    this.pointers = new Map();
    this.pointerMode = null;
    this.lastPinch = null;
    this.interacting = false;

    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);
    this._onWheel = this._handleWheel.bind(this);
    this._onContextMenu = (event) => event.preventDefault();

    domElement.addEventListener('pointerdown', this._onPointerDown);
    domElement.addEventListener('pointermove', this._onPointerMove);
    domElement.addEventListener('pointerup', this._onPointerUp);
    domElement.addEventListener('pointercancel', this._onPointerUp);
    domElement.addEventListener('wheel', this._onWheel, { passive: false });
    domElement.addEventListener('contextmenu', this._onContextMenu);

    this.update(0);
  }

  _handlePointerDown(event) {
    if (!this.enabled) return;
    this.domElement.setPointerCapture?.(event.pointerId);
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    this.interacting = true;
    this.pointerMode =
      event.button === 2 || event.button === 1 || event.shiftKey ? 'pan' : 'rotate';
    if (this.pointers.size >= 2) {
      this._startPinch();
    }
    if (event.pointerType === 'touch') event.preventDefault();
  }

  _startPinch() {
    const [a, b] = [...this.pointers.values()];
    this.lastPinch = {
      distance: Math.hypot(a.x - b.x, a.y - b.y),
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2,
    };
  }

  _handlePointerMove(event) {
    if (!this.enabled) return;
    const pointer = this.pointers.get(event.pointerId);
    if (!pointer) return;
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    pointer.x = event.clientX;
    pointer.y = event.clientY;

    if (this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2;
      if (this.lastPinch) {
        const scale = distance / Math.max(this.lastPinch.distance, 1);
        this.desiredRadius = clamp(
          this.desiredRadius / Math.max(scale, 0.2),
          this.minRadius,
          this.maxRadius
        );
        this._pan(midX - this.lastPinch.midX, midY - this.lastPinch.midY);
      }
      this.lastPinch = { distance, midX, midY };
      return;
    }

    if (this.pointerMode === 'pan' || event.shiftKey) {
      this._pan(dx, dy);
    } else {
      this.desiredTheta -= dx * 0.0065;
      this.desiredPhi = clamp(
        this.desiredPhi - dy * 0.006,
        this.minPolar,
        this.maxPolar
      );
    }
  }

  _handlePointerUp(event) {
    this.pointers.delete(event.pointerId);
    this.domElement.releasePointerCapture?.(event.pointerId);
    if (this.pointers.size < 2) this.lastPinch = null;
    if (this.pointers.size === 0) {
      this.interacting = false;
      this.pointerMode = null;
    }
  }

  _handleWheel(event) {
    if (!this.enabled) return;
    event.preventDefault();
    this.desiredRadius = clamp(
      this.desiredRadius * Math.exp(event.deltaY * 0.0011),
      this.minRadius,
      this.maxRadius
    );
  }

  _pan(dx, dy) {
    const height = this.domElement.clientHeight || 800;
    const worldPerPixel =
      (2 * Math.tan(degToRad(this.camera.fov) / 2) * this.radius) / height;
    const forward = this.target.sub(this.camera.position).normalize();
    const right = forward.cross(new Vec3(0, 1, 0)).normalize();
    const up = right.cross(forward).normalize();
    this.desiredTarget = this.desiredTarget
      .addScaled(right, -dx * worldPerPixel)
      .addScaled(up, dy * worldPerPixel);
  }

  update(dt = 0) {
    if (!this.enabled) return;
    if (this.autoRotate && this.pointers.size === 0) {
      this.desiredTheta += this.autoRotateSpeed * dt;
    }

    this.theta = damp(this.theta, this.desiredTheta, this.damping, dt);
    this.phi = damp(this.phi, this.desiredPhi, this.damping, dt);
    this.radius = damp(this.radius, this.desiredRadius, this.damping, dt);
    const targetDamp = 1 - Math.exp(-this.damping * dt);
    this.target = this.target.lerp(this.desiredTarget, targetDamp);

    const sinPhi = Math.sin(this.phi);
    this.camera.position.set(
      this.target.x + this.radius * sinPhi * Math.sin(this.theta),
      this.target.y + this.radius * Math.cos(this.phi),
      this.target.z + this.radius * sinPhi * Math.cos(this.theta)
    );
    this.camera.lookAt(this.target);
    this.camera.update();
  }

  reset() {
    this.target = this.initialTarget.clone();
    this.desiredTarget = this.initialTarget.clone();
    this.theta = this.initialTheta;
    this.desiredTheta = this.initialTheta;
    this.phi = this.initialPhi;
    this.desiredPhi = this.initialPhi;
    this.radius = this.initialRadius;
    this.desiredRadius = this.initialRadius;
    this.camera.position.copy(this.initialPosition);
    this.camera.lookAt(this.target);
    this.camera.update();
  }

  dispose() {
    const dom = this.domElement;
    dom.removeEventListener('pointerdown', this._onPointerDown);
    dom.removeEventListener('pointermove', this._onPointerMove);
    dom.removeEventListener('pointerup', this._onPointerUp);
    dom.removeEventListener('pointercancel', this._onPointerUp);
    dom.removeEventListener('wheel', this._onWheel);
    dom.removeEventListener('contextmenu', this._onContextMenu);
  }
}

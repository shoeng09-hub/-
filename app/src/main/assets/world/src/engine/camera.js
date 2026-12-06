import { Frustum, Mat4, Vec3, clamp, degToRad } from '../core/math.js';

export class Camera {
  constructor({
    fov = 45,
    near = 0.1,
    far = 250,
    aspect = 1,
    position = new Vec3(0, 4, 10),
    target = new Vec3(0, 1.5, 0),
    up = new Vec3(0, 1, 0),
  } = {}) {
    this.fov = fov;
    this.near = near;
    this.far = far;
    this.aspect = aspect;
    this.position = position.clone();
    this.target = target.clone();
    this.up = up.clone();
    this.viewMatrix = new Mat4();
    this.projectionMatrix = new Mat4();
    this.viewProjection = new Mat4();
    this.inverseViewProjection = new Mat4();
    this.frustum = new Frustum();
    this.update();
  }

  lookAt(target) {
    this.target.copy(target);
    return this;
  }

  update() {
    this.viewMatrix = Mat4.lookAt(this.position, this.target, this.up);
    this.projectionMatrix = Mat4.perspective(
      degToRad(this.fov),
      this.aspect,
      this.near,
      this.far
    );
    this.viewProjection = this.projectionMatrix.multiply(this.viewMatrix);
    this.inverseViewProjection = Mat4.invert(this.viewProjection);
    this.frustum.setFromMatrix(this.viewProjection);
    return this;
  }

  setAspect(aspect) {
    this.aspect = clamp(aspect, 0.1, 10);
    return this;
  }

  isInFrustum(center, radius) {
    return this.frustum.intersectsSphere(center, radius);
  }
}

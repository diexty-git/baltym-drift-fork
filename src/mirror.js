import * as T from 'three';

export class Mirror {
  constructor(renderer, scene) {
    this.renderer = renderer;
    this.scene = scene;
    this.rt = new T.WebGLRenderTarget(512, 256, {
      minFilter: T.LinearMipmapLinearFilter,
      generateMipmaps: true,
    });
    this.cam = new T.PerspectiveCamera();
    this.matrix = new T.Matrix4();
    this.dir = new T.Vector3();
    this.enabled = true;
  }
  resize(w, h, high) {
    const ratio = Math.min(1, (high ? 1024 : 560) / Math.max(w, h));
    this.rt.setSize(Math.max(2, Math.round(w * ratio)), Math.max(2, Math.round(h * ratio)));
  }
  draw(camera, hidden) {
    if (!this.enabled) return;
    const cam = this.cam,
      look = this.dir;
    cam.position.copy(camera.position);
    cam.position.y *= -1;
    camera.getWorldDirection(look);
    look.y *= -1;
    cam.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    cam.up.y *= -1;
    cam.lookAt(look.add(cam.position));
    cam.projectionMatrix.copy(camera.projectionMatrix);
    cam.projectionMatrix.elements[8] *= -1;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    cam.updateMatrixWorld();
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.matrix.multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    const skip = hidden.filter((o) => o && o.visible);
    for (const o of skip) o.visible = false;
    this.renderer.setRenderTarget(this.rt);
    this.renderer.render(this.scene, cam);
    this.renderer.setRenderTarget(null);
    for (const o of skip) o.visible = true;
  }
}

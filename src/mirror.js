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
    this.restore = [];
    this.dirty = true;
  }
  resize(w, h, high) {
    const ratio = Math.min(1, (high ? 1024 : 560) / Math.max(w, h));
    const width = Math.max(2, Math.round(w * ratio)),
      height = Math.max(2, Math.round(h * ratio));
    if (this.rt.width !== width || this.rt.height !== height) {
      this.rt.setSize(width, height);
      this.dirty = true;
    }
  }
  draw(camera, hidden, extra) {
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
    // Don't allocate a fresh list per pass. Restore the previous target
    // and only objects which were visible when the pass began.
    const restore = this.restore;
    const target = this.renderer.getRenderTarget();
    for (const o of hidden) {
      if (!o?.visible) continue;
      restore.push(o);
      o.visible = false;
    }
    if (extra?.visible) {
      restore.push(extra);
      extra.visible = false;
    }
    try {
      this.renderer.setRenderTarget(this.rt);
      this.renderer.render(this.scene, cam);
      this.dirty = false;
    } finally {
      this.renderer.setRenderTarget(target);
      for (const o of restore) o.visible = true;
      restore.length = 0;
    }
  }
}

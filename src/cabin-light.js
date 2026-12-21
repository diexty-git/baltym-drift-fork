import * as T from 'three';

// A second, small map lets spokes, gloves and the mirror cast shadows measured
// in millimetres. The main track map covers 56 m and cannot resolve them.
export class CabinLight {
  constructor() {
    const depth = new T.DepthTexture(1, 1, T.UnsignedIntType);
    depth.compareFunction = T.LessEqualCompare;
    depth.minFilter = depth.magFilter = T.LinearFilter;
    this.target = new T.WebGLRenderTarget(1, 1, { depthTexture: depth, generateMipmaps: false });
    this.uniforms = {
      trimShade: { value: depth },
      trimView: { value: new T.Matrix4() },
      softness: { value: new T.Vector2() },
    };
    this.cam = new T.OrthographicCamera(-1.09, 1.09, 1.09, -1.09, 0.2, 5.8);
    this.cam.layers.set(3);
    this.focus = new T.Vector3();
    this.direct = new T.Vector3();
  }
  draw(world, car, tier) {
    const r = world.renderer,
      scene = world.scene,
      cam = this.cam;
    if (!tier) {
      r.initRenderTarget(this.target);
      this.uniforms.softness.value.set(0, 0);
      return;
    }
    const size = tier === 2 ? 512 : 320;
    this.target.setSize(size, size);
    const focus = this.focus.set(car.x, 0.954, car.z);
    const pole = world.closeLamps?.[0];
    const direct = this.direct;
    if (world.theme === 3 && pole) direct.set(pole.x, pole.h, pole.z).sub(focus);
    else direct.copy(world.lighting.sun);
    direct.y = Math.max(0.24, direct.y);
    cam.position.copy(direct.normalize()).multiplyScalar(3).add(focus);
    cam.lookAt(focus);
    cam.updateMatrixWorld();
    this.uniforms.trimView.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.uniforms.softness.value.set(1 / size, world.theme === 3 ? -1 : 1);
    const prev = scene.overrideMaterial;
    scene.overrideMaterial = world.sunShadow.depthMaterial;
    r.setRenderTarget(this.target);
    r.render(scene, cam);
    r.setRenderTarget(null);
    scene.overrideMaterial = prev;
  }
}

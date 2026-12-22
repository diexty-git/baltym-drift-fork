import * as T from 'three';

// Only solid nearby objects cast into the ice. One orthographic pass is shared
// by the track, banks and all four cars, irrespective of how many lamps are on.
export const castSun = (object) => {
  object?.layers.enable(2);
  return object;
};

export const sunOcclusion = `
 uniform highp sampler2DShadow localDepth;
 uniform mat4 sunProjection;
 uniform vec2 penumbra;
 float castShade(vec3 worldPoint){
    if(penumbra.y<=0.)return 0.;
    vec3 co=(sunProjection*vec4(worldPoint,1.)).xyz*.5+.5;
    float fade=1.-smoothstep(.36,.497,max(abs(co.x-.5),abs(co.y-.5)));
    if(fade<=.001)return 0.;
    co.z-=.00042;
    // Four rotated PCF taps, each using the depth texture's bilinear compare.
    vec2 p=vec2(.879,.43)*penumbra.x;
    vec2 q=vec2(-p.y,p.x);
    float visibility=texture(localDepth,co+vec3(p,0.))+texture(localDepth,co-vec3(p,0.))+
       texture(localDepth,co+vec3(q,0.))+texture(localDepth,co-vec3(q,0.));
    return penumbra.y*fade*(1.-visibility*.25);
 }`;

export class SunShadow {
  constructor() {
    const depth = new T.DepthTexture(1, 1, T.UnsignedIntType);
    depth.compareFunction = T.LessEqualCompare;
    depth.minFilter = depth.magFilter = T.LinearFilter;
    this.target = new T.WebGLRenderTarget(1, 1, { depthTexture: depth, generateMipmaps: false });
    this.camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.25, 152);
    this.camera.layers.set(2);
    this.depthMaterial = new T.MeshDepthMaterial({ side: T.DoubleSide, colorWrite: false });
    this.light = new T.Vector3();
    this.uniforms = {
      localDepth: { value: depth },
      sunProjection: { value: new T.Matrix4() },
      penumbra: { value: new T.Vector2() },
      panelBias: { value: 0 },
      panelSun: { value: this.light },
    };
    this.center = new T.Vector3();
  }
  disable() {
    this.parked = null;
    this.uniforms.penumbra.value.y = 0;
  }
  draw(world, car, tier) {
    if (!tier) {
      this.disable();
      return;
    }
    const { renderer, scene, show } = world;
    // In the inspection scene the light and its shadow camera are fixed.
    // Orbiting, pinching and focusing change only the viewing camera.
    const still = show && world.inspection && world.driver?.swing;
    if (
      still &&
      !world.first &&
      this.parked === world.driver.group.id &&
      this.version === still.revision &&
      this.tier === tier &&
      this.theme === world.theme
    )
      return;
    this.parked = still ? world.driver.group.id : null;
    this.version = still?.revision;
    this.tier = tier;
    this.theme = world.theme;
    const cam = this.camera,
      sun = world.lighting.sun;
    const size = tier === 2 ? 1280 : 768;
    const extent = still ? 7.25 : show ? 11 : tier === 2 ? 28 : 20;
    const px = (2 * extent) / size;
    this.uniforms.panelBias.value = 1.78 * px;
    const m = this.uniforms.sunProjection.value;
    // Fix the light's orientation first, then snap the view centre to its texel
    // lattice. Little moving details stay steady when the follow camera turns.
    this.light.set(sun.x, Math.max(0.31, sun.y), sun.z).normalize();
    const lead = show ? 0 : Math.min(6.2, car.speed * 0.29);
    const center = this.center.set(
      car.x + Math.sin(car.yaw - car.beta) * lead,
      0,
      car.z - Math.cos(car.yaw - car.beta) * lead
    );
    cam.position.copy(this.light).multiplyScalar(76);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    center.applyMatrix4(cam.matrixWorldInverse);
    center.x = Math.round(center.x / px) * px;
    center.y = Math.round(center.y / px) * px;
    center.applyMatrix4(cam.matrixWorld);
    cam.position.add(center);
    cam.left = cam.bottom = -extent;
    cam.right = cam.top = extent;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.target.setSize(size, size);
    const material = scene.overrideMaterial;
    scene.overrideMaterial = this.depthMaterial;
    renderer.setRenderTarget(this.target);
    renderer.render(scene, cam);
    renderer.setRenderTarget(null);
    scene.overrideMaterial = material;
    this.uniforms.penumbra.value.set(
      (show ? 1.64 : 1.18) / size,
      [0.46, 0.38, 0.48, 0.19, 0.26][world.theme]
    );
  }
}

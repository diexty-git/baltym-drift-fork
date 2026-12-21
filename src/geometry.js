import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TAU } from './math.js';

export function canvasMap(w, h, paint, { srgb = true, repeat = false } = {}) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d');
  paint(g, w, h);
  const map = new T.CanvasTexture(cv);
  if (srgb) map.colorSpace = T.SRGBColorSpace;
  if (repeat) map.wrapS = map.wrapT = T.RepeatWrapping;
  map.anisotropy = 4;
  return map;
}

const rectUV = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
const color = new T.Color();
const vertex = new T.Vector3(),
  norm = new T.Vector3(),
  normalMat = new T.Matrix3();
const up = new T.Vector3(0, 1, 0),
  one = new T.Vector3(1, 1, 1);

// Bake small static parts into one indexed buffer per material. Constructors
// take coordinates in metres. Winding can be either way on two-sided panels.
export class Batch {
  constructor(mat) {
    this.mat = mat;
    this.p = [];
    this.n = [];
    this.col = [];
    this.uv = [];
    this.idx = [];
  }
  face(verts, tint = 0xffffff, uv = rectUV) {
    const i = this.p.length / 3;
    const a = verts[0],
      b = verts[1],
      c = verts[2];
    vertex.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    norm
      .set(c[0] - a[0], c[1] - a[1], c[2] - a[2])
      .cross(vertex)
      .normalize()
      .negate();
    for (let j = 0; j < verts.length; j++) {
      this.p.push(...verts[j]);
      color.set(Array.isArray(tint) ? tint[j] : tint);
      this.col.push(color.r, color.g, color.b);
      this.n.push(norm.x, norm.y, norm.z);
      this.uv.push(...(uv[j] || rectUV[0]));
    }
    for (let k = 1; k < verts.length - 1; k++) this.idx.push(i, i + k, i + k + 1);
    return this;
  }
  quad(a, b, c, d, tint, uv) {
    return this.face([a, b, c, d], tint, uv);
  }
  tri(a, b, c, tint, uv) {
    return this.face([a, b, c], tint, uv);
  }
  add(geometry, tint, x = 0, y = 0, z = 0, rot = null, scale = one) {
    const i = this.p.length / 3,
      a = geometry.attributes;
    const q = rot?.isQuaternion ? rot : new T.Quaternion().setFromEuler(new T.Euler(...(rot || [0, 0, 0])));
    const m = new T.Matrix4().compose(new T.Vector3(x, y, z), q, scale);
    normalMat.getNormalMatrix(m);
    color.set(tint);
    for (let j = 0; j < a.position.count; j++) {
      vertex.fromBufferAttribute(a.position, j).applyMatrix4(m);
      norm.fromBufferAttribute(a.normal, j).applyMatrix3(normalMat).normalize();
      this.p.push(vertex.x, vertex.y, vertex.z);
      this.n.push(norm.x, norm.y, norm.z);
      this.col.push(color.r, color.g, color.b);
      this.uv.push(a.uv.getX(j), a.uv.getY(j));
    }
    if (geometry.index) for (const j of geometry.index.array) this.idx.push(i + j);
    else for (let j = 0; j < a.position.count; j++) this.idx.push(i + j);
    return this;
  }
  box(x, y, z, w, h, l, tint, rot = null, r = 0) {
    if (r > 0) return this.add(new RoundedBoxGeometry(w, h, l, 1, r), tint, x, y, z, rot);
    return this.add(box, tint, x, y, z, rot, new T.Vector3(w, h, l));
  }
  pipe(a, b, r, tint, n = 7, r2 = r, open = false) {
    const start = new T.Vector3(...a),
      end = new T.Vector3(...b),
      delta = end.clone().sub(start);
    const mid = start.lerp(end, 0.5);
    const mesh = new T.CylinderGeometry(r2, r, delta.length(), n, 1, open);
    return this.add(
      mesh,
      tint,
      mid.x,
      mid.y,
      mid.z,
      new T.Quaternion().setFromUnitVectors(up, delta.normalize())
    );
  }
  ring(center, axis, r, tube, tint, segments = 24, sides = 6) {
    return this.add(
      new T.TorusGeometry(r, tube, sides, segments),
      tint,
      ...center,
      new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), new T.Vector3(...axis).normalize())
    );
  }
  make() {
    const geom = new T.BufferGeometry();
    for (const [key, array, size] of [
      ['position', this.p, 3],
      ['normal', this.n, 3],
      ['color', this.col, 3],
      ['uv', this.uv, 2],
    ]) {
      geom.setAttribute(key, new T.Float32BufferAttribute(array, size));
    }
    geom.setIndex(this.idx);
    geom.computeBoundingSphere();
    return geom;
  }
  finish(parent, opts = {}) {
    if (!this.p.length) return;
    const mesh = new T.Mesh(this.make(), this.mat);
    Object.assign(mesh, opts);
    parent.add(mesh);
    return mesh;
  }
}
const box = new T.BoxGeometry(1, 1, 1);
export function flat(options = {}) {
  return new T.MeshBasicMaterial({ side: T.DoubleSide, vertexColors: true, ...options });
}
export function matte(options = {}) {
  return new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true, ...options });
}
export function plane(parent, map, w, l, y, opacity = 1, color = 0xffffff, blend = T.NormalBlending) {
  const m = new T.Mesh(
    new T.PlaneGeometry(w, l),
    new T.MeshBasicMaterial({
      map,
      transparent: true,
      opacity,
      color,
      blending: blend,
      depthWrite: false,
      side: T.FrontSide,
    })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  parent.add(m);
  return m;
}
export function glowMap() {
  return canvasMap(128, 128, (g) => {
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [k, v] of [
      [0, 1],
      [0.045, 0.88],
      [0.16, 0.52],
      [0.42, 0.2],
      [0.68, 0.07],
      [1, 0],
    ])
      grad.addColorStop(k, 'rgba(255,255,255,' + v + ')');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  });
}
export function sprite(parent, map, pos, size, tint, opacity = 0.65) {
  const m = new T.Sprite(
    new T.SpriteMaterial({
      map,
      color: tint,
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      opacity,
    })
  );
  m.scale.set(size, size, 1);
  m.position.set(...pos);
  parent.add(m);
  return m;
}
export function disposeGroup(root) {
  const geometries = new Set(),
    materials = new Set(),
    maps = new Set();
  root.traverse((o) => {
    if (o.geometry && !o.isSprite) geometries.add(o.geometry);
    if (o.material) materials.add(o.material);
    if (o.material?.map && !o.material.map.userData.shared) maps.add(o.material.map);
    if (o.isInstancedMesh) o.dispose();
  });
  for (const obj of [...geometries, ...materials, ...maps]) obj.dispose();
  root.removeFromParent();
  root.clear();
}
export function starPoints(g, x, y, r, count) {
  for (let j = 0; j < count * 2; j++) {
    const a = (TAU * j) / (count * 2) - Math.PI * 0.5,
      rad = r * (j % 2 === 0 ? 1 : 0.48);
    g.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
  }
}

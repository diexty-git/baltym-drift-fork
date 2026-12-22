import * as T from 'three';

// Main view = layer 0, optical views = 1, sun and cabin casters = 2 and 3.
// A mirror sees the same lights and scenery, but a much simpler set of cars.
export const OPTICS = 1;
export function inMirrors(root) {
  root.traverse((object) => {
    if (object.layers.isEnabled(0)) object.layers.enable(OPTICS);
  });
}

const transform = new T.Matrix4();
const planes = new T.Frustum();
const vertex = new T.Vector3();

// Partition static triangles in the mesh's local XZ plane. The boxes include
// all three corners, including any that fall outside their assigned cell.
function cells(position, indices, size) {
  const grid = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i];
    const x = Math.floor(position.getX(a) / size);
    const z = Math.floor(position.getZ(a) / size);
    const key = x * 65536 + z;
    let bin = grid.get(key);
    if (!bin) {
      bin = { box: new T.Box3(), faces: [], mask: 0 };
      grid.set(key, bin);
    }
    for (let j = i; j < i + 3; j++) {
      bin.faces.push(indices[j]);
      bin.box.expandByPoint(vertex.fromBufferAttribute(position, indices[j]));
    }
  }
  const list = Array.from(grid.values());
  for (const bin of list) {
    // Include displacement of the snow crust and the raised lip of a rut.
    bin.box.min.y = Math.min(-0.12, bin.box.min.y);
    bin.box.max.y += 0.13;
    bin.faces = new indices.constructor(bin.faces);
  }
  return list;
}

// Keep a draw range per view inside a single index buffer. Vertex data and
// deformable bank UVs stay put. Even a long circuit remains one draw call
// per material. A stationary camera submits no new index data.
export function sectorCull(mesh, size = 25, coarse = null) {
  if (!mesh || mesh.geometry.index.count < 2400) return;
  const geometry = mesh.geometry;
  const full = geometry.index.array;
  const detail = cells(geometry.attributes.position, full, size);
  const reduced = coarse?.length ? new full.constructor(coarse) : null;
  const small = reduced ? cells(geometry.attributes.position, reduced, size) : detail;
  const capacity = reduced?.length ?? full.length;
  const shadow = mesh.layers.isEnabled(2);
  const starts = [0, full.length, full.length + capacity, full.length + 2 * capacity];
  const counts = [-1, -1, -1, -1];
  const packed = new full.constructor(starts[3] + (shadow ? full.length : 0));
  const index = new T.BufferAttribute(packed, 1).setUsage(T.DynamicDrawUsage);
  geometry.setIndex(index);
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    const view = camera.layers.isEnabled(2) && shadow ? 3 : camera.userData.opticalView || 0;
    const batches = view === 1 || view === 2 ? small : detail;
    const bit = 1 << view;
    transform.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld);
    planes.setFromProjectionMatrix(transform);
    let update = counts[view] < 0;
    for (const bin of batches) {
      const visible = planes.intersectsBox(bin.box);
      if (visible === !!(bin.mask & bit)) continue;
      bin.mask ^= bit;
      update = true;
    }
    const start = starts[view];
    if (update) {
      let end = start;
      for (const bin of batches) {
        if (!(bin.mask & bit)) continue;
        packed.set(bin.faces, end);
        end += bin.faces.length;
      }
      counts[view] = end - start;
      if (end > start) {
        index.addUpdateRange(start, end - start);
        index.needsUpdate = true;
      }
    }
    geometry.setDrawRange(start, counts[view]);
  };
}

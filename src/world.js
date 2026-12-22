import { renderPlan, sceneRatio, CROWD_DETAIL } from './graphics.js';
import { CabinLight } from './cabin-light.js';
import { DriverView } from './eyes.js';
import * as T from 'three';
import { clamp, damp, DEG, smooth } from './math.js';
import { Chase, lookSlip } from './chase.js';
import { sprungPose } from './dimensions.js';
import { loadMaps, lighting, WEATHER } from './sky.js';
import { LakeLights } from './ice-lights.js';
import { beamShadows } from './lights.js';
import { makeIce } from './ice.js';
import { createVehicle, parked } from './car.js';
import { loadCoachwork } from './coachwork.js';
import { SunShadow } from './sun-shadow.js';
import { ParkingView } from './parking-view.js';
import { FilmCamera } from './film.js';
import { Mirror } from './mirror.js';
import { course, paddock } from './route-art.js';
import { buildShore } from './shore.js';
import { fallingSnow, Tracks, Spray } from './effects.js';
import { spindrift } from './spindrift.js';
import { disposeGroup } from './geometry.js';
import { inMirrors, OPTICS } from './visibility.js';
import { alignedRatio } from './frame-rate.js';

const v3 = new T.Vector3();

export class World {
  constructor(canvas, quality = 'auto', opts = {}) {
    this.opts = opts;
    this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.eyes = new DriverView(canvas);
    this.chase = new Chase();
    this.renderer.info.autoReset = false;
    this.quality = quality;
    this.mobile = matchMedia('(pointer:coarse)').matches;
    this.auto = this.mobile ? 1 : 2;
    this.resScale = 1;
    this.sampleTime = 0;
    this.frames = 0;
    this.lowFrames = this.fastFrames = this.upgradeDelay = 0;
    this.overruns = 0;
    this.scene = new T.Scene();
    this.cam = new T.PerspectiveCamera(52, 1, 0.085, 1100);
    this.lakeLights = new LakeLights();
    this.closeLamps = this.lakeLights.local;
    this.mirror = new Mirror(this.renderer, this.scene);
    this.angle = -0.83;
    this.orbitTarget = this.angle;
    this.age = 0;
    this.foes = new Map();
    this.visitors = [];
    this.film = new FilmCamera();
    this.parking = new ParkingView();
    this.resize();
  }
  async init() {
    const panels = loadCoachwork();
    const maps = (this.maps = await loadMaps()),
      scene = this.scene;
    this.panelsReady = panels.then((library) => {
      if (!library) return;
      maps.coachwork = library;
      // Direct invitations can beat the optional bodywork download.
      // Promote one car per frame, never interrupting a live cockpit.
      this.pendingSteel = !!this.driver;
      this.onArtwork?.();
    });
    this.rearCamera = new T.PerspectiveCamera(24, 3.5, 0.21, 800);
    this.rearCamera.layers.set(OPTICS);
    this.rearCamera.userData.opticalView = 2;
    this.mirror.cam.userData.opticalView = 1;
    this.rearBuffer = new T.WebGLRenderTarget(336, 96);
    maps.rear = this.rearBuffer.texture;
    maps.rear.userData.shared = true;
    this.lastRear = -1;
    this.cabinLight = maps.cabinLight = new CabinLight();
    this.sunShadow = maps.sunShadow = new SunShadow();
    this.renderer.initRenderTarget(this.sunShadow.target);
    this.lighting = lighting(scene, maps);
    this.ice = makeIce(maps, this.lighting, this.mirror, scene);
    this.shore = buildShore(maps);
    scene.add(this.shore);
    this.pad = paddock(maps);
    scene.add(this.pad);
    this.flakes = fallingSnow(scene, maps.ice);
    this.spray = new Spray(scene, maps.ice);
    this.traces = new Tracks(scene, maps.ice);
    inMirrors(scene);
    this.driftSnow = spindrift(scene, maps.ice);
    this.show = null;
    this.mirrorHidden = [
      this.ice.road,
      this.ice.ground,
      this.traces.mesh,
      this.spray.group,
      this.flakes.snow,
      this.driftSnow.mesh,
    ];
  }
  get performance() {
    return this.quality === 'auto'
      ? this.auto
      : this.quality === 'high'
        ? 2
        : this.quality === 'medium'
          ? 1
          : 0;
  }
  setQuality(q) {
    this.quality = q;
    this.auto = this.mobile ? 1 : 2;
    this.resScale = 1;
    this.frames = 0;
    this.sampleTime = 0;
    this.lowFrames = this.fastFrames = this.upgradeDelay = 0;
    this.overruns = 0;
    this.aligned = undefined;
    this.trialFps = 0;
    this.sizeDirty = true;
  }
  resize(resetCamera = true) {
    const w = innerWidth,
      h = innerHeight;
    if (!w || !h) return;
    this.sizeDirty = false;
    this.viewport = { width: w, height: h };
    const tier = this.performance;
    const autoPhone = this.mobile && this.quality === 'auto';
    this.plan = renderPlan(this.opts.video, tier, this.quality === 'auto');
    const { ratio, cap } = sceneRatio(
      w,
      h,
      devicePixelRatio,
      tier,
      autoPhone,
      this.plan.resolution,
      this.resScale
    );
    let dpr = ratio;
    const canvas = this.renderer.domElement;
    if (resetCamera && this.trialFps) {
      this.aligned = undefined;
      this.trialFps = this.frames = this.sampleTime = 0;
    }
    const alignable = !this.plan.resolution && autoPhone && (tier === 1 || (tier === 0 && this.aligned));
    this.alignment = alignable ? alignedRatio(devicePixelRatio, dpr, w * h, cap, tier === 0) : 0;
    const snap = this.aligned && this.alignment;
    if (snap) dpr = this.alignment;
    canvas.classList.toggle('integerScale', !!snap && dpr < devicePixelRatio);
    if (
      canvas.width !== Math.floor(w * dpr) ||
      canvas.height !== Math.floor(h * dpr) ||
      dpr !== this.renderer.getPixelRatio()
    )
      this.renderer.setDrawingBufferSize(w, h, dpr);
    this.cam.aspect = w / h;
    this.cam.clearViewOffset();
    this.mirror.resize(w, h, this.plan.reflection === 2);
    this.mirror.dirty = true;
    this.mirror.enabled = this.plan.reflection > 0;
    this.px = h * dpr;
    this.mirrorSkip = 0;
    if (resetCamera) this.first = true;
  }
  setLocation(track, show = true, theme = track.theme) {
    const change = this.show !== show || this.theme !== theme || (!show && track !== this.track);
    this.track = track;
    this.show = show;
    this.mirror.cam.layers.set(show ? 0 : OPTICS);
    if (!change) return;
    this.clearRivals();
    this.age = 0;
    this.overruns = 0;
    this.first = true;
    this.angle = this.orbitTarget = -0.835;
    this.dragged = false;
    this.traces.clear();
    this.spray.reset();
    this.theme = theme;
    this.lighting.set(theme);
    this.ice.set(track, theme, show);
    this.shore.userData.adjust(theme);
    const spread = track.arena && !show ? 1.36 : 1;
    this.shore.scale.set(spread, 1, spread);
    this.shore.position.set(show ? 0 : track.cx, 0, show ? 0 : track.cz);
    this.pad.visible = show;
    if (!show && (this.built !== track || this.builtTheme !== theme)) {
      if (this.route) disposeGroup(this.route);
      this.route = course(track, this.maps, theme);
      inMirrors(this.route);
      this.builtTheme = theme;
      this.built = track;
      this.scene.add(this.route);
    }
    if (this.route) this.route.visible = !show;
    if (this.driver) this.driver.group.visible = false;
    const capture = this.lighting.capture;
    this.ice.uniforms.mirrorPower.value = 0;
    this.flakes.snow.visible = false;
    this.driftSnow.mesh.visible = false;
    this.sunShadow.disable();
    capture.position.set(0, 1.12, 0);
    capture.update(this.renderer, this.scene);
    this.flakes.snow.visible = true;
    this.driftSnow.mesh.visible = true;
    if (this.driver) this.driver.group.visible = true;
    this.mirrorSkip = 0;
  }
  async prepareWorkshop() {
    if (this.workshop) return true;
    if (!this.workshopLoading) {
      const library = this.panelsReady.then(() => this.maps.coachwork || loadCoachwork(false, true));
      const kit =
        this.kitTools ||
        import('./service.js').catch(() => {
          // Some WebViews remember a failed module import for the entire tab.
          const file = document.querySelector('meta[name="baltym-workshop"]')?.content;
          if (!/^assets\/service-[\w-]+\.js$/.test(file)) return null;
          const source = new URL(file, location.href);
          source.searchParams.set('retry', String(Date.now()));
          return import(/* @vite-ignore */ source.href);
        });
      this.workshopLoading = Promise.all([
        library,
        this.kitParts || loadCoachwork(true, !!this.kitFailed),
        kit,
      ])
        .then(([panels, parts, tools]) => {
          if (panels) this.maps.coachwork = panels;
          if (parts) this.kitParts = parts;
          if (tools) this.kitTools = tools;
          if (!panels || !parts || !tools) return false;
          this.workshop = {
            parts,
            furnish: tools.furnish,
            movingPanels: tools.movingPanels,
            light: tools.workshopLight,
          };
          return true;
        })
        .catch(() => false)
        .finally(() => {
          this.kitFailed = !this.workshop;
          this.workshopLoading = null;
        });
    }
    return this.workshopLoading;
  }
  setCar(config) {
    const kit = this.inspection && this.workshop;
    const key = JSON.stringify(config) + (kit ? '/inspection' : '');
    if (key === this.config && (!this.maps.coachwork || this.driver?.coachbuilt)) return;
    this.config = key;
    this.driver?.dispose();
    this.driver = createVehicle(this.scene, config, this.maps, false, false, kit);
    if (this.inspection) this.mirror.dirty = true;
    this.mirrorSkip = 0;
  }
  promoteShell(state, mode) {
    const safe = this.show || this.first || mode >= 4 || state.speed < 2.5;
    if (!this.driver.coachbuilt && mode !== 3) {
      if (!safe) return;
      this.setCar(this.driver.cfg);
      this.mirror.dirty = true;
      return;
    }
    let waiting = !this.driver.coachbuilt;
    for (const [id, car] of this.foes) {
      if (car.coachbuilt) continue;
      if (safe || car.range > 25 ** 2) {
        this.introduce(id, car.cfg);
        return;
      }
      waiting = true;
    }
    this.pendingSteel = waiting;
  }
  prepareCabin(car, view) {
    if (this.driver.ready || this.show) return;
    this.driver.ready = true;
    if (view === 3) return;
    // Prime the default-framebuffer programs, small mirror and cabin shadows
    // before controls go live. A one-pixel scissor prevents a camera flash.
    const r = this.renderer;
    r.setScissor(0, 0, 1, 1);
    r.setScissorTest(true);
    try {
      this.render(0, car, [], 3);
    } finally {
      r.setScissorTest(false);
      r.setScissor(0, 0, this.viewport.width, this.viewport.height);
      this.eyes.active = false;
      this.first = true;
    }
  }
  clearRivals() {
    for (const c of this.foes.values()) c.dispose();
    this.foes.clear();
  }
  introduce(id, config) {
    this.foes.get(id)?.dispose();
    this.foes.set(id, createVehicle(this.scene, config, this.maps, true, !!this.track?.arena));
  }
  remove(id) {
    this.foes.get(id)?.dispose();
    this.foes.delete(id);
  }
  // On a tap only. Keep Three and all picking code out of the lite entry.
  // Pick the visible steel/glass/wheel surface, never the contact shadow
  // on the lake, the beam billboards, or the hidden long-distance mesh.
  inspectAt(x, y) {
    const { group, shadow, beams } = this.driver;
    const meshes = [];
    group.traverseVisible((o) => {
      if (o.isMesh && o !== shadow && o !== beams && o.material.visible) meshes.push(o);
    });
    const ray = new T.Raycaster();
    const { width, height } = this.viewport;
    ray.setFromCamera({ x: (x * 2) / width - 1, y: 1 - (y * 2) / height }, this.cam);
    return ray.intersectObjects(meshes, false)[0]?.point;
  }
  // Off-axis projection keeps the car clear of the garage's controls.
  showcase(dt, garage = false) {
    if (this.inspection) return this.inspection.place(dt);
    const camera = this.cam;
    const { width: w, height: h } = this.viewport;
    const aspect = w / h,
      tall = aspect < 0.94;
    const orbit = this.orbitTarget + (!this.dragged ? 0.054 * Math.sin(this.age * 0.27) : 0);
    this.angle = damp(this.angle, orbit, 10, dt);
    const welcome = !garage && this.welcoming;
    const ox = welcome
      ? tall
        ? 0
        : Math.min(0.314, Math.max(0.164, 240 / w))
      : tall
        ? 0.024
        : garage
          ? h < 530
            ? -0.213
            : -0.183
          : 0.177;
    const oy = welcome
      ? tall
        ? -0.301
        : 0.008
      : tall
        ? garage
          ? -0.235
          : -0.018
        : garage
          ? -0.041
          : 0.021;
    const distance = garage ? 6.8 : 6.55;
    const span = welcome
      ? tall
        ? Math.max(5.16, aspect * 6.5)
        : Math.max(7.14, 4.04 * aspect, 2.48 / (0.5 - ox))
      : tall
        ? garage
          ? 5.42
          : 5.03
        : garage
          ? Math.max(8.29, 4.23 * aspect)
          : Math.max(7.18, 3.91 * aspect);
    // Frame a dent in the free half of the viewport, at a constant
    // distance from the sheet metal. Dragging returns to a full orbit.
    const spot = garage && this.repairSpot;
    this.zoomDent = garage ? damp(this.zoomDent || 0, spot ? 1 : 0, 9, dt) : 0;
    this.aimDent = garage ? damp(this.aimDent || 0, spot ? spot.z : 0, 8, dt) : 0;
    const close = this.zoomDent,
      frame = span * (1 - close) + close * (tall ? Math.max(3, aspect * 5) : Math.max(4.9, 3.04 * aspect));
    camera.fov = (2 * Math.atan(frame / (2 * distance * aspect))) / DEG;
    const y = garage ? 0.196 - 0.055 * close : 0.124;
    camera.position.set(
      Math.sin(this.angle) * distance,
      0.66 + distance * y,
      -Math.cos(this.angle) * distance + this.aimDent
    );
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0.69 - 0.08 * close, 0.254 * (1 - close) + this.aimDent);
    camera.setViewOffset(w, h, -ox * w, -oy * h, w, h);
    camera.updateMatrixWorld();
  }
  follow(car, mode, dt, others) {
    const camera = this.cam,
      first = this.first || this.lastMode !== mode;
    camera.clearViewOffset();
    const portrait = innerWidth / innerHeight < 0.94;
    const yaw = this.chase.sample(car, mode === 1, dt, first),
      extra = this.chase.speed,
      dx = Math.sin(yaw),
      dz = -Math.cos(yaw);
    const kick = car.impact * Math.sin(this.age * 37) * 0.029;
    camera.up.set(0, 1, 0);
    if (mode === 3) {
      this.eyes.update(this, car, dt, first);
    } else if (mode === 2) {
      const heading = car.yaw - lookSlip(car) * 0.27;
      const pose = sprungPose(car, this.driver.cfg.springs);
      const xs = Math.sin(car.yaw),
        zs = -Math.cos(car.yaw);
      camera.position.set(
        car.x + xs * 0.67 + zs * 0.244,
        1.228 + pose.y + pose.pitch * 0.74 + kick,
        car.z + zs * 0.67 - xs * 0.244
      );
      camera.lookAt(
        camera.position.x + Math.sin(heading) * 13,
        0.37,
        camera.position.z - Math.cos(heading) * 13
      );
      camera.fov = (portrait ? 85 : 68) + extra * 8;
      camera.rotateZ(-pose.roll * 0.74);
    } else {
      const high = mode === 1;
      // Ease back when a following car draws close. Keep the road in view
      // and leave the lower edge free for the pedals and speed readout.
      let reach = 0,
        behind = 0,
        ahead = 0,
        left = 0,
        right = 0;
      const narrow = smooth(0.8, 0.47, innerWidth / innerHeight);
      for (const other of others) {
        const x = other.x - car.x,
          z = other.z - car.z;
        const near = 1 - smooth(7, 14, Math.hypot(x, z));
        const along = x * dx + z * dz;
        const lateral = (z * dx - x * dz) * near * (1 - smooth(5, 12, Math.abs(along)));
        right = Math.max(right, lateral);
        left = Math.min(left, lateral);
        reach = Math.max(reach, near * clamp(-along - 4, 0, 3.4));
        behind = Math.max(behind, near * smooth(0.8, 3.4, -along));
        ahead = Math.max(ahead, near * smooth(0.8, 3.4, along));
      }
      this.reach = first ? reach : damp(this.reach, reach, reach > this.reach ? 6 : 2.6, dt);
      this.behind = first ? behind : damp(this.behind, behind, behind > this.behind ? 3.4 : 1.8, dt);
      this.ahead = first ? ahead : damp(this.ahead, ahead, 2.5, dt);
      // On a narrow phone, shift towards the pair's midpoint and leave
      // enough horizontal field of view for a wide side-by-side entry.
      const lateralAim = clamp((left + right) * 0.36, -2, 2) * narrow;
      const widen = smooth(1.75, 6, right - left) * narrow;
      this.pairPan = first ? lateralAim : damp(this.pairPan, lateralAim, 3.4, dt);
      this.pairWidth = first ? widen : damp(this.pairWidth, widen, 3.2, dt);
      const back = this.behind,
        front = this.ahead * (1 - back);
      const d =
        (high ? 8.4 : 5.44) +
        extra * 1.12 +
        (portrait ? 1.28 : 0) +
        (this.mobile ? 0.55 : 0) +
        (high ? 2.5 : 5.15) * back +
        this.reach * (portrait ? 0.6 : 0.99) +
        0.26 * front +
        2.9 * this.pairWidth;
      const height = high
        ? 11.42 + extra * 1.84 + 1.32 * back
        : 2.85 + extra * 0.48 + (portrait ? 0.86 : 0) + 1.85 * back + 0.75 * front + 1.15 * this.pairWidth;
      const aim =
        (high ? 3.43 : 2.76) +
        (portrait ? 1.36 : 0) +
        extra * 1.03 -
        (high ? 5.14 : 5.58) * back -
        this.reach * 0.35 -
        0.28 * front;
      const cx = car.x - dz * this.pairPan,
        cz = car.z + dx * this.pairPan;
      camera.position.set(cx - dx * d, height + kick, cz - dz * d);
      camera.lookAt(cx + dx * aim, 0.61 + kick * 0.38, cz + dz * aim);
      camera.fov = (high ? 56 : portrait ? 60 : 57.8) + extra * 5 + (portrait ? 15 : 0);
      camera.rotateZ(high ? 0 : -car.roll * 0.19);
      if (this.mobile || portrait) {
        const amount = high ? 0.038 : portrait ? 0.062 + 0.022 * narrow : 0.041;
        camera.setViewOffset(innerWidth, innerHeight, 0, amount * innerHeight, innerWidth, innerHeight);
      }
    }
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    this.lastMode = mode;
  }
  project(state) {
    v3.set(state.x, 1.96, state.z).project(this.cam);
    if (v3.z < 0 || v3.z >= 1 || Math.abs(v3.x) > 0.95 || Math.abs(v3.y) > 0.97) return null;
    return { x: (v3.x * 0.5 + 0.5) * this.viewport.width, y: (0.5 - v3.y * 0.5) * this.viewport.height };
  }
  wake(tape, time) {
    const lite = this.plan.snow === 0;
    tape.wake(time, (car, others, dt) => {
      // Bound the cost of a seek even if the recording is from a busy plaza.
      let remaining = 3;
      for (const obj of others) {
        const geo = this.foes.get(obj.id);
        if (!geo || (obj.x - car.x) ** 2 + (obj.z - car.z) ** 2 > 65 ** 2) continue;
        this.spray.emit(obj, dt, lite ? 0.41 : 0.64, null, geo.center, geo.cfg.model, geo);
        this.traces.push(obj, obj.id, geo.center);
        if (!--remaining) break;
      }
      this.traces.push(car, 'self', this.driver.center);
      this.spray.emit(car, dt, lite ? 0.57 : 1, null, this.driver.center, this.driver.cfg.model, this.driver);
      this.spray.tick(dt, this.theme, false);
      this.traces.tick(dt);
    });
  }
  render(dt, state = parked, others = [], mode = 0, garage = false, lookTime = dt) {
    // Resizing clears the drawing buffer. Apply automatic quality changes
    // only when we are about to fill it again, including when leaving pause.
    if (innerWidth !== this.viewport.width || innerHeight !== this.viewport.height) this.resize();
    else if (this.sizeDirty) this.resize(false);
    if (this.pendingSteel) this.promoteShell(state, mode);
    this.age += dt;
    this.ice.uniforms.clock.value = this.age;
    this.eyes.active = mode === 3 && !this.show;
    const tier = this.performance,
      plan = this.plan,
      cam = this.cam;
    if (this.show) this.showcase(dt, garage);
    else if (mode === 7 && this.track.arena) {
      this.parking.place(cam, state, others, dt);
      this.lastMode = mode;
    } else if (mode >= 4) {
      this.film.update(this, state, others, mode, dt);
      this.lastMode = mode;
    } else this.follow(state, mode, mode === 3 ? lookTime : dt, others);
    // On medium alternate the lake and shadow passes. Reuse the projection
    // of the captured surface and correct the cars for their motion.
    const reset = this.first || this.mirror.dirty || this.opticalMode !== mode;
    this.opticalMode = mode;
    const parkedView = this.inspection?.still;
    // In a settled inspection only flakes and vapour animate. Keep their
    // reflection moving at low frequency, and refresh immediately on input.
    const refreshIce =
      plan.reflection > 0 &&
      (reset ||
        (parkedView
          ? this.lastInspectionPose !== this.driver.swing?.revision ||
            this.lastInspectionClose !== this.inspection.detailed ||
            this.age - (this.lastInspectionIce ?? -1) >= 0.14
          : plan.reflection === 2 || ++this.mirrorSkip % 2 === 0));
    if (this.inspection && refreshIce) {
      this.lastInspectionPose = this.driver.swing?.revision;
      this.lastInspectionClose = this.inspection.detailed;
      this.lastInspectionIce = this.age;
    }
    this.ice.uniforms.mirrorPower.value = +this.mirror.enabled;
    this.ice.uniforms.held.value = +(this.mirror.enabled && !refreshIce);
    this.lakeLights.update((this.show ? this.pad : this.route).userData.lamps, state, cam, this.ice.uniforms);
    this.driver.update(state, cam, this.lighting.sun, mode === 3 && !this.show, dt, this);
    this.ice.light(state, this.driver, cam);
    const snow = this.show ? null : this.route.userData.snow;
    if (!this.show) {
      this.route.userData.bend?.(dt, state, others, this.first);
      this.route.userData.signal?.(state.signal || 0);
    }
    const arena = this.track?.arena,
      visible = this.visitors;
    this.detailBudget = 1;
    visible.length = 0;
    for (const geo of this.foes.values()) geo.group.visible = false;
    for (const obj of others) {
      const geo = this.foes.get(obj.id);
      if (!geo) continue;
      const d2 = (obj.x - state.x) ** 2 + (obj.z - state.z) ** 2;
      if (d2 > (arena ? 310 : 150) ** 2) continue;
      geo.group.visible = true;
      geo.pose = obj;
      geo.range = d2;
      // Give lamps a little hysteresis as two drivers trade places.
      geo.priority = d2 * (geo.lit ? 0.86 : 1) * (geo.nearAllowed ? 0.81 : 1);
      visible.push(geo);
    }
    if (arena || visible.length > 1) visible.sort((a, b) => a.priority - b.priority);
    const limit = CROWD_DETAIL[plan.cars];
    for (let i = 0; i < visible.length; i++) {
      const geo = visible[i],
        obj = geo.pose;
      geo.nearAllowed = i < limit;
      geo.update(obj, cam, this.lighting.sun, false, dt, this);
      geo.lit = i < 3 && (!arena || geo.range < 65 ** 2);
      if (geo.lit) this.ice.light(obj, geo, cam, i + 1);
      if (arena && geo.range > (tier === 0 ? 66 : 95) ** 2) continue;
      const weight =
        [0.32, 0.64, 0.86][plan.snow] *
        (arena ? (i < limit ? 1 : 0.28) * (1 - 0.85 * smooth(21, 87, Math.sqrt(geo.range))) : 1);
      this.spray.emit(obj, dt, weight, snow?.press(obj), geo.center, geo.cfg.model, geo);
      this.traces.push(obj, obj.id, geo.center);
    }
    beamShadows(this.ice.uniforms);
    if (!this.show) this.traces.push(state, 'self', this.driver.center);
    this.traces.tick(dt);
    this.driftSnow.update(plan.snow, this.theme, this.show);
    this.flakes.update(
      dt,
      WEATHER[this.theme].flakes * [0.24, 0.77, 1][plan.snow],
      this.px,
      this.show || mode > 3 ? null : state,
      this.show ? null : this.closeLamps[0]
    );
    this.spray.emit(
      state,
      dt,
      [0.51, 0.89, 1.12][plan.snow],
      snow?.press(state),
      this.driver.center,
      this.driver.cfg.model,
      this.driver
    );
    this.spray.tick(dt, this.theme);
    const r = this.renderer;
    r.info.reset();
    // Medium shadows share the spare frame with medium ice. When the
    // two controls differ, give the shadow map its own update cadence.
    if (
      reset ||
      plan.shadow !== 1 ||
      (plan.reflection === 1 ? !refreshIce : !this.skipShadow) ||
      dt > 0.032 ||
      this.eyes.active ||
      this.inspection
    ) {
      this.sunShadow.draw(this, state, plan.shadow);
      this.skipShadow = true;
    } else this.skipShadow = false;
    if (this.eyes.active) this.cabinLight.draw(this, state, plan.shadow);
    if (refreshIce) {
      const omit = this.eyes.active ? this.driver.group : this.show ? this.driver.shadow : null;
      this.mirror.draw(cam, this.mirrorHidden, omit);
    }
    if (
      mode === 3 &&
      !this.show &&
      (this.first ||
        this.age < this.lastRear ||
        (tier === 1 ? !refreshIce : this.age - this.lastRear >= (tier === 2 ? 0.015 : 0.078)))
    ) {
      this.lastRear = this.age;
      const rear = this.rearCamera;
      const s = Math.sin(state.yaw),
        c = Math.cos(state.yaw);
      rear.position.set(state.x - 0.64 * s, 1.276, state.z + 0.64 * c);
      rear.lookAt(rear.position.x - s * 15, 0.52, rear.position.z + c * 15);
      this.driver.group.visible = false;
      this.ice.uniforms.glints.value = 0;
      this.ice.uniforms.mirrorPower.value = 0;
      // Snow close to the tail can fill a whole small mirror in a drift.
      const spray = this.spray.material.uniforms;
      spray.reflected.value = 1;
      r.setRenderTarget(this.rearBuffer);
      r.render(this.scene, rear);
      r.setRenderTarget(null);
      this.ice.uniforms.glints.value = 1;
      this.ice.uniforms.mirrorPower.value = this.mirror.enabled ? 1 : 0;
      this.driver.group.visible = true;
      spray.reflected.value = 0;
    }
    r.render(this.scene, cam);
    this.first = false;
  }
  adapt(dt) {
    if (dt <= 0 || this.quality !== 'auto') return;
    // A WebView using software graphics can spend hundreds of ms per
    // frame. Four consecutive misses warrant immediate relief, even before
    // the ordinary sample window fills. Ignore single compilation stalls.
    this.overruns = dt >= 0.1 ? (this.overruns || 0) + 1 : 0;
    if (this.overruns >= 4 && (this.auto > 0 || this.resScale > 0.731)) {
      this.auto = 0;
      this.trialFps = 0;
      this.resScale = 0.73;
      this.lowFrames = this.fastFrames = this.sampleTime = this.frames = 0;
      this.upgradeDelay = 6;
      this.sizeDirty = true;
      return;
    }
    if (this.age < 1.2) return;
    // Avoid reacting to a single compile or a tab switch. Drop a tier promptly
    // on sustained overload, recover resolution only after long stable periods.
    this.sampleTime += Math.min(0.12, dt);
    this.frames++;
    if (this.sampleTime < 1.6) return;
    const fps = this.frames / this.sampleTime;
    this.sampleTime = this.frames = 0;
    this.upgradeDelay = Math.max(0, this.upgradeDelay - 1);
    // Test this path once, only after a sustained miss. Retain the
    // sharper scaling only for a measured win on this device. A slow GPU
    // that gains nothing goes straight back to standard filtering.
    if (this.trialFps) {
      this.aligned = fps >= 28 && fps > this.trialFps * 1.18;
      this.trialFps = 0;
      this.sizeDirty = true;
    } else if (fps < 40 && this.alignment && this.aligned === undefined) {
      this.trialFps = fps;
      this.aligned = this.sizeDirty = true;
      this.fastFrames = this.lowFrames = 0;
      return;
    }
    const aligned = this.aligned && this.alignment;
    const target = aligned ? 29 : this.mobile && this.auto ? 49 : this.auto ? 43 : 36;
    this.lowFrames = fps < target ? this.lowFrames + 1 : 0;
    this.fastFrames = fps > 56 && !this.upgradeDelay ? this.fastFrames + 1 : 0;
    if ((this.lowFrames >= 2 || fps < 24) && (this.auto > 0 || this.resScale > 0.731)) {
      // A small drop in pixel count is less intrusive than losing real
      // reflections for a long bend. Keep native-resolution touch targets.
      if (aligned && this.auto === 0) return;
      if (!aligned && this.mobile && this.auto > 0 && fps >= 36 && this.resScale > 0.83) {
        this.resScale = Math.max(0.82, this.resScale - 0.09);
      } else if (this.auto > 0) {
        this.auto--;
        this.resScale = this.auto === 0 ? 1 : Math.min(1, this.resScale + 0.06);
      } else this.resScale = Math.max(0.73, this.resScale - 0.09);
      this.upgradeDelay = 10;
    } else if (this.fastFrames >= 6 && (this.auto < 2 || this.resScale < 0.999)) {
      if (this.resScale < 0.999) this.resScale = Math.min(1, this.resScale + 0.09);
      else this.auto++;
    } else return;
    this.fastFrames = this.lowFrames = 0;
    this.sizeDirty = true;
  }
}

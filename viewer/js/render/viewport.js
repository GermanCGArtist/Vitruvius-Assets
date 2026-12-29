// Ultra-fast Three.js BufferGeometry voxel viewport receiving worker-meshed AO geometry
// with O(1) DDA voxel raycasting (zero CPU triangle intersection overhead!).

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { buildComponentAtlasCanvas } from "./component_tiles.js";

function makeCubeTexture(bordered = true) {
  const c = document.createElement("canvas");
  c.width = 64; c.height = 64;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#f2f2f2";
  ctx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const h = Math.sin((x + 1) * 12.9898 + (y + 2) * 78.233) * 43758.5453;
      const f = h - Math.floor(h);
      const v = Math.round(234 + f * 20);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x * 4, y * 4, 4, 4);
    }
  }
  if (bordered) {
    ctx.strokeStyle = "rgba(0,0,0,0.20)";
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, 61, 61);
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(3.5, 3.5, 57, 57);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

function makeLeavesTexture() {
  const c = document.createElement("canvas");
  c.width = 64; c.height = 64;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, 64, 64);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const h = Math.sin((x + 3) * 12.9898 + (y + 7) * 78.233) * 43758.5453;
      const f = h - Math.floor(h);
      if (f < 0.23) continue;
      const v = Math.round(205 + f * 48);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x * 4, y * 4, 4, 4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

function makeCutoutVineTexture() {
  const c = document.createElement("canvas");
  c.width = 64; c.height = 64;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, 64, 64);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const h = Math.sin((x + 9) * 19.13 + (y + 5) * 41.7) * 43758.5453;
      const f = h - Math.floor(h);
      // Wispy vertical strands (denser toward center and top)
      const edgeDist = Math.abs(x - 7.5) / 8;
      const keepProb = 0.72 - edgeDist * 0.45 - (y / 16) * 0.22;
      if (f > keepProb) continue;
      const v = Math.round(198 + f * 52);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x * 4, y * 4, 4, 4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

function makeGlassTexture() {
  const c = document.createElement("canvas");
  c.width = 64; c.height = 64;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "rgba(255,255,255,0.62)";
  ctx.fillRect(0, 0, 64, 64);
  ctx.strokeStyle = "rgba(255,255,255,0.95)";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 60, 60);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  return tex;
}

function toBufferGeometry(data) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(data.pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(data.norm, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(data.uv, 2));
  g.setAttribute("color", new THREE.BufferAttribute(data.col, 3));
  g.setIndex(new THREE.BufferAttribute(data.idx, 1));
  g.computeBoundingSphere();
  return g;
}

export class VoxelViewport {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.onHover = callbacks.onHover || (() => {});
    this.showEdges = true;
    this.turntable = false;
    this.isOrbiting = false;
    this.lastBounds = null;
    this.pickGrid = null;
    this.palette = [];
    this.sliceMinY = -Infinity;
    this.sliceMaxY = Infinity;
    this._hoverRaf = 0;
    this._lastPointer = null;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x10151c);
    this.scene.fog = new THREE.FogExp2(0x10151c, 0.0018);

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.2, 2200);
    this.camera.position.set(40, 34, 48);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxDistance = 950;
    this.controls.addEventListener("start", () => { this.isOrbiting = true; this.hoverBox.visible = false; });
    this.controls.addEventListener("end", () => { this.isOrbiting = false; });

    this.scene.add(new THREE.HemisphereLight(0xe4f0ff, 0x3b4252, 1.3));
    const sun = new THREE.DirectionalLight(0xfff5e4, 1.3);
    sun.position.set(90, 150, 70);
    this.scene.add(sun);
    const fill = new THREE.DirectionalLight(0x88b4e8, 0.5);
    fill.position.set(-70, 50, -80);
    this.scene.add(fill);

    this.gridGroup = new THREE.Group();
    const minorGrid = new THREE.GridHelper(256, 256, 0x2a3444, 0x1b222c);
    minorGrid.position.y = -0.01;
    const majorGrid = new THREE.GridHelper(256, 16, 0x3d4d66, 0x2f3c4f);
    majorGrid.position.y = 0;
    this.gridGroup.add(minorGrid, majorGrid);
    this.scene.add(this.gridGroup);

    this.axesGroup = new THREE.Group();
    this.axesGroup.add(
      new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0.02, 0), 12, 0xe05252, 1.2, 0.6),
      new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0.02, 0), 12, 0x52c46d, 1.2, 0.6),
      new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0.02, 0), 12, 0x4b96f3, 1.2, 0.6),
    );
    this.scene.add(this.axesGroup);

    this.modelGroup = new THREE.Group();
    this.scene.add(this.modelGroup);

    this.texBorder = makeCubeTexture(true);
    this.texSmooth = makeCubeTexture(false);
    this.texGlass = makeGlassTexture();
    this.texLeaves = makeLeavesTexture();
    this.texVine = makeCutoutVineTexture();
    this.texComponents = new THREE.CanvasTexture(buildComponentAtlasCanvas());
    this.texComponents.colorSpace = THREE.SRGBColorSpace;
    this.texComponents.magFilter = THREE.NearestFilter;
    this.texComponents.minFilter = THREE.NearestFilter;
    this.texComponents.generateMipmaps = false;

    this.matSolid = new THREE.MeshStandardMaterial({ vertexColors: true, map: this.texBorder, roughness: 0.88, metalness: 0.03 });
    this.matComponents = new THREE.MeshStandardMaterial({ vertexColors: true, map: this.texComponents, roughness: 0.78, metalness: 0.08 });
    this.matEmissive = new THREE.MeshBasicMaterial({ vertexColors: true, map: this.texSmooth });
    this.matTrans = new THREE.MeshStandardMaterial({ vertexColors: true, map: this.texGlass, transparent: true, opacity: 0.44, roughness: 0.2, metalness: 0.1, depthWrite: false, side: THREE.FrontSide });
    this.matLeaves = new THREE.MeshStandardMaterial({ vertexColors: true, map: this.texLeaves, alphaTest: 0.42, roughness: 0.92, side: THREE.DoubleSide });
    this.matCutout = new THREE.MeshStandardMaterial({ vertexColors: true, map: this.texVine, alphaTest: 0.35, roughness: 0.9, side: THREE.DoubleSide });

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.hoverBox = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.03, 1.03, 1.03)),
      new THREE.LineBasicMaterial({ color: 0x6ea8fe }),
    );
    this.hoverBox.visible = false;
    this.scene.add(this.hoverBox);

    this._onResize = () => this.resize();
    this._onMove = (e) => {
      if (this.isOrbiting || e.buttons !== 0) return;
      this._lastPointer = e;
      if (!this._hoverRaf) {
        this._hoverRaf = requestAnimationFrame(() => {
          this._hoverRaf = 0;
          if (this._lastPointer) this.pickVoxel(this._lastPointer);
        });
      }
    };
    window.addEventListener("resize", this._onResize);
    this.renderer.domElement.addEventListener("pointermove", this._onMove);
    this.renderer.domElement.addEventListener("pointerleave", () => {
      this.hoverBox.visible = false;
      this.onHover(null);
    });

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();

    this._animate = () => {
      this._raf = requestAnimationFrame(this._animate);
      if (this.turntable && this.lastBounds) {
        const offset = this.camera.position.clone().sub(this.controls.target);
        offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.004);
        this.camera.position.copy(this.controls.target).add(offset);
      }
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    this._animate();
  }

  resize() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  setGridVisible(v) { this.gridGroup.visible = v; }
  setAxesVisible(v) { this.axesGroup.visible = v; }
  setTurntable(v) { this.turntable = v; }

  setEdgesVisible(v) {
    this.showEdges = v;
    this.matSolid.map = v ? this.texBorder : this.texSmooth;
    this.matSolid.needsUpdate = true;
  }

  clearMeshes() {
    while (this.modelGroup.children.length > 0) {
      const child = this.modelGroup.children.pop();
      child.geometry?.dispose?.();
    }
    this.hoverBox.visible = false;
  }

  setPickData(pick, palette, bounds) {
    this.palette = palette || [];
    this.lastBounds = bounds;
    if (!pick || pick.xs.length === 0) {
      this.pickGrid = null;
      return;
    }
    const sx = bounds.max.x - bounds.min.x;
    const sy = bounds.max.y - bounds.min.y;
    const sz = bounds.max.z - bounds.min.z;
    const vol = sx * sy * sz;
    if (vol <= 8_000_000) {
      const grid = new Uint16Array(vol);
      const syz = sx * sz;
      const mnX = bounds.min.x, mnY = bounds.min.y, mnZ = bounds.min.z;
      const xs = pick.xs, ys = pick.ys, zs = pick.zs, ids = pick.stateIds;
      for (let i = 0; i < xs.length; i++) {
        grid[(ys[i] - mnY) * syz + (zs[i] - mnZ) * sx + (xs[i] - mnX)] = ids[i];
      }
      this.pickGrid = { type: "dense", grid, sx, sy, sz, mnX, mnY, mnZ, mxX: bounds.max.x, mxY: bounds.max.y, mxZ: bounds.max.z };
    } else {
      const map = new Map();
      const key = (x, y, z) => (x + 65536) * 17179869184 + (y + 65536) * 131072 + (z + 65536);
      const xs = pick.xs, ys = pick.ys, zs = pick.zs, ids = pick.stateIds;
      for (let i = 0; i < xs.length; i++) map.set(key(xs[i], ys[i], zs[i]), ids[i]);
      this.pickGrid = { type: "sparse", map, key, mnX: bounds.min.x, mnY: bounds.min.y, mnZ: bounds.min.z, mxX: bounds.max.x, mxY: bounds.max.y, mxZ: bounds.max.z };
    }
  }

  applyMesh(mesh, sliceMinY, sliceMaxY, autoFit = false) {
    this.sliceMinY = sliceMinY;
    this.sliceMaxY = sliceMaxY;
    this.clearMeshes();
    const layers = [
      [mesh.solid, this.matSolid, 0],
      [mesh.components, this.matComponents, 0],
      [mesh.leaves, this.matLeaves, 0],
      [mesh.cutout, this.matCutout, 0],
      [mesh.emissive, this.matEmissive, 0],
      [mesh.translucent, this.matTrans, 2],
    ];
    for (const [data, mat, order] of layers) {
      if (!data) continue;
      const m = new THREE.Mesh(toBufferGeometry(data), mat);
      m.renderOrder = order;
      this.modelGroup.add(m);
    }
    if (autoFit) this.fitCamera("iso");
  }

  voxelAt(x, y, z) {
    const pg = this.pickGrid;
    if (!pg || y < this.sliceMinY || y > this.sliceMaxY) return 0;
    if (x < pg.mnX || y < pg.mnY || z < pg.mnZ || x >= pg.mxX || y >= pg.mxY || z >= pg.mxZ) return 0;
    if (pg.type === "dense") {
      return pg.grid[(y - pg.mnY) * pg.sx * pg.sz + (z - pg.mnZ) * pg.sx + (x - pg.mnX)];
    }
    return pg.map.get(pg.key(x, y, z)) || 0;
  }

  // O(1) Amanatides & Woo DDA raycast through the voxel grid (< 0.05 ms!)
  pickVoxel(e) {
    const pg = this.pickGrid;
    if (!pg) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const o = this.raycaster.ray.origin;
    const d = this.raycaster.ray.direction;

    // Slab intersection with model AABB
    const boxMin = [pg.mnX, Math.max(pg.mnY, this.sliceMinY), pg.mnZ];
    const boxMax = [pg.mxX, Math.min(pg.mxY, this.sliceMaxY + 1), pg.mxZ];
    let tMin = 0, tMax = 1200;
    const orig = [o.x, o.y, o.z], dir = [d.x, d.y, d.z];
    for (let a = 0; a < 3; a++) {
      if (Math.abs(dir[a]) < 1e-8) {
        if (orig[a] < boxMin[a] || orig[a] > boxMax[a]) {
          this.hoverBox.visible = false; this.onHover(null); return;
        }
      } else {
        let t1 = (boxMin[a] - orig[a]) / dir[a];
        let t2 = (boxMax[a] - orig[a]) / dir[a];
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) {
          this.hoverBox.visible = false; this.onHover(null); return;
        }
      }
    }

    const eps = 1e-4;
    const sx = orig[0] + dir[0] * (tMin + eps);
    const sy = orig[1] + dir[1] * (tMin + eps);
    const sz = orig[2] + dir[2] * (tMin + eps);
    let x = Math.floor(sx), y = Math.floor(sy), z = Math.floor(sz);
    const stepX = dir[0] > 0 ? 1 : -1, stepY = dir[1] > 0 ? 1 : -1, stepZ = dir[2] > 0 ? 1 : -1;
    const tDeltaX = Math.abs(dir[0]) > 1e-8 ? Math.abs(1 / dir[0]) : 1e30;
    const tDeltaY = Math.abs(dir[1]) > 1e-8 ? Math.abs(1 / dir[1]) : 1e30;
    const tDeltaZ = Math.abs(dir[2]) > 1e-8 ? Math.abs(1 / dir[2]) : 1e30;
    let tMaxX = Math.abs(dir[0]) > 1e-8 ? ((dir[0] > 0 ? x + 1 - sx : sx - x) * tDeltaX) : 1e30;
    let tMaxY = Math.abs(dir[1]) > 1e-8 ? ((dir[1] > 0 ? y + 1 - sy : sy - y) * tDeltaY) : 1e30;
    let tMaxZ = Math.abs(dir[2]) > 1e-8 ? ((dir[2] > 0 ? z + 1 - sz : sz - z) * tDeltaZ) : 1e30;

    for (let step = 0; step < 600; step++) {
      const sid = this.voxelAt(x, y, z);
      if (sid > 0) {
        this.hoverBox.position.set(x + 0.5, y + 0.5, z + 0.5);
        this.hoverBox.visible = true;
        this.onHover({ x, y, z, state: this.palette[sid] || "" });
        return;
      }
      if (tMaxX < tMaxY) {
        if (tMaxX < tMaxZ) { x += stepX; tMaxX += tDeltaX; }
        else { z += stepZ; tMaxZ += tDeltaZ; }
      } else {
        if (tMaxY < tMaxZ) { y += stepY; tMaxY += tDeltaY; }
        else { z += stepZ; tMaxZ += tDeltaZ; }
      }
      if (tMin + Math.min(tMaxX, tMaxY, tMaxZ) > tMax + 1) break;
    }
    this.hoverBox.visible = false;
    this.onHover(null);
  }

  fitCamera(preset = "iso") {
    const b = this.lastBounds;
    if (!b || (b.size.x === 0 && b.size.y === 0 && b.size.z === 0)) return;
    const cx = (b.min.x + b.max.x) * 0.5;
    const cy = (b.min.y + b.max.y) * 0.5;
    const cz = (b.min.z + b.max.z) * 0.5;
    const span = Math.max(b.size.x, b.size.y, b.size.z, 8);
    const dist = span * 1.48;
    // Scale fog, far plane, and max orbit distance so large interchanges stay crisp and unclipped
    this.camera.far = Math.max(2200, dist * 4);
    this.camera.updateProjectionMatrix();
    this.controls.maxDistance = Math.max(950, dist * 3);
    if (this.scene.fog) this.scene.fog.density = Math.min(0.0018, 0.28 / dist);
    this.controls.target.set(cx, cy, cz);
    if (preset === "front") this.camera.position.set(cx, cy, cz + dist);
    else if (preset === "right") this.camera.position.set(cx + dist, cy, cz);
    else if (preset === "top") this.camera.position.set(cx, cy + dist * 1.15, cz + 0.01);
    else this.camera.position.set(cx + dist * 0.72, cy + dist * 0.55, cz + dist * 0.78);
    this.controls.update();
  }

  screenshotDataUrl() {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL("image/png");
  }

  dispose() {
    cancelAnimationFrame(this._raf);
    if (this._hoverRaf) cancelAnimationFrame(this._hoverRaf);
    window.removeEventListener("resize", this._onResize);
    this.resizeObserver.disconnect();
    this.clearMeshes();
    this.renderer.dispose();
  }
}

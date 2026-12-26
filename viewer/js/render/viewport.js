// High-performance Three.js InstancedMesh voxel viewport with interior culling,
// directional stairs/slabs/beds/chests/torches, Y-layer slicing, hover inspection, and camera presets.

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { unpackPos, packPos, isAirId } from "../engine/evaluator.js";
import { stateProperties, shortId } from "../engine/block_utils.js";
import { blockColorRgb, classifyBlock, isOpaqueFullCube } from "./block_palette.js";

function makeVoxelTexture(mode = "cube") {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d");
  if (mode === "leaves") {
    ctx.fillStyle = "#c8c8c8";
    ctx.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const h = Math.sin((x + 3) * 12.9898 + (y + 7) * 78.233) * 43758.5453;
        const f = h - Math.floor(h);
        if (f < 0.22) { ctx.clearRect(x * 4, y * 4, 4, 4); continue; }
        const v = Math.round(188 + f * 62);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x * 4, y * 4, 4, 4);
      }
    }
  } else {
    ctx.fillStyle = "#f2f2f2";
    ctx.fillRect(0, 0, 64, 64);
    // Subtle Minecraft voxel grain
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const h = Math.sin((x + 1) * 12.9898 + (y + 2) * 78.233) * 43758.5453;
        const f = h - Math.floor(h);
        const v = Math.round(234 + f * 20);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x * 4, y * 4, 4, 4);
      }
    }
    if (mode === "cube") {
      ctx.strokeStyle = "rgba(0,0,0,0.22)";
      ctx.lineWidth = 3;
      ctx.strokeRect(1.5, 1.5, 61, 61);
      ctx.strokeStyle = "rgba(255,255,255,0.14)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(3.5, 3.5, 57, 57);
    } else if (mode === "glass") {
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.fillRect(0, 0, 64, 64);
      ctx.strokeStyle = "rgba(255,255,255,0.9)";
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, 60, 60);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

// Create real L-shaped stair BufferGeometry centered on [-0.5, 0.5]^3 facing +Z (south) back high
function createStairGeometry() {
  const g1 = new THREE.BoxGeometry(1, 0.5, 1);
  g1.translate(0, -0.25, 0);
  // Default facing=north has back wall at -Z; we build facing=+Z (back high at +Z) and rotate per facing
  const g2 = new THREE.BoxGeometry(1, 0.5, 0.5);
  g2.translate(0, 0.25, 0.25);
  return mergeSimpleBoxes([g1, g2]);
}

function mergeSimpleBoxes(geos) {
  let vertCount = 0, idxCount = 0;
  for (const g of geos) {
    vertCount += g.attributes.position.count;
    idxCount += g.index.count;
  }
  const pos = new Float32Array(vertCount * 3);
  const norm = new Float32Array(vertCount * 3);
  const uv = new Float32Array(vertCount * 2);
  const idx = new Uint32Array(idxCount);
  let vo = 0, io = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array, vo * 3);
    norm.set(g.attributes.normal.array, vo * 3);
    uv.set(g.attributes.uv.array, vo * 2);
    const gi = g.index.array;
    for (let i = 0; i < gi.length; i++) idx[io + i] = gi[i] + vo;
    vo += g.attributes.position.count;
    io += gi.length;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(norm, 3));
  out.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

const FACING_Y_ROT = {
  south: 0,
  north: Math.PI,
  east: Math.PI / 2,
  west: -Math.PI / 2,
};

export class VoxelViewport {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.onHover = callbacks.onHover || (() => {});
    this.showEdges = true;
    this.turntable = false;
    this.lastBounds = null;
    this.lastGeometry = null;
    this.lastPalette = null;
    this.sliceMinY = -Infinity;
    this.sliceMaxY = Infinity;
    this.pickMap = []; // per-mesh instance metadata for hover inspection

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x10151c);
    this.scene.fog = new THREE.FogExp2(0x10151c, 0.0022);

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.2, 2000);
    this.camera.position.set(40, 34, 48);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxDistance = 900;

    // Three-point CAD/daylight lighting
    this.scene.add(new THREE.HemisphereLight(0xdceaff, 0x3b4252, 1.15));
    const sun = new THREE.DirectionalLight(0xfff4df, 1.45);
    sun.position.set(80, 140, 65);
    this.scene.add(sun);
    const fill = new THREE.DirectionalLight(0x88b4e8, 0.48);
    fill.position.set(-70, 50, -80);
    this.scene.add(fill);

    // Ground grid & axes (Vitruvius style: 16-block major chunk lines)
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

    // Shared geometries & textures
    this.texCube = makeVoxelTexture("cube");
    this.texSmooth = makeVoxelTexture("smooth");
    this.texGlass = makeVoxelTexture("glass");
    this.texLeaves = makeVoxelTexture("leaves");
    this.geoCube = new THREE.BoxGeometry(1, 1, 1);
    this.geoStair = createStairGeometry();
    this.geoSlab = new THREE.BoxGeometry(1, 0.5, 1);
    this.geoBed = new THREE.BoxGeometry(1, 0.5625, 1);
    this.geoChest = new THREE.BoxGeometry(0.875, 0.875, 0.875);
    this.geoTorch = new THREE.BoxGeometry(0.18, 0.62, 0.18);
    this.geoCarpet = new THREE.BoxGeometry(1, 0.0625, 1);
    this.geoPost = new THREE.BoxGeometry(0.28, 1, 0.28);
    this.geoThin = new THREE.BoxGeometry(1, 1, 0.18);

    // Hover raycast
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.hoverBox = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.03, 1.03, 1.03)),
      new THREE.LineBasicMaterial({ color: 0x6ea8fe }),
    );
    this.hoverBox.visible = false;
    this.scene.add(this.hoverBox);

    this._onResize = () => this.resize();
    this._onMove = (e) => this.handlePointerMove(e);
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
        const angle = 0.004;
        const offset = this.camera.position.clone().sub(this.controls.target);
        offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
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
    if (this.lastGeometry) this.rebuildMeshes();
  }

  setSlice(minY, maxY) {
    this.sliceMinY = minY;
    this.sliceMaxY = maxY;
    if (this.lastGeometry) return this.rebuildMeshes();
    return { rendered: 0, culled: 0 };
  }

  setModel(geometry, palette, bounds, autoFit = false) {
    this.lastGeometry = geometry;
    this.lastPalette = palette;
    this.lastBounds = bounds;
    this.sliceMinY = bounds.min.y;
    this.sliceMaxY = Math.max(bounds.min.y, bounds.max.y - 1);
    const stats = this.rebuildMeshes();
    if (autoFit) this.fitCamera("iso");
    return stats;
  }

  clearMeshes() {
    while (this.modelGroup.children.length > 0) {
      const child = this.modelGroup.children.pop();
      child.material?.dispose?.();
      child.dispose?.();
    }
    this.pickMap = [];
    this.hoverBox.visible = false;
  }

  rebuildMeshes() {
    this.clearMeshes();
    const geo = this.lastGeometry;
    const pal = this.lastPalette;
    if (!geo || geo.blocks.size === 0) return { rendered: 0, culled: 0 };

    // Pre-classify palette entries once for speed
    const info = pal.states.map((st, id) => {
      if (id === 0 || isAirId(pal, id)) return null;
      const cls = classifyBlock(st);
      const rgb = blockColorRgb(st);
      const props = st.includes("[") ? stateProperties(st) : {};
      return { ...cls, rgb, props, state: st, short: shortId(st), opaqueCube: isOpaqueFullCube(st) && !cls.emissive };
    });

    const isOpaqueAt = (x, y, z) => {
      if (y < this.sliceMinY || y > this.sliceMaxY) return false;
      const sid = geo.blocks.get(packPos(x, y, z));
      if (!sid) return false;
      return Boolean(info[sid]?.opaqueCube);
    };

    const buckets = {
      cube: [],
      emissive: [],
      translucent: [],
      leaves: [],
      stairs: [],
      slab: [],
      bed: [],
      chest: [],
      torch: [],
      carpet: [],
      post: [],
      thin: [],
    };

    let culled = 0;
    let rendered = 0;

    for (const [k, sid] of geo.blocks) {
      const inf = info[sid];
      if (!inf) continue;
      const [x, y, z] = unpackPos(k);
      if (y < this.sliceMinY || y > this.sliceMaxY) continue;

      if (inf.opaqueCube &&
        isOpaqueAt(x + 1, y, z) && isOpaqueAt(x - 1, y, z) &&
        isOpaqueAt(x, y + 1, z) && isOpaqueAt(x, y - 1, z) &&
        isOpaqueAt(x, y, z + 1) && isOpaqueAt(x, y, z - 1)) {
        culled++;
        continue;
      }

      const bKey = inf.kind === "cube" ? (inf.emissive ? "emissive" : "cube") : inf.kind;
      buckets[bKey].push([x, y, z, sid]);
      rendered++;
    }

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    const buildBucket = (list, geometry, material, transformFn) => {
      if (list.length === 0) return;
      const mesh = new THREE.InstancedMesh(geometry, material, list.length);
      mesh.frustumCulled = false;
      for (let i = 0; i < list.length; i++) {
        const [x, y, z, sid] = list[i];
        const inf = info[sid];
        dummy.position.set(x + 0.5, y + 0.5, z + 0.5);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        if (transformFn) transformFn(dummy, inf);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        color.setRGB(inf.rgb[0] / 255, inf.rgb[1] / 255, inf.rgb[2] / 255, THREE.SRGBColorSpace);
        // Subtle shade boost for bed head pillows
        if (inf.kind === "bed" && inf.props.part === "head") color.offsetHSL(0, -0.15, 0.14);
        mesh.setColorAt(i, color);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.userData.pickList = list;
      mesh.userData.info = info;
      this.modelGroup.add(mesh);
      this.pickMap.push(mesh);
    };

    const cubeTex = this.showEdges ? this.texCube : this.texSmooth;
    buildBucket(buckets.cube, this.geoCube, new THREE.MeshStandardMaterial({ map: cubeTex, roughness: 0.85, metalness: 0.04 }));
    buildBucket(buckets.emissive, this.geoCube, new THREE.MeshStandardMaterial({ map: cubeTex, roughness: 0.4, metalness: 0.05, emissive: 0xffffff, emissiveIntensity: 0.42 }));
    buildBucket(buckets.translucent, this.geoCube, new THREE.MeshStandardMaterial({
      map: this.texGlass, transparent: true, opacity: 0.44, roughness: 0.2, metalness: 0.1, depthWrite: false,
    }));
    buildBucket(buckets.leaves, this.geoCube, new THREE.MeshStandardMaterial({
      map: this.texLeaves, alphaTest: 0.4, roughness: 0.9, metalness: 0.0, side: THREE.DoubleSide,
    }));
    buildBucket(buckets.stairs, this.geoStair, new THREE.MeshStandardMaterial({ map: cubeTex, roughness: 0.82, metalness: 0.04 }), (d, inf) => {
      const f = inf.props.facing || "north";
      d.rotation.y = FACING_Y_ROT[f] ?? 0;
      if (inf.props.half === "top") d.scale.y = -1;
    });
    buildBucket(buckets.slab, this.geoSlab, new THREE.MeshStandardMaterial({ map: cubeTex, roughness: 0.85, metalness: 0.04 }), (d, inf) => {
      if (inf.props.type === "double") d.scale.y = 2;
      else if (inf.props.type === "top") d.position.y += 0.25;
      else d.position.y -= 0.25;
    });
    buildBucket(buckets.bed, this.geoBed, new THREE.MeshStandardMaterial({ map: this.texSmooth, roughness: 0.85 }), (d) => {
      d.position.y -= 0.21875;
    });
    buildBucket(buckets.chest, this.geoChest, new THREE.MeshStandardMaterial({ map: cubeTex, roughness: 0.72, metalness: 0.08 }), (d) => {
      d.position.y -= 0.0625;
    });
    buildBucket(buckets.torch, this.geoTorch, new THREE.MeshStandardMaterial({ emissive: 0xffd27a, emissiveIntensity: 0.9, roughness: 0.3 }), (d) => {
      d.position.y -= 0.18;
    });
    buildBucket(buckets.carpet, this.geoCarpet, new THREE.MeshStandardMaterial({ map: this.texSmooth, roughness: 0.95 }), (d) => {
      d.position.y -= 0.46875;
    });
    buildBucket(buckets.post, this.geoPost, new THREE.MeshStandardMaterial({ map: this.texSmooth, roughness: 0.78 }));
    buildBucket(buckets.thin, this.geoThin, new THREE.MeshStandardMaterial({ map: cubeTex, roughness: 0.8 }), (d, inf) => {
      const f = inf.props.facing || "south";
      d.rotation.y = FACING_Y_ROT[f] ?? 0;
    });

    return { rendered, culled };
  }

  fitCamera(preset = "iso") {
    const b = this.lastBounds;
    if (!b || (b.size.x === 0 && b.size.y === 0 && b.size.z === 0)) return;
    const cx = (b.min.x + b.max.x) * 0.5;
    const cy = (b.min.y + b.max.y) * 0.5;
    const cz = (b.min.z + b.max.z) * 0.5;
    const span = Math.max(b.size.x, b.size.y, b.size.z, 8);
    const dist = span * 1.48;
    this.controls.target.set(cx, cy, cz);
    if (preset === "front") this.camera.position.set(cx, cy, cz + dist);
    else if (preset === "right") this.camera.position.set(cx + dist, cy, cz);
    else if (preset === "top") this.camera.position.set(cx, cy + dist * 1.15, cz + 0.01);
    else this.camera.position.set(cx + dist * 0.72, cy + dist * 0.55, cz + dist * 0.78);
    this.controls.update();
  }

  handlePointerMove(e) {
    if (this.pickMap.length === 0) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickMap, false);
    if (hits.length === 0) {
      this.hoverBox.visible = false;
      this.onHover(null);
      return;
    }
    const h = hits[0];
    const item = h.object.userData.pickList[h.instanceId];
    if (!item) return;
    const [x, y, z, sid] = item;
    this.hoverBox.position.set(x + 0.5, y + 0.5, z + 0.5);
    this.hoverBox.visible = true;
    this.onHover({ x, y, z, state: h.object.userData.info[sid]?.state || "" });
  }

  screenshotDataUrl() {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL("image/png");
  }

  dispose() {
    cancelAnimationFrame(this._raf);
    window.removeEventListener("resize", this._onResize);
    this.resizeObserver.disconnect();
    this.clearMeshes();
    this.renderer.dispose();
  }
}

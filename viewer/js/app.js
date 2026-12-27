import { blockColorHex, COMMON_BLOCKS } from "./render/block_palette.js";
import { VoxelViewport } from "./render/viewport.js";

const ASSETS_BASE = "../assets/";

const el = (id) => document.getElementById(id);
const assetListEl = el("asset-list");
const assetSearchEl = el("asset-search");
const assetCountEl = el("asset-count");
const paramPanelEl = el("param-panel");
const paramCountEl = el("param-count");
const hudAssetEl = el("hud-asset");
const hudStatsEl = el("hud-stats");
const hudHoverEl = el("hud-hover");
const bannerEl = el("status-banner");
const drawerEl = el("bottom-drawer");
const drawerBodyEl = el("drawer-body");
const autoEvalEl = el("auto-eval");
const sliceMinEl = el("slice-min");
const sliceMaxEl = el("slice-max");
const sliceLabelEl = el("slice-label");

const datalistEl = el("mc-blocks");
for (const b of COMMON_BLOCKS) {
  const opt = document.createElement("option");
  opt.value = b;
  datalistEl.appendChild(opt);
}

const viewport = new VoxelViewport(el("viewport-stage"), {
  onHover(info) {
    if (!info) { hudHoverEl.style.display = "none"; return; }
    hudHoverEl.style.display = "block";
    hudHoverEl.innerHTML = `<strong>(${info.x}, ${info.y}, ${info.z})</strong> · ${escapeHtml(info.state)}`;
  },
});

const worker = new Worker("./js/worker.js", { type: "module" });

const state = {
  catalog: [],
  currentAsset: null,
  rawSource: "",
  sourceKind: "vgs",
  hasPython: false,
  params: [],
  values: {},
  initOverrides: null,
  reqSeq: 0,
  activeEvalId: 0,
  evalBusy: false,
  pendingEval: null,     // { autoFit }
  sliceBusy: false,
  pendingSlice: null,    // { minY, maxY }
  lastStats: null,       // { blockCount, bounds, paletteCounts, evalMs, meshMs }
  evalTimer: null,
  activeTab: "palette",
  logs: [],
  hasModel: false,
  prewarmSent: false,
};

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function showBanner(msg, isError = false) {
  if (!msg) {
    bannerEl.className = "status-banner hidden";
    bannerEl.textContent = "";
    return;
  }
  bannerEl.className = isError ? "status-banner error" : "status-banner";
  bannerEl.textContent = msg;
}

function updateStatsHud(rendered, culled, updating = false) {
  const st = state.lastStats;
  if (!st) return;
  const b = st.bounds.size;
  hudStatsEl.style.display = "block";
  hudStatsEl.innerHTML =
    `<strong>${st.blockCount.toLocaleString()}</strong> blocks` +
    ` · ${b.x}×${b.y}×${b.z}` +
    ` · ${rendered.toLocaleString()} drawn` +
    (culled ? ` (${culled.toLocaleString()} culled)` : "") +
    ` · ${Math.round(st.evalMs)} ms eval / ${Math.round(st.meshMs)} ms mesh` +
    (updating ? ` · <span style="color:#4ea1ff">updating…</span>` : "");
}

function paramKey(p) {
  if (p.kind === "node") return p.id;
  if (p.kind === "py") return `${p.nodeId}::py::${p.name}`;
  return `${p.nodeId}::seed`;
}

function sameValue(a, b) {
  if (typeof a === "object" && a && typeof b === "object" && b) {
    return a.x === b.x && a.y === b.y && a.z === b.z;
  }
  return a === b;
}

function guessRange(p) {
  if (p.min != null && p.max != null) return [p.min, p.max];
  const n = p.name.toLowerCase();
  const def = Number(p.defaultValue) || 0;
  if (n.includes("twist") || n.includes("angle")) return [-360, 360];
  if (n.includes("stilt")) return [1, 48];
  if (n.includes("bed_stor")) return [0, 10];
  if (n.includes("dump_stor")) return [0, 16];
  if (n.includes("height")) return [8, 256];
  if (n.includes("radius")) return [4, 64];
  if (n.includes("beam")) return [2, 24];
  if (p.min != null) return [p.min, Math.max(p.min + 10, Math.round(def * 2) || 64)];
  if (p.max != null) return [Math.min(0, p.max - 10), p.max];
  return [Math.min(0, Math.floor(def)), Math.max(16, Math.ceil(def * 2.5))];
}

// Worker message loop with latest-wins coalescing
worker.onmessage = (e) => {
  const msg = e.data;
  if (msg.type === "prewarmed") {
    return;
  }
  if (msg.type === "status") {
    if (!state.hasModel || /loading python/i.test(msg.message)) showBanner(msg.message, false);
    else updateStatsHud(state.lastRendered || 0, state.lastCulled || 0, true);
    return;
  }
  if (msg.type === "error") {
    state.evalBusy = false;
    state.sliceBusy = false;
    state.logs.push(`[ERROR] ${msg.message}`);
    renderDrawer();
    showBanner(msg.message, true);
    flushPending();
    return;
  }
  if (msg.type === "loaded") {
    if (msg.reqId !== state.activeLoadId) return;
    state.hasPython = msg.hasPython;
    state.params = msg.params;
    state.values = {};
    for (const p of state.params) {
      const k = paramKey(p);
      const dv = typeof p.defaultValue === "object" ? { ...p.defaultValue } : p.defaultValue;
      state.values[k] = state.initOverrides && Object.prototype.hasOwnProperty.call(state.initOverrides, p.name)
        ? state.initOverrides[p.name]
        : dv;
    }
    state.initOverrides = null;
    renderCatalog();
    renderParams();
    hudAssetEl.innerHTML = `<strong>${escapeHtml(state.currentAsset.name)}</strong> · <span class="badge ${state.hasPython ? "python" : "native"}">${state.hasPython ? "python" : "native"}</span>`;
    requestEval(true);
    return;
  }
  if (msg.type === "result") {
    state.evalBusy = false;
    if (msg.reqId === state.activeEvalId) {
      state.hasModel = true;
      state.logs = msg.logs || [];
      state.lastRendered = msg.mesh.rendered;
      state.lastCulled = msg.mesh.culled;
      state.lastStats = {
        blockCount: msg.blockCount,
        bounds: msg.bounds,
        paletteCounts: msg.paletteCounts,
        evalMs: msg.evalMs,
        meshMs: msg.meshMs,
      };
      viewport.setPickData(msg.pick, msg.palette, msg.bounds);
      viewport.applyMesh(msg.mesh, msg.sliceMinY, msg.sliceMaxY, msg.autoFit);

      sliceMinEl.min = String(msg.sliceMinY);
      sliceMinEl.max = String(msg.sliceMaxY);
      sliceMinEl.value = String(msg.sliceMinY);
      sliceMaxEl.min = String(msg.sliceMinY);
      sliceMaxEl.max = String(msg.sliceMaxY);
      sliceMaxEl.value = String(msg.sliceMaxY);
      sliceLabelEl.textContent = "all";

      updateStatsHud(msg.mesh.rendered, msg.mesh.culled, Boolean(state.pendingEval));
      renderDrawer();
      showBanner(null);

      // Silently pre-warm Pyodide in the background once the initial native asset is rendered!
      if (!state.prewarmSent && !state.hasPython) {
        state.prewarmSent = true;
        setTimeout(() => worker.postMessage({ type: "prewarm" }), 400);
      }
    }
    flushPending();
    return;
  }
  if (msg.type === "sliced") {
    state.sliceBusy = false;
    state.lastRendered = msg.mesh.rendered;
    state.lastCulled = msg.mesh.culled;
    if (state.lastStats) state.lastStats.meshMs = msg.meshMs;
    viewport.applyMesh(msg.mesh, msg.sliceMinY, msg.sliceMaxY, false);
    updateStatsHud(msg.mesh.rendered, msg.mesh.culled, false);
    flushPending();
  }
};

function flushPending() {
  if (state.pendingEval && !state.evalBusy) {
    const p = state.pendingEval;
    state.pendingEval = null;
    sendEval(p.autoFit);
  } else if (state.pendingSlice && !state.sliceBusy && !state.evalBusy) {
    const s = state.pendingSlice;
    state.pendingSlice = null;
    sendSlice(s.minY, s.maxY);
  }
}

function sendEval(autoFit) {
  state.evalBusy = true;
  const reqId = ++state.reqSeq;
  state.activeEvalId = reqId;
  if (state.hasModel) updateStatsHud(state.lastRendered || 0, state.lastCulled || 0, true);
  else showBanner(state.hasPython ? "Evaluating Python HDA…" : "Evaluating…", false);
  worker.postMessage({ type: "eval", reqId, overrides: { ...state.values }, autoFit });
}

function requestEval(autoFit = false) {
  if (state.evalBusy) {
    state.pendingEval = { autoFit: autoFit || Boolean(state.pendingEval?.autoFit) };
    return;
  }
  sendEval(autoFit);
}

function sendSlice(minY, maxY) {
  state.sliceBusy = true;
  const reqId = ++state.reqSeq;
  worker.postMessage({ type: "slice", reqId, minY, maxY });
}

function requestSlice(minY, maxY) {
  if (state.sliceBusy || state.evalBusy) {
    state.pendingSlice = { minY, maxY };
    return;
  }
  sendSlice(minY, maxY);
}

function renderCatalog() {
  const q = assetSearchEl.value.trim().toLowerCase();
  const filtered = state.catalog.filter((a) => {
    if (!q) return true;
    return [a.name, a.category, a.description, a.engine, ...(a.tags || [])].join(" ").toLowerCase().includes(q);
  });
  assetCountEl.textContent = String(filtered.length);
  const byCat = new Map();
  for (const a of filtered) {
    const c = a.category || "Assets";
    if (!byCat.has(c)) byCat.set(c, []);
    byCat.get(c).push(a);
  }
  assetListEl.innerHTML = "";
  for (const [cat, items] of byCat) {
    const lbl = document.createElement("div");
    lbl.className = "cat-label";
    lbl.textContent = cat;
    assetListEl.appendChild(lbl);
    for (const a of items) {
      const card = document.createElement("div");
      card.className = "asset-card" + (state.currentAsset?.id === a.id ? " active" : "");
      card.innerHTML = `
        <div class="asset-title-row">
          <span class="asset-name">${escapeHtml(a.name)}</span>
          <span class="badge ${a.engine === "python" ? "python" : "native"}">${escapeHtml(a.engine)}</span>
        </div>
        <div class="asset-desc">${escapeHtml(a.description || a.file)}</div>
      `;
      card.addEventListener("click", () => loadCatalogAsset(a));
      assetListEl.appendChild(card);
    }
  }
}

async function loadCatalogAsset(asset, initialOverrides = null) {
  state.hasModel = false;
  state.pendingEval = null;
  state.pendingSlice = null;
  showBanner(`Loading ${asset.name}…`);
  try {
    const res = await fetch(ASSETS_BASE + asset.file);
    if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${asset.file}`);
    const text = await res.text();
    const ext = asset.file.toLowerCase().split(".").pop();
    applySource(asset, text, ext, initialOverrides);
    updateUrlHash();
  } catch (err) {
    showBanner(`Failed to load ${asset.name}: ${err.message}`, true);
  }
}

function applySource(assetMeta, text, ext, initialOverrides = null) {
  state.currentAsset = assetMeta;
  state.rawSource = text;
  state.sourceKind = ext === "py" ? "py" : (ext === "lasm" || ext === "json" ? "lasm" : "vgs");
  state.initOverrides = initialOverrides;
  state.logs = [];
  const reqId = ++state.reqSeq;
  state.activeLoadId = reqId;
  worker.postMessage({ type: "load", reqId, name: assetMeta.name, text, sourceKind: state.sourceKind });
}

function renderParams() {
  paramCountEl.textContent = String(state.params.length);
  paramPanelEl.innerHTML = "";
  if (state.params.length === 0) {
    paramPanelEl.innerHTML = `<div class="param-tip" style="padding:8px;">No exposed HDA parameters found on this asset.</div>`;
    return;
  }

  const folders = new Map();
  for (const p of state.params) {
    const f = p.folder || "Parameters";
    if (!folders.has(f)) folders.set(f, []);
    folders.get(f).push(p);
  }

  let folderIdx = 0;
  for (const [folderName, list] of folders) {
    const det = document.createElement("details");
    det.className = "param-folder";
    det.open = folderIdx < 4 || list.length <= 12;
    folderIdx++;
    const sum = document.createElement("summary");
    sum.textContent = `${folderName} (${list.length})`;
    det.appendChild(sum);

    const body = document.createElement("div");
    body.className = "folder-body";
    for (const p of list) {
      const k = paramKey(p);
      const val = state.values[k];
      const row = document.createElement("div");
      row.className = "param-row" + (sameValue(val, p.defaultValue) ? "" : " modified");
      row.dataset.key = k;

      const head = document.createElement("div");
      head.className = "param-head";
      const lbl = document.createElement("span");
      lbl.className = "param-label";
      lbl.textContent = p.label;
      head.appendChild(lbl);
      if (p.unit) {
        const u = document.createElement("span");
        u.className = "param-unit";
        u.textContent = p.unit;
        head.appendChild(u);
      }
      row.appendChild(head);

      const onChange = (newVal) => {
        state.values[k] = newVal;
        row.classList.toggle("modified", !sameValue(newVal, p.defaultValue));
        updateUrlHash();
        scheduleEval();
      };

      if (p.type === "INT" || p.type === "FLOAT") {
        const [lo, hi] = guessRange(p);
        const step = p.type === "INT" ? Math.max(1, Math.round(p.step || 1)) : (p.step || 0.05);
        const wrap = document.createElement("div");
        wrap.className = "num-controls";
        const slider = document.createElement("input");
        slider.type = "range";
        slider.min = String(lo);
        slider.max = String(hi);
        slider.step = String(step);
        slider.value = String(val);
        slider.disabled = p.readOnly;
        const num = document.createElement("input");
        num.type = "number";
        num.className = "field-input";
        if (p.min != null) num.min = String(p.min);
        if (p.max != null) num.max = String(p.max);
        num.step = String(step);
        num.value = String(val);
        num.disabled = p.readOnly;
        slider.addEventListener("input", () => {
          const v = p.type === "INT" ? Math.round(Number(slider.value)) : Number(slider.value);
          num.value = String(v);
          const heavyPy = state.hasPython && (state.lastStats?.evalMs || 0) > 250;
          if (heavyPy) {
            state.values[k] = v;
            row.classList.toggle("modified", !sameValue(v, p.defaultValue));
          } else {
            onChange(v);
          }
        });
        slider.addEventListener("change", () => {
          const v = p.type === "INT" ? Math.round(Number(slider.value)) : Number(slider.value);
          if (state.hasPython && (state.lastStats?.evalMs || 0) > 250) {
            onChange(v);
          }
        });
        num.addEventListener("change", () => {
          let v = Number(num.value);
          if (!Number.isFinite(v)) v = Number(p.defaultValue) || 0;
          if (p.min != null) v = Math.max(p.min, v);
          if (p.max != null) v = Math.min(p.max, v);
          if (p.type === "INT") v = Math.round(v);
          num.value = String(v);
          slider.value = String(Math.max(lo, Math.min(hi, v)));
          onChange(v);
        });
        wrap.append(slider, num);
        row.appendChild(wrap);
      } else if (p.type === "BOOL") {
        const wrap = document.createElement("label");
        wrap.className = "toggle-row";
        wrap.textContent = val ? "Enabled" : "Disabled";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = Boolean(val);
        cb.addEventListener("change", () => {
          wrap.firstChild.textContent = cb.checked ? "Enabled" : "Disabled";
          onChange(cb.checked);
        });
        wrap.appendChild(cb);
        row.appendChild(wrap);
      } else if (p.type === "CHOICE") {
        const sel = document.createElement("select");
        sel.className = "field-input";
        p.choices.forEach((c, idx) => {
          const opt = document.createElement("option");
          opt.value = String(idx);
          opt.textContent = c;
          if (idx === Number(val)) opt.selected = true;
          sel.appendChild(opt);
        });
        sel.addEventListener("change", () => onChange(Number(sel.value)));
        row.appendChild(sel);
      } else if (p.type === "BLOCK") {
        const wrap = document.createElement("div");
        wrap.className = "block-picker";
        const sw = document.createElement("span");
        sw.className = "swatch";
        sw.style.background = val ? blockColorHex(val) : "transparent";
        const inp = document.createElement("input");
        inp.type = "text";
        inp.className = "field-input";
        inp.setAttribute("list", "mc-blocks");
        inp.value = String(val ?? "");
        inp.placeholder = "(default / none)";
        inp.addEventListener("change", () => {
          const v = inp.value.trim();
          sw.style.background = v ? blockColorHex(v) : "transparent";
          onChange(v);
        });
        wrap.append(sw, inp);
        row.appendChild(wrap);
      } else if (p.type === "VECTOR") {
        const wrap = document.createElement("div");
        wrap.className = "vec-controls";
        for (const axis of ["x", "y", "z"]) {
          const inp = document.createElement("input");
          inp.type = "number";
          inp.className = "field-input";
          inp.step = String(p.step || 1);
          inp.value = String(val?.[axis] ?? 0);
          inp.title = axis.toUpperCase();
          inp.addEventListener("change", () => {
            const next = { ...(state.values[k] || { x: 0, y: 0, z: 0 }), [axis]: Number(inp.value) || 0 };
            onChange(next);
          });
          wrap.appendChild(inp);
        }
        row.appendChild(wrap);
      }

      if (p.tooltip) {
        const tip = document.createElement("div");
        tip.className = "param-tip";
        tip.textContent = p.tooltip;
        row.appendChild(tip);
      }
      body.appendChild(row);
    }

    det.appendChild(body);
    paramPanelEl.appendChild(det);
  }
}

function scheduleEval() {
  if (!autoEvalEl.checked) return;
  clearTimeout(state.evalTimer);
  const delay = state.hasPython ? 180 : 40;
  state.evalTimer = setTimeout(() => requestEval(false), delay);
}

function renderDrawer() {
  if (state.activeTab === "palette") {
    const st = state.lastStats;
    if (!st) { drawerBodyEl.textContent = "No result yet."; return; }
    drawerBodyEl.innerHTML = `<div class="palette-grid">${st.paletteCounts.map(([name, c]) =>
      `<div class="pal-item"><span class="swatch" style="background:${blockColorHex(name)}"></span><span class="pal-name" title="${escapeHtml(name)}">${escapeHtml(name.replace("minecraft:", ""))}</span><span class="pal-count">${c.toLocaleString()}</span></div>`
    ).join("")}</div>`;
  } else if (state.activeTab === "console") {
    drawerBodyEl.innerHTML = state.logs.length
      ? `<pre style="margin:0;white-space:pre-wrap;">${escapeHtml(state.logs.join("\n"))}</pre>`
      : "No console output from this evaluation.";
  } else {
    drawerBodyEl.innerHTML = `<pre style="margin:0;white-space:pre-wrap;">${escapeHtml(state.rawSource.slice(0, 40000))}${state.rawSource.length > 40000 ? "\n…(truncated)" : ""}</pre>`;
  }
}

function getModifiedParamsByName() {
  const out = {};
  for (const p of state.params) {
    const v = state.values[paramKey(p)];
    if (!sameValue(v, p.defaultValue)) out[p.name] = v;
  }
  return out;
}

function updateUrlHash() {
  if (!state.currentAsset || state.currentAsset.local) return;
  const mod = getModifiedParamsByName();
  const qp = new URLSearchParams();
  qp.set("asset", state.currentAsset.id);
  if (Object.keys(mod).length > 0) qp.set("p", JSON.stringify(mod));
  history.replaceState(null, "", "#" + qp.toString());
}

function patchSourceWithValues() {
  let text = state.rawSource;
  if (state.sourceKind === "lasm") return text;
  const mod = getModifiedParamsByName();
  if (Object.keys(mod).length === 0) return text;
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const p of state.params) {
      if (!(p.name in mod)) continue;
      const v = mod[p.name];
      if (p.kind === "node") {
        const nameMatch = line.includes(`name="${p.name}"`) || line.includes(`name=${p.name}`);
        if (nameMatch && !/^\s/.test(line)) {
          if (p.type === "INT" || p.type === "FLOAT") lines[i] = line.replace(/\bvalue=[^\s]+/, `value=${v}`);
          else if (p.type === "BLOCK") lines[i] = line.replace(/\bblock="[^"]*"|\bblock=[^\s]+/, `block="${v}"`);
          else if (p.type === "VECTOR" && v && typeof v === "object") lines[i] = line.replace(/\bvector=\[[^\]]*\]/, `vector=[${v.x},${v.y},${v.z}]`);
        }
      } else if (p.kind === "py") {
        const re = new RegExp(`^(\\s*#\\s*@param\\s+${p.name}\\s+\\w+\\s+(?:"[^"]*"|'[^']*'|\\S+)\\s+)([^\\s]+)`);
        if (re.test(line)) {
          if (p.type === "BLOCK") lines[i] = line.replace(re, `$1"${v}"`);
          else if (p.type === "BOOL") lines[i] = line.replace(re, `$1${v ? "true" : "false"}`);
          else if (p.type === "CHOICE") lines[i] = line.replace(new RegExp(`^(\\s*#\\s*@param\\s+${p.name}\\s+choice\\s+.*?)(\\s+default=\\S+)?$`), `$1 default=${v}`);
          else lines[i] = line.replace(re, `$1${v}`);
        }
      }
    }
  }
  return lines.join("\n");
}

function downloadBlob(content, filename, type) {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

assetSearchEl.addEventListener("input", renderCatalog);
el("btn-eval").addEventListener("click", () => requestEval(false));
el("btn-reset").addEventListener("click", () => {
  for (const p of state.params) {
    state.values[paramKey(p)] = typeof p.defaultValue === "object" ? { ...p.defaultValue } : p.defaultValue;
  }
  renderParams();
  updateUrlHash();
  requestEval(false);
});

el("btn-share").addEventListener("click", async () => {
  updateUrlHash();
  try {
    await navigator.clipboard.writeText(location.href);
    const btn = el("btn-share");
    btn.textContent = "Copied!";
    setTimeout(() => (btn.textContent = "Share Link"), 1400);
  } catch {
    prompt("Copy shareable link:", location.href);
  }
});

el("btn-export-json").addEventListener("click", () => {
  if (!state.currentAsset) return;
  const payload = {
    asset: state.currentAsset.id,
    file: state.currentAsset.file,
    params: Object.fromEntries(state.params.map((p) => [p.name, state.values[paramKey(p)]])),
  };
  downloadBlob(JSON.stringify(payload, null, 2), `${state.currentAsset.id}_params.json`, "application/json");
});

el("btn-export-src").addEventListener("click", () => {
  if (!state.currentAsset) return;
  const baseName = (state.currentAsset.file || state.currentAsset.name || "asset.vgs").split("/").pop();
  downloadBlob(patchSourceWithValues(), baseName, "text/plain");
});

el("btn-screenshot").addEventListener("click", () => {
  const a = document.createElement("a");
  a.href = viewport.screenshotDataUrl();
  a.download = `${state.currentAsset?.id || "vitruvius"}.png`;
  a.click();
});

document.querySelectorAll("[data-cam]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const mode = btn.dataset.cam;
    viewport.fitCamera(mode === "fit" ? "iso" : mode);
  });
});

const wireToggle = (id, fn) => {
  const b = el(id);
  b.addEventListener("click", () => {
    const next = !b.classList.contains("active");
    b.classList.toggle("active", next);
    fn(next);
  });
};
wireToggle("tog-grid", (v) => viewport.setGridVisible(v));
wireToggle("tog-axes", (v) => viewport.setAxesVisible(v));
wireToggle("tog-edges", (v) => viewport.setEdgesVisible(v));
wireToggle("tog-spin", (v) => viewport.setTurntable(v));

const updateSlice = () => {
  let lo = Number(sliceMinEl.value), hi = Number(sliceMaxEl.value);
  if (lo > hi) [lo, hi] = [hi, lo];
  const fullLo = Number(sliceMinEl.min), fullHi = Number(sliceMaxEl.max);
  sliceLabelEl.textContent = (lo === fullLo && hi === fullHi) ? "all" : `${lo}..${hi}`;
  requestSlice(lo, hi);
};
sliceMinEl.addEventListener("input", updateSlice);
sliceMaxEl.addEventListener("input", updateSlice);

document.querySelectorAll("[data-tab]").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.activeTab = btn.dataset.tab;
    document.querySelectorAll("[data-tab]").forEach((x) => x.classList.toggle("active", x === btn));
    drawerEl.classList.remove("collapsed");
    el("btn-drawer-toggle").textContent = "Collapse ▾";
    renderDrawer();
  });
});
el("btn-drawer-toggle").addEventListener("click", () => {
  const collapsed = drawerEl.classList.toggle("collapsed");
  el("btn-drawer-toggle").textContent = collapsed ? "Expand ▴" : "Collapse ▾";
});

const handleLocalFile = async (file) => {
  if (!file) return;
  const text = await file.text();
  const ext = file.name.toLowerCase().split(".").pop();
  state.hasModel = false;
  applySource({
    id: "local_" + file.name,
    name: file.name.replace(/\.[^.]+$/, ""),
    file: file.name,
    engine: ext === "py" ? "python" : "native",
    local: true,
  }, text, ext);
};
el("local-file").addEventListener("change", (e) => handleLocalFile(e.target.files?.[0]));
const dropzone = el("dropzone");
["dragenter", "dragover"].forEach((ev) => dropzone.addEventListener(ev, (e) => { e.preventDefault(); dropzone.classList.add("dragover"); }));
["dragleave", "drop"].forEach((ev) => dropzone.addEventListener(ev, (e) => { e.preventDefault(); dropzone.classList.remove("dragover"); }));
dropzone.addEventListener("drop", (e) => handleLocalFile(e.dataTransfer?.files?.[0]));

async function init() {
  try {
    const res = await fetch(ASSETS_BASE + "catalog.json");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const cat = await res.json();
    state.catalog = cat.assets || [];
    renderCatalog();

    const hash = new URLSearchParams(location.hash.replace(/^#/, ""));
    const wantId = hash.get("asset");
    let initOverrides = null;
    if (hash.get("p")) {
      try { initOverrides = JSON.parse(hash.get("p")); } catch { /* ignore */ }
    }
    const start = state.catalog.find((a) => a.id === wantId) || state.catalog[0];
    if (start) await loadCatalogAsset(start, initOverrides);
  } catch (err) {
    showBanner(`Could not load asset catalog: ${err.message}. Serve this repo over HTTP.`, true);
  }
}

init();

// Background Web Worker: parses assets once, runs native JS or lazy Pyodide evaluation,
// meshes exposed faces + AO off-thread, and transfers typed buffers zero-copy to the main thread.

import { parseGraphScript, extractExposedParams, graphHasPython } from "./engine/graph_script.js";
import { loadLasm, resetIds } from "./engine/graph_model.js";
import { evaluateGraph, unpackPos, isAirId } from "./engine/evaluator.js";
import { createPythonRunner, wrapStandalonePython, ensurePyodide, releasePythonHandles } from "./engine/python_runner.js";
import { buildVoxelMesh } from "./render/mesher.js";

let current = null; // { graph, displayId, hasPython, params, rawSource, sourceKind }
let lastData = null; // { xs, ys, zs, stateIds, palette, bounds, blockCount, counts, logs, dt }

const pythonRunner = createPythonRunner((msg) => {
  self.postMessage({ type: "status", message: msg });
});

function collectTransferables(mesh) {
  const list = [];
  for (const key of ["solid", "components", "emissive", "translucent", "leaves", "cutout"]) {
    const b = mesh[key];
    if (!b) continue;
    list.push(b.pos.buffer, b.norm.buffer, b.uv.buffer, b.col.buffer, b.idx.buffer);
  }
  return list;
}

function packGeometry(res) {
  const geo = res.geometry;
  const pal = res.palette.states;
  const count = geo.blocks.size;
  const xs = new Int32Array(count);
  const ys = new Int32Array(count);
  const zs = new Int32Array(count);
  const stateIds = new Uint16Array(count);
  const counts = new Int32Array(pal.length);
  let i = 0;
  for (const [k, sid] of geo.blocks) {
    if (isAirId(res.palette, sid)) continue;
    const [x, y, z] = unpackPos(k);
    xs[i] = x;
    ys[i] = y;
    zs[i] = z;
    stateIds[i] = sid;
    counts[sid]++;
    i++;
  }
  return {
    xs: i === count ? xs : xs.slice(0, i),
    ys: i === count ? ys : ys.slice(0, i),
    zs: i === count ? zs : zs.slice(0, i),
    stateIds: i === count ? stateIds : stateIds.slice(0, i),
    palette: pal,
    bounds: res.bounds,
    blockCount: i,
    counts,
    logs: [
      ...geo.prints,
      ...geo.diagnostics.map((d) => `[${d.level.toUpperCase()}] ${d.title}: ${d.message}`),
    ],
  };
}

function paletteBreakdown(palette, counts) {
  const out = [];
  for (let i = 1; i < palette.length; i++) {
    if (counts[i] > 0) out.push([palette[i], counts[i]]);
  }
  out.sort((a, b) => b[1] - a[1]);
  return out;
}

self.onmessage = async (e) => {
  const msg = e.data;
  try {
    if (msg.type === "prewarm") {
      ensurePyodide(() => {}).then(() => {
        self.postMessage({ type: "prewarmed" });
      }).catch(() => {});
      return;
    }
    if (msg.type === "load") {
      resetIds();
      let parsed;
      if (msg.sourceKind === "lasm") {
        const l = loadLasm(msg.text);
        parsed = { graph: l.graph, display: l.graph.output };
      } else if (msg.sourceKind === "py") {
        parsed = wrapStandalonePython(msg.name || "Python Script", msg.text);
      } else {
        parsed = parseGraphScript(msg.text);
      }
      const hasPython = graphHasPython(parsed.graph);
      const params = extractExposedParams(parsed.graph);
      current = {
        graph: parsed.graph,
        displayId: parsed.display,
        hasPython,
        params,
      };
      lastData = null;
      self.postMessage({
        type: "loaded",
        reqId: msg.reqId,
        hasPython,
        params,
      });
    } else if (msg.type === "eval") {
      if (!current) return;
      const t0 = performance.now();
      const rawOverrides = msg.overrides || {};
      const evalOverrides = {};
      for (const [k, v] of Object.entries(rawOverrides)) {
        evalOverrides[k] = typeof v === "boolean" && !k.includes("::py::") ? (v ? 1 : 0) : v;
      }
      const res = await evaluateGraph(current.graph, {
        displayId: current.displayId,
        overrides: evalOverrides,
        pythonRunner: current.hasPython ? pythonRunner : null,
      });
      if (current.hasPython) releasePythonHandles();
      const evalMs = performance.now() - t0;
      const packed = packGeometry(res);
      lastData = packed;

      const minY = packed.bounds.min.y;
      const maxY = Math.max(minY, packed.bounds.max.y - 1);
      const t1 = performance.now();
      const mesh = buildVoxelMesh(packed.xs, packed.ys, packed.zs, packed.stateIds, packed.palette, minY, maxY);
      const meshMs = performance.now() - t1;

      const pickCopy = {
        xs: packed.xs.slice(),
        ys: packed.ys.slice(),
        zs: packed.zs.slice(),
        stateIds: packed.stateIds.slice(),
      };
      const transfer = [
        ...collectTransferables(mesh),
        pickCopy.xs.buffer,
        pickCopy.ys.buffer,
        pickCopy.zs.buffer,
        pickCopy.stateIds.buffer,
      ];

      self.postMessage({
        type: "result",
        reqId: msg.reqId,
        autoFit: Boolean(msg.autoFit),
        mesh,
        pick: pickCopy,
        palette: packed.palette,
        paletteCounts: paletteBreakdown(packed.palette, packed.counts),
        bounds: packed.bounds,
        blockCount: packed.blockCount,
        logs: packed.logs,
        evalMs,
        meshMs,
        sliceMinY: minY,
        sliceMaxY: maxY,
      }, transfer);
    } else if (msg.type === "slice") {
      if (!lastData) return;
      const t1 = performance.now();
      const mesh = buildVoxelMesh(lastData.xs, lastData.ys, lastData.zs, lastData.stateIds, lastData.palette, msg.minY, msg.maxY);
      const meshMs = performance.now() - t1;
      self.postMessage({
        type: "sliced",
        reqId: msg.reqId,
        mesh,
        meshMs,
        sliceMinY: msg.minY,
        sliceMaxY: msg.maxY,
      }, collectTransferables(mesh));
    }
  } catch (err) {
    self.postMessage({
      type: "error",
      reqId: msg.reqId,
      message: err?.message || String(err),
    });
  }
};

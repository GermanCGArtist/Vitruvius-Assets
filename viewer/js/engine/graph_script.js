// Exact JS port of Vitruvius GraphScript.java (.vgs parser)

import {
  createGraph, createNode, resolveOp, findInGraph, nodeSockets, nodeInputType,
  nodeOutputType, nodeHasParam, bodySocket, parseMergeIndex, MAX_MERGE_INPUTS,
  isParameterOp, parsePyParams,
} from "./graph_model.js";

const FRIENDLY_TO_FIELD = {
  ARRAY: { step: "vector" },
  TRANSFORM: { offset: "vector" },
  SHAPE: { size: "vector" },
  CLIP: { center: "vector", direction: "otherVector", distance: "value" },
  CURVE_LINE: { start: "vector", end: "otherVector" },
  CURVE_CIRCLE: { center: "vector", radius: "value" },
  GUIDE: { position: "vector", end: "otherVector", radius: "value", show: "mathC" },
  HANDLE: { position: "vector", heading: "otherVector", radius: "value", show: "mathC" },
  VALIDATE: { position: "vector", end: "otherVector", minimum: "value", condition: "mathC" },
  CURVE_SAMPLE: { distance: "value", along: "mathA" },
  CURVE_TRIM: { distance: "value", along: "mathA" },
  CURVE_POINTS: { spacing: "value", along: "mathA" },
  CURVE_INSTANCE: { spacing: "value", along: "mathA" },
  NOISE: { offset: "vector", scale: "noiseScale" },
  MATH: { a: "mathA", b: "value", c: "mathC" },
  PYTHON: { a: "mathA", b: "value", c: "mathC" },
  RANDOM: { min: "mathA", max: "value" },
  SHELL: { percent: "value" },
  GROUP: { percent: "value" },
  REPLACE: { percent: "value" },
  FILTER_POINTS: { threshold: "value" },
  FIELD_REMAP: { low: "mathA", high: "mathC" },
  FIELD_MATH: { factor: "value" },
  MASK: { clearance: "value" },
  STAIR_FLIGHT: { steps: "stairSteps", width: "stairWidth" },
};

const MODE_PARAMS = new Set([
  "math", "vectorMath", "vectorMeasure", "fieldCombine", "clipMode", "symmetryMode",
  "switchType", "switchInputs", "mergeInputs", "shape", "handle.kind", "guide.kind", "check.kind",
]);

function pretty(v) {
  const spaced = v.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/_/g, " ").trim().toLowerCase();
  return spaced ? spaced[0].toUpperCase() + spaced.slice(1) : v;
}

function unquote(s) {
  if (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) {
    let out = "";
    for (let i = 1; i < s.length - 1; i++) {
      const c = s[i];
      if (c === "\\" && i + 1 < s.length - 1) {
        const next = s[++i];
        out += next === "n" ? "\n" : next === "t" ? "\t" : next;
      } else out += c;
    }
    return out;
  }
  return s;
}

function findClosingQuote(s, openIdx) {
  let esc = false;
  for (let i = openIdx + 1; i < s.length; i++) {
    const c = s[i];
    if (esc) { esc = false; continue; }
    if (c === "\\") { esc = true; continue; }
    if (c === '"') return i;
  }
  return -1;
}

function stripComment(line) {
  let quoted = false, esc = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (esc) { esc = false; continue; }
    if (c === "\\" && quoted) { esc = true; continue; }
    if (c === '"') quoted = !quoted;
    else if (c === "#" && !quoted && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i);
  }
  return line;
}

function splitStatements(line) {
  const out = [];
  let depth = 0, start = 0, quoted = false, esc = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (esc) { esc = false; continue; }
    if (c === "\\" && quoted) { esc = true; continue; }
    if (c === '"') quoted = !quoted;
    else if (!quoted && (c === "[" || c === "{")) depth++;
    else if (!quoted && (c === "]" || c === "}")) depth--;
    else if (!quoted && depth === 0 && c === ";") { out.push(line.slice(start, i)); start = i + 1; }
  }
  out.push(line.slice(start));
  return out;
}

function tokens(line) {
  const out = [];
  let cur = "", depth = 0, quoted = false, esc = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (esc) { esc = false; cur += c; continue; }
    if (c === "\\" && quoted) { esc = true; cur += c; continue; }
    if (c === '"') quoted = !quoted;
    if (!quoted && (c === "[" || c === "{")) depth++;
    if (!quoted && (c === "]" || c === "}")) depth--;
    if (!quoted && depth === 0 && /\s/.test(c)) {
      if (cur) { out.push(cur); cur = ""; }
      continue;
    }
    cur += c;
  }
  if (quoted) throw new Error("Unclosed quote");
  if (depth !== 0) throw new Error("Unbalanced brackets");
  if (cur) out.push(cur);
  // "a=shape" without spaces around "="
  if (out.length >= 1 && !out[0].includes("[") && /^[A-Za-z_][A-Za-z0-9_]*=[A-Za-z_]/.test(out[0])
    && (out.length === 1 || out[1].includes("="))) {
    const first = out.shift();
    const eq = first.indexOf("=");
    const type = first.slice(eq + 1);
    if (!type.includes("=")) {
      try {
        resolveOp(type);
        out.unshift(first.slice(0, eq), "=", type);
        return out;
      } catch { /* normal key=value */ }
    }
    out.unshift(first);
  }
  return out;
}

function topLevelEquals(s) {
  let depth = 0, quoted = false, esc = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (esc) { esc = false; continue; }
    if (c === "\\" && quoted) { esc = true; continue; }
    if (c === '"') quoted = !quoted;
    else if (!quoted && (c === "[" || c === "{")) depth++;
    else if (!quoted && (c === "]" || c === "}")) depth--;
    else if (!quoted && depth === 0 && c === "=") return i;
  }
  return -1;
}

function parseInputList(raw) {
  const s = raw.trim();
  if (!s.startsWith("[") || !s.endsWith("]")) throw new Error(`inputs must be a list [a, b, ...], got ${raw}`);
  const body = s.slice(1, -1).trim();
  if (!body) throw new Error("inputs list cannot be empty");
  const items = [];
  let cur = "", quoted = false, esc = false;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (esc) { esc = false; cur += c; continue; }
    if (c === "\\" && quoted) { esc = true; cur += c; continue; }
    if (c === '"') quoted = !quoted;
    if (!quoted && c === ",") { items.push(cur.trim()); cur = ""; continue; }
    cur += c;
  }
  items.push(cur.trim());
  return items;
}

function parseValue(raw) {
  if (raw.startsWith('"')) return unquote(raw);
  if (raw === "null") return null;
  if (raw.startsWith("[") || raw.startsWith("{")) {
    try { return JSON.parse(raw); } catch { throw new Error(`Bad JSON value ${raw}`); }
  }
  if (raw === "true" || raw === "false") return raw === "true";
  const n = Number(raw);
  if (raw !== "" && Number.isFinite(n)) return n;
  return raw;
}

function toVec(val) {
  if (Array.isArray(val) && val.length === 3) return { x: +val[0] || 0, y: +val[1] || 0, z: +val[2] || 0 };
  if (val && typeof val === "object") return { x: +val.x || 0, y: +val.y || 0, z: +val.z || 0 };
  if (typeof val === "number") return { x: val, y: val, z: val };
  return { x: 0, y: 0, z: 0 };
}

function resolveSocketKey(node, key) {
  const sockets = nodeSockets(node);
  if (sockets.includes(key)) return key;
  const low = key.toLowerCase();
  for (const s of sockets) {
    if (s.toLowerCase() === low) return s;
    if (bodySocket(node, s)) {
      const p = node.assembly.nodes.find((x) => x.id === s);
      if (p && p.name.toLowerCase() === low) return s;
    }
  }
  if (node.op === "MERGE") {
    let idx = parseMergeIndex(low);
    if (idx < 0 && low.startsWith("input ")) idx = parseMergeIndex("in" + low.slice(6).trim());
    if (idx >= 0 && idx < MAX_MERGE_INPUTS) return `in${idx}`;
  }
  return null;
}

function promoteMerge(node, minInputs) {
  if (node.op !== "MERGE") return;
  const target = Math.max(2, Math.min(MAX_MERGE_INPUTS, minInputs));
  if (node.mergeInputs <= 0 || node.inputs.lower || node.inputs.upper) {
    const lower = node.inputs.lower;
    const upper = node.inputs.upper;
    const mask = node.inputs.mask;
    delete node.inputs.lower;
    delete node.inputs.upper;
    delete node.inputs.mask;
    const existing = { ...node.inputs };
    node.inputs = {};
    if (lower && !existing.in0) node.inputs.in0 = lower;
    if (upper && !existing.in1) node.inputs.in1 = upper;
    Object.assign(node.inputs, existing);
    if (mask) node.inputs.mask = mask;
  }
  node.mergeInputs = Math.max(node.mergeInputs, target);
}

const ENUM_FIELDS = new Set(["math", "vectorMath", "vectorMeasure", "clipMode", "clipX", "clipY", "clipZ", "alignmentSide", "symmetryMode", "shape", "switchType", "noise", "role"]);
const VEC_FIELDS = new Set(["vector", "otherVector", "thirdVector", "pivot"]);
const INT_FIELDS = new Set(["axis", "turns", "turnsX", "turnsZ", "count", "seed", "thickness", "param1", "param2", "switchInputs", "mergeInputs", "stairSteps", "stairWidth", "stairLandingStart", "stairLandingEnd", "octaves"]);

function defaultParamUi() {
  return {
    min: null,
    max: null,
    step: 0,
    folder: "",
    tooltip: "",
    unit: "",
    readOnly: false,
    widget: "AUTO",
    choices: [],
    visibleWhen: "",
    enabledWhen: "",
    placeholder: "",
  };
}

function normalizeChoices(val) {
  if (Array.isArray(val)) return val.map((x) => String(x)).filter((x) => x.length > 0);
  if (typeof val === "string" && val.trim()) {
    return val.split(",").map((s) => s.trim()).filter(Boolean);
  }
  return [];
}

function setFieldValue(node, key, val) {
  if (key.startsWith("paramUi.")) {
    if (!node.paramUi) node.paramUi = defaultParamUi();
    const inner = key.slice(8);
    if (inner === "min" || inner === "max") node.paramUi[inner] = val == null ? null : +val;
    else if (inner === "step") node.paramUi.step = Math.max(0, +val || 0);
    else if (inner === "readOnly") node.paramUi.readOnly = Boolean(val);
    else if (inner === "widget") node.paramUi.widget = val == null ? "AUTO" : String(val).trim().toUpperCase();
    else if (inner === "choices") node.paramUi.choices = normalizeChoices(val);
    else node.paramUi[inner] = val == null ? "" : String(val);
    return;
  }
  if (key === "paramUi" && val && typeof val === "object") {
    const next = { ...defaultParamUi(), ...val };
    next.widget = next.widget == null ? "AUTO" : String(next.widget).trim().toUpperCase();
    next.choices = normalizeChoices(next.choices);
    node.paramUi = next;
    return;
  }
  if (key.includes(".")) return; // ignore handle/spline/guide/check sub-settings gracefully
  if (VEC_FIELDS.has(key)) { node[key] = toVec(val); return; }
  if (ENUM_FIELDS.has(key)) { node[key] = String(val).trim().toUpperCase().replace(/[\s-]+/g, "_"); return; }
  if (INT_FIELDS.has(key)) { node[key] = Math.round(+val || 0); return; }
  node[key] = val;
}

function setSocketValue(node, sock, val) {
  if (bodySocket(node, sock)) {
    const port = node.assembly.nodes.find((x) => x.id === sock);
    if (!port) return;
    const t = nodeOutputType(port);
    if (t === "NUMBER") port.value = +val || 0;
    else if (t === "VECTOR") port.vector = toVec(val);
    else if (t === "BLOCK_STATE") port.block = String(val ?? "");
    return;
  }
  if (node.op === "PYTHON" && parsePyParams(node.code).some((p) => p.name === sock)) {
    node.pyParams[sock] = String(val ?? "");
    return;
  }
  const t = nodeInputType(node, sock);
  if (t === "NUMBER") {
    if (["count", "seed", "turns", "turnsX", "turnsZ", "thickness", "param1", "param2", "axis", "octaves"].includes(sock)) {
      node[sock] = Math.round(+val || 0);
    } else if (sock === "roughness") {
      node.roughness = +val;
    } else if (sock === "steps") node.stairSteps = Math.round(+val || 0);
    else if (sock === "width") node.stairWidth = Math.round(+val || 0);
    else if (sock === "a") node.mathA = +val || 0;
    else if (sock === "min" || sock === "along" || sock === "low") node.mathA = +val || 0;
    else if (sock === "c" || sock === "high" || sock === "show" || sock === "condition") node.mathC = +val || 0;
    else if (sock === "scale") node.noiseScale = +val || 16;
    else if (sock === "x" || sock === "y" || sock === "z") node.vector[sock] = +val || 0;
    else node.value = +val || 0;
  } else if (t === "VECTOR") {
    if (["other", "direction", "end", "heading"].includes(sock)) node.otherVector = toVec(val);
    else if (sock === "third") node.thirdVector = toVec(val);
    else if (sock === "pivot") node.pivot = toVec(val);
    else node.vector = toVec(val);
  } else if (t === "BLOCK_STATE") {
    if (sock === "fill") node.fill = val == null ? "" : String(val);
    else node.block = val == null ? "" : String(val);
  }
}

export function parseGraphScript(script) {
  const rootGraph = createGraph();
  const stack = [{ graph: rootGraph, owner: null, vars: new Map() }];
  let display = null;

  const cur = () => stack[stack.length - 1];
  const g = () => cur().graph;
  const vars = () => cur().vars;

  function existing(key) {
    if (key.toLowerCase() === "output" || key.toLowerCase() === "assembly output") {
      return findInGraph(g(), key) || g().nodes.find((n) => n.id === g().output);
    }
    const n = findInGraph(g(), key);
    if (!n) throw new Error(`No node '${key}' on this level`);
    return n;
  }

  function resolveNode(key) {
    if (key.startsWith("@") || key.startsWith('"')) return parsePort(key).node;
    return vars().get(key) || existing(key);
  }

  function parsePort(text) {
    let s = text;
    let socket = null;
    let output = 0;
    const at = s.startsWith("@");
    if (at) s = s.slice(1);
    let name;
    if (s.startsWith('"')) {
      const close = findClosingQuote(s, 0);
      if (close < 0) throw new Error(`Unclosed quote in ${text}`);
      name = unquote(s.slice(0, close + 1));
      s = s.slice(close + 1);
    } else {
      let cut = s.length;
      for (let i = 0; i < s.length; i++) if (s[i] === "." || s[i] === "#") { cut = i; break; }
      name = s.slice(0, cut);
      s = s.slice(cut);
    }
    if (s.startsWith("#")) {
      const end = s.indexOf(".") < 0 ? s.length : s.indexOf(".");
      output = Number(s.slice(1, end));
      s = s.slice(end);
    }
    if (s.startsWith(".")) socket = unquote(s.slice(1));
    else if (s) throw new Error(`Cannot read '${text}'`);
    return { node: at ? existing(name) : resolveNode(name), output, socket };
  }

  function wireSource(raw) {
    if (raw.startsWith("@")) return parsePort(raw);
    const base = raw.includes("#") ? raw.slice(0, raw.indexOf("#")) : raw;
    if (vars().has(base)) return parsePort(raw);
    return null;
  }

  function wireNodes(from, output, to, socket) {
    const key = socket ? resolveSocketKey(to, socket) : nodeSockets(to).find((s) => nodeInputType(to, s) === nodeOutputType(from));
    if (!key) throw new Error(`${to.name} has no socket '${socket}'`);
    if (to.op === "MERGE") {
      const idx = parseMergeIndex(key);
      if (idx >= 0) promoteMerge(to, idx + 1);
    }
    to.inputs[key] = output > 0 ? `${from.id}#${output}` : from.id;
  }

  function setParam(node, key, val) {
    if (key === "name") { node.name = String(val); return; }
    if (key.startsWith("ref.") || key.startsWith("refs.")) {
      const p = key.slice(key.indexOf(".") + 1);
      if (val == null || String(val) === "") delete node.refs[p];
      else node.refs[p] = String(val);
      return;
    }
    if (key === "bind" || key.startsWith("bind.")) return;
    const mapped = FRIENDLY_TO_FIELD[node.op]?.[key];
    const hasField = mapped != null || key.startsWith("paramUi") || key in node;
    const sock = (hasField && !nodeSockets(node).includes(key)) ? null : resolveSocketKey(node, key);
    if (sock) {
      setSocketValue(node, sock, val);
      return;
    }
    setFieldValue(node, mapped || key, val);
  }

  function assign(node, args) {
    const positional = [];
    const later = [];
    for (const a of args) {
      const eq = topLevelEquals(a);
      if (eq <= 0) {
        if (node.op === "MERGE" && eq < 0) { positional.push(a); continue; }
        throw new Error(`Expected key=value, got '${a}'`);
      }
      const key = unquote(a.slice(0, eq));
      const raw = a.slice(eq + 1);
      if (MODE_PARAMS.has(key)) setParam(node, key, parseValue(raw));
      else later.push(a);
    }
    let inputsList = null;
    for (const a of later) {
      const eq = topLevelEquals(a);
      const key = unquote(a.slice(0, eq));
      const raw = a.slice(eq + 1);
      if (node.op === "MERGE" && key === "inputs") { inputsList = raw; continue; }
      const src = resolveSocketKey(node, key) != null ? wireSource(raw) : null;
      if (src) {
        wireNodes(src.node, src.output, node, key);
        continue;
      }
      setParam(node, key, parseValue(raw));
    }
    if (inputsList != null || positional.length > 0) {
      const items = inputsList != null ? parseInputList(inputsList) : positional;
      promoteMerge(node, Math.max(2, items.length));
      for (let i = 0; i < items.length; i++) {
        let item = items[i].trim();
        let src;
        if (item.startsWith('"') && item.endsWith('"') && vars().has(unquote(item))) {
          src = { node: vars().get(unquote(item)), output: 0 };
        } else {
          src = parsePort(item);
        }
        wireNodes(src.node, src.output, node, `in${i}`);
      }
    }
  }

  function make(varName, type, args) {
    const op = resolveOp(type);
    let name = null;
    const rest = [];
    for (const a of args) {
      if (a.startsWith("name=")) name = unquote(a.slice(5));
      else rest.push(a);
    }
    if (name == null && varName != null) name = pretty(varName);
    const n = createNode(op, name || op);
    g().nodes.push(n);
    if (varName) vars().set(varName, n);
    assign(n, rest);
  }

  function clearSubnet(group) {
    const sub = group.assembly;
    sub.nodes = sub.nodes.filter((n) => n.op === "OUTPUT");
    sub.boxes = [];
    const out = sub.nodes.find((n) => n.id === sub.output);
    if (out) out.inputs = {};
    group.loopIndex = null;
  }

  function runStatement(line) {
    const t = tokens(line);
    if (t.length === 0) return;
    const head = t[0];
    if (t.length >= 3 && t[1] === "=") {
      make(head, t[2], t.slice(3));
      return;
    }
    const low = head.toLowerCase();
    if (low === "set") {
      const n = resolveNode(t[1]);
      assign(n, t.slice(2));
    } else if (low === "connect" || low === "wire") {
      const from = parsePort(t[1]), to = parsePort(t[3]);
      wireNodes(from.node, from.output, to.node, to.socket);
    } else if (low === "disconnect" || low === "unwire") {
      const to = parsePort(t[1]);
      if (!to.socket) to.node.inputs = {};
      else {
        const key = resolveSocketKey(to.node, to.socket);
        if (key) delete to.node.inputs[key];
      }
    } else if (low === "delete" || low === "remove") {
      for (const k of t.slice(1)) {
        const n = resolveNode(k);
        if (n.op !== "OUTPUT") g().nodes = g().nodes.filter((x) => x !== n);
      }
    } else if (low === "output") {
      if (t[1].includes("=") && !t[1].startsWith("@")) {
        assign(g().nodes.find((n) => n.id === g().output), t.slice(1));
      } else {
        const from = parsePort(t[1]);
        const out = g().nodes.find((n) => n.id === g().output);
        wireNodes(from.node, from.output, out, "geometry");
      }
    } else if (low === "display" || low === "show") {
      display = resolveNode(t[1]).id;
    } else if (low === "arrange" || low === "layout") {
      // layout is ignored in viewer
    } else if (low === "enter") {
      const group = resolveNode(t[1]);
      if (!group.assembly) throw new Error(`${group.name} is not an assembly or repeat node`);
      if (t[2] && t[2].toLowerCase() === "fresh") clearSubnet(group);
      stack.push({ graph: group.assembly, owner: group, vars: new Map() });
    } else if (low === "clear_subnet") {
      clearSubnet(cur().owner);
      vars().clear();
    } else if (low === "loop_index") {
      const idx = resolveNode(t[1]);
      cur().owner.loopIndex = idx.id;
    } else if (low === "leave" || low === "up") {
      if (stack.length > 1) stack.pop();
    } else {
      make(null, head, t.slice(1));
    }
  }

  const lines = script.replace(/^\uFEFF/, "").split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = stripComment(lines[i]).trim();
    if (!line) continue;
    if (/^code\s+.+<<<$/i.test(line)) {
      const from = i;
      let code = "";
      for (i++; i < lines.length && lines[i].trim() !== ">>>"; i++) code += lines[i] + "\n";
      if (i >= lines.length) throw new Error(`Line ${from + 1}: code block missing closing >>>`);
      const target = unquote(line.slice(4, -3).trim());
      const n = resolveNode(target);
      n.code = code;
      continue;
    }
    try {
      for (const stmt of splitStatements(line)) {
        if (stmt.trim()) runStatement(stmt.trim());
      }
    } catch (err) {
      throw new Error(`Line ${i + 1} (${line}): ${err.message}`);
    }
  }

  return { graph: rootGraph, display };
}

export function graphHasPython(graph) {
  if (!graph) return false;
  for (const n of graph.nodes) {
    if (n.op === "PYTHON") return true;
    if (n.assembly && graphHasPython(n.assembly)) return true;
  }
  return false;
}

// Port of Vitruvius ParamUiSpec.evaluateCondition for visibleWhen / enabledWhen expressions.
export function evaluateParamCondition(expr, values) {
  if (!expr || !String(expr).trim()) return true;
  if (!values || Object.keys(values).length === 0) return true;

  const findKey = (target) => {
    if (Object.prototype.hasOwnProperty.call(values, target)) return target;
    const low = target.toLowerCase();
    for (const k of Object.keys(values)) {
      if (k.toLowerCase() === low) return k;
    }
    return null;
  };

  const toNum = (o) => {
    if (typeof o === "number") return Number.isFinite(o) ? o : null;
    if (typeof o === "boolean") return o ? 1 : 0;
    if (typeof o === "string" && o.trim() !== "") {
      const n = Number(o.trim());
      return Number.isFinite(n) ? n : null;
    }
    return null;
  };

  const compare = (lhs, op, rhsRaw) => {
    let rhs = rhsRaw;
    if (rhs.toLowerCase() === "true") rhs = "1";
    else if (rhs.toLowerCase() === "false") rhs = "0";
    const ln = toNum(lhs);
    const rn = toNum(rhs);
    if (ln != null && rn != null) {
      if (op === "=" || op === "==") return Math.abs(ln - rn) < 1e-9;
      if (op === "!=") return Math.abs(ln - rn) >= 1e-9;
      if (op === ">") return ln > rn;
      if (op === "<") return ln < rn;
      if (op === ">=") return ln >= rn;
      if (op === "<=") return ln <= rn;
      return true;
    }
    const ls = String(lhs ?? "").trim().toLowerCase();
    const rs = rhs.toLowerCase();
    if (op === "=" || op === "==") return ls === rs;
    if (op === "!=") return ls !== rs;
    return false;
  };

  const evalAtom = (raw) => {
    const atom = raw.trim();
    if (!atom) return true;
    if (atom.startsWith("!")) return !evalAtom(atom.slice(1));
    const ops = ["!=", ">=", "<=", "==", "=", ">", "<"];
    for (const op of ops) {
      const idx = atom.indexOf(op);
      if (idx > 0) {
        const key = findKey(atom.slice(0, idx).trim());
        if (key == null) return true;
        return compare(values[key], op, atom.slice(idx + op.length).trim());
      }
    }
    const key = findKey(atom);
    if (key == null) return true;
    const val = values[key];
    if (val == null) return false;
    if (typeof val === "boolean") return val;
    if (typeof val === "number") return Math.abs(val) > 1e-9;
    if (typeof val === "string") return val.trim() !== "" && val.toLowerCase() !== "false" && val !== "0";
    return true;
  };

  for (const orPart of String(expr).split("||")) {
    const allTrue = orPart.split("&&").every((andPart) => evalAtom(andPart));
    if (allTrue) return true;
  }
  return false;
}

// Discover all user-facing HDA parameters for the parameter inspector.
export function extractExposedParams(graph) {
  const params = [];
  const rootInputs = graph.nodes.filter((n) => isParameterOp(n.op) && !["GEOMETRY_INPUT", "SURFACE_INPUT", "POINTS_INPUT", "CURVE_INPUT", "FIELD_INPUT"].includes(n.op));

  if (rootInputs.length > 0) {
    for (const n of rootInputs) {
      const ui = n.paramUi || {};
      const folder = ui.folder || "Parameters";
      const widget = String(ui.widget || "AUTO").trim().toUpperCase();
      const choices = normalizeChoices(ui.choices);
      const common = {
        kind: "node",
        id: n.id,
        name: n.name,
        label: n.name.replace(/_/g, " "),
        folder,
        tooltip: ui.tooltip || "",
        unit: ui.unit || "",
        readOnly: Boolean(ui.readOnly),
        widget,
        visibleWhen: ui.visibleWhen || "",
        enabledWhen: ui.enabledWhen || "",
        placeholder: ui.placeholder || "",
      };
      if (n.op === "NUMBER_INPUT") {
        const isAutoToggle = widget === "AUTO" && n.integer && ui.min === 0 && ui.max === 1 && (!ui.step || ui.step === 1);
        if (widget === "TOGGLE" || isAutoToggle) {
          params.push({
            ...common,
            type: "BOOL",
            defaultValue: Boolean(n.value),
          });
        } else if (widget === "CHOICE" && choices.length > 0) {
          params.push({
            ...common,
            type: "CHOICE",
            choices,
            defaultValue: Math.max(0, Math.min(choices.length - 1, Math.round(n.value))),
          });
        } else {
          params.push({
            ...common,
            type: n.integer || widget === "SEED" || widget === "COLOR" ? "INT" : "FLOAT",
            min: ui.min,
            max: ui.max,
            step: ui.step || (n.integer ? 1 : 0.1),
            defaultValue: n.integer || widget === "SEED" || widget === "COLOR" ? Math.round(n.value) : n.value,
          });
        }
      } else if (n.op === "VECTOR_INPUT") {
        params.push({
          ...common,
          type: "VECTOR",
          min: ui.min,
          max: ui.max,
          step: ui.step || 1,
          defaultValue: { ...n.vector },
        });
      } else if (n.op === "BLOCK_STATE_INPUT") {
        params.push({
          ...common,
          type: "BLOCK",
          defaultValue: n.block || "minecraft:stone",
        });
      }
    }
  } else {
    // Expose standalone root NUMBER nodes (e.g. Stilt_Length, Height, Radius, Twist)
    for (const n of graph.nodes) {
      if (n.op === "NUMBER" && Object.keys(n.inputs).length === 0 && Object.keys(n.refs).length === 0) {
        const isInt = Boolean(n.integer);
        params.push({
          kind: "node",
          id: n.id,
          name: n.name,
          label: n.name.replace(/_/g, " "),
          type: isInt ? "INT" : "FLOAT",
          folder: "Parameters",
          tooltip: "",
          unit: "",
          min: null,
          max: null,
          step: isInt ? 1 : 0.1,
          readOnly: false,
          defaultValue: isInt ? Math.round(n.value) : n.value,
        });
      }
    }
  }

  // Also collect Python # @param controls across the graph
  function scanPy(gr, prefix = "") {
    for (const n of gr.nodes) {
      if (n.op === "PYTHON") {
        const pyList = parsePyParams(n.code);
        const folder = n.name && n.name !== "Python" ? n.name : (prefix || "Script");
        for (const p of pyList) {
          // Skip if already wired to an exposed root node
          if (n.inputs[p.name]) continue;
          const stored = n.pyParams?.[p.name];
          let defVal;
          if (p.type === "BLOCK") defVal = stored ?? p.defaultValue;
          else if (p.type === "BOOL") defVal = (stored ?? p.defaultValue) === "true" || stored === "1";
          else if (p.type === "CHOICE") defVal = Number(stored ?? p.defaultValue) || 0;
          else if (p.type === "INT") defVal = Math.round(Number(stored ?? p.defaultValue) || 0);
          else defVal = Number(stored ?? p.defaultValue) || 0;
          params.push({
            kind: "py",
            nodeId: n.id,
            name: p.name,
            label: p.label,
            type: p.type,
            folder: folder.replace(/_/g, " "),
            tooltip: "",
            unit: "",
            min: p.min,
            max: p.max,
            step: p.type === "INT" ? 1 : 0.05,
            choices: p.choices,
            readOnly: false,
            defaultValue: defVal,
          });
        }
        if (pyList.length > 0 && !n.inputs.seed && !pyList.some((p) => p.name === "seed")) {
          params.push({
            kind: "node_seed",
            nodeId: n.id,
            name: "seed",
            label: "Seed",
            type: "INT",
            folder: folder.replace(/_/g, " "),
            tooltip: "Deterministic seed passed to random & noise().",
            unit: "",
            min: 0,
            max: 99999,
            step: 1,
            readOnly: false,
            defaultValue: n.seed | 0,
          });
        }
      } else if (n.assembly) {
        scanPy(n.assembly, n.name);
      }
    }
  }
  scanPy(graph);

  return params;
}

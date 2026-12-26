// Exact JS port of Vitruvius NodeMath.java and Expression.java

export function normZero(v) {
  return v === 0 ? 0 : v;
}

export function clamp(v, lo, hi) {
  const a = Math.min(lo, hi);
  const b = Math.max(lo, hi);
  return Math.min(b, Math.max(a, v));
}

export function floorDiv(a, b) {
  return Math.floor(a / b);
}

export function floorMod(a, b) {
  return ((a % b) + b) % b;
}

function smoothMin(a, b, distance) {
  if (distance === 0) return Math.min(a, b);
  const h = Math.max(distance - Math.abs(a - b), 0) / distance;
  return Math.min(a, b) - h * h * distance * 0.25;
}

function wrap(value, max, min) {
  const range = max - min;
  return range === 0 ? min : value - range * Math.floor((value - min) / range);
}

function pingpong(value, scale) {
  if (scale === 0) return 0;
  const twoScale = 2 * scale;
  const t = (value - scale) / twoScale;
  const fract = t - Math.floor(t);
  return Math.abs(fract * twoScale - scale);
}

export const SCALAR_ARITY = {
  ADD: 2, SUBTRACT: 2, MULTIPLY: 2, DIVIDE: 2, MULTIPLY_ADD: 3, POWER: 2,
  LOGARITHM: 2, SQUARE_ROOT: 1, INVERSE_SQRT: 1, ABSOLUTE: 1, EXPONENT: 1, NEGATE: 1,
  MINIMUM: 2, MAXIMUM: 2, LESS_THAN: 2, GREATER_THAN: 2, SIGN: 1, COMPARE: 3,
  SMOOTH_MIN: 3, SMOOTH_MAX: 3, CLAMP: 3, EQUAL: 2,
  ROUND: 1, FLOOR: 1, CEIL: 1, TRUNC: 1, FRACT: 1, MODULO: 2, FLOORED_MODULO: 2,
  FLOOR_DIVIDE: 2, WRAP: 3, SNAP: 2, PINGPONG: 2,
  SINE: 1, COSINE: 1, TANGENT: 1, ARCSINE: 1, ARCCOSINE: 1, ARCTANGENT: 1,
  ARCTAN2: 2, SINH: 1, COSH: 1, TANH: 1,
  RADIANS: 1, DEGREES: 1,
};

export function applyScalar(mode, a, b, c) {
  const op = (mode || "ADD").toUpperCase();
  let r;
  switch (op) {
    case "ADD": r = a + b; break;
    case "SUBTRACT": r = a - b; break;
    case "MULTIPLY": r = a * b; break;
    case "DIVIDE":
      if (b === 0) throw new Error("Division by zero");
      r = a / b; break;
    case "MULTIPLY_ADD": r = a * b + c; break;
    case "POWER": r = Math.pow(a, b); break;
    case "LOGARITHM":
      if (a <= 0 || b <= 0 || b === 1) throw new Error("Logarithm needs positive value and base != 1");
      r = Math.log(a) / Math.log(b); break;
    case "SQUARE_ROOT":
      if (a < 0) throw new Error("Square Root needs a nonnegative input");
      r = Math.sqrt(a); break;
    case "INVERSE_SQRT":
      if (a <= 0) throw new Error("Inverse Sqrt needs a positive input");
      r = 1 / Math.sqrt(a); break;
    case "ABSOLUTE": r = Math.abs(a); break;
    case "EXPONENT": r = Math.exp(a); break;
    case "NEGATE": r = -a; break;
    case "MINIMUM": r = Math.min(a, b); break;
    case "MAXIMUM": r = Math.max(a, b); break;
    case "LESS_THAN": r = a < b ? 1 : 0; break;
    case "GREATER_THAN": r = a > b ? 1 : 0; break;
    case "SIGN": r = Math.sign(a); break;
    case "COMPARE": r = Math.abs(a - b) <= Math.abs(c) ? 1 : 0; break;
    case "SMOOTH_MIN": r = smoothMin(a, b, c); break;
    case "SMOOTH_MAX": r = -smoothMin(-a, -b, c); break;
    case "CLAMP": r = clamp(a, b, c); break;
    case "EQUAL": r = Math.abs(a - b) <= 1e-9 ? 1 : 0; break;
    case "ROUND": r = Math.floor(a + 0.5); break;
    case "FLOOR": r = Math.floor(a); break;
    case "CEIL": r = Math.ceil(a); break;
    case "TRUNC": r = a < 0 ? Math.ceil(a) : Math.floor(a); break;
    case "FRACT": r = a - Math.floor(a); break;
    case "MODULO":
      if (b === 0) throw new Error("Modulo by zero");
      r = a % b; break;
    case "FLOORED_MODULO":
      if (b === 0) throw new Error("Modulo by zero");
      r = a - Math.floor(a / b) * b; break;
    case "FLOOR_DIVIDE":
      if (b === 0) throw new Error("Division by zero");
      r = Math.floor(a / b); break;
    case "WRAP": r = wrap(a, b, c); break;
    case "SNAP": r = b === 0 ? 0 : Math.floor(a / b) * b; break;
    case "PINGPONG": r = pingpong(a, b); break;
    case "SINE": r = Math.sin(a); break;
    case "COSINE": r = Math.cos(a); break;
    case "TANGENT": r = Math.tan(a); break;
    case "ARCSINE":
      if (a < -1 || a > 1) throw new Error("Arcsine input must be in [-1, 1]");
      r = Math.asin(a); break;
    case "ARCCOSINE":
      if (a < -1 || a > 1) throw new Error("Arccosine input must be in [-1, 1]");
      r = Math.acos(a); break;
    case "ARCTANGENT": r = Math.atan(a); break;
    case "ARCTAN2": r = Math.atan2(a, b); break;
    case "SINH": r = Math.sinh(a); break;
    case "COSH": r = Math.cosh(a); break;
    case "TANH": r = Math.tanh(a); break;
    case "RADIANS": r = (a * Math.PI) / 180; break;
    case "DEGREES": r = (a * 180) / Math.PI; break;
    default:
      throw new Error(`Unknown scalar math op: ${op}`);
  }
  if (!Number.isFinite(r)) throw new Error(`${op} produced a non-finite value`);
  return normZero(r);
}

export const VECTOR_SOCKETS = {
  ADD: ["vector", "other"],
  SUBTRACT: ["vector", "other"],
  MULTIPLY: ["vector", "other"],
  DIVIDE: ["vector", "other"],
  MULTIPLY_ADD: ["vector", "other", "third"],
  CROSS_PRODUCT: ["vector", "other"],
  PROJECT: ["vector", "other"],
  REFLECT: ["vector", "other"],
  REFRACT: ["vector", "other", "factor"],
  FACEFORWARD: ["vector", "other", "third"],
  SCALE: ["vector", "factor"],
  NORMALIZE: ["vector"],
  ABSOLUTE: ["vector"],
  NEGATE: ["vector"],
  MINIMUM: ["vector", "other"],
  MAXIMUM: ["vector", "other"],
  FLOOR: ["vector"],
  CEIL: ["vector"],
  ROUND: ["vector"],
  FRACTION: ["vector"],
  MODULO: ["vector", "other"],
  WRAP: ["vector", "other", "third"],
  SNAP: ["vector", "other"],
  SINE: ["vector"],
  COSINE: ["vector"],
  TANGENT: ["vector"],
};

function dot(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function lenSq(a) {
  return a.x * a.x + a.y * a.y + a.z * a.z;
}

function vecLen(a) {
  return Math.sqrt(lenSq(a));
}

export function applyVector(mode, a, b, c, factor = 1) {
  const op = (mode || "ADD").toUpperCase();
  const s = (fn) => ({ x: normZero(fn(a.x, b.x, c.x)), y: normZero(fn(a.y, b.y, c.y)), z: normZero(fn(a.z, b.z, c.z)) });
  switch (op) {
    case "ADD": return s((x, y) => x + y);
    case "SUBTRACT": return s((x, y) => x - y);
    case "MULTIPLY": return s((x, y) => x * y);
    case "DIVIDE": return s((x, y) => applyScalar("DIVIDE", x, y, 0));
    case "MULTIPLY_ADD": return s((x, y, z) => x * y + z);
    case "CROSS_PRODUCT": return {
      x: normZero(a.y * b.z - a.z * b.y),
      y: normZero(a.z * b.x - a.x * b.z),
      z: normZero(a.x * b.y - a.y * b.x),
    };
    case "PROJECT": {
      const denom = lenSq(b);
      if (denom === 0) return { x: 0, y: 0, z: 0 };
      const k = dot(a, b) / denom;
      return { x: normZero(b.x * k), y: normZero(b.y * k), z: normZero(b.z * k) };
    }
    case "REFLECT": {
      const d = 2 * dot(a, b);
      return { x: normZero(a.x - b.x * d), y: normZero(a.y - b.y * d), z: normZero(a.z - b.z * d) };
    }
    case "REFRACT": {
      const nb = vecLen(b);
      if (nb === 0) return { x: 0, y: 0, z: 0 };
      const n = { x: b.x / nb, y: b.y / nb, z: b.z / nb };
      const d = dot(n, a);
      const k = 1 - factor * factor * (1 - d * d);
      if (k < 0) return { x: 0, y: 0, z: 0 };
      const sq = factor * d + Math.sqrt(k);
      return { x: normZero(factor * a.x - sq * n.x), y: normZero(factor * a.y - sq * n.y), z: normZero(factor * a.z - sq * n.z) };
    }
    case "FACEFORWARD":
      return dot(b, c) < 0 ? { x: a.x, y: a.y, z: a.z } : { x: normZero(-a.x), y: normZero(-a.y), z: normZero(-a.z) };
    case "SCALE":
      return { x: normZero(a.x * factor), y: normZero(a.y * factor), z: normZero(a.z * factor) };
    case "NORMALIZE": {
      const l = vecLen(a);
      if (l === 0) return { x: 0, y: 0, z: 0 };
      return { x: normZero(a.x / l), y: normZero(a.y / l), z: normZero(a.z / l) };
    }
    case "ABSOLUTE": return s((x) => Math.abs(x));
    case "NEGATE": return s((x) => -x);
    case "MINIMUM": return s((x, y) => Math.min(x, y));
    case "MAXIMUM": return s((x, y) => Math.max(x, y));
    case "FLOOR": return s((x) => Math.floor(x));
    case "CEIL": return s((x) => Math.ceil(x));
    case "ROUND": return s((x) => Math.floor(x + 0.5));
    case "FRACTION": return s((x) => x - Math.floor(x));
    case "MODULO": return s((x, y) => applyScalar("MODULO", x, y, 0));
    case "WRAP": return s((x, y, z) => wrap(x, y, z));
    case "SNAP": return s((x, y) => (y === 0 ? 0 : Math.floor(x / y) * y));
    case "SINE": return s((x) => Math.sin(x));
    case "COSINE": return s((x) => Math.cos(x));
    case "TANGENT": return s((x) => Math.tan(x));
    default:
      throw new Error(`Unknown vector math op: ${op}`);
  }
}

export function applyMeasure(mode, a, b) {
  const op = (mode || "DOT_PRODUCT").toUpperCase();
  if (op === "DOT_PRODUCT") return normZero(dot(a, b));
  if (op === "LENGTH") return normZero(vecLen(a));
  if (op === "DISTANCE") return normZero(vecLen({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }));
  throw new Error(`Unknown vector measure op: ${op}`);
}

// ------------------------------------------------------------------ Houdini-style Expression parser

const exprCache = new Map();

export function parseExpression(source) {
  if (!source || !source.trim()) throw new Error("Empty expression");
  const cached = exprCache.get(source);
  if (cached) return cached;

  let pos = 0;
  const refs = [];
  const err = (msg) => new Error(`${msg} at position ${pos + 1} in: ${source}`);
  const skip = () => { while (pos < source.length && /\s/.test(source[pos])) pos++; };
  const eat = (ch) => { skip(); if (source[pos] === ch) { pos++; return true; } return false; };
  const expect = (ch) => { if (!eat(ch)) throw err(`Expected '${ch}'`); };
  const peekAny = (...ops) => {
    skip();
    for (const op of ops) if (source.startsWith(op, pos)) return op;
    return null;
  };

  function readString() {
    skip();
    const q = source[pos];
    if (q !== '"' && q !== "'") throw err('ch() takes a quoted path, like ch("../Box/size.y")');
    pos++;
    const start = pos;
    let text = "";
    while (pos < source.length && source[pos] !== q) {
      let c = source[pos++];
      if (c === "\\" && pos < source.length) c = source[pos++];
      text += c;
    }
    if (pos >= source.length) throw err("Missing closing quote");
    const end = pos++;
    return { path: text, start, end };
  }

  function readNumber() {
    const start = pos;
    while (pos < source.length && /[0-9.]/.test(source[pos])) pos++;
    if (source[pos] === "e" || source[pos] === "E") {
      const save = pos++;
      if (source[pos] === "+" || source[pos] === "-") pos++;
      if (pos < source.length && /[0-9]/.test(source[pos])) {
        while (pos < source.length && /[0-9]/.test(source[pos])) pos++;
      } else {
        pos = save;
      }
    }
    const v = Number(source.slice(start, pos));
    if (!Number.isFinite(v)) { pos = start; throw err("Bad number"); }
    return () => v;
  }

  function readIdent() {
    const start = pos;
    while (pos < source.length && /[A-Za-z0-9_]/.test(source[pos])) pos++;
    return source.slice(start, pos);
  }

  function call(name) {
    if (name === "ch" || name === "chf") {
      const ref = readString();
      refs.push(ref);
      expect(")");
      const p = ref.path;
      return (ch) => ch(p);
    }
    const args = [];
    skip();
    if (!eat(")")) {
      do args.push(comparison()); while (eat(","));
      expect(")");
    }
    const exact = (n) => { if (args.length !== n) throw err(`${name}() takes ${n} value${n === 1 ? "" : "s"}`); };
    switch (name) {
      case "min":
        if (args.length < 1) throw err("min() needs at least 1 value");
        return (ch) => { let m = Infinity; for (const fn of args) m = Math.min(m, fn(ch)); return m; };
      case "max":
        if (args.length < 1) throw err("max() needs at least 1 value");
        return (ch) => { let m = -Infinity; for (const fn of args) m = Math.max(m, fn(ch)); return m; };
      case "abs": exact(1); return (ch) => Math.abs(args[0](ch));
      case "floor": exact(1); return (ch) => Math.floor(args[0](ch));
      case "ceil": exact(1); return (ch) => Math.ceil(args[0](ch));
      case "round": exact(1); return (ch) => Math.floor(args[0](ch) + 0.5);
      case "trunc":
      case "int": exact(1); return (ch) => { const v = args[0](ch); return v < 0 ? Math.ceil(v) : Math.floor(v); };
      case "sqrt": exact(1); return (ch) => {
        const v = args[0](ch);
        if (v < 0) throw new Error("sqrt of a negative number");
        return Math.sqrt(v);
      };
      case "sin": exact(1); return (ch) => Math.sin((args[0](ch) * Math.PI) / 180);
      case "cos": exact(1); return (ch) => Math.cos((args[0](ch) * Math.PI) / 180);
      case "tan": exact(1); return (ch) => Math.tan((args[0](ch) * Math.PI) / 180);
      case "pow": exact(2); return (ch) => Math.pow(args[0](ch), args[1](ch));
      case "clamp": exact(3); return (ch) => {
        const x = args[0](ch), lo = args[1](ch), hi = Math.max(lo, args[2](ch));
        return Math.min(hi, Math.max(lo, x));
      };
      case "if": exact(3); return (ch) => (args[0](ch) !== 0 ? args[1](ch) : args[2](ch));
      default:
        throw err(`Unknown function '${name}'`);
    }
  }

  function primary() {
    skip();
    if (pos >= source.length) throw err("Expression ends too early");
    const c = source[pos];
    if (eat("(")) {
      const inner = comparison();
      expect(")");
      return inner;
    }
    if ((c >= "0" && c <= "9") || c === ".") return readNumber();
    if (/[A-Za-z_]/.test(c)) {
      const name = readIdent();
      if (!eat("(")) {
        const low = name.toLowerCase();
        if (low === "pi") return () => Math.PI;
        if (low === "e") return () => Math.E;
        throw err(`Unknown name '${name}'`);
      }
      return call(name.toLowerCase());
    }
    if (c === '"' || c === "'") throw err('Quoted text only goes inside ch("...")');
    throw err(`Unexpected '${c}'`);
  }

  function unary() {
    if (eat("-")) { const a = unary(); return (ch) => -a(ch); }
    if (eat("+")) return unary();
    const base = primary();
    if (eat("^")) { const exp = unary(); return (ch) => Math.pow(base(ch), exp(ch)); }
    return base;
  }

  function product() {
    let left = unary();
    for (;;) {
      if (eat("*")) { const a = left, b = unary(); left = (ch) => a(ch) * b(ch); }
      else if (eat("/")) {
        const a = left, b = unary();
        left = (ch) => { const d = b(ch); if (d === 0) throw new Error("Division by zero in expression"); return a(ch) / d; };
      } else if (eat("%")) {
        const a = left, b = unary();
        left = (ch) => {
          const d = b(ch);
          if (d === 0) throw new Error("Modulo by zero in expression");
          const r = a(ch) % d;
          return r !== 0 && (r < 0) !== (d < 0) ? r + d : r;
        };
      } else return left;
    }
  }

  function sum() {
    let left = product();
    for (;;) {
      if (eat("+")) { const a = left, b = product(); left = (ch) => a(ch) + b(ch); }
      else if (eat("-")) { const a = left, b = product(); left = (ch) => a(ch) - b(ch); }
      else return left;
    }
  }

  function comparison() {
    let left = sum();
    for (;;) {
      const op = peekAny("<=", ">=", "==", "!=", "<", ">");
      if (!op) return left;
      pos += op.length;
      const a = left, b = sum();
      if (op === "<=") left = (ch) => (a(ch) <= b(ch) ? 1 : 0);
      else if (op === ">=") left = (ch) => (a(ch) >= b(ch) ? 1 : 0);
      else if (op === "==") left = (ch) => (Math.abs(a(ch) - b(ch)) < 1e-9 ? 1 : 0);
      else if (op === "!=") left = (ch) => (Math.abs(a(ch) - b(ch)) >= 1e-9 ? 1 : 0);
      else if (op === "<") left = (ch) => (a(ch) < b(ch) ? 1 : 0);
      else left = (ch) => (a(ch) > b(ch) ? 1 : 0);
    }
  }

  const root = comparison();
  skip();
  if (pos < source.length) throw err(`Unexpected '${source[pos]}'`);

  const compiled = {
    source,
    references: refs,
    evaluate(ch) {
      const v = root(ch);
      if (!Number.isFinite(v)) throw new Error(`Expression is not a finite number: ${source}`);
      return normZero(v);
    },
  };
  if (exprCache.size > 1024) exprCache.clear();
  exprCache.set(source, compiled);
  return compiled;
}

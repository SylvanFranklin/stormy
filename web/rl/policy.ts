/**
 * A trained Stormy Seas policy in plain TypeScript (no Python, no dependencies): the forward pass of rl/model.py
 * on typed arrays. Load the JSON that rl/export.py writes (or the binary form the RL workers get), then score the
 * legal actions of a decision.
 *
 *   const policy = policyFromJson(JSON.parse(text));
 *   const index = policy.choose(room, seat, legal);           // argmax; {sample: true} samples instead
 *
 * Keep the math in step with rl/model.py (Policy.forward).
 *
 * Speed: the state and action vectors are mostly zeros (one-hots), so the first layer of the state net and of the
 * action net keeps its weights column-major and adds only the columns of nonzero inputs. The other layers are dense
 * dot products with four accumulators. Activations are float64 (more exact than PyTorch's float32); nothing is
 * allocated per call except the logits that forward/scoreActions return.
 * Where WebAssembly SIMD works (Node; browsers off the main thread), the same layers run in float32 SIMD kernels
 * (rl/policy-kernels.c, built by rl/build-kernels.mjs), several times faster; the JS loops are the fallback.
 */
import type { Room, RoomAction } from '../contracts.ts';
import { ACTION_DIM, ACTION_TYPES, STATE_DIM, encodeAction, encodeState } from './encode.ts';
import { KERNELS_WASM } from './policy-kernels.ts';

/** A tensor: base64 little-endian float32 (JSON export) or the floats themselves (binary load). */
interface Tensor { shape: number[]; data: string | Float32Array }
export interface PolicyConfig { state_dim: number; action_dim: number; hidden: number; emb: number; layers: number }
export interface PolicyJson {
  format: string;
  config: PolicyConfig;
  tensors: Record<string, Tensor>;
  update?: number;
  /** The encoder the policy was trained with (from the env); policyFromJson checks it. */
  env?: {state_dim: number; action_dim: number; action_types: string[]};
  test?: {state: string; actions: string; logits: number[]; value: number};
}
/** Dense layer: w row-major [out, in]. */
interface Linear { w: Float32Array; b: Float32Array; inDim: number; outDim: number }
/** First layer over a sparse input: wt column-major [in, out] (column i = the weights of input i). */
interface SparseLinear { wt: Float32Array; b: Float32Array; inDim: number; outDim: number }

/** base64 little-endian float32 -> Float32Array (works in Node and browsers). */
export function decodeFloats(text: string): Float32Array {
  const bin = atob(text), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}

function transpose(w: Float32Array, outDim: number, inDim: number): Float32Array {
  const t = new Float32Array(w.length);
  for (let o = 0; o < outDim; o++) for (let i = 0; i < inDim; i++) t[i * outDim + o] = w[o * inDim + i];
  return t;
}

/** y = W x + b over the nonzero inputs x[xAt .. xAt + inDim]; relu optional. */
function sparseLinear(l: SparseLinear, x: Float32Array, xAt: number, y: Float64Array, relu: boolean) {
  const {wt, b, inDim, outDim} = l;
  for (let o = 0; o < outDim; o++) y[o] = b[o];
  for (let i = 0; i < inDim; i++) {
    const v = x[xAt + i];
    if (v === 0) continue;
    const col = i * outDim;
    let o = 0;
    for (; o + 3 < outDim; o += 4) {
      y[o] += v * wt[col + o]; y[o + 1] += v * wt[col + o + 1]; y[o + 2] += v * wt[col + o + 2]; y[o + 3] += v * wt[col + o + 3];
    }
    for (; o < outDim; o++) y[o] += v * wt[col + o];
  }
  if (relu) for (let o = 0; o < outDim; o++) if (y[o] < 0) y[o] = 0;
}

/** y = W x + b (W row-major [out, in]); relu optional. */
function linear(l: Linear, x: Float64Array, y: Float64Array, relu: boolean) {
  const {w, b, inDim, outDim} = l;
  for (let o = 0; o < outDim; o++) {
    const row = o * inDim;
    let s0 = 0, s1 = 0, s2 = 0, s3 = 0, i = 0;
    for (; i + 3 < inDim; i += 4) {
      s0 += w[row + i] * x[i]; s1 += w[row + i + 1] * x[i + 1]; s2 += w[row + i + 2] * x[i + 2]; s3 += w[row + i + 3] * x[i + 3];
    }
    for (; i < inDim; i++) s0 += w[row + i] * x[i];
    const sum = b[o] + ((s0 + s1) + (s2 + s3));
    y[o] = relu && sum < 0 ? 0 : sum;
  }
}

interface Kernels {
  memory: WebAssembly.Memory;
  sparse_linear(wt: number, b: number, inDim: number, outDim: number, x: number, y: number, relu: number): void;
  linear(w: number, b: number, inDim: number, outDim: number, x: number, y: number, relu: number): void;
  score(q: number, p: number, a: number, sw: number, sb: number, emb: number, scale: number): number;
  __heap_base?: WebAssembly.Global;
}
let kernelModule: WebAssembly.Module | null | undefined;
function wasmModule(): WebAssembly.Module | null {
  if (kernelModule !== undefined) return kernelModule;
  try { kernelModule = new WebAssembly.Module(Uint8Array.from(atob(KERNELS_WASM), c => c.charCodeAt(0))); }
  catch { kernelModule = null; } // no WebAssembly SIMD, or a browser main thread (sync compile limit)
  return kernelModule;
}

/** A layer in wasm memory: byte offsets of its weights and bias. */
interface WasmLayer { w: number; b: number; inDim: number; outDim: number }

/** The forward pass on the wasm kernels: one instance (own memory) per policy. */
class WasmNet {
  private k: Kernels; private f32!: Float32Array;
  private stateIn: WasmLayer; private stateNet: WasmLayer[]; private actionIn: WasmLayer; private actionOut: WasmLayer;
  private query: WasmLayer; private join: WasmLayer; private value: WasmLayer[]; private sw: number; private sb: number;
  private x: number; private acts: number; private actRows: number; private h: number; private tmp: number;
  private q: number; private p: number; private a1: number; private a: number; private v1: number; private out1: number;
  private top: number;
  private readonly emb: number; private readonly scale: number; private readonly stateDim: number; private readonly actionDim: number;

  constructor(module: WebAssembly.Module, policy: Policy, maxRows = 256) {
    const instance = new WebAssembly.Instance(module, {});
    this.k = instance.exports as unknown as Kernels;
    const base = this.k.__heap_base ? Number(this.k.__heap_base.value) : 1 << 20;
    this.top = (base + 63) & ~63;
    this.emb = policy.emb; this.scale = 1 / Math.sqrt(policy.emb); this.stateDim = policy.stateDim; this.actionDim = policy.actionDim;
    this.view();
    const put = (data: Float32Array) => { const at = this.alloc(data.length); this.f32.set(data, at >> 2); return at; };
    const layer = (l: Linear | SparseLinear): WasmLayer => ({w: put('wt' in l ? l.wt : l.w), b: put(l.b), inDim: l.inDim, outDim: l.outDim});
    this.stateIn = layer(policy.stateIn); this.stateNet = policy.stateNet.map(layer);
    this.actionIn = layer(policy.actionIn); this.actionOut = layer(policy.actionOut);
    this.query = layer(policy.query); this.join = layer(policy.join); this.value = policy.valueNet.map(layer);
    this.sw = put(policy.score.w); this.sb = policy.score.b[0];
    const width = Math.max(policy.hidden, policy.emb);
    this.x = this.alloc(this.stateDim); this.h = this.alloc(width); this.tmp = this.alloc(width); this.q = this.alloc(policy.emb); this.p = this.alloc(policy.emb);
    this.a1 = this.alloc(policy.emb); this.a = this.alloc(policy.emb); this.v1 = this.alloc(width); this.out1 = this.alloc(4);
    this.actRows = maxRows; this.acts = this.alloc(maxRows * this.actionDim);
  }

  /** Can the kernels run this policy? (SIMD steps of 4 floats.) */
  static fits(policy: Policy): boolean {
    return [policy.stateIn, policy.actionIn].every(l => l.outDim % 4 === 0) && policy.emb % 4 === 0 &&
      [...policy.stateNet, policy.actionOut, policy.query, policy.join, ...policy.valueNet].every(l => l.inDim % 4 === 0);
  }

  private view() { this.f32 = new Float32Array(this.k.memory.buffer); }
  private alloc(floats: number): number {
    const at = this.top;
    this.top = (at + floats * 4 + 63) & ~63;
    const need = this.top - this.k.memory.buffer.byteLength;
    if (need > 0) { this.k.memory.grow(Math.ceil(need / 65536)); this.view(); }
    return at;
  }

  evaluate(state: Float32Array, stateAt: number, actions: Float32Array, actionsAt: number, count: number,
           logits: Float32Array | Float64Array, withValue: boolean): number {
    const k = this.k, A = this.actionDim;
    if (count > this.actRows) { this.actRows = Math.max(count, this.actRows * 2); this.acts = this.alloc(this.actRows * A); }
    const f32 = this.f32;
    f32.set(state.subarray(stateAt, stateAt + this.stateDim), this.x >> 2);
    f32.set(actions.subarray(actionsAt, actionsAt + count * A), this.acts >> 2);
    let s = this.stateIn;
    k.sparse_linear(s.w, s.b, s.inDim, s.outDim, this.x, this.h, 1);
    let h = this.h, t = this.tmp;
    for (const l of this.stateNet) { k.linear(l.w, l.b, l.inDim, l.outDim, h, t, 1); const u = h; h = t; t = u; }
    s = this.query; k.linear(s.w, s.b, s.inDim, s.outDim, h, this.q, 0);
    s = this.join; k.linear(s.w, s.b, s.inDim, s.outDim, h, this.p, 0);
    const ai = this.actionIn, ao = this.actionOut;
    for (let i = 0; i < count; i++) {
      k.sparse_linear(ai.w, ai.b, ai.inDim, ai.outDim, this.acts + i * A * 4, this.a1, 1);
      k.linear(ao.w, ao.b, ao.inDim, ao.outDim, this.a1, this.a, 0);
      logits[i] = k.score(this.q, this.p, this.a, this.sw, this.sb, this.emb, this.scale);
    }
    if (!withValue) return NaN;
    const [v1, v2] = this.value;
    k.linear(v1.w, v1.b, v1.inDim, v1.outDim, h, this.v1, 1);
    k.linear(v2.w, v2.b, v2.inDim, v2.outDim, this.v1, this.out1, 0);
    return f32[this.out1 >> 2];
  }
}

export interface PolicyOptions {
  /** Use the WebAssembly SIMD kernels when they load (default true); false: the JS loops. */
  wasm?: boolean;
  /** Keep the JS copies of the weights next to the wasm copy (default false: wasm only). */
  keepWeights?: boolean;
}

export class Policy {
  readonly stateIn: SparseLinear; readonly stateNet: Linear[]; readonly actionIn: SparseLinear; readonly actionOut: Linear;
  readonly valueNet: Linear[]; readonly query: Linear; readonly join: Linear; readonly score: Linear;
  readonly hidden: number; readonly emb: number; readonly stateDim: number; readonly actionDim: number;
  readonly config: PolicyConfig;
  readonly update?: number;
  private h: Float64Array; private tmp: Float64Array; private q: Float64Array; private p: Float64Array;
  private a1: Float64Array; private a: Float64Array; private v1: Float64Array; private out1 = new Float64Array(1);
  private stateBuf: Float32Array<ArrayBuffer>; private actBuf: Float32Array<ArrayBuffer>;
  private wasm: WasmNet | null = null;
  /** 'wasm' or 'js': which forward pass runs. */
  readonly engine: 'wasm' | 'js';

  constructor(json: PolicyJson, options: PolicyOptions = {}) {
    if (json.format !== 'stormy-policy-1') throw new Error(`unknown policy format ${json.format}`);
    const t = json.tensors;
    const floats = (tensor: Tensor) => typeof tensor.data === 'string' ? decodeFloats(tensor.data) : tensor.data;
    const lin = (name: string): Linear => {
      const w = t[name + '.weight'], b = t[name + '.bias'];
      if (!w || !b) throw new Error(`missing tensor ${name}`);
      const out = {w: floats(w), b: floats(b), outDim: w.shape[0], inDim: w.shape[1]};
      if (out.w.length !== out.outDim * out.inDim || out.b.length !== out.outDim) throw new Error(`tensor ${name} has the wrong size`);
      return out;
    };
    const sparse = (l: Linear): SparseLinear => ({wt: transpose(l.w, l.outDim, l.inDim), b: l.b, inDim: l.inDim, outDim: l.outDim});
    const seq = (prefix: string) => Object.keys(t).filter(k => k.startsWith(prefix + '.') && k.endsWith('.weight'))
      .map(k => Number(k.slice(prefix.length + 1, -'.weight'.length))).sort((x, y) => x - y).map(i => lin(`${prefix}.${i}`));
    const stateNet = seq('state_net'), actionNet = seq('action_net');
    if (actionNet.length !== 2) throw new Error('the action net must have 2 layers');
    this.stateIn = sparse(stateNet[0]); this.stateNet = stateNet.slice(1);
    this.actionIn = sparse(actionNet[0]); this.actionOut = actionNet[1];
    this.valueNet = seq('value_net');
    this.query = lin('query'); this.join = lin('join'); this.score = lin('score');
    const c = json.config;
    this.config = {...c};
    this.hidden = c.hidden; this.emb = c.emb; this.stateDim = c.state_dim; this.actionDim = c.action_dim; this.update = json.update;
    const width = Math.max(c.hidden, c.emb);
    this.h = new Float64Array(width); this.tmp = new Float64Array(width); this.q = new Float64Array(c.emb); this.p = new Float64Array(c.emb);
    this.a1 = new Float64Array(c.emb); this.a = new Float64Array(c.emb); this.v1 = new Float64Array(width);
    this.stateBuf = new Float32Array(c.state_dim); this.actBuf = new Float32Array(c.action_dim * 8);
    const module = options.wasm !== false && WasmNet.fits(this) ? wasmModule() : null;
    if (module) try { this.wasm = new WasmNet(module, this); } catch { this.wasm = null; }
    this.engine = this.wasm ? 'wasm' : 'js';
    // The wasm instance holds its own copy of every weight: drop the JS copies (and the transposed ones), so a
    // policy costs one copy of its weights (an RL worker holds up to 16 policies). keepWeights keeps them.
    if (this.wasm && !options.keepWeights) {
      const empty = new Float32Array(0);
      for (const l of [this.stateIn, this.actionIn] as {wt: Float32Array; b: Float32Array}[]) { l.wt = empty; l.b = empty; }
      for (const l of [...this.stateNet, this.actionOut, ...this.valueNet, this.query, this.join] as {w: Float32Array; b: Float32Array}[]) { l.w = empty; l.b = empty; }
    }
  }

  /** State encoder: fills this.h, q, p. */
  private encode(state: Float32Array, at: number) {
    sparseLinear(this.stateIn, state, at, this.h, true);
    for (const l of this.stateNet) { linear(l, this.h, this.tmp, true); const s = this.h; this.h = this.tmp; this.tmp = s; }
    linear(this.query, this.h, this.q, false);
    linear(this.join, this.h, this.p, false);
  }

  /** Logit of one action row (actions[at .. at + actionDim]) after encode(). */
  private logit(actions: Float32Array, at: number): number {
    sparseLinear(this.actionIn, actions, at, this.a1, true);
    linear(this.actionOut, this.a1, this.a, false);
    const {q, p, a, emb} = this, w = this.score.w;
    let dot = 0, s = this.score.b[0];
    for (let i = 0; i < emb; i++) { const ai = a[i]; dot += q[i] * ai; const z = p[i] + ai; if (z > 0) s += w[i] * z; }
    return dot / Math.sqrt(emb) + s;
  }

  private valueOf(): number {
    const [v1, v2] = this.valueNet;
    linear(v1, this.h, this.v1, true);
    linear(v2, this.v1, this.out1, false);
    return this.out1[0];
  }

  /**
   * The allocation-free core: logits of count action rows (actions[actionsAt ..], row-major [count, actionDim])
   * into logits[0 .. count], for the state at state[stateAt ..]. Returns the value, or NaN when withValue is false.
   */
  evaluate(state: Float32Array, stateAt: number, actions: Float32Array, actionsAt: number, count: number,
           logits: Float32Array | Float64Array, withValue = true): number {
    if (this.wasm) return this.wasm.evaluate(state, stateAt, actions, actionsAt, count, logits, withValue);
    this.encode(state, stateAt);
    for (let i = 0; i < count; i++) logits[i] = this.logit(actions, actionsAt + i * this.actionDim);
    return withValue ? this.valueOf() : NaN;
  }

  /** Logits of count action rows (row-major [count, actionDim]) and the value of the state. */
  forward(state: Float32Array, actions: Float32Array, count: number): {logits: Float32Array; value: number} {
    const logits = new Float32Array(count);
    const value = this.evaluate(state, 0, actions, 0, count, logits, true);
    return {logits, value};
  }

  /** Scores of the legal actions of the seat (the first maxActions, as in training). */
  scoreActions(room: Room, seatIndex: number, legal: RoomAction[], maxActions = 256): {logits: Float32Array; value: number} {
    const count = Math.min(legal.length, maxActions), dim = this.actionDim;
    if (this.actBuf.length < count * dim) this.actBuf = new Float32Array(count * dim);
    encodeState(room, seatIndex, this.stateBuf);
    for (let i = 0; i < count; i++) encodeAction(room, seatIndex, legal[i], this.actBuf.subarray(i * dim, (i + 1) * dim));
    return this.forward(this.stateBuf, this.actBuf, count);
  }

  /** Index into legal of the chosen action: the argmax, or a sample (temperature scales the logits). */
  choose(room: Room, seatIndex: number, legal: RoomAction[], {sample = false, temperature = 1, random = Math.random, maxActions = 256} = {}): number {
    if (legal.length <= 1) return 0;
    const {logits} = this.scoreActions(room, seatIndex, legal, maxActions);
    return pick(logits, sample, temperature, random);
  }
}

/** argmax, or a softmax sample. */
export function pick(logits: Float32Array | Float64Array, sample: boolean, temperature = 1, random = Math.random, count = logits.length): number {
  let best = 0;
  for (let i = 1; i < count; i++) if (logits[i] > logits[best]) best = i;
  if (!sample) return best;
  let total = 0;
  const p = new Float64Array(count);
  for (let i = 0; i < count; i++) { p[i] = Math.exp((logits[i] - logits[best]) / temperature); total += p[i]; }
  let r = random() * total;
  for (let i = 0; i < count; i++) { r -= p[i]; if (r <= 0) return i; }
  return count - 1;
}

/**
 * Softmax sample at temperature 1 from logits[0 .. count] without allocation. Returns the index; logp[0] gets its
 * log probability.
 */
export function sampleLogits(logits: Float32Array | Float64Array, count: number, random: () => number, logp: Float64Array): number {
  let max = logits[0];
  for (let i = 1; i < count; i++) if (logits[i] > max) max = logits[i];
  let total = 0;
  for (let i = 0; i < count; i++) total += Math.exp(logits[i] - max);
  let r = random() * total, chosen = count - 1;
  for (let i = 0; i < count; i++) { r -= Math.exp(logits[i] - max); if (r <= 0) { chosen = i; break; } }
  logp[0] = logits[chosen] - max - Math.log(total);
  return chosen;
}

function checkEncoder(policy: Policy, types?: string[]) {
  if (policy.stateDim !== STATE_DIM || policy.actionDim !== ACTION_DIM)
    throw new Error(`policy dims ${policy.stateDim}/${policy.actionDim} do not match encode.ts ${STATE_DIM}/${ACTION_DIM}: retrain or re-export`);
  if (types?.length && types.join() !== ACTION_TYPES.join()) throw new Error('policy was trained with other ACTION_TYPES than encode.ts has now: retrain');
}

export function policyFromJson(json: PolicyJson, options: PolicyOptions = {}): Policy {
  const policy = new Policy(json, options);
  checkEncoder(policy, json.env?.action_types);
  return policy;
}

/**
 * Binary form (RL workers): u32 header length, the UTF-8 JSON header {config, update?, env?, tensors: [{name, shape}]},
 * zero padding to a multiple of 4 bytes, then the float32 data of the tensors in header order (little endian).
 * The floats are used in place (no copy) when bytes is 4-byte aligned.
 */
export function policyFromBinary(bytes: Uint8Array, options: PolicyOptions = {}): Policy {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headLength = view.getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + headLength))) as
    {config: PolicyConfig; update?: number; env?: PolicyJson['env']; tensors: {name: string; shape: number[]}[]};
  let at = (4 + headLength + 3) & ~3;
  const aligned = (bytes.byteOffset & 3) === 0;
  const tensors: Record<string, Tensor> = {};
  for (const {name, shape} of head.tensors) {
    const n = shape.reduce((x, y) => x * y, 1);
    if (at + n * 4 > bytes.byteLength) throw new Error('policy binary is too short');
    const data = aligned ? new Float32Array(bytes.buffer, bytes.byteOffset + at, n) : new Float32Array(bytes.slice(at, at + n * 4).buffer);
    tensors[name] = {shape, data};
    at += n * 4;
  }
  const policy = new Policy({format: 'stormy-policy-1', config: head.config, tensors, update: head.update, env: head.env}, options);
  checkEncoder(policy, head.env?.action_types);
  return policy;
}

/** A policy with random weights (orthogonal-like scale, as model.py starts): tests and benchmarks. */
export function randomPolicyJson(config: Partial<PolicyConfig> = {}, seed = 1): PolicyJson {
  const c: PolicyConfig = {state_dim: STATE_DIM, action_dim: ACTION_DIM, hidden: 256, emb: 128, layers: 2, ...config};
  let s = seed >>> 0;
  const random = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const tensors: Record<string, Tensor> = {};
  const add = (name: string, out: number, inp: number, gain = Math.SQRT2) => {
    const w = new Float32Array(out * inp), scale = gain * Math.sqrt(3 / inp);
    for (let i = 0; i < w.length; i++) w[i] = (random() * 2 - 1) * scale;
    const b = new Float32Array(out);
    for (let i = 0; i < out; i++) b[i] = (random() * 2 - 1) * 0.01;
    tensors[name + '.weight'] = {shape: [out, inp], data: w}; tensors[name + '.bias'] = {shape: [out], data: b};
  };
  for (let l = 0; l < c.layers; l++) add(`state_net.${2 * l}`, c.hidden, l ? c.hidden : c.state_dim);
  add('action_net.0', c.emb, c.action_dim); add('action_net.2', c.emb, c.emb);
  add('query', c.emb, c.hidden); add('join', c.emb, c.hidden); add('score', 1, c.emb);
  add('value_net.0', c.hidden, c.hidden); add('value_net.2', 1, c.hidden, 1);
  return {format: 'stormy-policy-1', config: c, tensors};
}

/** Compare with the PyTorch output that export.py stored. Returns the largest difference. */
export function selfTest(json: PolicyJson): number {
  if (!json.test) throw new Error('no test case in this export');
  const state = decodeFloats(json.test.state), actions = decodeFloats(json.test.actions);
  let diff = 0;
  // Both engines (wasm when it loads, and the JS loops).
  for (const wasm of [true, false]) {
    const out = new Policy(json, {wasm}).forward(state, actions, json.test.logits.length);
    diff = Math.max(diff, Math.abs(out.value - json.test.value));
    json.test.logits.forEach((l, i) => { diff = Math.max(diff, Math.abs(out.logits[i] - l)); });
  }
  return diff;
}

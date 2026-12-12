// SIMD kernels of the policy forward pass (rl/policy.ts), for WebAssembly with 128-bit SIMD.
// Build (from web/): node rl/build-kernels.mjs   (needs zig; writes rl/policy-kernels.ts with the module in base64)
// All sizes are in floats. Pointers are byte offsets into the module's memory; policy.ts lays the tensors out.
#include <wasm_simd128.h>

static inline float hsum(v128_t v) {
  return wasm_f32x4_extract_lane(v, 0) + wasm_f32x4_extract_lane(v, 1) + wasm_f32x4_extract_lane(v, 2) + wasm_f32x4_extract_lane(v, 3);
}

// y = W x + b over the nonzero inputs; wt column-major [in, out] (out a multiple of 4); relu optional.
__attribute__((export_name("sparse_linear")))
void sparse_linear(const float *wt, const float *b, int in, int out, const float *x, float *y, int relu) {
  for (int o = 0; o < out; o += 4) wasm_v128_store(y + o, wasm_v128_load(b + o));
  for (int i = 0; i < in; i++) {
    float v = x[i];
    if (v == 0.0f) continue;
    v128_t vv = wasm_f32x4_splat(v);
    const float *col = wt + (long)i * out;
    int o = 0;
    for (; o + 15 < out; o += 16) {
      wasm_v128_store(y + o, wasm_f32x4_add(wasm_v128_load(y + o), wasm_f32x4_mul(vv, wasm_v128_load(col + o))));
      wasm_v128_store(y + o + 4, wasm_f32x4_add(wasm_v128_load(y + o + 4), wasm_f32x4_mul(vv, wasm_v128_load(col + o + 4))));
      wasm_v128_store(y + o + 8, wasm_f32x4_add(wasm_v128_load(y + o + 8), wasm_f32x4_mul(vv, wasm_v128_load(col + o + 8))));
      wasm_v128_store(y + o + 12, wasm_f32x4_add(wasm_v128_load(y + o + 12), wasm_f32x4_mul(vv, wasm_v128_load(col + o + 12))));
    }
    for (; o < out; o += 4) wasm_v128_store(y + o, wasm_f32x4_add(wasm_v128_load(y + o), wasm_f32x4_mul(vv, wasm_v128_load(col + o))));
  }
  if (relu) { v128_t z = wasm_f32x4_splat(0); for (int o = 0; o < out; o += 4) wasm_v128_store(y + o, wasm_f32x4_max(wasm_v128_load(y + o), z)); }
}

// y = W x + b, W row-major [out, in] (in a multiple of 4); relu optional. Four rows share each load of x.
__attribute__((export_name("linear")))
void linear(const float *w, const float *b, int in, int out, const float *x, float *y, int relu) {
  int o = 0;
  for (; o + 3 < out; o += 4) {
    const float *r0 = w + (long)o * in, *r1 = r0 + in, *r2 = r1 + in, *r3 = r2 + in;
    v128_t a0 = wasm_f32x4_splat(0), a1 = a0, a2 = a0, a3 = a0;
    for (int i = 0; i < in; i += 4) {
      v128_t xv = wasm_v128_load(x + i);
      a0 = wasm_f32x4_add(a0, wasm_f32x4_mul(wasm_v128_load(r0 + i), xv));
      a1 = wasm_f32x4_add(a1, wasm_f32x4_mul(wasm_v128_load(r1 + i), xv));
      a2 = wasm_f32x4_add(a2, wasm_f32x4_mul(wasm_v128_load(r2 + i), xv));
      a3 = wasm_f32x4_add(a3, wasm_f32x4_mul(wasm_v128_load(r3 + i), xv));
    }
    float s0 = b[o] + hsum(a0), s1 = b[o + 1] + hsum(a1), s2 = b[o + 2] + hsum(a2), s3 = b[o + 3] + hsum(a3);
    if (relu) { s0 = s0 < 0 ? 0 : s0; s1 = s1 < 0 ? 0 : s1; s2 = s2 < 0 ? 0 : s2; s3 = s3 < 0 ? 0 : s3; }
    y[o] = s0; y[o + 1] = s1; y[o + 2] = s2; y[o + 3] = s3;
  }
  for (; o < out; o++) {
    const float *r = w + (long)o * in;
    v128_t a = wasm_f32x4_splat(0);
    for (int i = 0; i < in; i += 4) a = wasm_f32x4_add(a, wasm_f32x4_mul(wasm_v128_load(r + i), wasm_v128_load(x + i)));
    float s = b[o] + hsum(a);
    y[o] = relu && s < 0 ? 0 : s;
  }
}

// Logit of one action embedding a: q.a * scale + sw.relu(p + a) + sb.
__attribute__((export_name("score")))
float score(const float *q, const float *p, const float *a, const float *sw, float sb, int emb, float scale) {
  v128_t d = wasm_f32x4_splat(0), s = d, z = d;
  for (int i = 0; i < emb; i += 4) {
    v128_t av = wasm_v128_load(a + i);
    d = wasm_f32x4_add(d, wasm_f32x4_mul(wasm_v128_load(q + i), av));
    s = wasm_f32x4_add(s, wasm_f32x4_mul(wasm_v128_load(sw + i), wasm_f32x4_max(wasm_f32x4_add(wasm_v128_load(p + i), av), z)));
  }
  return hsum(d) * scale + hsum(s) + sb;
}

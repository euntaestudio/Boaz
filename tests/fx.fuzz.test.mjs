// 무작위 대조 (명세 8-7): fxToWon과 데이터 검사의 외화 부분을 검산용 코드와 맞춰 본다.
// 씨앗: FUZZ_SEED (기본 20261221).
import { test } from "node:test";
import assert from "node:assert/strict";
import { fxToWon } from "../src/fx.js";
import { validateData } from "../src/calc.js";
import { refFxToWon, refValidateData, REF_FX_DECIMALS } from "./reference.mjs";

const SEED = process.env.FUZZ_SEED !== undefined ? Number(process.env.FUZZ_SEED) >>> 0 : 20261221;
const N_CONV = 200000;
const N_DATA = 20000;

function prng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = prng(SEED);
const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
const pick = (arr) => arr[int(0, arr.length - 1)];
const MAXS = Number.MAX_SAFE_INTEGER;
const big53 = () => Math.floor(rnd() * 2 ** 53); // 0 .. 2^53-1 (safe)

function genDec() {
  if (rnd() < 0.85) return pick([0, 2]);
  if (rnd() < 0.5) return pick([1, 3, 4, 5, 8, 20]); // 명세 8-7: 0~3만 받음
  return pick([-1, -2, 2.5, NaN, Infinity, "2", null, undefined, 0n, 2n]);
}
function genAmt() {
  const r = rnd();
  if (r < 0.1) return pick([0, 1, 2, 99, 100, 101, 9999, 10000, 10001, 999999, 1000000]);
  if (r < 0.15) return pick([MAXS, MAXS - 1, MAXS - int(0, 1000), 2 ** 52, 2 ** 31, 2 ** 32 - 1]);
  if (r < 0.2) return pick([-1, -int(1, 1e9), 1.5, 0.5, -0.5, MAXS + 1, 2 ** 60, NaN, Infinity, -Infinity, "100", null, undefined, 100n, -0]);
  if (r < 0.45) return int(0, 1e6);
  if (r < 0.75) return int(0, 1e12);
  return big53();
}
function genRate() {
  const r = rnd();
  if (r < 0.1) return pick([1, 2, 5000, 9999, 10000, 10001, 50000, 94712, 14683500, 14685000, 14684999]);
  if (r < 0.15) return pick([MAXS, MAXS - 1, 2 ** 52, 1e15, 1e12]);
  if (r < 0.2) return pick([0, -1, -14683500, 1.5, 0.1, MAXS + 1, NaN, Infinity, "1", null, undefined, 1n, -0]);
  if (r < 0.7) return int(1, 3e7); // realistic-ish (up to 3,000원)
  if (r < 0.9) return int(1, 1e10);
  return big53() || 1;
}

const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };
// amt × rate ≡ den/2 (mod den), so remainder × 2 == den exactly
function halfEdge() {
  const dec = pick([0, 2]);
  const den = dec === 0 ? 10000n : 1000000n;
  const half = den / 2n;
  for (;;) {
    const mode = rnd();
    let amt, rate;
    if (mode < 0.4) { // amt = 1 (smallest unit), rate = k*den + half
      amt = 1; rate = Number(BigInt(int(0, 1e6)) * den + half);
    } else if (mode < 0.7) { // rate = 1, amt = k*den + half
      rate = 1; amt = Number(BigInt(int(0, 1e9)) * den + half);
    } else { // general: pick amt odd/compatible, solve rate mod den
      amt = int(1, 1e6);
      const g = BigInt(gcd(amt, Number(den)));
      if (half % g !== 0n) continue;
      // rate ≡ (half/g) * inv(amt/g) mod (den/g)
      const m = den / g, a = BigInt(amt) / g, h = half / g;
      let inv = 1n, base = a % m, e = 0n;
      // brute modular inverse via extended Euclid
      let [r0, r1, s0, s1] = [m, base, 0n, 1n];
      while (r1 !== 0n) { const q = r0 / r1; [r0, r1] = [r1, r0 - q * r1]; [s0, s1] = [s1, s0 - q * s1]; }
      if (r0 !== 1n) continue;
      inv = ((s0 % m) + m) % m; void e;
      let r = (h * inv) % m;
      r += m * BigInt(int(0, 5000));
      if (r === 0n) continue;
      rate = Number(r);
    }
    if (!Number.isSafeInteger(amt) || !Number.isSafeInteger(rate) || rate < 1) continue;
    const prod = BigInt(amt) * BigInt(rate);
    if ((prod % den) * 2n !== den) continue;
    return { amt, rate, dec };
  }
}

test(`fxToWon ${N_CONV}건 대조 (seed ${SEED})`, () => {
  let nulls = 0, halves = 0, valid = 0;
  for (let i = 0; i < N_CONV; i++) {
    let amt, rate, dec;
    if (rnd() < 0.05) ({ amt, rate, dec } = halfEdge());
    else { amt = genAmt(); rate = genRate(); dec = genDec(); }
    const want = refFxToWon(amt, rate, dec);
    let got;
    try { got = fxToWon(amt, rate, dec); } catch (e) { got = "throw: " + e.message; }
    if (!Object.is(got, want)) {
      assert.fail(`mismatch #${i}: fxToWon(${String(amt)}, ${String(rate)}, ${String(dec)}) types(${typeof amt},${typeof rate},${typeof dec}) -> src ${String(got)} ref ${String(want)}`);
    }
    if (want === null) nulls++;
    else {
      valid++;
      const den = dec === 0 ? 10000n : 1000000n;
      if ((BigInt(amt) * BigInt(rate) % den) * 2n === den) halves++;
    }
  }
  console.log(`fxToWon: valid ${valid}, null ${nulls}, half-edge ${halves}`);
  assert.ok(nulls > 0 && halves > 0 && valid > 0);
});

// ---- data check ------------------------------------------------------------------------
const MIN_IDX = 1970 * 12, MAX_IDX = 2100 * 12 + 11;
const ms = (i) => String(Math.floor(i / 12)).padStart(4, "0") + "-" + String((i % 12) + 1).padStart(2, "0");
const CURS = Object.keys(REF_FX_DECIMALS);

function goodEntry() {
  const r = rnd();
  if (r < 0.1) return halfEdge(); // dec may differ from currency; only amt/rate used
  const amt = r < 0.2 ? pick([0, 1, 100]) : int(0, 1e9);
  const rate = rnd() < 0.5 ? int(1, 3e7) : int(1, 1e5);
  return { amt, rate };
}

function genAsset() {
  const start = rnd() < 0.05 ? pick([MIN_IDX, MAX_IDX - 3]) : int(2020 * 12, 2030 * 12);
  const records = {};
  const nr = int(0, 3);
  for (let k = 0; k < nr; k++) records[ms(Math.min(MAX_IDX, start + int(0, 12)))] = int(0, 1e9);
  const a = { id: "a", kindId: "k", name: "외화", startMonth: ms(start), allowNegative: false, initialLoan: null, records };
  const kind = rnd();
  const tags = new Set();
  const cur = pick(CURS);
  if (kind < 0.05) return { a, tags }; // 원화 자산
  if (kind < 0.12) { a.currency = cur; return { a, tags }; } // 통화만
  if (kind < 0.16) { a.currency = pick(["XXX", "usd", "", "KRW", 1, null, {}]); tags.add("badCurrency"); }
  else if (kind < 0.19) { tags.add("noCurrency"); } // fx without currency
  else a.currency = cur;
  const dec = REF_FX_DECIMALS[cur];
  const shape = rnd();
  if (shape < 0.04) { a.fx = pick([[], 5, "x", true, null]); /* 명세: fx null은 오류 */ tags.add("badShape"); return { a, tags }; }
  a.fx = {};
  const nf = int(0, 4);
  for (let k = 0; k < nf; k++) {
    const m = Math.min(MAX_IDX, start + int(0, 12));
    const key = ms(m);
    const e = goodEntry();
    a.fx[key] = { amt: e.amt, rate: e.rate };
    const won = refFxToWon(e.amt, e.rate, dec);
    if (won !== null && won < 1e12) a.records[key] = won;
    else tags.add("big");
  }
  const keys = Object.keys(a.fx);
  if (keys.length && rnd() < 0.5) {
    const key = pick(keys);
    const t = rnd();
    if (t < 0.4) { a.records[key] += pick([1, -1]); tags.add("mismatch"); }
    else if (t < 0.5) { delete a.records[key]; tags.add("missingRecord"); }
    else if (t < 0.6) { a.fx[key] = pick([{ amt: -1, rate: 1 }, { amt: 1, rate: 0 }, { amt: 1.5, rate: 1 }, { amt: 1 }, null, 3, { amt: MAXS, rate: MAXS }]); tags.add("badEntry"); }
    else if (t < 0.65) { a.fx[pick(["2026-13", "1969-12", "2101-01", "x"])] = { amt: 1, rate: 1 }; tags.add("badMonth"); }
    else if (t < 0.7 && dec === 2) { // same digits but JPY decimals (0) → won differs ×100
      a.currency = "JPY"; tags.add("wrongDec");
    }
  }
  return { a, tags };
}

test(`외화 데이터 검사 ${N_DATA}건 대조 (seed ${SEED})`, () => {
  const hits = { ok: 0, invalid: 0 };
  for (let i = 0; i < N_DATA; i++) {
    const { a, tags } = genAsset();
    const data = { settings: {}, kinds: [{ id: "k", name: "외화 통장", group: "life" }], assets: [a] };
    let refBad = false, refMsg = "";
    try { refValidateData(data); } catch (e) { refBad = true; refMsg = e.message; }
    let srcBad = false, srcMsg = "";
    try { validateData(data); } catch (e) { srcBad = true; srcMsg = e.message; }
    if (refBad !== srcBad) {
      assert.fail(`mismatch #${i} tags=[${[...tags]}]: src ${srcBad ? "throws (" + srcMsg + ")" : "ok"}, ref ${refBad ? "throws (" + refMsg + ")" : "ok"}\nasset=${JSON.stringify(a)}`);
    }
    if (refBad) { hits.invalid++; for (const t of tags) hits["rej_" + t] = (hits["rej_" + t] || 0) + 1; }
    else hits.ok++;
  }
  console.log("validateData:", JSON.stringify(hits));
  for (const k of ["ok", "invalid", "rej_mismatch", "rej_missingRecord", "rej_badCurrency", "rej_noCurrency", "rej_badShape", "rej_badEntry", "rej_badMonth", "rej_wrongDec"]) {
    assert.ok((hits[k] || 0) > 0, "branch not hit: " + k);
  }
});

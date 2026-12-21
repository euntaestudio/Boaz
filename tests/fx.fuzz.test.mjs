// 무작위 대조 (명세 8-7, ver 0.09: KRW 추가, KRW rate는 늘 10,000): fxToWon · fxWon · 데이터 검사의 외화 부분 · upgradeFx를 검산용 코드와 맞춰 본다.
// 씨앗: FUZZ_SEED (기본 20261221).
import { test } from "node:test";
import assert from "node:assert/strict";
import { fxToWon, fxWon, upgradeFx } from "../src/fx.js";
import { validateData } from "../src/calc.js";
import { refFxToWon, refFxWon, refUpgradeFx, refValidateData, REF_FX_DECIMALS, REF_KRW_RATE } from "./reference.mjs";

const SEED = process.env.FUZZ_SEED !== undefined ? Number(process.env.FUZZ_SEED) >>> 0 : 20261221;
const N_CONV = 200000;
const N_DATA = 20000;
const N_WON = 100000;
const N_UP = 10000;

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

// fxToWon은 ver 0.09에서도 그대로다 (dec만 받음, 통화를 모름). KRW 환율 규칙은 fxWon·데이터 검사에서 본다.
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

// ---- shared generators -------------------------------------------------------------------
const MIN_IDX = 1970 * 12, MAX_IDX = 2100 * 12 + 11;
const ms = (i) => String(Math.floor(i / 12)).padStart(4, "0") + "-" + String((i % 12) + 1).padStart(2, "0");
const CURS = Object.keys(REF_FX_DECIMALS);
const clone = (x) => structuredClone(x);
const show = (x) => JSON.stringify(x, (k, v) => (typeof v === "bigint" ? v + "n" : v === undefined ? "<undefined>" : Number.isNaN(v) ? "<NaN>" : v));

const OLD_CURS = CURS.filter((c) => c !== "KRW"); // ver 0.07 had no KRW
const BAD_KRW_RATES = () => pick([1, 2, 9999, 10001, 100000, 14683500, int(1, 1e8), MAXS]);
// n distinct codes; withJpy forces JPY in; withKrw (default: 35%) forces KRW in
function pickCodes(n, withJpy, withKrw = rnd() < 0.35) {
  const pool = [...CURS];
  const out = [];
  if (withJpy) { out.push("JPY"); pool.splice(pool.indexOf("JPY"), 1); }
  if (withKrw && out.length < n) { out.push("KRW"); pool.splice(pool.indexOf("KRW"), 1); }
  else if (!withKrw) pool.splice(pool.indexOf("KRW"), 1);
  while (out.length < n) out.push(pool.splice(int(0, pool.length - 1), 1)[0]);
  // shuffle
  for (let i = out.length - 1; i > 0; i--) { const j = int(0, i); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
function goodPart(c) {
  if (c === "KRW") { // ver 0.09: rate always 10,000
    const amt = rnd() < 0.2 ? pick([0, 1, 9, 10, 999999999]) : int(0, 1e10);
    return { amt, rate: REF_KRW_RATE };
  }
  const r = rnd();
  if (r < 0.1) { const h = halfEdge(); return { amt: h.amt, rate: h.rate }; }
  const amt = r < 0.2 ? pick([0, 1, 100]) : int(0, 1e9);
  const rate = rnd() < 0.5 ? int(1, 3e7) : int(1, 1e5);
  return { amt, rate };
}
function goodEntry(n, withJpy, withKrw) {
  const e = {};
  for (const c of pickCodes(n, withJpy, withKrw)) e[c] = goodPart(c);
  return e;
}
function reorder(e) {
  const keys = Object.keys(e);
  for (let i = keys.length - 1; i > 0; i--) { const j = int(0, i); [keys[i], keys[j]] = [keys[j], keys[i]]; }
  const o = {};
  for (const k of keys) o[k] = e[k];
  return o;
}

// ---- fxWon ------------------------------------------------------------------------------
function genWonEntry() {
  const tags = new Set();
  const r = rnd();
  if (r < 0.04) { tags.add("nonObject"); return { e: pick([null, undefined, 5, "USD", true, [], [{ amt: 1, rate: 1 }], 0n]), tags }; }
  if (r < 0.07) { tags.add("empty"); return { e: {}, tags }; }
  if (r < 0.1) { // KRW only, sometimes with a wrong rate
    const amt = rnd() < 0.1 ? pick([0, 1, MAXS, MAXS - 1]) : int(0, 1e12);
    if (rnd() < 0.1) { tags.add("krwOnlyBadAmt"); return { e: { KRW: { amt: pick([-1, 1.5, MAXS + 1, NaN, "1", null, 1n]), rate: REF_KRW_RATE } }, tags }; }
    if (rnd() < 0.7) { tags.add("krwOnly"); return { e: { KRW: { amt, rate: REF_KRW_RATE } }, tags }; }
    tags.add("krwOnlyBadRate"); return { e: { KRW: { amt, rate: BAD_KRW_RATES() } }, tags };
  }
  const n = int(1, 4);
  const withJpy = rnd() < 0.35;
  const e = goodEntry(n, withJpy, rnd() < 0.5);
  if (n >= 2) tags.add("multi");
  if ("JPY" in e && n >= 2) tags.add("jpyMix");
  if ("KRW" in e) tags.add(n >= 2 ? "krwMix" : "krw");
  const t = rnd();
  if ("KRW" in e && t >= 0.24 && rnd() < 0.3) { // ver 0.09: KRW rate must be 10,000
    e.KRW = { ...e.KRW, rate: BAD_KRW_RATES() };
    tags.add("krwBadRate");
  } else if (t < 0.07) { e[pick(["krw", "Krw", "usd", "XXX", "", "toString", "constructor", "hasOwnProperty"])] = { amt: 1, rate: 1 }; tags.add("unknownCode"); }
  else if (t < 0.14) {
    const c = pick(Object.keys(e));
    e[c] = pick([null, 3, "x", {}, { amt: 1 }, { rate: 1 }, { amt: -1, rate: 1 }, { amt: 1, rate: 0 }, { amt: 1.5, rate: 1 }, { amt: MAXS + 1, rate: 1 }, { amt: "1", rate: 1 }, { amt: MAXS, rate: MAXS }]);
    tags.add("badPart");
  } else if (t < 0.2) { // each part safe, sum overflows (or near the edge)
    for (const c of Object.keys(e)) {
      const den = REF_FX_DECIMALS[c] === 0 ? 1e4 : 1e6;
      // won ≈ 2^52 .. 2^53 / n
      const targetWon = Math.floor((MAXS / Math.max(1, Object.keys(e).length - 1)) * (0.6 + rnd() * 0.4));
      const rate = c === "KRW" ? REF_KRW_RATE : int(1e4, 1e8);
      const amt = Math.min(MAXS, Math.floor((targetWon * den) / rate));
      e[c] = { amt, rate };
    }
    tags.add("overflowTry");
  } else if (t < 0.24) { const c = pick(Object.keys(e)); e[c] = { ...e[c], note: "x" }; tags.add("extraKey"); }
  return { e, tags };
}

test(`fxWon ${N_WON}건 대조 (seed ${SEED})`, () => {
  const hits = {};
  for (let i = 0; i < N_WON; i++) {
    const { e, tags } = genWonEntry();
    const before = show(e);
    const want = refFxWon(e);
    let got;
    try { got = fxWon(e); } catch (err) { got = "throw: " + err.message; }
    if (!Object.is(got, want)) assert.fail(`mismatch #${i} tags=[${[...tags]}]: fxWon(${show(e)}) -> src ${String(got)} ref ${String(want)}`);
    if (show(e) !== before) assert.fail(`fxWon mutated its input #${i}: ${before}`);
    // order must not matter (8-7)
    if (e && typeof e === "object" && !Array.isArray(e) && Object.keys(e).length >= 2) {
      const e2 = reorder(e);
      let got2;
      try { got2 = fxWon(e2); } catch (err) { got2 = "throw: " + err.message; }
      if (!Object.is(got2, want)) assert.fail(`order mismatch #${i}: fxWon(${show(e2)}) -> src ${String(got2)} ref ${String(want)}`);
      hits.reordered = (hits.reordered || 0) + 1;
    }
    // ver 0.09: valid KRW part = amt 그대로
    if (want !== null && tags.has("krwOnly")) { assert.equal(want, e.KRW.amt, `KRW won != amt #${i}`); hits.krwIdentity = (hits.krwIdentity || 0) + 1; }
    const k = want === null ? "null" : "valid";
    hits[k] = (hits[k] || 0) + 1;
    for (const t of tags) hits[k + "_" + t] = (hits[k + "_" + t] || 0) + 1;
    if (tags.has("overflowTry") && want === null) {
      // null purely from the sum: every part converts alone
      if (Object.keys(e).every((c) => refFxToWon(e[c].amt, e[c].rate, REF_FX_DECIMALS[c]) !== null)) hits.sumOverflow = (hits.sumOverflow || 0) + 1;
    }
  }
  console.log("fxWon:", JSON.stringify(hits));
  for (const k of ["valid", "null", "valid_multi", "valid_jpyMix", "null_nonObject", "null_empty", "null_unknownCode", "null_badPart", "sumOverflow", "valid_overflowTry", "reordered",
    "valid_krw", "valid_krwMix", "valid_krwOnly", "krwIdentity", "null_krwOnlyBadAmt", "null_krwOnlyBadRate", "null_krwBadRate"]) {
    assert.ok((hits[k] || 0) > 0, "branch not hit: " + k);
  }
});

// ---- data check --------------------------------------------------------------------------
function genAsset() {
  const start = rnd() < 0.05 ? pick([MIN_IDX, MAX_IDX - 3]) : int(2020 * 12, 2030 * 12);
  const records = {};
  const nr = int(0, 3);
  for (let k = 0; k < nr; k++) records[ms(Math.min(MAX_IDX, start + int(0, 12)))] = int(0, 1e9);
  const a = { id: "a", kindId: "k", name: "외화", startMonth: ms(start), allowNegative: false, initialLoan: null, records };
  const tags = new Set();
  const kind = rnd();
  if (kind < 0.04) return { a, tags }; // 원화 자산
  if (kind < 0.16) { a.currencies = ["KRW"]; tags.add("krwOnlyAccount"); }
  else a.currencies = pickCodes(int(1, 4), rnd() < 0.3);
  if (a.currencies.includes("KRW")) tags.add("krwListed");
  if (kind < 0.1) { tags.add("currenciesOnly"); return { a, tags }; }
  a.fx = {};
  const nf = int(0, 4);
  for (let k = 0; k < nf; k++) {
    const key = ms(Math.min(MAX_IDX, start + int(0, 12)));
    // usually codes from currencies; sometimes others (allowed, 8-7)
    let e;
    if (rnd() < 0.85) {
      const codes = a.currencies.filter(() => rnd() < 0.7);
      if (codes.length === 0) codes.push(a.currencies[0]);
      e = {};
      for (const c of codes) e[c] = goodPart(c);
    } else { e = goodEntry(int(1, 3), rnd() < 0.3, rnd() < 0.3); if (Object.keys(e).some((c) => !a.currencies.includes(c))) tags.add("notListed"); }
    if (Object.keys(e).length >= 2) tags.add("multi");
    if ("KRW" in e) tags.add(Object.keys(e).length >= 2 ? "krwMixFx" : "krwOnlyFx");
    a.fx[key] = e;
    const won = refFxWon(e);
    if (won !== null && won < 1e12) a.records[key] = won;
    else tags.add("big");
  }
  const keys = Object.keys(a.fx);
  const t = rnd();
  if (t < 0.5) return { a, tags }; // usually valid
  const key = keys.length ? pick(keys) : null;
  const u = rnd();
  if (u < 0.06) { a.currency = pick([...CURS, "XXX", null]); tags.add("leftoverCurrency"); }
  else if (u < 0.12) { a.currencies = pick([null, "USD", 5, {}, { 0: "USD" }, true]); tags.add("currenciesNotArray"); }
  else if (u < 0.16) { a.currencies = []; tags.add("currenciesEmpty"); }
  else if (u < 0.22) { a.currencies.push(pick(a.currencies)); tags.add("currenciesDup"); }
  else if (u < 0.28) { a.currencies.splice(int(0, a.currencies.length), 0, pick(["krw", "usd", "XXX", "", null, 1, "toString"])); tags.add("currenciesUnknown"); }
  else if (u < 0.32) { a.fx = pick([[], 5, "x", true, null]); tags.add("fxBadShape"); }
  else if (u < 0.37) { delete a.currencies; tags.add("fxNoCurrencies"); }
  else if (u < 0.42) { a.fx[pick(["2026-13", "1969-12", "2101-01", "x", "2026-1"])] = { USD: { amt: 1, rate: 1 } }; tags.add("fxBadMonth"); }
  else if (!key) { /* nothing to break */ }
  else if (u < 0.5) { a.fx[key] = pick([null, 3, "x", [], [{ USD: { amt: 1, rate: 1 } }]]); tags.add("fxMonthNotObject"); }
  else if (u < 0.55) { a.fx[key] = {}; tags.add("fxMonthEmpty"); }
  else if (u < 0.62) { a.fx[key][pick(["krw", "usd", "XXX", "toString"])] = { amt: 0, rate: 1 }; tags.add("fxUnknownCode"); }
  else if (u < 0.7) { const c = pick(Object.keys(a.fx[key])); a.fx[key][c] = pick([{ amt: -1, rate: 1 }, { amt: 1, rate: 0 }, { amt: 1.5, rate: 1 }, { amt: 1 }, null, 3, { amt: MAXS, rate: MAXS }]); tags.add("fxBadPart"); }
  else if (u < 0.8) { if (Object.hasOwn(a.records, key)) { a.records[key] += pick([1, -1]); tags.add("mismatch"); } }
  else if (u < 0.85) { delete a.records[key]; tags.add("missingRecord"); }
  else if (u < 0.88) { // ver 0.09: KRW with a wrong rate; records recomputed as if rate were fine
    const e = a.fx[key];
    const amt = Object.hasOwn(e, "KRW") ? e.KRW.amt : int(0, 1e6);
    const rate = BAD_KRW_RATES();
    e.KRW = { amt, rate };
    if (!a.currencies.includes("KRW")) a.currencies.push("KRW");
    let won = 0; // what a buggy impl ignoring the KRW rule would store
    for (const c of Object.keys(e)) { const w = refFxToWon(e[c].amt, e[c].rate, REF_FX_DECIMALS[c]); won = w === null || won === null ? null : won + w; }
    if (won !== null && Number.isSafeInteger(won)) a.records[key] = won;
    tags.add("krwBadRate");
  } else if (u < 0.92) { // move one part's numbers to JPY (dec 0) or from JPY to USD (dec 2); records kept
    const e = a.fx[key];
    const c = pick(Object.keys(e));
    const to = c === "JPY" ? "USD" : "JPY";
    if (c !== "KRW" && !Object.hasOwn(e, to)) { // KRW->JPY keeps dec 0, so not a dec change
      const part = e[c]; delete e[c]; e[to] = part;
      if (!a.currencies.includes(to)) a.currencies.push(to);
      tags.add("wrongDec");
    }
  } else { // drop a code from currencies: still valid (8-7)
    if (a.currencies.length >= 2) { a.currencies.splice(int(0, a.currencies.length - 1), 1); tags.add("removedFromList"); }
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
      assert.fail(`mismatch #${i} tags=[${[...tags]}]: src ${srcBad ? "throws (" + srcMsg + ")" : "ok"}, ref ${refBad ? "throws (" + refMsg + ")" : "ok"}\nasset=${show(a)}`);
    }
    const p = refBad ? "rej_" : "ok_";
    if (refBad) hits.invalid++; else hits.ok++;
    for (const t of tags) hits[p + t] = (hits[p + t] || 0) + 1;
  }
  console.log("validateData:", JSON.stringify(hits));
  for (const k of ["ok", "invalid", "ok_multi", "ok_notListed", "ok_currenciesOnly", "ok_removedFromList",
    "rej_leftoverCurrency", "rej_currenciesNotArray", "rej_currenciesEmpty", "rej_currenciesDup", "rej_currenciesUnknown",
    "rej_fxBadShape", "rej_fxNoCurrencies", "rej_fxBadMonth", "rej_fxMonthNotObject", "rej_fxMonthEmpty", "rej_fxUnknownCode",
    "rej_fxBadPart", "rej_mismatch", "rej_missingRecord", "rej_wrongDec",
    "ok_krwListed", "ok_krwOnlyAccount", "ok_krwOnlyFx", "ok_krwMixFx", "rej_krwBadRate", "rej_krwOnlyAccount"]) {
    assert.ok((hits[k] || 0) > 0, "branch not hit: " + k);
  }
});

// ---- upgradeFx (ver 0.07 -> 0.08) ----------------------------------------------------------
function genOldState() {
  const tags = new Set();
  const kinds = [{ id: "k1", name: "통장", group: "life" }, { id: "k2", name: "연금", group: "retire" }, { id: "k3", name: "대출", group: "debt" }];
  const assets = [];
  const na = int(0, 5);
  for (let n = 0; n < na; n++) {
    const start = int(2020 * 12, 2030 * 12);
    const a = { id: "a" + n, kindId: pick(["k1", "k1", "k2"]), name: "자산" + n, startMonth: ms(start), allowNegative: false, initialLoan: null, history: "new", filledMonths: [], records: {}, closedMonth: null };
    if (rnd() < 0.2) a.excluded = rnd() < 0.5;
    const r = rnd();
    if (r < 0.25) { // 원화
      for (let k = int(0, 3); k > 0; k--) a.records[ms(start + int(0, 12))] = int(0, 1e9);
      tags.add("won");
    } else if (r < 0.75) { // ver 0.07 fx
      const cur = rnd() < 0.3 ? "JPY" : pick(OLD_CURS);
      a.currency = cur;
      if (rnd() < 0.15) { tags.add("oldNoFx"); }
      else {
        a.fx = {};
        for (let k = int(0, 4); k > 0; k--) {
          const key = ms(start + int(0, 12));
          const e = goodPart();
          a.fx[key] = { amt: e.amt, rate: e.rate };
          const won = refFxToWon(e.amt, e.rate, REF_FX_DECIMALS[cur]);
          if (won !== null && won < 1e12) a.records[key] = won;
          else delete a.fx[key]; // keep the ver 0.07 data consistent
        }
        if (rnd() < 0.3) { const key = ms(start + int(0, 12)); if (!Object.hasOwn(a.fx, key)) a.records[key] = int(0, 1e9); } // non-fx month (backfill etc.)
        tags.add("old");
        if (Object.keys(a.fx).length === 0) tags.add("oldEmptyFx");
      }
      // key order variety: currency first / last
      if (rnd() < 0.5) { const { currency, ...rest } = a; for (const k of Object.keys(a)) delete a[k]; Object.assign(a, { currency }, rest); }
    } else { // already ver 0.08
      a.currencies = pickCodes(int(1, 3), rnd() < 0.3);
      a.fx = {};
      for (let k = int(0, 3); k > 0; k--) {
        const key = ms(start + int(0, 12));
        const e = {};
        for (const c of a.currencies) if (rnd() < 0.7 || Object.keys(e).length === 0) e[c] = goodPart(c);
        a.fx[key] = e;
        const won = refFxWon(e);
        if (won !== null && won < 1e12) a.records[key] = won;
        else delete a.fx[key];
      }
      tags.add("new");
      if (a.currencies.includes("KRW")) tags.add("newKrw");
    }
    if (rnd() < 0.15) a.principal = { [ms(start)]: int(0, 1e9) };
    assets.push(a);
  }
  const state = { settings: { showDebt: rnd() < 0.5 }, kinds, assets };
  if (rnd() < 0.3) state.goals = [{ id: "g", target: int(1, 1e9) }];
  if (na === 0) tags.add("noAssets");
  return { state, tags };
}

test(`upgradeFx ${N_UP}건 대조 (seed ${SEED})`, () => {
  const hits = {};
  const bump = (k) => (hits[k] = (hits[k] || 0) + 1);
  for (let i = 0; i < N_UP; i++) {
    const { state, tags } = genOldState();
    const keep = clone(state);
    const want = refUpgradeFx(clone(state));
    let got;
    try { got = upgradeFx(state); } catch (e) { assert.fail(`upgradeFx threw #${i}: ${e.message}\nstate=${show(keep)}`); }
    assert.deepStrictEqual(state, keep, `upgradeFx mutated its input #${i}`);
    try { assert.deepStrictEqual(got, want); } catch {
      assert.fail(`mismatch #${i} tags=[${[...tags]}]\nsrc=${show(got)}\nref=${show(want)}\nin=${show(keep)}`);
    }
    for (const t of tags) bump(t);
    // idempotent: upgrading again changes nothing
    assert.deepStrictEqual(upgradeFx(clone(got)), got, `upgradeFx not idempotent #${i}`);
    // upgraded data must pass the data check on both sides when the 0.07 data was consistent
    let refBad = false, srcBad = false, srcMsg = "", refMsg = "";
    try { refValidateData(want); } catch (e) { refBad = true; refMsg = e.message; }
    try { validateData(got); } catch (e) { srcBad = true; srcMsg = e.message; }
    if (refBad !== srcBad) assert.fail(`validate after upgrade #${i}: src ${srcBad ? "throws (" + srcMsg + ")" : "ok"}, ref ${refBad ? "throws (" + refMsg + ")" : "ok"}\nstate=${show(want)}`);
    if (refBad) assert.fail(`upgraded state rejected by ref #${i}: ${refMsg}\nstate=${show(want)}`);
    bump("validAfter");
    // the 0.07 state itself is rejected by the 0.08 check when it still has `currency`
    if (tags.has("old") || tags.has("oldNoFx")) {
      let b = false;
      try { validateData(keep); } catch { b = true; }
      assert.ok(b, `src validateData accepted ver 0.07 shape #${i}`);
      bump("oldRejected");
    }
  }
  console.log("upgradeFx:", JSON.stringify(hits));
  for (const k of ["won", "old", "oldNoFx", "oldEmptyFx", "new", "noAssets", "validAfter", "oldRejected", "newKrw"]) assert.ok((hits[k] || 0) > 0, "branch not hit: " + k);
});

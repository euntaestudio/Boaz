// Fuzz: principalAt / gain (spec 8-5) against the independent reference.
import { test } from "node:test";
import assert from "node:assert/strict";
import { principalAt, gain } from "../src/calc.js";
import { refPrincipalAt, refGain } from "./reference.mjs";

const SEED = process.env.FUZZ_SEED !== undefined ? Number(process.env.FUZZ_SEED) >>> 0 : 20261221;
const N = 100000;

// mulberry32
function prng(seed) {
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

const MAX = 999999999999;
const MIN_IDX = 1970 * 12;
const MAX_IDX = 2100 * 12 + 11;
const ms = (i) => String(Math.floor(i / 12)).padStart(4, "0") + "-" + String((i % 12) + 1).padStart(2, "0");

function amount() {
  const r = rnd();
  if (r < 0.15) return pick([0, 1, 2, 999, 1000, 1999, 2000, 2001, MAX, MAX - 1]);
  if (r < 0.4) return int(0, 10000);
  if (r < 0.7) return int(0, 100000000);
  return Math.floor(rnd() * (MAX + 1));
}

// month near the asset's window (often outside the data range edge only within 1970..2100)
function monthNear(start, span) {
  const i = Math.min(MAX_IDX, Math.max(MIN_IDX, start + int(-3, span + 3)));
  return i;
}

function genAsset() {
  const edge = rnd() < 0.05;
  const start = edge ? pick([MIN_IDX, MAX_IDX - 5, MAX_IDX]) : int(MIN_IDX, MAX_IDX);
  const span = int(0, 24);
  const records = {};
  const nr = int(0, 5);
  for (let k = 0; k < nr; k++) records[ms(monthNear(start, span))] = amount();

  let principal;
  const mode = rnd();
  let hasKey = true;
  if (mode < 0.08) hasKey = false; // property absent
  else if (mode < 0.14) principal = undefined; // present but undefined
  else if (mode < 0.22) principal = {}; // empty
  else {
    principal = {};
    const np = int(1, 5);
    for (let k = 0; k < np; k++) principal[ms(monthNear(start, span))] = rnd() < 0.1 ? 0 : amount();
  }

  // rounding-edge pairs: same month in both maps
  if (hasKey && principal && rnd() < 0.15) {
    const mk = ms(monthNear(start, span));
    const [p, v] = pick([[2000, 2001], [2000, 1999], [0, 5], [0, 0], [1, 0], [1, MAX], [MAX, 0], [MAX, MAX], [2000, 2000], [3, 2], [6, 7]]);
    principal[mk] = p;
    records[mk] = v;
  }

  const asset = { id: "a", kindId: "k", name: "x", startMonth: ms(start), records };
  if (hasKey) asset.principal = principal;
  if (rnd() < 0.3) {
    const c = start + int(1, span + 2);
    if (c <= MAX_IDX) asset.closedMonth = ms(c);
  } else if (rnd() < 0.1) asset.closedMonth = null;
  return { asset, start, span };
}

const norm = (x) => (x === undefined ? null : x);

test(`principalAt/gain fuzz vs reference (seed ${SEED}, n ${N})`, () => {
  const hits = { principalNull: 0, principalCarried: 0, principalExact: 0, gainNull: 0, pctNull: 0, negDiff: 0, pctValue: 0 };
  for (let i = 0; i < N; i++) {
    const { asset, start, span } = genAsset();
    const m = ms(rnd() < 0.1 ? Math.max(MIN_IDX, start - int(1, 5)) : monthNear(start, span));
    let got, want;
    try {
      got = { p: norm(principalAt(asset, m)), g: norm(gain(asset, m)) };
      want = { p: norm(refPrincipalAt(asset, m)), g: norm(refGain(asset, m)) };
      assert.deepEqual(got, want);
    } catch (e) {
      throw new Error(
        `mismatch case ${i} seed ${SEED}\nasset=${JSON.stringify(asset)}\nm=${m}\ngot=${JSON.stringify(got)}\nwant=${JSON.stringify(want)}\n${e.message}`
      );
    }
    if (want.p === null) hits.principalNull++;
    else if (want.p.carried) hits.principalCarried++;
    else hits.principalExact++;
    if (want.g === null) hits.gainNull++;
    else {
      if (want.g.pctTenths === null) hits.pctNull++;
      else hits.pctValue++;
      if (want.g.diff < 0) hits.negDiff++;
    }
  }
  for (const [k, v] of Object.entries(hits)) assert.ok(v > 0, `branch never hit: ${k}`);
  console.log("hits", JSON.stringify(hits));
});

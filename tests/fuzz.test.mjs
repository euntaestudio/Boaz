// 무작위 대조: 본 코드(src/calc.js)와 검산용 코드(tests/reference.mjs, 명세만 보고 따로 짬)를
// 같은 가짜 입력에 넣어 결과가 1원도 다르지 않은지 본다.
// 건수: 환경 변수 FUZZ_N (기본 100000). 씨앗: FUZZ_SEED (기본 20261219).
import { test } from "node:test";
import assert from "node:assert/strict";
import * as C from "../src/calc.js";
import * as R from "./reference.mjs";

const N = Number(process.env.FUZZ_N || 100000);
let seed = Number(process.env.FUZZ_SEED || 20261219) >>> 0;
function rnd() { // mulberry32
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (arr) => arr[int(0, arr.length - 1)];
const LIMIT = 1_000_000_000_000;

const ym = (i) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
const M0 = 2024 * 12, M1 = 2028 * 12 - 1; // 2024-01 ~ 2027-12 (해 넘김 포함)

function amount(allowNeg) {
  const v = pick([
    () => 0, () => 1, () => int(1, 999), () => int(1, 100_000_000),
    () => int(1, 9_999_999_999), () => LIMIT - 1, () => LIMIT - int(1, 1000),
    () => int(0, 50) * 10_000, () => 20_000_000, () => 1_234_567_891,
  ])();
  return allowNeg && rnd() < 0.3 ? -v : v;
}

function genData() {
  const groups = ["life", "retire", "debt"];
  const kinds = [];
  const nk = int(1, 5);
  for (let i = 0; i < nk; i++) kinds.push({ id: `k${i}`, name: `k${i}`, group: pick(groups) });
  const assets = [];
  const na = int(0, 8);
  for (let i = 0; i < na; i++) {
    const kind = pick(kinds);
    const isDebt = kind.group === "debt";
    const allowNegative = !isDebt && rnd() < 0.2;
    const start = int(M0, M1);
    const records = {};
    const nr = int(0, 6);
    for (let j = 0; j < nr; j++) {
      const m = rnd() < 0.15 ? int(M0, M1) : int(start - 3, Math.min(M1, start + 18)); // 시작 달 앞 기록도 일부
      if (m < M0) continue;
      records[ym(m)] = amount(allowNegative);
    }
    assets.push({
      id: `a${i}`, kindId: kind.id, name: `a${i}`, startMonth: ym(start), allowNegative,
      initialLoan: isDebt && rnd() < 0.7 ? (rnd() < 0.1 ? 0 : amount(false)) : null, records,
    });
  }
  return { settings: { showDebt: rnd() < 0.5 }, kinds, assets };
}

test(`무작위 대조 ${N}건`, () => {
  let checks = 0;
  const seen = { carried: 0, changePct: 0, changeNoPct: 0, negNet: 0, goalPeriod: 0, repaid: 0, debtHidden: 0 };
  for (let i = 0; i < N; i++) {
    const data = genData();
    const m = ym(int(M0 + 1, M1));
    const ctx = `#${i} month=${m} data=${JSON.stringify(data)}`;

    for (const a of data.assets) {
      assert.deepEqual(C.value(a, m), R.refValue(a, m), `value ${ctx}`);
      const d = amount(true);
      assert.equal(C.applyDelta(a, m, d), R.refApplyDelta(a, m, d), `applyDelta ${ctx}`);
      const rem = C.value(a, m);
      assert.equal(C.repaidTenths(a.initialLoan, rem ? rem.value : null), R.refRepaidTenths(a.initialLoan, rem ? rem.value : null), `repaid ${ctx}`);
      checks += 3;
    }
    assert.deepEqual(C.totals(data, m), R.refTotals(data, m), `totals ${ctx}`);
    assert.deepEqual(C.change(data, m), R.refChange(data, m), `change ${ctx}`);
    const ch = C.change(data, m), tt = C.totals(data, m);
    if (ch && ch.pctTenths !== null) seen.changePct++;
    if (ch && ch.pctTenths === null) seen.changeNoPct++;
    if (tt.net !== null && tt.net < 0) seen.negNet++;
    if (!data.settings.showDebt && tt.debt > 0) seen.debtHidden++;
    for (const a of data.assets) { const v = C.value(a, m); if (v && v.carried) seen.carried++; if (a.initialLoan && v && C.repaidTenths(a.initialLoan, v.value) !== null) seen.repaid++; }
    assert.equal(C.verify(data, m), true, `verify main ${ctx}`);
    assert.equal(R.refVerify(data, m), true, `verify ref ${ctx}`);

    const target = pick([0, -1, 1, 12_000_000, amount(false)]);
    const ps = ym(int(M0 + 1, M1));
    assert.equal(C.goalTenths(data, m, target, "net"), R.refGoalTenths(data, m, target, "net"), `goal net ${ctx}`);
    if (C.goalTenths(data, m, target, "period", ps) !== null) seen.goalPeriod++;
    assert.equal(C.goalTenths(data, m, target, "period", ps), R.refGoalTenths(data, m, target, "period", ps), `goal period ${ps} ${ctx}`);

    const v = pick([amount(true), amount(false) + 0.5, LIMIT, -LIMIT, -(LIMIT - 1), "3", NaN, null, Infinity, -Infinity, -0, int(-LIMIT + 1, LIMIT - 1)]);
    const an = rnd() < 0.5, isDebt = rnd() < 0.3;
    assert.equal(C.checkAmount(v, an, isDebt), R.refCheckAmount(v, an, isDebt), `checkAmount ${String(v)} ${an} ${isDebt}`);

    const s = int(M0, M1), f = int(M0, M1), fv = pick([amount(false), -int(1, 500_000), 1.5]), mon = pick([0, 100_000, int(1, 5_000_000), -100, 0.5]);
    assert.deepEqual(C.backfill(ym(s), ym(f), fv, mon), R.refBackfill(ym(s), ym(f), fv, mon), `backfill ${ym(s)} ${ym(f)} ${fv} ${mon}`);

    const num = int(-2 * LIMIT, 2 * LIMIT), den = pick([int(1, 2 * LIMIT), int(1, 1000), 1, 2000, 0, -5]);
    assert.equal(C.roundTenths(num, den), R.refRoundTenths(num, den), `roundTenths ${num}/${den}`);
    checks += 9;
  }
  console.log(`대조 ${N}건 · 비교 ${checks}번 · 다른 값 0`);
  console.log(`겪어 본 경우: ${JSON.stringify(seen)}`);
  if (N >= 100000) for (const [k, v] of Object.entries(seen)) assert.ok(v >= 1000, `무작위 입력이 '${k}' 경우를 충분히 만들지 못함: ${v}`);
});

// 반올림 경계 훑기: n = ±k·d/2000 근처 (정확히 .5가 되는 자리와 그 ±1)
test("반올림 경계 훑기", () => {
  let checks = 0;
  for (const d of [1, 2, 3, 7, 2000, 4000, 6000, 9999, 26000000, 18000000, 123456789, 999999999999]) {
    for (let k = -3000; k <= 3000; k += 7) {
      const center = Math.trunc((k * d) / 2000);
      for (const n of [center - 1, center, center + 1]) {
        if (!Number.isSafeInteger(n)) continue;
        assert.equal(C.roundTenths(n, d), R.refRoundTenths(n, d), `roundTenths ${n}/${d}`);
        checks++;
      }
    }
  }
  console.log(`반올림 경계 ${checks}번 · 다른 값 0`);
});

// 깨진 데이터는 둘 다 멈춰야 한다
test("깨진 데이터는 계산을 멈춤", () => {
  const ok = { id: "k", name: "k", group: "life" };
  const good = { id: "a", kindId: "k", name: "a", startMonth: "2026-01", allowNegative: false, initialLoan: null, records: { "2026-01": 5 } };
  const broken = [
    { kinds: [ok, ok], assets: [good] },
    { kinds: [{ ...ok, group: "other" }], assets: [good] },
    { kinds: [ok], assets: [good, { ...good, id: "b", kindId: "zz", startMonth: "2027-01" }] },
    { kinds: [ok], assets: [{ ...good, records: { "2026-01": 5, "2026-02": null } }] },
    { kinds: [ok], assets: [{ ...good, records: { "2026-1": 5 } }] },
    { kinds: [ok], assets: [{ ...good, startMonth: "2026-13" }] },
    { kinds: [ok], assets: [{ ...good, records: { "2026-01": 1.5 } }] },
  ];
  for (const b of broken) {
    const data = { settings: { showDebt: false }, ...b };
    for (const m of ["2025-06", "2026-01", "2027-06"]) {
      assert.throws(() => C.totals(data, m), `main ${JSON.stringify(b)} ${m}`);
      assert.throws(() => R.refTotals(data, m), `ref ${JSON.stringify(b)} ${m}`);
      assert.equal(C.verify(data, m), false);
    }
  }
});

// 입력 칸 글자 읽기 대조
test("입력 칸 글자 대조", () => {
  const pieces = ["0", "1", "12", "123", "1234", ",", ",000", ",00", " ", ".", "5", "０", "-", "1,111,000", "999,999,999,999", "00"];
  let checks = 0;
  for (let i = 0; i < 50000; i++) {
    let s = "";
    const n = int(0, 4);
    for (let j = 0; j < n; j++) s += pick(pieces);
    assert.equal(C.parseAmountText(s), R.refParseAmountText(s), `parse "${s}"`);
    checks++;
  }
  for (const [s, exp] of [["1,111,000", 1111000], [" 123 ", 123], ["1,0000", null], [",5", null], ["1,2,3", null], ["１２３", null], ["", null], ["12.5", null], ["0", 0]]) {
    assert.equal(C.parseAmountText(s), exp, `parse "${s}"`);
  }
  console.log(`입력 글자 ${checks}번 · 다른 값 0`);
});

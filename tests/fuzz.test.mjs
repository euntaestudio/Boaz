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
      ...(rnd() < 0.2 ? {} : { history: pick(["new", "now", "now", "filled"]) }),
      ...(() => { const x = rnd(); return x < 0.2 ? { excluded: true } : x < 0.3 ? { excluded: false } : {}; })(), // ver 0.06
      ...(rnd() < 0.25 ? { closedMonth: ym(int(start + 1, Math.min(2100 * 12 + 11, M1 + 2))) } : rnd() < 0.05 ? { closedMonth: null } : {}),
    });
  }
  return { settings: { showDebt: rnd() < 0.5 }, kinds, assets };
}

test(`무작위 대조 ${N}건`, () => {
  let checks = 0;
  const endSeen = { endClipped: 0, endClippedNonNull: 0, endBeforeStart: 0, endBeforeStartZeroTarget: 0, endUndefined: 0, endAfterM: 0, endEqualM: 0, endEqualStart: 0 };
  const seen = { closedHidden: 0, closedDrop: 0, carried: 0, changePct: 0, changeNoPct: 0, negNet: 0, goalPeriod: 0, repaid: 0, debtHidden: 0, nowFirstMonth: 0, cap999: 0, excludedEffect: 0 };
  for (let i = 0; i < N; i++) {
    const data = genData();
    const m = ym(int(M0 + 1, M1));
    const ctx = `#${i} month=${m} data=${JSON.stringify(data)}`;

    for (const a of data.assets) {
      assert.deepEqual(C.value(a, m), R.refValue(a, m), `value ${ctx}`);
      if (a.closedMonth && m >= a.closedMonth && Object.keys(a.records).some((k) => k >= a.startMonth && k <= m)) seen.closedHidden++;
      if (a.closedMonth && m === a.closedMonth && C.value(a, C.prevMonth(m))) seen.closedDrop++;
      const d = amount(true);
      assert.equal(C.applyDelta(a, m, d), R.refApplyDelta(a, m, d), `applyDelta ${ctx}`);
      const rem = C.value(a, m);
      assert.equal(C.repaidTenths(a.initialLoan, rem ? rem.value : null), R.refRepaidTenths(a.initialLoan, rem ? rem.value : null), `repaid ${ctx}`);
      checks += 3;
    }
    assert.deepEqual(C.totals(data, m), R.refTotals(data, m), `totals ${ctx}`);
    assert.equal(C.appStartMonth(data), R.refAppStartMonth(data), `appStart ${ctx}`);
    const om = rnd() < 0.3 ? null : ym(int(M0, M1));
    assert.equal(C.fillStart(C.appStartMonth(data), om, m), R.refFillStart(R.refAppStartMonth(data), om, m), `fillStart ${om} ${ctx}`);
    assert.deepEqual(C.change(data, m), R.refChange(data, m), `change ${ctx}`);
    const ch = C.change(data, m), tt = C.totals(data, m);
    if (ch && ch.pctTenths !== null) seen.changePct++;
    if (ch && ch.pctTenths === null) seen.changeNoPct++;
    if (tt.net !== null && tt.net < 0) seen.negNet++;
    if (!data.settings.showDebt && tt.debt > 0) seen.debtHidden++;
    for (const a of data.assets) { if (a.history === "now" && C.value(a, m) && !C.value(a, C.prevMonth(m))) seen.nowFirstMonth++; }
    for (const a of data.assets) { const v = C.value(a, m); if (v && v.carried) seen.carried++; if (a.initialLoan && v && C.repaidTenths(a.initialLoan, v.value) !== null) seen.repaid++; }
    assert.equal(C.verify(data, m), true, `verify main ${ctx}`);
    // 여러 달 합계는 달마다 totals와 같아야 함
    const mf = int(M0, M1), tt2 = int(mf - 2, M1);
    const mt = C.monthlyTotals(data, ym(mf), ym(tt2));
    assert.equal(mt.length, Math.max(0, tt2 - mf + 1));
    for (const row of mt) { const { month, ...rest } = row; assert.deepEqual(rest, R.refTotals(data, month), `monthlyTotals ${month} ${ctx}`); }
    assert.equal(R.refVerify(data, m), true, `verify ref ${ctx}`);
    // 8-6: 뺀 자산이 실제로 결과를 바꾼 경우 세기 (excluded를 모두 없앤 데이터와 비교)
    if (data.assets.some((a) => a.excluded === true)) {
      const all = { ...data, assets: data.assets.map(({ excluded, ...rest }) => rest) };
      if (JSON.stringify(R.refTotals(all, m)) !== JSON.stringify(tt) || R.refAppStartMonth(all) !== C.appStartMonth(data) ||
          JSON.stringify(R.refChange(all, m)) !== JSON.stringify(ch)) seen.excludedEffect++;
    }

    // 목표: 99.9% 경계를 일부러 만들기 (지금 순자산 바로 위 목표)
    const nn = C.totals(data, m).net;
    const target = pick([0, -1, 1, 12_000_000, amount(false), nn !== null && nn > 0 ? nn + int(1, 3) : 5, nn !== null && nn > 0 ? nn : 5]);
    const ps = ym(int(M0 + 1, M1));
    if (C.goalTenths(data, m, target, "net") === 999) seen.cap999++;
    assert.equal(C.goalTenths(data, m, target, "net"), R.refGoalTenths(data, m, target, "net"), `goal net ${ctx}`);
    if (C.goalTenths(data, m, target, "period", ps) !== null) seen.goalPeriod++;
    assert.equal(C.goalTenths(data, m, target, "period", ps), R.refGoalTenths(data, m, target, "period", ps), `goal period ${ps} ${ctx}`);
    // ver 0.10: 기간 목표 끝 달 e. goalTenths · goalProgress 둘 다 검산용과 대조
    {
      const mi = Number(m.slice(0, 4)) * 12 + Number(m.slice(5)) - 1, si = int(M0 + 1, M1);
      const s2 = ym(si);
      const opt = int(0, 5);
      const ei = opt === 0 ? null : opt === 1 ? si : opt === 2 ? int(si, Math.max(si, mi - 1)) : opt === 3 ? int(Math.max(si, mi), M1 + 3)
        : opt === 4 ? pick([2100 * 12 + 11, int(M1 + 4, 2100 * 12 + 11)]) : int(si - 30, si - 1);
      const e = ei === null ? (rnd() < 0.8 ? undefined : null) : ym(ei);
      const t2 = pick([target, target, amount(false), 1, 1_000_000_000]);
      const gctx = `goal period s=${s2} e=${e} target=${t2} ${ctx}`;
      if (ei !== null && ei < si) {
        if (!(t2 > 0)) { endSeen.endBeforeStartZeroTarget++; } // 목표 0 이하 + e<s 의 앞뒤 순서는 명세에 없음 (대조 안 함)
        else {
          assert.throws(() => C.goalTenths(data, m, t2, "period", s2, e), `throw tenths ${gctx}`);
          assert.throws(() => C.goalProgress(data, m, t2, "period", s2, e), `throw progress ${gctx}`);
          assert.throws(() => R.refGoalTenths(data, m, t2, "period", s2, e), `ref throw ${gctx}`);
          endSeen.endBeforeStart++;
        }
      } else {
        const gt = C.goalTenths(data, m, t2, "period", s2, e);
        assert.equal(gt, R.refGoalTenths(data, m, t2, "period", s2, e), `goalTenths ${gctx}`);
        const gp = C.goalProgress(data, m, t2, "period", s2, e);
        assert.deepEqual(gp, R.refGoalProgress(data, m, t2, "period", s2, e), `goalProgress ${gctx}`);
        assert.equal(gp === null ? null : gp.tenths, gt, `progress.tenths ${gctx}`);
        if (ei === null) endSeen.endUndefined++;
        else if (mi > ei) {
          endSeen.endClipped++;
          if (gt !== null) endSeen.endClippedNonNull++;
          assert.deepEqual(gp, C.goalProgress(data, e, t2, "period", s2, e), `m>e는 ym=e와 같아야 ${gctx}`);
        } else if (ei > mi) endSeen.endAfterM++;
        else endSeen.endEqualM++;
        if (ei !== null && ei === si) endSeen.endEqualStart++;
      }
      // ① 순자산 목표도 goalProgress 대조 (끝 달은 쓰지 않음)
      assert.deepEqual(C.goalProgress(data, m, target, "net"), R.refGoalProgress(data, m, target, "net"), `goalProgress net ${ctx}`);
      checks += 3;
    }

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
  console.log(`끝 달(ver 0.10): ${JSON.stringify(endSeen)}`);
  for (const k of ["endClipped", "endClippedNonNull", "endBeforeStart", "endUndefined", "endAfterM", "endEqualStart"]) assert.ok(endSeen[k] > 0, `끝 달 경우 '${k}'가 안 나옴`);
  assert.ok(seen.excludedEffect > 0, "뺀 자산(excluded: true)이 결과를 바꾼 경우가 없음");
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
    { kinds: [ok], assets: [{ ...good, history: "later" }] },
    { kinds: [ok], assets: [{ ...good, closedMonth: "2026-01" }] },
    { kinds: [ok], assets: [{ ...good, closedMonth: "2025-12" }] },
    { kinds: [ok], assets: [{ ...good, closedMonth: "2026-13" }] },
    { kinds: [ok], assets: [{ ...good, closedMonth: "2101-01" }] },
    { kinds: [ok], assets: [{ ...good, excluded: "true" }] },
    { kinds: [ok], assets: [{ ...good, excluded: 1 }] },
    { kinds: [ok], assets: [{ ...good, excluded: 0 }] },
    { kinds: [ok], assets: [{ ...good, excluded: null }] },
    { kinds: [ok], assets: [{ ...good, excluded: "false" }] },
    { kinds: [ok], assets: [good, { ...good, id: "b", excluded: {} }] },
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

// 실제 흐름 따라 하기: 자산을 하나 더 넣고 채우기 → 두 코드 비교 + 성질 검사
// 성질 1: 채운 뒤에도 앱 시작 달은 그대로
// 성질 2: 채운 자산의 채운 달은 모두 시작 달 이후이고, 데이터 검사를 통과
// 성질 3: change(k).diff를 s..m 동안 더한 값 = 기간 목표의 모은 금액 (target 1로 확인하지 않고 직접 합 비교)
test(`흐름·성질 검사 ${Math.floor(N / 10)}건`, () => {
  let checks = 0;
  for (let i = 0; i < Math.floor(N / 10); i++) {
    const data = genData();
    const before = C.appStartMonth(data);
    const first = int(M0 + 1, M1);
    const kind = data.kinds.find((k) => k.group !== "debt");
    if (!kind) continue;
    const raw = { id: "new", kindId: kind.id, name: "new", startMonth: ym(first), allowNegative: false, initialLoan: null, records: { [ym(first)]: amount(false) } };
    const om = rnd() < 0.4 ? null : ym(int(M0, M1));
    const from = C.fillStart(before, om, ym(first));
    assert.equal(from, R.refFillStart(R.refAppStartMonth(data), om, ym(first)));
    const monthly = pick([0, 100_000, int(1, 3_000_000)]);
    const filled = C.applyFill(raw, from, monthly);
    assert.deepEqual(filled, R.refApplyFill(raw, from, monthly), `applyFill ${from} ${JSON.stringify(raw)}`);
    assert.equal(raw.history, undefined); // 원래 객체 그대로
    const choice = from === null ? raw : pick([filled, { ...raw, history: "now" }]);
    data.assets.push(choice);
    const added = choice.history === "filled" ? from : ym(first);
    const expStart = before === null || added < before ? added : before;
    assert.equal(C.appStartMonth(data), expStart, `appStart after add`);
    if (choice.history === "filled") assert.equal(C.appStartMonth(data), before); // 채워도 앱 시작 달은 그대로
    for (const fm of choice.filledMonths || []) assert.ok(fm >= choice.startMonth);
    assert.equal(C.verify(data, ym(first)), true);

    // 성질 3: 차이의 합 = 모은 금액
    const s = int(M0 + 1, M1 - 1), m = int(s, M1);
    const base = C.totals(data, ym(s - 1));
    if (base.hasData) {
      let sum = 0, ok = true;
      for (let k = s; k <= m; k++) {
        const c = C.change(data, ym(k));
        if (c === null) { ok = false; break; }
        sum += c.diff;
      }
      if (ok) {
        const saved = C.goalTenths(data, ym(m), 1_000_000_000, "period", ym(s)); // 10억 기준 비율
        const fromSum = C.roundTenths(sum, 1_000_000_000);
        const capped = sum < 1_000_000_000 && fromSum >= 1000 ? 999 : fromSum;
        assert.equal(saved, capped, `차이 합 ${sum} s=${ym(s)} m=${ym(m)}`);
        checks++;
      }
    }
    for (const mm of [ym(first), ym(int(M0 + 1, M1))]) {
      assert.deepEqual(C.change(data, mm), R.refChange(data, mm));
      assert.deepEqual(C.totals(data, mm), R.refTotals(data, mm));
    }
    checks += 5;
  }
  console.log(`흐름·성질 ${checks}번 · 어긋남 0`);
});

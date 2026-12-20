// 정리(만기·해지) 손 계산 사례 — 명세 ver 0.04 (closedMonth)
import { test } from "node:test";
import assert from "node:assert/strict";
import { value, totals, change, appStartMonth, monthlyTotals, validateData, goalTenths } from "../src/calc.js";

const kinds = [{ id: "kb", name: "통장", group: "life" }, { id: "ks", name: "적금", group: "life" }, { id: "kp", name: "연금", group: "retire" }];
const bank = (rec) => ({ id: "b", kindId: "kb", name: "통장", startMonth: "2026-06", allowNegative: false, initialLoan: null, records: rec });
const sav = (extra) => ({ id: "s", kindId: "ks", name: "적금", startMonth: "2026-06", allowNegative: false, initialLoan: null, records: { "2026-06": 1_000_000, "2026-09": 1_300_000, "2026-11": 1_500_000 }, ...extra });
const data = (assets, showDebt = false) => ({ settings: { showDebt }, kinds, assets });

test("정리한 달부터는 없음, 그 전 달은 그대로 (이어 쓰기 포함)", () => {
  const s = sav({ closedMonth: "2026-12" });
  assert.deepEqual(value(s, "2026-11"), { value: 1_500_000, carried: false });
  assert.deepEqual(value(s, "2026-10"), { value: 1_300_000, carried: true });
  assert.equal(value(s, "2026-12"), null);
  assert.equal(value(s, "2027-03"), null);
});

test("정리한 달 이후 기록은 남아 있어도 안 씀, 정리 취소하면 다시 씀", () => {
  const s = sav({ closedMonth: "2026-10", records: { "2026-06": 1_000_000, "2026-11": 1_500_000 } });
  assert.equal(value(s, "2026-11"), null);
  const { closedMonth, ...open } = s;
  assert.deepEqual(value(open, "2026-11"), { value: 1_500_000, carried: false });
  assert.equal(closedMonth, "2026-10");
});

test("만기 금액을 통장으로 받으면 순자산 변화 0 (이체와 같음)", () => {
  const before = data([bank({ "2026-06": 2_000_000, "2026-11": 2_000_000 }), sav({})]);
  const after = data([bank({ "2026-06": 2_000_000, "2026-11": 2_000_000, "2026-12": 3_500_000 }), sav({ closedMonth: "2026-12" })]);
  assert.equal(totals(before, "2026-11").net, 3_500_000);
  assert.equal(totals(after, "2026-12").net, 3_500_000);
  assert.deepEqual(change(after, "2026-12"), { diff: 0, pctTenths: 0 });
  // 받지 않고 정리만 하면 그만큼 줄어든 것으로 셈
  const lost = data([bank({ "2026-06": 2_000_000 }), sav({ closedMonth: "2026-12" })]);
  assert.deepEqual(change(lost, "2026-12"), { diff: -1_500_000, pctTenths: -429 }); // 1,500,000 / 3,500,000 = 42.857% → 42.9%
  // 지난 달은 정리와 상관없이 그대로
  assert.deepEqual(totals(after, "2026-09"), totals(before, "2026-09"));
});

test("정리한 자산만 있던 달 뒤로는 기록 없음", () => {
  const d = data([sav({ closedMonth: "2026-12" })]);
  assert.equal(totals(d, "2026-12").hasData, false);
  assert.equal(totals(d, "2026-12").net, null);
  assert.equal(change(d, "2026-12"), null);
});

test("월별 합계도 정리한 달부터 뺌", () => {
  const d = data([bank({ "2026-06": 100 }), sav({ closedMonth: "2026-10" })]);
  const rows = monthlyTotals(d, "2026-08", "2026-11");
  assert.deepEqual(rows.map((r) => r.net), [1_000_100, 1_300_100, 100, 100]);
  for (const r of rows) assert.equal(r.net, totals(d, r.month).net);
});

test("앱 기록을 시작한 달: 정리한 달 이후 기록은 세지 않음", () => {
  const s = { ...sav({ closedMonth: "2026-07" }), startMonth: "2026-06", records: { "2026-08": 5 } };
  assert.equal(appStartMonth(data([s])), null);
});

test("기간 목표: 정리로 줄어든 만큼 모은 금액도 줄어듦", () => {
  const d = data([bank({ "2026-06": 2_000_000 }), sav({ closedMonth: "2026-12" })]);
  // 기간 시작 2026-10, 기준 = 9월 순자산 3,300,000. 12월 순자산 2,000,000 → 모은 금액 −1,300,000 → −130.0% (명세 8: 음수도 그대로)
  assert.equal(goalTenths(d, "2026-12", 1_000_000, "period", "2026-10"), -1300);
});

test("데이터 검사: 정리한 달은 시작 달보다 늦어야 함", () => {
  assert.throws(() => validateData(data([sav({ closedMonth: "2026-06" })])));
  assert.throws(() => validateData(data([sav({ closedMonth: "2026-05" })])));
  assert.throws(() => validateData(data([sav({ closedMonth: "2026-13" })])));
  assert.doesNotThrow(() => validateData(data([sav({ closedMonth: "2026-07" })])));
  assert.doesNotThrow(() => validateData(data([sav({ closedMonth: null })])));
});

import { closeAsset, reopenAsset } from "../src/assetadd.js";
import { buildRows } from "../src/monthly.js";
test("정리·정리 취소 왕복: 기록과 합계가 그대로 돌아옴", () => {
  const d = data([bank({ "2026-06": 2_000_000 }), sav({})]);
  const c = closeAsset(d, "s", "2026-12");
  assert.equal(c.assets[1].closedMonth, "2026-12");
  assert.deepEqual(c.assets[1].records, d.assets[1].records);
  assert.equal(totals(c, "2026-12").net, 2_000_000);
  const r = reopenAsset(c, "s");
  assert.deepEqual(r, d);
  assert.throws(() => closeAsset(d, "s", "2026-06")); // 시작 달에는 정리 못 함 (삭제를 써야 함)
});

import { recordRange } from "../src/backup.js";
test("기록 범위: 정리한 달부터의 기록은 세지 않음", () => {
  const s = { ...sav({ closedMonth: "2026-10" }), records: { "2026-06": 1_000_000, "2026-11": 6_000_000 } };
  assert.deepEqual(recordRange(data([s])), { from: "2026-06", to: "2026-06" });
});

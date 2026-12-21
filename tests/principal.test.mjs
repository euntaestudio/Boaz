// 원금과 평가 손익 손 계산 사례 (명세 8-5). 가짜 숫자만 씀.
import { test } from "node:test";
import assert from "node:assert/strict";
import { principalAt, gain, totals, validateData, change } from "../src/calc.js";

const kinds = [{ id: "ki", name: "IRP", group: "retire", template: "pension" }, { id: "kb", name: "통장", group: "life", template: "bank" }];
const irp = (extra = {}) => ({ id: "i", kindId: "ki", name: "IRP", startMonth: "2026-06", allowNegative: false, initialLoan: null,
  records: { "2026-06": 3_000_000, "2026-09": 3_450_000, "2026-11": 3_200_000 }, principal: { "2026-06": 3_000_000, "2026-08": 3_300_000 }, ...extra });

test("원금은 이어 씀, 시작 달 앞·정리한 달부터는 없음", () => {
  assert.equal(principalAt(irp(), "2026-05"), null);
  assert.deepEqual(principalAt(irp(), "2026-06"), { value: 3_000_000, carried: false });
  assert.deepEqual(principalAt(irp(), "2026-07"), { value: 3_000_000, carried: true });
  assert.deepEqual(principalAt(irp(), "2026-08"), { value: 3_300_000, carried: false });
  assert.deepEqual(principalAt(irp(), "2026-12"), { value: 3_300_000, carried: true });
  assert.equal(principalAt(irp({ closedMonth: "2026-10" }), "2026-10"), null);
  assert.equal(principalAt(irp({ principal: undefined }), "2026-09"), null);
  assert.equal(principalAt(irp({ principal: {} }), "2026-09"), null);
  assert.equal(principalAt(irp({ principal: { "2026-05": 1 } }), "2026-09"), null); // 시작 달 앞 원금은 안 씀
});

test("평가 손익: 이익·손실·원금 0", () => {
  assert.deepEqual(gain(irp(), "2026-09"), { value: 3_450_000, principal: 3_300_000, diff: 150_000, pctTenths: 45 }); // 4.545% → 4.5%
  assert.deepEqual(gain(irp(), "2026-11"), { value: 3_200_000, principal: 3_300_000, diff: -100_000, pctTenths: -30 }); // −3.03% → −3.0%
  assert.deepEqual(gain(irp(), "2026-06"), { value: 3_000_000, principal: 3_000_000, diff: 0, pctTenths: 0 });
  assert.deepEqual(gain(irp({ principal: { "2026-06": 0 } }), "2026-06"), { value: 3_000_000, principal: 0, diff: 3_000_000, pctTenths: null });
  assert.equal(gain(irp(), "2026-05"), null);
  assert.equal(gain(irp({ principal: undefined }), "2026-09"), null);
});

test("반올림 경계: 0.05% 는 0.1%, −0.05% 는 −0.1%", () => {
  const a = irp({ records: { "2026-06": 2_001 }, principal: { "2026-06": 2_000 } });
  assert.equal(gain(a, "2026-06").pctTenths, 1);
  const b = irp({ records: { "2026-06": 1_999 }, principal: { "2026-06": 2_000 } });
  assert.equal(gain(b, "2026-06").pctTenths, -1);
});

test("원금은 순자산·변화에 안 씀", () => {
  const d = { settings: { showDebt: false }, kinds, assets: [irp()] };
  const d2 = { settings: { showDebt: false }, kinds, assets: [irp({ principal: undefined })] };
  for (const m of ["2026-06", "2026-08", "2026-09", "2026-11"]) {
    assert.deepEqual(totals(d, m), totals(d2, m));
    assert.deepEqual(change(d, m), change(d2, m));
  }
});

test("깨진 원금은 데이터 검사에서 막힘", () => {
  const bad = (p) => ({ settings: {}, kinds, assets: [irp({ principal: p })] });
  validateData(bad({ "2026-06": 0 }));
  for (const p of [[], { "2026-6": 1 }, { "2026-06": -1 }, { "2026-06": 1.5 }, { "2026-06": null }, { "2026-06": 1_000_000_000_000 }, { "1969-12": 1 }, 5])
    assert.throws(() => validateData(bad(p)), String(JSON.stringify(p)));
});

import { planPrincipal, applyPrincipal } from "../src/monthly.js";
test("매달 입력 원금: 적은 것만 저장, 틀린 글자·1조 이상은 막음, 원금 칸 없는 양식은 무시", () => {
  const s = { settings: { showDebt: false }, kinds, assets: [irp(), { id: "b", kindId: "kb", name: "통장", startMonth: "2026-06", allowNegative: false, initialLoan: null, records: { "2026-06": 1 } }] };
  const p = planPrincipal(s, "2026-12", { i: { ptext: "3,500,000" }, b: { ptext: "5" } });
  assert.deepEqual(p, { issues: [], changes: [{ assetId: "i", value: 3_500_000 }] });
  const n = applyPrincipal(s, "2026-12", p.changes);
  assert.deepEqual(principalAt(n.assets[0], "2026-12"), { value: 3_500_000, carried: false });
  assert.deepEqual(principalAt(n.assets[0], "2026-11"), { value: 3_300_000, carried: true });
  assert.deepEqual(n.assets[0].records, s.assets[0].records);
  assert.deepEqual(totals(n, "2026-12"), totals(s, "2026-12"));
  assert.equal(planPrincipal(s, "2026-12", { i: { ptext: "1.5" } }).issues[0].kind, "principalInvalid");
  assert.equal(planPrincipal(s, "2026-12", { i: { ptext: "1,000,000,000,000" } }).issues[0].kind, "tooLarge");
  assert.equal(planPrincipal(s, "2026-12", { i: { ptext: "" } }).changes.length, 0);
  assert.equal(applyPrincipal(s, "2026-12", []), s);
});

// 매달 입력 계산 시험
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRows, planSave, applyChanges, prevMonthMissing } from "../src/monthly.js";
import { demoState } from "../src/demo.js";
import { totals } from "../src/calc.js";

test("줄 만들기: 묶음·종류 합계는 이어 쓴 금액 포함", () => {
  const s = demoState();
  const g = buildRows(s, "2026-12");
  assert.deepEqual(g.map((x) => x.group), ["life", "retire"]);
  const t = totals(s, "2026-12");
  assert.equal(g[0].total, t.life);
  assert.equal(g[1].total, t.retire);
  const sav = g[0].kinds.find((k) => k.kind.id === "k-savings").rows[0];
  assert.equal(sav.mode, "delta"); // 적금은 증감이 기본
  assert.equal(sav.shown.source, "carried");
});

test("총액·증감 입력이 합계와 저장에 맞게 들어감", () => {
  const s = demoState();
  const edits = { a1: { mode: "total", text: "12,345,678" }, a4: { mode: "delta", sign: "+", text: "200,000" }, a3: { mode: "delta", sign: "-", text: "300,000" } };
  const g = buildRows(s, "2026-12", edits);
  const plan = planSave(s, "2026-12", edits);
  assert.deepEqual(plan.issues, []);
  assert.deepEqual(plan.changes.map((c) => [c.assetId, c.value]).sort(), [["a1", 12345678], ["a3", 900000], ["a4", 4341000]]);
  const next = applyChanges(s, "2026-12", plan.changes);
  assert.equal(totals(next, "2026-12").life, g[0].total);
  assert.equal(s.assets[0].records["2026-12"], undefined); // 원래 기록은 그대로
});

test("확인이 필요한 입력", () => {
  const s = demoState();
  const p1 = planSave(s, "2026-12", { a1: { mode: "total", text: "110,500,000" } });
  assert.equal(p1.issues[0].kind, "zeroMore");
  const p2 = planSave(s, "2026-12", { a1: { mode: "total", text: "1,105,000" } });
  assert.equal(p2.issues[0].kind, "zeroLess");
  assert.deepEqual(planSave(s, "2026-12", { a1: { mode: "total", text: "110,500,000" } }, { a1: "checked" }).issues, []);
  const p3 = planSave(s, "2026-12", { a3: { mode: "delta", sign: "-", text: "1,500,000" } });
  assert.equal(p3.issues[0].kind, "negative");
  const p4 = planSave(s, "2026-12", { a3: { mode: "delta", sign: "-", text: "1,500,000" } }, { a3: "negative" });
  assert.deepEqual(p4.changes, [{ assetId: "a3", value: -300000, allowNegative: true }]);
  const next = applyChanges(s, "2026-12", p4.changes);
  assert.equal(next.assets.find((a) => a.id === "a3").allowNegative, true);
  assert.equal(planSave(s, "2026-12", { a1: { mode: "total", text: "1,000,000,000,000" } }).issues[0].kind, "tooLarge");
  assert.equal(planSave(s, "2026-12", { a1: { mode: "total", text: "12.5" } }).issues[0].kind, "invalid");
});

test("저번 달을 하나도 안 적었는지", () => {
  const s = demoState();
  assert.equal(prevMonthMissing(s, "2026-12"), false); // 11월에 적은 자산이 있음
  assert.equal(prevMonthMissing(s, "2027-01"), true); // 12월엔 아무것도 안 적음
});

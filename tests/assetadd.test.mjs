// 자산 추가 시험 (질문 A를 띄우는 때, 채우기·이번 달부터 기록, 입력 검사)
import { test } from "node:test";
import assert from "node:assert/strict";
import { questionFor, checkForm, addAsset } from "../src/assetadd.js";
import { emptyState } from "../src/store.js";
import { totals, change, verify, appStartMonth } from "../src/calc.js";

const kind = (s, id) => s.kinds.find((k) => k.id === id);
// 6월부터 통장 하나를 기록해 온 상태 (시안 예시: 앱 기록 시작 2026년 6월)
function base() {
  const s = emptyState();
  s.assets.push({ id: "t", kindId: "k-bank", name: "급여 통장", startMonth: "2026-06", allowNegative: false, initialLoan: null, records: { "2026-06": 3000000, "2026-11": 3000000, "2026-12": 3000000 } });
  return s;
}
const form = (o) => ({ name: "주택청약", amount: "10,000,000", openDate: "", monthly: "100,000", ...o });

test("앱을 처음 쓰는 달에는 묻지 않음", () => {
  const s = emptyState();
  assert.equal(questionFor(s, form({ openDate: "2025-03-15" }), "2026-12", kind(s, "k-savings")), null);
  const next = addAsset(s, form({ openDate: "2025-03-15" }), "2026-12", kind(s, "k-savings"), null, "a1");
  assert.equal(next.assets[0].history, "new");
  assert.equal(appStartMonth(next), "2026-12");
});

test("개설일이 이번 달이면 묻지 않고 새 자산", () => {
  const s = base();
  assert.equal(questionFor(s, form({ openDate: "2026-12-01" }), "2026-12", kind(s, "k-savings")), null);
  const next = addAsset(s, form({ openDate: "2026-12-01" }), "2026-12", kind(s, "k-savings"), null, "a1");
  assert.equal(change(next, "2026-12").diff, 10000000); // 새 자산은 변화에 포함
});

test("질문 A: 시안 예시 숫자 (개설 2026.03, 앱 시작 6월, 1,000만 원, 월 10만 원)", () => {
  const s = base();
  const q = questionFor(s, form({ openDate: "2026-03-15" }), "2026-12", kind(s, "k-savings"));
  assert.deepEqual(
    { from: q.from, last: q.lastValue, first: q.fromValue, monthly: q.monthly, fromIsOpen: q.fromIsOpen, appStart: q.appStart },
    { from: "2026-06", last: 9900000, first: 9400000, monthly: 100000, fromIsOpen: false, appStart: "2026-06" });
  const q2 = questionFor(s, form({ openDate: "" }), "2026-12", kind(s, "k-savings")); // 개설일 비움도 같음
  assert.equal(q2.from, "2026-06");
  assert.equal(q2.openMonth, null);
});

test("개설일이 앱 시작보다 늦으면 개설한 달부터", () => {
  const s = base();
  const q = questionFor(s, form({ openDate: "2026-09-10" }), "2026-12", kind(s, "k-savings"));
  assert.equal(q.from, "2026-09");
  assert.equal(q.fromIsOpen, true);
  assert.equal(q.fromValue, 9700000);
});

test("채워 주세요: 이전 달이 채워지고 이번 달 변화는 한 달 납입분만", () => {
  const s = base();
  const next = addAsset(s, form({ openDate: "2026-03-15" }), "2026-12", kind(s, "k-savings"), "fill", "a1");
  const a = next.assets.find((x) => x.id === "a1");
  assert.equal(a.history, "filled");
  assert.equal(a.startMonth, "2026-06");
  assert.deepEqual(a.filledMonths, ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]);
  assert.equal(totals(next, "2026-06").life, 3000000 + 9400000);
  assert.equal(change(next, "2026-12").diff, 100000);
  for (const m of ["2026-06", "2026-09", "2026-12"]) assert.equal(verify(next, m), true);
  assert.equal(s.assets.length, 1); // 원래 기록은 그대로
});

test("이번 달부터 기록: 순자산엔 들어가고 변화에선 빠짐", () => {
  const s = base();
  const next = addAsset(s, form({ openDate: "" }), "2026-12", kind(s, "k-savings"), "now", "a1");
  assert.equal(next.assets[1].history, "now");
  assert.equal(totals(next, "2026-12").net, 13000000);
  assert.equal(change(next, "2026-12").diff, 0);
});

test("질문이 필요한데 답이 없으면 저장하지 않음", () => {
  const s = base();
  assert.throws(() => addAsset(s, form({ openDate: "2026-03-15" }), "2026-12", kind(s, "k-savings"), null, "a1"));
});

test("월 납입액이 없는 양식은 같은 금액으로 채움", () => {
  const s = base();
  const next = addAsset(s, form({ name: "정기예금", openDate: "2026-01-02", monthly: "" }), "2026-12", kind(s, "k-deposit"), "fill", "a1");
  assert.equal(next.assets[1].records["2026-06"], 10000000);
  assert.equal(change(next, "2026-12").diff, 0);
});

test("입력 검사", () => {
  const s = base(), k = kind(s, "k-savings");
  assert.deepEqual(checkForm(form({}), "2026-12", k), {});
  assert.equal(checkForm(form({ name: "  " }), "2026-12", k).name, "empty");
  assert.equal(checkForm(form({ amount: "" }), "2026-12", k).amount, "empty");
  assert.equal(checkForm(form({ amount: "1,000,000,000,000" }), "2026-12", k).amount, "tooLarge");
  assert.equal(checkForm(form({ openDate: "2027-01-01" }), "2026-12", k).openDate, "future");
  assert.equal(checkForm(form({ payDay: "32" }), "2026-12", k).payDay, "invalid");
  assert.equal(checkForm(form({ rate: "3.5" }), "2026-12", k).rate, undefined);
  assert.equal(checkForm(form({ rate: "3.555" }), "2026-12", k).rate, "invalid");
  assert.equal(checkForm(form({ monthly: "1.5" }), "2026-12", k).monthly, "invalid");
});

import { updateAsset, deleteAsset, formFromAsset } from "../src/assetadd.js";
test("계좌 정보 편집: 기록은 그대로, 칸만 바뀜", () => {
  const s0 = base();
  const s = addAsset(s0, form({ openDate: "2026-03-15" }), "2026-12", kind(s0, "k-savings"), "fill", "a1");
  const a = s.assets[1];
  const f = { ...formFromAsset(a), name: "청약", monthly: "150,000", memo: "집", rate: "" };
  const n = updateAsset(s, "a1", f, "2026-12");
  const b = n.assets[1];
  assert.equal(b.name, "청약"); assert.equal(b.monthly, 150000); assert.equal(b.memo, "집");
  assert.deepEqual(b.records, a.records); assert.equal(b.startMonth, a.startMonth); assert.equal(b.history, "filled");
  for (const m of ["2026-06", "2026-11", "2026-12"]) assert.deepEqual(totals(n, m), totals(s, m));
  assert.deepEqual(change(n, "2026-12"), change(s, "2026-12"));
  assert.throws(() => updateAsset(s, "a1", { ...f, name: " " }, "2026-12"));
  assert.equal(formFromAsset(a).monthly, "100,000");
});
test("삭제", () => {
  const s0 = base();
  const s = addAsset(s0, form({ openDate: "2026-12-01" }), "2026-12", kind(s0, "k-savings"), null, "a1");
  const n = deleteAsset(s, "a1");
  assert.equal(n.assets.length, 1); assert.deepEqual(totals(n, "2026-12"), totals(s0, "2026-12"));
});

import { isaMaturity } from "../src/assetadd.js";
test("ISA 만기일 = 개설일 3년 뒤", () => {
  assert.equal(isaMaturity("2024-03-15"), "2027-03-15");
  assert.equal(isaMaturity("2024-02-29"), "2027-02-28");
  assert.equal(isaMaturity("2023-12-31"), "2026-12-31");
  assert.equal(isaMaturity(""), null);
  assert.equal(isaMaturity(null), null);
  assert.equal(isaMaturity("2024-3-1"), null);
});

import { setIncluded, updateAsset as upd, formFromAsset as ffa } from "../src/assetadd.js";
import { totals as tot } from "../src/calc.js";
test("순자산에 넣기: 빼면 합계에서 빠지고, 다시 넣으면 그대로", () => {
  const kinds = [{ id: "kb", name: "통장", group: "life", template: "bank" }];
  const s = { settings: {}, kinds, assets: [
    { id: "x", kindId: "kb", name: "외화", startMonth: "2026-06", allowNegative: false, initialLoan: null, records: { "2026-06": 1_000 } },
    { id: "y", kindId: "kb", name: "통장", startMonth: "2026-06", allowNegative: false, initialLoan: null, records: { "2026-06": 2_000 } }] };
  const off = setIncluded(s, { x: false });
  assert.equal(off.assets[0].excluded, true);
  assert.equal(tot(off, "2026-06").net, 2_000);
  const on = setIncluded(off, { x: true });
  assert.equal("excluded" in on.assets[0], false);
  assert.deepEqual(tot(on, "2026-06"), tot(s, "2026-06"));
  assert.equal(ffa(off.assets[0]).included, false);
  const viaEdit = upd(s, "x", { ...ffa(s.assets[0]), included: false }, "2026-06");
  assert.equal(viaEdit.assets[0].excluded, true);
  assert.equal("excluded" in upd(viaEdit, "x", { ...ffa(viaEdit.assets[0]), included: true }, "2026-06").assets[0], false);
});

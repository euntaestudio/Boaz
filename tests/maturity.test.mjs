// 만기 알림 시험 (손 계산 사례 + 무작위 성질 검사). 가짜 숫자만 씀.
import { test } from "node:test";
import assert from "node:assert/strict";
import { value, totals, change } from "../src/calc.js";
import { dueMaturities, receivingBanks, receiveMaturity, reinvestMaturity, remindNextMonth, iGa } from "../src/maturity.js";

const kinds = [
  { id: "kb", name: "통장", group: "life", template: "bank" },
  { id: "ks", name: "적금", group: "life", template: "savings" },
  { id: "kd", name: "예금", group: "life", template: "deposit" },
  { id: "ki", name: "ISA", group: "life", template: "isa" },
  { id: "kn", name: "연금보험", group: "retire", template: "insurance" },
  { id: "kl", name: "대출", group: "debt", template: "debt" },
];
const A = (id, kindId, records, extra = {}) => ({ id, kindId, name: id, startMonth: "2026-06", allowNegative: false, initialLoan: null, records, ...extra });
const base = () => ({
  settings: { showDebt: true }, kinds,
  assets: [
    A("통장", "kb", { "2026-06": 2_000_000, "2026-11": 2_000_000 }),
    A("적금", "ks", { "2026-06": 1_000_000, "2026-11": 1_500_000 }, { maturity: "2026-12-15" }),
    A("예금", "kd", { "2026-06": 5_000_000 }, { maturity: "2027-03-01" }),
    A("보험", "kn", { "2026-06": 3_000_000 }, { maturity: "2026-12-01" }),
    A("대출", "kl", { "2026-06": 9_000_000 }, { maturity: "2026-10-01" }),
  ],
});

test("만기 알림 대상: 오늘까지 만기, 정리 안 함, 부채·통장 제외, 만기일 빠른 순", () => {
  const due = dueMaturities(base(), "2026-12-21").map((a) => a.id);
  assert.deepEqual(due, ["보험", "적금"]);
  assert.deepEqual(dueMaturities(base(), "2026-12-14").map((a) => a.id), ["보험"]);
  assert.deepEqual(dueMaturities(base(), "2026-11-30").map((a) => a.id), []);
});

test("통장으로 받기: 통장 = 이어 쓴 금액 + 받은 금액, 적금은 12월부터 정리, 순자산 변화 = 받은 금액 − 적금 금액", () => {
  const s = base();
  const n = receiveMaturity(s, "적금", "통장", 1_530_000, "2026-12");
  assert.deepEqual(value(n.assets[0], "2026-12"), { value: 3_530_000, carried: false });
  assert.equal(n.assets[1].closedMonth, "2026-12");
  assert.equal(value(n.assets[1], "2026-12"), null);
  assert.equal(totals(n, "2026-12").net - totals(s, "2026-12").net, 30_000); // 이자만큼 늘어남
  assert.deepEqual(totals(n, "2026-11"), totals(s, "2026-11")); // 지난 달은 그대로
  assert.equal(change(n, "2026-12").diff, 30_000);
  assert.deepEqual(dueMaturities(n, "2026-12-21").map((a) => a.id), ["보험"]);
});

test("이번 달에 통장을 이미 적었으면 그 금액에 더함", () => {
  const s = base(); s.assets[0].records["2026-12"] = 2_100_000;
  const n = receiveMaturity(s, "적금", "통장", 1_500_000, "2026-12");
  assert.equal(value(n.assets[0], "2026-12").value, 3_600_000);
});

test("노후(연금보험) 만기를 생활 통장으로 받아도 순자산 검산이 맞음", () => {
  const s = base();
  const n = receiveMaturity(s, "보험", "통장", 3_000_000, "2026-12");
  assert.equal(totals(n, "2026-12").net, totals(s, "2026-12").net);
  assert.equal(totals(n, "2026-12").retire, totals(s, "2026-12").retire - 3_000_000);
});

test("받기 막는 경우: 금액 0·음수·소수, 이번 달 시작한 자산, 없는 통장", () => {
  const s = base();
  assert.throws(() => receiveMaturity(s, "적금", "통장", 0, "2026-12"));
  assert.throws(() => receiveMaturity(s, "적금", "통장", -1, "2026-12"));
  assert.throws(() => receiveMaturity(s, "적금", "통장", 1.5, "2026-12"));
  assert.throws(() => receiveMaturity(s, "적금", "없음", 1, "2026-12"));
  const t = base(); t.assets[1].startMonth = "2026-12"; t.assets[1].records = { "2026-12": 1 };
  assert.throws(() => receiveMaturity(t, "적금", "통장", 1, "2026-12"));
  assert.deepEqual(dueMaturities(t, "2026-12-21").map((a) => a.id), ["보험"]); // 이번 달 추가한 자산은 묻지 않음
  const once = receiveMaturity(s, "적금", "통장", 1_500_000, "2026-12");
  assert.throws(() => receiveMaturity(once, "적금", "통장", 1_500_000, "2026-12")); // 두 번 더하지 않음
});

test("재예치: 이번 달 금액과 새 만기일만 바뀌고 다시 묻지 않음", () => {
  const s = base();
  const n = reinvestMaturity(s, "적금", 1_530_000, "2027-12-15", "2026-12", "2026-12-21");
  const a = n.assets[1];
  assert.equal(a.maturity, "2027-12-15");
  assert.equal(value(a, "2026-12").value, 1_530_000);
  assert.equal(value(a, "2026-11").value, 1_500_000);
  assert.equal(a.closedMonth, undefined);
  assert.deepEqual(dueMaturities(n, "2026-12-21").map((x) => x.id), ["보험"]);
  assert.throws(() => reinvestMaturity(s, "적금", 1, "2026-12-21", "2026-12", "2026-12-21")); // 새 만기일이 오늘 이전·당일
  assert.throws(() => reinvestMaturity(s, "적금", 0, "2027-12-15", "2026-12", "2026-12-21"));
});

test("아직 해지 안 함: 이번 달엔 안 묻고 다음 달에 다시", () => {
  const n = remindNextMonth(base(), "적금", "2026-12");
  assert.equal(n.assets[1].maturityRemind, "2027-01");
  assert.deepEqual(dueMaturities(n, "2026-12-31").map((a) => a.id), ["보험"]);
  assert.deepEqual(dueMaturities(n, "2027-01-01").map((a) => a.id), ["보험", "적금"]);
  assert.deepEqual(totals(n, "2026-12"), totals(base(), "2026-12")); // 기록은 그대로
});

test("받을 통장 목록: 이번 달에 있는 통장만", () => {
  const s = base(); s.assets.push(A("새통장", "kb", { "2027-01": 1 }, { startMonth: "2027-01" }));
  assert.deepEqual(receivingBanks(s, "2026-12").map((a) => a.id), ["통장"]);
});

test("이/가", () => {
  assert.equal(iGa("급여 적금"), "이");
  assert.equal(iGa("청약"), "이");
  assert.equal(iGa("ISA"), "가");
  assert.equal(iGa("예금 1"), "이");
  assert.equal(iGa("예금 2"), "가");
  assert.equal(iGa("저축 보험"), "이");
  assert.equal(iGa("주택 대출"), "이");
  assert.equal(iGa("비상금 하나"), "가");
});

test("무작위 1만 건: 받기 전후 순자산 차이 = 받은 금액 − 자산 금액, 다른 달·다른 자산은 그대로", () => {
  let seed = 12345; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const months = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"];
  for (let i = 0; i < 10000; i++) {
    const recs = () => { const r = {}; for (const m of months) if (rnd(3) === 0 || m === "2026-06") r[m] = rnd(50_000_000); return r; };
    const s = { settings: { showDebt: rnd(2) === 0 }, kinds, assets: [
      A("b1", "kb", recs()), A("b2", "kb", recs()), A("m", ["ks", "kd", "ki", "kn"][rnd(4)], recs(), { maturity: "2026-12-01" }), A("d", "kl", recs()),
    ] };
    const month = months[1 + rnd(6)];
    const amt = 1 + rnd(80_000_000);
    const bank = rnd(2) ? "b1" : "b2";
    const n = receiveMaturity(s, "m", bank, amt, month);
    const mv = value(s.assets[2], month).value;
    assert.equal(totals(n, month).net - totals(s, month).net, amt - mv);
    for (const m of months) if (m < month) assert.deepEqual(totals(n, m), totals(s, m));
    const other = bank === "b1" ? 1 : 0;
    for (const m of months) assert.deepEqual(value(n.assets[other], m), value(s.assets[other], m));
    assert.equal(value(n.assets[bank === "b1" ? 0 : 1], month).value, value(s.assets[bank === "b1" ? 0 : 1], month).value + amt);
  }
});

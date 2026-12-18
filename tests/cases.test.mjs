// Claude Sheet "Boaz 계산 시험 사례"의 사례 (기대 결과는 시트 수식으로 검산한 값)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  value, totals, change, checkAmount, applyDelta, parseAmountText,
  repaidTenths, goalTenths, verify, roundTenths, backfill,
} from "../src/calc.js";

const KINDS = [
  { id: "k-life", name: "통장", group: "life" },
  { id: "k-retire", name: "연금저축", group: "retire" },
  { id: "k-debt", name: "대출", group: "debt" },
];

// 순자산 시트 한 줄을 데이터로: 이번 달 2026-12, 저번 달 2026-11
function netCase({ life, retire, debt, showDebt, prevNet }) {
  const r = (prev, now) => (prevNet === null ? { "2026-12": now } : { "2026-11": prev, "2026-12": now });
  const start = prevNet === null ? "2026-12" : "2026-11";
  const pLife = prevNet === null ? 0 : Math.max(prevNet, 0);
  const pDebt = prevNet === null ? 0 : Math.max(-prevNet, 0);
  return {
    settings: { showDebt },
    kinds: KINDS,
    assets: [
      { id: "a1", kindId: "k-life", name: "생활", startMonth: start, allowNegative: false, initialLoan: null, records: r(pLife, life) },
      { id: "a2", kindId: "k-retire", name: "노후", startMonth: start, allowNegative: false, initialLoan: null, records: r(0, retire) },
      { id: "a3", kindId: "k-debt", name: "부채", startMonth: start, allowNegative: false, initialLoan: null, records: r(pDebt, debt) },
    ],
  };
}

const NET_CASES = [
  // 번호, 생활, 노후, 부채, 부채 보이기, 지난달 순자산, 기대 순자산, 기대 변화, 기대 변화율(10분의 1 %)
  [1, 31050000, 17200000, 31250000, true, 15880000, 17000000, 1120000, 71],
  [2, 31050000, 17200000, 31250000, false, 47130000, 48250000, 1120000, 24],
  [3, 31050000, 17200000, 0, true, null, 48250000, null, null],
  [4, 17000000, 0, 0, false, 18000000, 17000000, -1000000, -56],
  [5, 20010000, 0, 0, false, 20000000, 20010000, 10000, 1],
  [6, 5000000, 0, 30000000, true, -26000000, -25000000, 1000000, 38],
  [7, 1000000, 0, 0, false, 0, 1000000, 1000000, null],
  [8, 1234567891, 987654321, 0, false, null, 2222222212, null, null],
  [9, 0, 0, 1250000, true, null, -1250000, null, null],
];

for (const [no, life, retire, debt, showDebt, prevNet, expNet, expDiff, expPct] of NET_CASES) {
  test(`순자산 ${no}`, () => {
    const data = netCase({ life, retire, debt, showDebt, prevNet });
    const t = totals(data, "2026-12");
    assert.equal(t.net, expNet);
    const c = change(data, "2026-12");
    if (expDiff === null) assert.equal(c, null);
    else {
      assert.equal(c.diff, expDiff);
      assert.equal(c.pctTenths, expPct);
    }
    assert.equal(verify(data, "2026-12"), true);
    if (prevNet !== null) assert.equal(totals(data, "2026-11").net, prevNet);
  });
}

const base = (assets, kinds = KINDS) => ({ settings: { showDebt: false }, kinds, assets });
const asset = (o) => ({ allowNegative: false, initialLoan: null, ...o });

test("자산 1 · 시작 달 전은 합계에서 뺀다", () => {
  const data = base([
    asset({ id: "dep", kindId: "k-life", name: "정기예금", startMonth: "2026-11", records: { "2026-11": 8888000 } }),
    asset({ id: "rest", kindId: "k-life", name: "나머지", startMonth: "2026-10", records: { "2026-10": 22162000 } }),
  ]);
  assert.equal(totals(data, "2026-10").life, 22162000);
  assert.equal(totals(data, "2026-11").life, 31050000);
  assert.equal(totals(data, "2026-12").life, 31050000);
});

test("자산 2 · 입력 안 한 달은 이어 쓴다", () => {
  const a = asset({ id: "e", kindId: "k-life", name: "비상금", startMonth: "2026-11", records: { "2026-11": 1200000 } });
  assert.deepEqual(value(a, "2026-12"), { value: 1200000, carried: true });
  assert.deepEqual(value(a, "2026-11"), { value: 1200000, carried: false });
});

test("자산 3 · 연금보험은 적립금으로 합산", () => {
  const data = base([asset({ id: "p", kindId: "k-retire", name: "연금보험", startMonth: "2026-12", records: { "2026-12": 3500000 } })]);
  assert.equal(totals(data, "2026-12").retire, 3500000);
});

test("자산 4 · 묶음은 종류에서 고른 대로", () => {
  const kinds = [...KINDS, { id: "k-rs", name: "노후 주식", group: "retire" }];
  const data = base([asset({ id: "s", kindId: "k-rs", name: "주식", startMonth: "2026-12", records: { "2026-12": 2000000 } })], kinds);
  const t = totals(data, "2026-12");
  assert.equal(t.retire, 2000000);
  assert.equal(t.life, 0);
  assert.equal(t.net, 2000000);
});

test("자산 5 · 다른 종류로 옮기면 지난 달까지 같이 옮김", () => {
  const kinds = [...KINDS, { id: "k-st", name: "주식", group: "life" }, { id: "k-rs", name: "노후 주식", group: "retire" }];
  const s = asset({ id: "s", kindId: "k-st", name: "주식", startMonth: "2026-11", records: { "2026-11": 2000000, "2026-12": 2000000 } });
  const data = base([s], kinds);
  const before = totals(data, "2026-12");
  s.kindId = "k-rs";
  const after = totals(data, "2026-12");
  assert.equal(after.life - before.life, -2000000);
  assert.equal(after.retire - before.retire, 2000000);
  assert.equal(after.net - before.net, 0);
  assert.equal(totals(data, "2026-11").retire, 2000000); // 지난 달도 옮겨짐
});

test("자산 6 · 부채 갚은 비율", () => assert.equal(repaidTenths(50000000, 30000000), 400));
test("자산 7 · 처음 빌린 금액이 비면 막대 없음", () => assert.equal(repaidTenths(null, 30000000), null));

test("자산 12 · 저축 목표 달성률", () => {
  const data = base([asset({ id: "x", kindId: "k-life", name: "통장", startMonth: "2026-12", records: { "2026-12": 9360000 } })]);
  assert.equal(goalTenths(data, "2026-12", 12000000, "net"), 780);
});

test("자산 13 · 금액은 원 단위 정수", () => {
  assert.equal(parseAmountText("1,111,000"), 1111000);
  assert.equal(parseAmountText("1111000"), 1111000);
  assert.equal(parseAmountText("1111.5"), null);
  assert.equal(checkAmount(1111000, false), null);
  assert.equal(checkAmount(1111000.5, false), "notInteger");
});

test("자산 14 · 합계 검산", () => {
  const parts = [3210000, 8888000, 4141000, 9811000, 5000000];
  const data = base(parts.map((v, i) => asset({ id: `p${i}`, kindId: "k-life", name: `${i}`, startMonth: "2026-12", records: { "2026-12": v } })));
  assert.equal(totals(data, "2026-12").life, 31050000);
  assert.equal(verify(data, "2026-12"), true);
});

test("자산 15 · 증감으로 입력 (늘어남)", () => {
  const a = asset({ id: "f", kindId: "k-life", name: "자유 적금", startMonth: "2026-11", records: { "2026-11": 4141000 } });
  assert.equal(applyDelta(a, "2026-12", 200000), 4341000);
});

test("자산 16 · 증감으로 입력 (줄어듦)", () => {
  const a = asset({ id: "e", kindId: "k-life", name: "비상금", startMonth: "2026-11", records: { "2026-11": 1200000 } });
  assert.equal(applyDelta(a, "2026-12", -300000), 900000);
});

// ---- 이번에 정한 규칙 (Tae 2026.12.19 토) ----

test("0원 아래는 기본 거절, 허락한 자산만 저장", () => {
  assert.equal(checkAmount(-200000, false), "negative");
  assert.equal(checkAmount(-200000, true), null);
  assert.equal(checkAmount(-1, true, true), "negative"); // 부채는 음수 안 됨
  const a = asset({ id: "e", kindId: "k-life", name: "비상금", startMonth: "2026-11", records: { "2026-11": 300000 } });
  assert.equal(applyDelta(a, "2026-12", -500000), -200000);
});

test("1조 원 이상은 막음", () => {
  assert.equal(checkAmount(999999999999, false), null);
  assert.equal(checkAmount(1000000000000, false), "tooLarge");
  assert.equal(checkAmount(-1000000000000, true), "tooLarge");
});

test("앞 달 채우기 (주택청약 1,000만 원, 매달 10만 원)", () => {
  const r = backfill("2026-09", "2026-12", 10000000, 100000);
  assert.deepEqual(r, { "2026-09": 9700000, "2026-10": 9800000, "2026-11": 9900000 });
  assert.deepEqual(backfill("2026-01", "2026-03", 150000, 100000), { "2026-01": 0, "2026-02": 50000 });
});

test("저축 목표 ② 기간 안에 모으기는 시작 전 달부터", () => {
  const data = base([asset({ id: "x", kindId: "k-life", name: "통장", startMonth: "2026-12", records: { "2026-12": 10000000, "2027-03": 13000000 } })]);
  assert.equal(goalTenths(data, "2027-03", 12000000, "period", "2027-01"), 250);
  assert.equal(goalTenths(data, "2027-03", 12000000, "period", "2026-12"), null); // 2026-11 기록 없음
});

test("반올림은 0에서 먼 쪽", () => {
  assert.equal(roundTenths(5, 10000), 1); // 0.05% → 0.1
  assert.equal(roundTenths(-5, 10000), -1); // −0.05% → −0.1
  assert.equal(roundTenths(4, 10000), 0);
  assert.equal(roundTenths(-4, 10000), 0);
  assert.equal(Object.is(roundTenths(-4, 10000), -0), false);
});

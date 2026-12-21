// 외화 통장 손 계산 사례 (명세 8-7). 가짜 숫자만 씀.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fxToWon, parseDecimal, formatDecimal, groupDecimal, fxRecord, fxWon } from "../src/fx.js";
import { validateData, totals } from "../src/calc.js";

test("원화로 바꾸기: 손 계산과 반올림 경계", () => {
  assert.equal(fxToWon(120050, 14683500, 2), 1_762_754); // 1,200.50 × 1,468.35 = 1,762,754.175 → 1,762,754
  assert.equal(fxToWon(100, 14683500, 2), 1_468); // 1.00 × 1,468.35 = 1,468.35
  assert.equal(fxToWon(100, 14685000, 2), 1_469); // 1,468.50 → 반 이상 올림
  assert.equal(fxToWon(100, 14684999, 2), 1_468); // 1,468.4999
  assert.equal(fxToWon(1, 50000, 2), 0); // 0.01 × 5 = 0.05원
  assert.equal(fxToWon(5000, 94712, 0), 47_356); // ¥5,000 × 9.4712 = 47,356
  assert.equal(fxToWon(0, 14683500, 2), 0);
  assert.equal(fxToWon(-1, 14683500, 2), null);
  assert.equal(fxToWon(100, 0, 2), null);
  assert.equal(fxToWon(1.5, 1, 2), null);
  assert.equal(fxToWon(Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, 0), null); // 안전한 정수를 넘음
});

test("입력 글자", () => {
  assert.equal(parseDecimal("1,200.5", 2), 120050);
  assert.equal(parseDecimal("1200.50", 2), 120050);
  assert.equal(parseDecimal("1200", 2), 120000);
  assert.equal(parseDecimal("1200.505", 2), null);
  assert.equal(parseDecimal("5,000", 0), 5000);
  assert.equal(parseDecimal("5000.1", 0), null);
  assert.equal(parseDecimal("-1", 2), null);
  assert.equal(parseDecimal("1468.3512", 4), 14683512);
  assert.equal(formatDecimal(120050, 2), "1,200.50");
  assert.equal(formatDecimal(5, 2), "0.05");
  assert.equal(formatDecimal(5000, 0), "5,000");
  assert.equal(formatDecimal(14683500, 4), "1,468.3500");
  assert.equal(groupDecimal("1200.505", 2), "1,200.50");
  assert.equal(groupDecimal("12000", 0), "12,000");
});

test("외화 기록: 원화 기록이 함께 저장되고 합계는 원화로 (ver 0.08 여러 통화)", () => {
  const kinds = [{ id: "kf", name: "외화 통장", group: "life", template: "fx" }];
  let a = { id: "f", kindId: "kf", name: "달러", currencies: ["USD"], startMonth: "2026-11", allowNegative: false, initialLoan: null, records: {} };
  a = fxRecord(a, "2026-11", { USD: { amt: 100000, rate: 14000000 } }); // $1,000 × 1,400 = 1,400,000
  a = fxRecord(a, "2026-12", { USD: { amt: 100000, rate: 14683500 }, JPY: { amt: 5000, rate: 94712 } }); // 1,468,350 + 47,356
  const d = { settings: {}, kinds, assets: [a] };
  validateData(d);
  assert.equal(totals(d, "2026-11").net, 1_400_000);
  assert.equal(totals(d, "2026-12").net, 1_468_350 + 47_356);
  const broken = { ...d, assets: [{ ...a, records: { ...a.records, "2026-12": 1 } }] };
  assert.throws(() => validateData(broken)); // 원화 기록이 외화 기록과 다르면 깨진 데이터
  assert.throws(() => validateData({ ...d, assets: [{ ...a, currencies: ["XXX"] }] }));
  assert.throws(() => validateData({ ...d, assets: [{ ...a, currencies: undefined }] }));
  assert.throws(() => validateData({ ...d, assets: [{ ...a, currencies: [] }] }));
  assert.throws(() => validateData({ ...d, assets: [{ ...a, currencies: ["USD", "USD"] }] }));
  assert.throws(() => validateData({ ...d, assets: [{ ...a, currency: "USD" }] }));
  assert.throws(() => validateData({ ...d, assets: [{ ...a, fx: { "2026-12": {} } }] }));
  assert.throws(() => validateData({ ...d, assets: [{ ...a, fx: { "2026-12": { USD: { amt: -1, rate: 1 } } } }] }));
  // 손 계산: 통화마다 먼저 반올림 (0.5원 + 0.5원 → 1 + 1 = 2, 합 뒤 반올림이면 1)
  assert.equal(fxWon({ USD: { amt: 1, rate: 500000 }, EUR: { amt: 1, rate: 500000 } }), 2);
  assert.equal(fxWon({}), null);
  assert.equal(fxWon({ XXX: { amt: 1, rate: 1 } }), null);
});

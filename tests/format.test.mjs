import { test } from "node:test";
import assert from "node:assert/strict";
import { koreanWon } from "../src/format.js";
test("금액 한글", () => {
  const c = [[1_000_000, "백만원"], [10_000, "만원"], [15_000, "만 오천원"], [12_345_678, "천이백삼십사만 오천육백칠십팔원"],
    [100_000_000, "일억원"], [110_000_000, "일억 천만원"], [999_999_999_999, "구천구백구십구억 구천구백구십구만 구천구백구십구원"],
    [1, "일원"], [11, "십일원"], [101_010, "십만 천십원"], [-200_000, "마이너스 이십만원"], [0, ""], [3_000_000_000, "삼십억원"]];
  for (const [n, s] of c) assert.equal(koreanWon(n), s, String(n));
});

import { axisTicks, axisLabel } from "../src/format.js";
test("그래프 세로축 눈금", () => {
  const a = axisTicks(46_020_000, 58_210_000);
  assert.ok(a.min <= 46_020_000 && a.max >= 58_210_000);
  assert.ok(a.ticks.length >= 3 && a.ticks.length <= 6, String(a.ticks));
  const st = a.ticks[1] - a.ticks[0];
  a.ticks.forEach((v, i) => assert.equal(v, a.min + i * st));
  const b = axisTicks(5_000_000, 5_000_000); // 값이 하나뿐
  assert.ok(b.min < 5_000_000 && b.max > 5_000_000);
  const c = axisTicks(-3_000_000, 2_000_000);
  assert.ok(c.ticks.includes(0));
  for (let i = 0; i < 20000; i++) { // 무작위: 늘 값을 다 담고 눈금은 3~7개
    const x = Math.floor(Math.random() * 2e10) - 5e9, yv = x + Math.floor(Math.random() * 3e9);
    const r = axisTicks(x, yv);
    assert.ok(r.min <= x && r.max >= yv && r.ticks.length >= 2 && r.ticks.length <= 7, `${x} ${yv} ${r.ticks}`);
  }
  assert.equal(axisLabel(58_000_000), "5,800만");
  assert.equal(axisLabel(125_000_000), "1.25억");
  assert.equal(axisLabel(100_000_000), "1억");
  assert.equal(axisLabel(0), "0");
  assert.equal(axisLabel(-2_500_000), "−250만");
});

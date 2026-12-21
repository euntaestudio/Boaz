import { test } from "node:test";
import assert from "node:assert/strict";
import { koreanWon } from "../src/format.js";
test("금액 한글", () => {
  const c = [[1_000_000, "백만원"], [10_000, "만원"], [15_000, "만 오천원"], [12_345_678, "천이백삼십사만 오천육백칠십팔원"],
    [100_000_000, "일억원"], [110_000_000, "일억 천만원"], [999_999_999_999, "구천구백구십구억 구천구백구십구만 구천구백구십구원"],
    [1, "일원"], [11, "십일원"], [101_010, "십만 천십원"], [-200_000, "마이너스 이십만원"], [0, ""], [3_000_000_000, "삼십억원"]];
  for (const [n, s] of c) assert.equal(koreanWon(n), s, String(n));
});

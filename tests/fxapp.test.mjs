// 외화 통장 앱 쪽 시험: 기본 종류·예전 기록 옮기기, 자산 추가, 매달 저장, 달 기록 지우기 검사 (가짜 숫자)
import test from "node:test";
import assert from "node:assert/strict";
import { emptyState, withDefaultKinds, FX_KIND } from "../src/store.js";
import { addAsset, checkForm, updateAsset, formFromAsset } from "../src/assetadd.js";
import { applyChanges } from "../src/monthly.js";
import { validateData } from "../src/calc.js";

let seq = 0;
const fxKind = (s) => s.kinds.find((k) => k.template === "fx");

test("기본 종류에 외화 통장이 통장 바로 뒤에 있음, 예전 기록에는 읽을 때 넣음", () => {
  const s = emptyState();
  assert.equal(s.kinds[1].id, "k-fx");
  const old = { ...s, kinds: s.kinds.filter((k) => k.id !== "k-fx") };
  const m = withDefaultKinds(old);
  assert.equal(m.kinds[1].id, FX_KIND.id);
  assert.equal(m.kinds.length, s.kinds.length);
  assert.equal(withDefaultKinds(m), m); // 두 번 넣지 않음
});

test("외화 통장 추가: 원화 = fxToWon, fx 같이 저장", () => {
  const s = emptyState();
  const k = fxKind(s);
  const form = { name: "달러 통장", currency: "USD", fxAmt: "1,200.50", fxRate: "1,468.35", amount: "1,762,754" };
  assert.deepEqual(checkForm(form, "2026-12", k), {});
  const n = addAsset(s, form, "2026-12", fxKind(s), null, "f" + (++seq));
  const a = n.assets.at(-1);
  assert.equal(a.currency, "USD");
  assert.deepEqual(a.records, { "2026-12": 1762754 });
  assert.deepEqual(a.fx, { "2026-12": { amt: 120050, rate: 14683500 } });
  validateData(n);
  // 엔화는 소수점 없음
  const j = addAsset(s, { name: "엔화", currency: "JPY", fxAmt: "5,000", fxRate: "9.4712" }, "2026-12", fxKind(s), null, "f" + (++seq)).assets.at(-1);
  assert.deepEqual(j.records, { "2026-12": 47356 });
  // 잘못된 칸
  assert.ok(checkForm({ ...form, fxAmt: "" }, "2026-12", k).fxAmt);
  assert.ok(checkForm({ ...form, fxRate: "0" }, "2026-12", k).fxRate);
  assert.ok(checkForm({ ...form, currency: "XYZ" }, "2026-12", k).currency);
  assert.ok(checkForm({ ...form, fxAmt: "1.234" }, "2026-12", k).fxAmt);
});

test("외화 통장 편집은 이름만 바꾸고 fx는 그대로", () => {
  const s = emptyState();
  const n = addAsset(s, { name: "달러", currency: "USD", fxAmt: "10", fxRate: "1,400" }, "2026-12", fxKind(s), null, "f" + (++seq));
  const a = n.assets.at(-1);
  const u = updateAsset(n, a.id, { ...formFromAsset(a), name: "여행 달러" }, "2026-12");
  const b = u.assets.at(-1);
  assert.equal(b.name, "여행 달러");
  assert.deepEqual(b.fx, a.fx);
  assert.deepEqual(b.records, a.records);
});

test("매달 저장: fx를 같이 바꾸면 통과, 원화만 바꾸면 멈춤", () => {
  const s = emptyState();
  let n = addAsset(s, { name: "달러", currency: "USD", fxAmt: "1,000", fxRate: "1,456" }, "2026-11", fxKind(s), null, "f" + (++seq));
  const id = n.assets.at(-1).id;
  const ok = applyChanges(n, "2026-11", [{ assetId: id, value: 1450000, fx: { amt: 100000, rate: 14500000 } }]);
  assert.equal(ok.assets.at(-1).records["2026-11"], 1450000);
  assert.deepEqual(ok.assets.at(-1).fx["2026-11"], { amt: 100000, rate: 14500000 });
  assert.throws(() => applyChanges(n, "2026-11", [{ assetId: id, value: 1450000 }]));
  assert.throws(() => applyChanges(n, "2026-11", [{ assetId: id, value: 1450001, fx: { amt: 100000, rate: 14500000 } }]));
  // 새 달은 원화만 저장해도 됨 (fx 없는 달은 원화 그대로)
  const plain = applyChanges(n, "2026-12", [{ assetId: id, value: 1500000 }]);
  validateData(plain);
});

test("달 기록 지우기는 fx도 같이 지워야 함 (records만 지우면 오류)", () => {
  const s = emptyState();
  let n = addAsset(s, { name: "달러", currency: "USD", fxAmt: "1,000", fxRate: "1,456" }, "2026-11", fxKind(s), null, "f" + (++seq));
  n = applyChanges(n, "2026-12", [{ assetId: n.assets.at(-1).id, value: 1450000, fx: { amt: 100000, rate: 14500000 } }]);
  const a = n.assets.at(-1);
  const { "2026-12": _r, ...rec } = a.records;
  const { "2026-12": _f, ...fx } = a.fx;
  assert.throws(() => validateData({ ...n, assets: [{ ...a, records: rec }] }));
  validateData({ ...n, assets: [{ ...a, records: rec, fx }] });
});

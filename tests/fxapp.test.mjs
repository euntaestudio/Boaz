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
  const form = { name: "달러 통장", fxRows: [{ currency: "USD", amt: "1,200.50", rate: "1,468.35" }] };
  assert.deepEqual(checkForm(form, "2026-12", k), {});
  const n = addAsset(s, form, "2026-12", fxKind(s), null, "f" + (++seq));
  const a = n.assets.at(-1);
  assert.deepEqual(a.currencies, ["USD"]);
  assert.deepEqual(a.records, { "2026-12": 1762754 });
  assert.deepEqual(a.fx, { "2026-12": { USD: { amt: 120050, rate: 14683500 } } });
  validateData(n);
  // 엔화는 소수점 없음
  const j = addAsset(s, { name: "엔화", fxRows: [{ currency: "JPY", amt: "5,000", rate: "9.4712" }] }, "2026-12", fxKind(s), null, "f" + (++seq)).assets.at(-1);
  assert.deepEqual(j.records, { "2026-12": 47356 });
  // 잘못된 칸
  assert.ok(checkForm({ ...form, fxRows: [{ currency: "USD", amt: "", rate: "1,468.35" }] }, "2026-12", k).fxRows);
  assert.ok(checkForm({ ...form, fxRows: [{ currency: "USD", amt: "1", rate: "0" }] }, "2026-12", k).fxRows);
  assert.ok(checkForm({ ...form, fxRows: [{ currency: "XYZ", amt: "1", rate: "1" }] }, "2026-12", k).fxRows);
  assert.equal(checkForm({ ...form, fxRows: [{ currency: "USD", amt: "1", rate: "1" }, { currency: "USD", amt: "1", rate: "1" }] }, "2026-12", k).fxRows, "dup");
  assert.ok(checkForm({ ...form, fxRows: [{ currency: "USD", amt: "1.234", rate: "1" }] }, "2026-12", k).fxRows);
});

test("외화 통장 편집은 이름만 바꾸고 fx는 그대로", () => {
  const s = emptyState();
  const n = addAsset(s, { name: "달러", fxRows: [{ currency: "USD", amt: "10", rate: "1,400" }] }, "2026-12", fxKind(s), null, "f" + (++seq));
  const a = n.assets.at(-1);
  const u = updateAsset(n, a.id, { ...formFromAsset(a), name: "여행 달러" }, "2026-12");
  const b = u.assets.at(-1);
  assert.equal(b.name, "여행 달러");
  assert.deepEqual(b.fx, a.fx);
  assert.deepEqual(b.records, a.records);
});

test("매달 저장: fx를 같이 바꾸면 통과, 원화만 바꾸면 멈춤", () => {
  const s = emptyState();
  let n = addAsset(s, { name: "달러", fxRows: [{ currency: "USD", amt: "1,000", rate: "1,456" }] }, "2026-11", fxKind(s), null, "f" + (++seq));
  const id = n.assets.at(-1).id;
  const ok = applyChanges(n, "2026-11", [{ assetId: id, value: 1450000, fx: { USD: { amt: 100000, rate: 14500000 } } }]);
  assert.equal(ok.assets.at(-1).records["2026-11"], 1450000);
  assert.deepEqual(ok.assets.at(-1).fx["2026-11"], { USD: { amt: 100000, rate: 14500000 } });
  assert.throws(() => applyChanges(n, "2026-11", [{ assetId: id, value: 1450000 }]));
  assert.throws(() => applyChanges(n, "2026-11", [{ assetId: id, value: 1450001, fx: { USD: { amt: 100000, rate: 14500000 } } }]));
  // 새 달은 원화만 저장해도 됨 (fx 없는 달은 원화 그대로)
  const plain = applyChanges(n, "2026-12", [{ assetId: id, value: 1500000 }]);
  validateData(plain);
});

test("달 기록 지우기는 fx도 같이 지워야 함 (records만 지우면 오류)", () => {
  const s = emptyState();
  let n = addAsset(s, { name: "달러", fxRows: [{ currency: "USD", amt: "1,000", rate: "1,456" }] }, "2026-11", fxKind(s), null, "f" + (++seq));
  n = applyChanges(n, "2026-12", [{ assetId: n.assets.at(-1).id, value: 1450000, fx: { USD: { amt: 100000, rate: 14500000 } } }]);
  const a = n.assets.at(-1);
  const { "2026-12": _r, ...rec } = a.records;
  const { "2026-12": _f, ...fx } = a.fx;
  assert.throws(() => validateData({ ...n, assets: [{ ...a, records: rec }] }));
  validateData({ ...n, assets: [{ ...a, records: rec, fx }] });
});

test("여러 통화: 통화마다 반올림한 원화를 더함, 편집으로 통화 목록 바꾸기", () => {
  const s = emptyState();
  const n = addAsset(s, { name: "여행", fxRows: [{ currency: "USD", amt: "100.50", rate: "1,468.35" }, { currency: "JPY", amt: "5,000", rate: "9.4712" }, { currency: "EUR", amt: "0.01", rate: "1,438.85" }] }, "2026-12", fxKind(s), null, "f" + (++seq));
  const a = n.assets.at(-1);
  // 147,569.175 → 147,569 · 47,356 · 14.3885 → 14
  assert.equal(a.records["2026-12"], 147569 + 47356 + 14);
  assert.deepEqual(a.currencies, ["USD", "JPY", "EUR"]);
  validateData(n);
  const u = updateAsset(n, a.id, { ...formFromAsset(a), fxRows: [{ currency: "USD" }, { currency: "GBP" }] }, "2026-12");
  const b = u.assets.at(-1);
  assert.deepEqual(b.currencies, ["USD", "GBP"]);
  assert.deepEqual(b.fx, a.fx); // 지난 기록 그대로 (JPY·EUR 기록 남음)
  validateData(u);
});

test("ver 0.25 모양 옮기기: 읽기·백업 불러오기", async () => {
  const { upgradeFx } = await import("../src/fx.js");
  const { loadState } = await import("../src/store.js");
  const { makeBackup, readBackup } = await import("../src/backup.js");
  const s = emptyState();
  const old = { ...s, assets: [{ id: "o1", kindId: "k-fx", name: "달러", startMonth: "2026-11", allowNegative: false, initialLoan: null, history: "now", records: { "2026-11": 1456000, "2026-12": 1762754 }, currency: "USD", fx: { "2026-11": { amt: 100000, rate: 14560000 }, "2026-12": { amt: 120050, rate: 14683500 } } }] };
  assert.throws(() => validateData(old)); // 예전 모양은 그대로는 안 받음
  const up = upgradeFx(old);
  assert.deepEqual(up.assets[0].currencies, ["USD"]);
  assert.equal(up.assets[0].currency, undefined);
  assert.deepEqual(up.assets[0].fx["2026-12"], { USD: { amt: 120050, rate: 14683500 } });
  assert.deepEqual(up.assets[0].records, old.assets[0].records);
  validateData(up);
  // 폰에 남은 예전 기록을 읽을 때
  const mem = new Map([["boaz.state.v1", JSON.stringify(old)]]);
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
  assert.deepEqual(loadState(storage).assets[0].currencies, ["USD"]);
  // ver 0.25에서 만든 백업 파일: 예전 모양 그대로 지문을 만들어 둔 파일
  const { fingerprint } = await import("../src/backup.js");
  const goodNew = JSON.parse(makeBackup(up, new Date("2026-12-21T00:00:00Z")));
  const file = { ...goodNew, state: old, fingerprint: fingerprint(old) };
  const r = readBackup(JSON.stringify(file));
  assert.equal(r.ok, true, r.reason);
  assert.deepEqual(r.state.assets[0].currencies, ["USD"]);
});

test("원화(KRW)도 외화 통장에: 환율 1원 고정, 원화 = 적은 금액", async () => {
  const { fxWon } = await import("../src/fx.js");
  const s = emptyState();
  const n = addAsset(s, { name: "외화+원화", fxRows: [{ currency: "KRW", amt: "500,000", rate: "1" }, { currency: "USD", amt: "100", rate: "1,468.35" }] }, "2026-12", fxKind(s), null, "f" + (++seq));
  const a = n.assets.at(-1);
  assert.deepEqual(a.fx["2026-12"].KRW, { amt: 500000, rate: 10000 });
  assert.equal(a.records["2026-12"], 500000 + 146835);
  validateData(n);
  assert.equal(fxWon({ KRW: { amt: 123, rate: 10000 } }), 123);
  assert.equal(fxWon({ KRW: { amt: 123, rate: 10001 } }), null); // 원화 환율이 1원이 아니면 깨진 데이터
  assert.throws(() => validateData({ ...n, assets: [{ ...a, fx: { "2026-12": { KRW: { amt: 500000, rate: 20000 } } }, records: { "2026-12": 1000000 } }] }));
  // 원화 칸에 소수는 안 됨 (소수 자리 0)
  assert.ok(checkForm({ name: "x", fxRows: [{ currency: "KRW", amt: "1.5", rate: "1" }] }, "2026-12", fxKind(s)).fxRows);
});

test("기본 종류 '주식'은 읽을 때 '투자'로, 직접 바꾼 이름은 그대로", () => {
  const s = emptyState();
  assert.equal(s.kinds.find((k) => k.id === "k-invest").name, "투자");
  const old = { ...s, kinds: s.kinds.map((k) => (k.id === "k-invest" ? { ...k, name: "주식" } : k)) };
  assert.equal(withDefaultKinds(old).kinds.find((k) => k.id === "k-invest").name, "투자");
  const mine = { ...s, kinds: s.kinds.map((k) => (k.id === "k-invest" ? { ...k, name: "증권 계좌" } : k)) };
  assert.equal(withDefaultKinds(mine).kinds.find((k) => k.id === "k-invest").name, "증권 계좌");
});

test("새 종류 데이터 검사: 양식은 정해진 것만, 부채 양식은 부채 묶음에만", async () => {
  const { validateState } = await import("../src/backup.js");
  const s = emptyState();
  validateState({ ...s, kinds: [...s.kinds, { id: "k-x", name: "코인", group: "life", template: "invest" }] });
  validateState({ ...s, kinds: [...s.kinds, { id: "k-y", name: "ISA (노후)", group: "retire", template: "isa" }] });
  assert.throws(() => validateState({ ...s, kinds: [...s.kinds, { id: "k-x", name: "코인", group: "life", template: "crypto" }] }));
  assert.throws(() => validateState({ ...s, kinds: [...s.kinds, { id: "k-x", name: "빚", group: "life", template: "debt" }] }));
  assert.throws(() => validateState({ ...s, kinds: [...s.kinds, { id: "k-x", name: " ", group: "life", template: "etc" }] }));
});

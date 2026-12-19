// 백업 시험: 만들기 → 불러오기 왕복, 깨진 파일 거절, 엑셀(csv) 합계 검산
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeBackup, readBackup, makeCsv, backupFileName, csvFileName, recordRange } from "../src/backup.js";
import { totals, monthIndex, monthString } from "../src/calc.js";

const N = Number(process.env.BACKUP_N || 3000);
let seed = 4242;
function rnd() { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (arr) => arr[int(0, arr.length - 1)];
const ym = (i) => monthString(i);
const M0 = 2025 * 12, M1 = 2027 * 12 - 1;
const NAMES = ["급여 통장", "비상금", "=SUM(A1)", "+1 적금", "-마이너스", "@코인", 'a,"b"', "줄\n바꿈", "청약"];

function gen() {
  const kinds = [];
  for (let i = 0; i < int(1, 4); i++) kinds.push({ id: `k${i}`, name: pick(["통장", "적금", "투자", "대출", "=위험"]), group: pick(["life", "retire", "debt"]) });
  const assets = [];
  for (let i = 0; i < int(0, 6); i++) {
    const kind = pick(kinds);
    const start = int(M0, M1);
    const records = {};
    for (let j = 0; j < int(0, 5); j++) {
      const m = int(start - 2, Math.min(M1, start + 12));
      const allowNeg = kind.group !== "debt" && rnd() < 0.2;
      const v = (allowNeg && rnd() < 0.5 ? -1 : 1) * pick([0, int(1, 9_999_999), int(1, 999_999_999_999)]);
      records[ym(m)] = v === 0 ? 0 : v; // -0은 앱에 저장되지 않음 (계산 코드가 0으로 바꿈)
    }
    assets.push({ id: `a${i}`, kindId: kind.id, name: pick(NAMES), startMonth: ym(start), allowNegative: kind.group !== "debt", initialLoan: null, history: pick(["new", "now"]), records });
  }
  return { settings: { showDebt: rnd() < 0.5 }, kinds, assets, goals: [{ kind: "net", target: 12000000 }] };
}

// 간단한 csv 읽기 (따옴표 처리)
function parseCsv(text) {
  const s = text.replace(/^\uFEFF/, "");
  const rows = []; let row = [], cur = "", q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\r" && s[i + 1] === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; i++; }
    else cur += c;
  }
  if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
  return rows;
}

test(`백업 왕복 ${N}건`, () => {
  const now = new Date("2026-12-20T10:00:00+09:00");
  for (let i = 0; i < N; i++) {
    const state = gen();
    const text = makeBackup(state, now);
    const back = readBackup(text);
    assert.equal(back.ok, true);
    assert.deepEqual(back.state, state);
    const r = recordRange(state);
    if (r) for (let m = monthIndex(r.from); m <= monthIndex(r.to); m++) assert.deepEqual(totals(back.state, ym(m)), totals(state, ym(m)));
  }
});

test(`고친 백업 파일은 거절 ${N}건`, () => {
  const now = new Date("2026-12-20T10:00:00+09:00");
  let tested = 0;
  for (let i = 0; i < N; i++) {
    const state = gen();
    const file = JSON.parse(makeBackup(state, now));
    // 시작 달 이후 기록 하나를 1원 바꾸기 → 검산값이 안 맞아야 함
    const a = file.state.assets.find((x) => Object.keys(x.records).some((k) => k >= x.startMonth));
    if (a) {
      const k = Object.keys(a.records).filter((k2) => k2 >= a.startMonth).sort()[0];
      a.records[k] += 1;
      assert.deepEqual(readBackup(JSON.stringify(file)), { ok: false, reason: "checkMismatch" });
      a.records[k] = 1.5;
      assert.deepEqual(readBackup(JSON.stringify(file)), { ok: false, reason: "brokenData" });
      tested++;
    }
  }
  assert.ok(tested > N / 2);
  const good = makeBackup(gen(), now);
  assert.equal(readBackup(good.slice(0, good.length - 5)).reason, "notJson"); // 잘린 파일
  assert.equal(readBackup("").reason, "notJson");
  assert.equal(readBackup(JSON.stringify({ ...JSON.parse(good), app: "Weighly" })).reason, "notBoaz");
  assert.equal(readBackup(JSON.stringify({ app: "weightlog", v: 1 })).reason, "notBoaz");
  assert.equal(readBackup(JSON.stringify({ ...JSON.parse(good), format: 2 })).reason, "newerFormat");
  const noCheck = JSON.parse(good); delete noCheck.check;
  assert.equal(readBackup(JSON.stringify(noCheck)).reason, "checkMismatch");
  assert.equal(readBackup(" \n" + good + "\n ").ok, true); // 메모 앱에서 복사한 앞뒤 빈칸
});

test(`엑셀(csv) 합계 검산 ${N}건`, () => {
  for (let i = 0; i < N; i++) {
    const state = gen();
    const csv = makeCsv(state, "2026-12");
    assert.ok(csv.startsWith("\uFEFF"));
    const rows = parseCsv(csv);
    if (!recordRange(state)) { assert.equal(rows.length, 1); continue; }
    const header = rows[0];
    const months = header.slice(3);
    const label = (r) => r[0];
    for (let c = 0; c < months.length; c++) {
      const mm = /^(\d{4})년 (\d{1,2})월$/.exec(months[c]);
      assert.ok(mm, `달 제목 모양: ${months[c]}`);
      const m = `${mm[1]}-${mm[2].padStart(2, "0")}`;
      const t = totals(state, m);
      const sumOf = (g) => rows.filter((r) => label(r) === g).reduce((s, r) => s + (r[3 + c] === "" ? 0 : Number(r[3 + c])), 0);
      const total = (name) => { const r = rows.find((x) => label(x) === name); return r[3 + c] === "" ? null : Number(r[3 + c]); };
      assert.equal(sumOf("생활"), t.life);
      assert.equal(total("생활 합계"), t.life);
      assert.equal(sumOf("노후"), t.retire);
      assert.equal(total("노후 합계"), t.retire);
      if (state.settings.showDebt) { assert.equal(sumOf("부채"), t.debt); assert.equal(total("부채 합계"), t.debt); }
      else assert.equal(rows.some((r) => label(r) === "부채"), false);
      assert.equal(total("순자산"), t.net);
    }
    for (const r of rows) for (const v of r) if (/^[=+@]/.test(v) || (/^-/.test(v) && !/^-\d+$/.test(v))) assert.fail(`수식으로 읽힐 수 있는 칸: ${v}`);
  }
});

test("파일 이름", () => {
  const d = new Date(2026, 11, 20, 23, 59);
  assert.equal(backupFileName(d), "Boaz_backup_2026.12.20_2359.json");
  assert.equal(csvFileName(d), "Boaz_2026.12.20_2359.csv");
});

test("숫자 합계는 같아도 고친 파일은 지문으로 거절", () => {
  const now = new Date();
  const kinds = [{ id: "k", name: "통장", group: "life" }, { id: "d", name: "대출", group: "debt" }];
  const st = {
    settings: { showDebt: false }, kinds, goals: [],
    assets: [
      { id: "a", kindId: "k", name: "A", startMonth: "2026-10", allowNegative: false, initialLoan: null, history: "now", records: { "2026-10": 100, "2026-09": 7 } },
      { id: "b", kindId: "k", name: "B", startMonth: "2026-10", allowNegative: false, initialLoan: null, records: { "2026-10": 200 } },
      { id: "c", kindId: "d", name: "C", startMonth: "2026-10", allowNegative: false, initialLoan: null, records: { "2026-10": 50 } },
    ],
  };
  const good = JSON.parse(makeBackup(st, now));
  const edits = [
    (f) => { f.state.assets[0].records["2026-10"] = 200; f.state.assets[1].records["2026-10"] = 100; }, // 같은 묶음끼리 금액 바꾸기
    (f) => { f.state.settings.showDebt = true; },
    (f) => { f.state.assets[0].history = "new"; },
    (f) => { f.state.assets[0].records["2026-09"] = 8; }, // 시작 달 앞 기록
    (f) => { f.state.assets[0].name = "Z"; },
    (f) => { f.state.goals = [{ kind: "net", target: 1 }]; },
  ];
  for (const e of edits) {
    const f = JSON.parse(JSON.stringify(good));
    e(f);
    assert.deepEqual(readBackup(JSON.stringify(f)), { ok: false, reason: "checkMismatch" });
  }
  const broken = [
    (f) => { f.state.assets[1].id = "a"; }, // id 겹침
    (f) => { f.state.goals = "x"; },
    (f) => { f.state.assets[0].name = {}; },
    (f) => { f.state.assets[2].records["2026-10"] = -50; }, // 부채 음수
    (f) => { f.state.assets[1].records["2026-10"] = 5_000_000_000_000; }, // 5조
    (f) => { f.state.assets[1].records["1900-01"] = 1; }, // 범위 밖 해
    (f) => { f.state.settings.showDebt = "yes"; },
  ];
  for (const e of broken) {
    const f = JSON.parse(JSON.stringify(good));
    e(f);
    assert.deepEqual(readBackup(JSON.stringify(f)), { ok: false, reason: "brokenData" });
  }
  const proto = JSON.stringify(good).replace('"settings":{', '"settings":{"__proto__":{"x":1},');
  assert.equal(readBackup(proto).reason, "brokenData");
  assert.equal(readBackup("x".repeat(5_000_001)).reason, "tooLarge");
  assert.equal(readBackup("\uFEFF" + JSON.stringify(good)).ok, true);
  const ok = readBackup(JSON.stringify(good));
  assert.equal(ok.lastMonth, "2026-10");
});

test("엑셀: 숨긴 부채는 달 범위에도 넣지 않음", () => {
  const st = {
    settings: { showDebt: false },
    kinds: [{ id: "k", name: "통장", group: "life" }, { id: "d", name: "대출", group: "debt" }],
    assets: [
      { id: "l", kindId: "d", name: "대출", startMonth: "2020-01", allowNegative: false, initialLoan: null, records: { "2020-01": 1000 } },
      { id: "a", kindId: "k", name: "통장", startMonth: "2026-10", allowNegative: false, initialLoan: null, records: { "2026-10": 100 } },
    ],
  };
  const rows = parseCsv(makeCsv(st, "2026-12"));
  assert.deepEqual(rows[0], ["묶음", "종류", "자산", "2026년 10월", "2026년 11월", "2026년 12월"]);
});

test("속도: 자산 20개 × 기록 60개, 백업·불러오기·엑셀 각 0.5초 안", () => {
  const assets = [];
  for (let i = 0; i < 20; i++) {
    const records = {};
    for (let m = 0; m < 60; m++) records[ym(2022 * 12 + m)] = 1_000_000 + i * 1000 + m;
    assets.push({ id: `a${i}`, kindId: "k", name: `자산${i}`, startMonth: "2022-01", allowNegative: false, initialLoan: null, records });
  }
  assets[0].records["1970-01"] = 1; // 아주 이른 기록 (시작 달 앞이라 계산엔 안 씀)
  const st = { settings: { showDebt: false }, kinds: [{ id: "k", name: "통장", group: "life" }], assets };
  let t0 = performance.now(); const text = makeBackup(st, new Date()); const tb = performance.now() - t0;
  t0 = performance.now(); assert.equal(readBackup(text).ok, true); const tr = performance.now() - t0;
  t0 = performance.now(); makeCsv(st, "2026-12"); const tc = performance.now() - t0;
  console.log(`백업 ${tb.toFixed(0)}ms · 불러오기 ${tr.toFixed(0)}ms · 엑셀 ${tc.toFixed(0)}ms`);
  assert.ok(tb < 500 && tr < 500 && tc < 500);
});

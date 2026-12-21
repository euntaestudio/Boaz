// Boaz 백업 (ver 0.02)
// 기준: docs/backup-spec.md
import { validateData, monthlyTotals, value, monthIndex, monthString } from "./calc.js";
import { upgradeFx } from "./fx.js";

export const BACKUP_FORMAT = 2; // 2: 정리(closedMonth) 추가. 1로 만든 파일도 그대로 읽음
export const MAX_BACKUP_CHARS = 5_000_000; // 약 5MB 넘는 글자는 읽지 않음
const APP = "Boaz";
const GROUP_LABEL = { life: "생활", retire: "노후", debt: "부채" };

// ---------- 파일 이름 (기기의 현지 날짜, Weighly와 같은 방식) ----------

const p2 = (n) => String(n).padStart(2, "0");
function stamp(date) {
  return `${date.getFullYear()}.${p2(date.getMonth() + 1)}.${p2(date.getDate())}`;
}
export const backupFileName = (date) => `Boaz_backup_${stamp(date)}.json`;
export const csvFileName = (date) => `Boaz_${stamp(date)}.csv`;

// ---------- 앱 기록 전체 검사 (계산 데이터 + 그 밖의 칸) ----------

function hasProtoKey(x) {
  if (x === null || typeof x !== "object") return false;
  for (const k of Object.keys(x)) {
    if (k === "__proto__") return true;
    if (hasProtoKey(x[k])) return true;
  }
  return false;
}

export function validateState(state) {
  if (!state || typeof state !== "object" || Array.isArray(state)) throw new Error("기록 모양이 틀림");
  if (hasProtoKey(state)) throw new Error("허용하지 않는 키");
  validateData(state);
  const s = state.settings;
  if (s !== undefined && (s === null || typeof s !== "object" || Array.isArray(s))) throw new Error("설정 모양이 틀림");
  if (s && s.showDebt !== undefined && typeof s.showDebt !== "boolean") throw new Error("부채 보이기 값이 틀림");
  if (state.goals !== undefined && !Array.isArray(state.goals)) throw new Error("목표 모양이 틀림");
  // 종류: 양식은 정해진 것만, 부채 양식은 부채 묶음에만, 이름은 1~20자 (새 종류 만들기, 2026.12.22 화)
  const TEMPLATES = new Set(["bank", "fx", "deposit", "savings", "cash", "invest", "isa", "pension", "insurance", "retirement", "etc", "debt"]);
  for (const k of state.kinds) {
    if (k.template === undefined) continue; // 예전·시험용 모양
    if (!TEMPLATES.has(k.template)) throw new Error("종류 양식이 틀림");
    if (k.template === "debt" && k.group !== "debt") throw new Error("부채 양식과 묶음이 맞지 않음");
    if (!k.name.trim() || k.name.length > 20) throw new Error("종류 이름이 틀림");
  }
  // 저축 목표 (명세 8): 종류·목표 금액(1원 이상 1조 미만 정수)·기간 시작 달·이름
  for (const g of state.goals || []) {
    if (!g || typeof g !== "object" || Array.isArray(g)) throw new Error("목표 모양이 틀림");
    if (g.kind !== "net" && g.kind !== "period") throw new Error("목표 종류가 틀림");
    if (!Number.isSafeInteger(g.target) || g.target < 1 || g.target >= 1_000_000_000_000) throw new Error("목표 금액이 틀림");
    if (g.kind === "period" && (typeof g.start !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(g.start) || g.start < "1970-01" || g.start > "2100-12")) throw new Error("목표 시작 달이 틀림");
    if (g.end !== undefined && (g.kind !== "period" || typeof g.end !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(g.end) || g.end > "2100-12" || g.end < g.start)) throw new Error("목표 끝 달이 틀림");
    if (g.title !== undefined && (typeof g.title !== "string" || g.title.length > 30)) throw new Error("목표 이름이 틀림");
  }
}

// ---------- 기록 범위 ----------
// visibleOnly가 true면 부채 보이기가 꺼진 부채는 빼고 본다 (엑셀용)

export function recordRange(state, visibleOnly = false) {
  validateData(state);
  const showDebt = !!(state.settings && state.settings.showDebt);
  const groupOf = new Map(state.kinds.map((k) => [k.id, k.group]));
  let lo = null, hi = null;
  for (const a of state.assets) {
    if (visibleOnly && !showDebt && groupOf.get(a.kindId) === "debt") continue;
    const st = monthIndex(a.startMonth);
    const end = a.closedMonth ? monthIndex(a.closedMonth) : Infinity; // 정리한 달부터의 기록은 계산에 안 씀
    for (const k of Object.keys(a.records || {})) {
      const r = monthIndex(k);
      if (r < st || r >= end) continue;
      if (lo === null || r < lo) lo = r;
      if (hi === null || r > hi) hi = r;
    }
  }
  return lo === null ? null : { from: monthString(lo), to: monthString(hi) };
}

// 검산값 1: 달마다 생활·노후·부채 합계
function monthlyCheck(state) {
  const range = recordRange(state);
  const out = {};
  if (!range) return out;
  for (const t of monthlyTotals(state, range.from, range.to)) out[t.month] = { life: t.life, retire: t.retire, debt: t.debt };
  return out;
}

// 검산값 2: 기록 전체 글자의 지문 (FNV-1a 32비트). 파일이 깨지거나 손으로 고친 것을 잡는다. 보안용은 아님.
export function fingerprint(state) {
  const s = JSON.stringify(state);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

// ---------- 백업 만들기 ----------

export function makeBackup(state, now) {
  validateState(state);
  const text = JSON.stringify({
    app: APP,
    format: BACKUP_FORMAT,
    exported: now.toISOString(), // UTC. 화면에 보일 때는 현지 시각으로 바꿔서 보여 준다
    check: monthlyCheck(state),
    fingerprint: fingerprint(state),
    state,
  });
  const back = readBackup(text); // 만든 파일을 바로 다시 읽어서 확인
  if (!back.ok) throw new Error(`백업 파일 확인 실패: ${back.reason}`);
  return text;
}

// ---------- 백업 불러오기 ----------
// 성공: { ok: true, state, exported, lastMonth }  실패: { ok: false, reason }
// reason: "tooLarge" | "notJson" | "notBoaz" | "newerFormat" | "brokenData" | "checkMismatch"

export function readBackup(text) {
  if (typeof text !== "string") return { ok: false, reason: "notJson" };
  if (text.length > MAX_BACKUP_CHARS) return { ok: false, reason: "tooLarge" };
  let file;
  try {
    file = JSON.parse(text.replace(/^\uFEFF/, "").trim());
  } catch {
    return { ok: false, reason: "notJson" };
  }
  if (!file || typeof file !== "object" || file.app !== APP) return { ok: false, reason: "notBoaz" };
  if (!Number.isInteger(file.format) || file.format < 1) return { ok: false, reason: "notBoaz" };
  if (file.format > BACKUP_FORMAT) return { ok: false, reason: "newerFormat" };
  // 지문은 파일에 적힌 그대로의 기록으로 확인하고, 예전 외화 모양(ver 0.25)은 옮긴 뒤 검사 (명세 8-7)
  let state;
  try {
    state = upgradeFx(file.state);
    validateState(state);
  } catch {
    return { ok: false, reason: "brokenData" };
  }
  if (typeof file.fingerprint !== "string" || file.fingerprint !== fingerprint(file.state)) return { ok: false, reason: "checkMismatch" };
  if (!file.check || typeof file.check !== "object") return { ok: false, reason: "checkMismatch" };
  const expected = monthlyCheck(state);
  const a = Object.keys(expected), b = Object.keys(file.check);
  if (a.length !== b.length) return { ok: false, reason: "checkMismatch" };
  for (const k of a) {
    const e = expected[k], f = file.check[k];
    if (!f || f.life !== e.life || f.retire !== e.retire || f.debt !== e.debt) return { ok: false, reason: "checkMismatch" };
  }
  const range = recordRange(state);
  return { ok: true, state, exported: typeof file.exported === "string" ? file.exported : null, lastMonth: range ? range.to : null };
}

// ---------- 엑셀 내보내기 (.csv) ----------

function cell(v) {
  if (v === null || v === undefined) return "";
  let s = String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = "'" + s; // 엑셀이 수식으로 읽지 않게
  if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

const monthLabel = (ym) => `${ym.slice(0, 4)}년 ${Number(ym.slice(5, 7))}월`; // "2026.10"은 엑셀이 숫자 2026.1로 읽음

export function makeCsv(state, uptoMonth) {
  validateState(state);
  const showDebt = !!(state.settings && state.settings.showDebt);
  const range = recordRange(state, true); // 숨긴 부채는 범위에도 넣지 않음
  if (!range) return "\uFEFF묶음,종류,자산\r\n";
  const from = range.from;
  const to = monthIndex(range.to) > monthIndex(uptoMonth) ? range.to : uptoMonth;
  const t = monthlyTotals(state, from, to);
  const months = t.map((x) => x.month);
  const rows = [["묶음", "종류", "자산", ...months.map(monthLabel)]];
  const kindById = new Map(state.kinds.map((k) => [k.id, k]));
  const order = { life: 0, retire: 1, debt: 2 };
  const assets = state.assets
    .filter((a) => showDebt || kindById.get(a.kindId).group !== "debt")
    .map((a, i) => ({ a, i, kind: kindById.get(a.kindId) }))
    .sort((x, y) => order[x.kind.group] - order[y.kind.group] || state.kinds.indexOf(x.kind) - state.kinds.indexOf(y.kind) || x.i - y.i);
  for (const { a, kind } of assets) {
    rows.push([GROUP_LABEL[kind.group], kind.name, a.name, ...months.map((m) => { const v = value(a, m); return v === null ? null : v.value; })]);
  }
  rows.push(["생활 합계", "", "", ...t.map((x) => x.life)]);
  rows.push(["노후 합계", "", "", ...t.map((x) => x.retire)]);
  if (showDebt) rows.push(["부채 합계", "", "", ...t.map((x) => x.debt)]);
  rows.push(["순자산", "", "", ...t.map((x) => x.net)]);
  return "\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

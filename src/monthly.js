// 매달 입력 화면의 계산 (화면 그리기와 분리해서 시험할 수 있게)
import { value, prevMonth, monthIndex, checkAmount, parseAmountText, totals, principalAt } from "./calc.js";
import { validateState } from "./backup.js";

const DELTA_TEMPLATES = new Set(["savings", "insurance"]); // 적금·청약·연금보험은 증감이 기본
export const defaultMode = (kind) => (DELTA_TEMPLATES.has(kind.template) ? "delta" : "total");

// 0을 하나 더/덜 넣은 것 같을 때 묻는 기준 (저번 달이 10만 원 이상일 때만)
const ZERO_CHECK_MIN = 100_000;
const ZERO_CHECK_RATIO = 5;

// 그 달에 보이는 자산: 시작 달이 그 달 이전이거나 같은 것
function visibleAssets(state, month) {
  const m = monthIndex(month);
  const showDebt = !!state.settings?.showDebt;
  const kindById = new Map(state.kinds.map((k) => [k.id, k]));
  return state.assets.filter((a) => monthIndex(a.startMonth) <= m && !(a.closedMonth && m >= monthIndex(a.closedMonth)) && (showDebt || kindById.get(a.kindId).group !== "debt"));
}

// 화면 줄 만들기: 묶음 > 종류 > 자산
export function buildRows(state, month, edits = {}) {
  const kindById = new Map(state.kinds.map((k) => [k.id, k]));
  const pm = prevMonth(month);
  const groups = [];
  const order = state.settings?.showDebt ? ["life", "retire", "debt"] : ["life", "retire"];
  const assets = visibleAssets(state, month);
  for (const g of order) {
    const kinds = [];
    for (const kind of state.kinds.filter((k) => k.group === g)) {
      const rows = assets.filter((a) => a.kindId === kind.id).map((a) => {
        const prev = value(a, pm);
        const cur = value(a, month);
        const e = edits[a.id];
        return {
          asset: a,
          kind,
          prevValue: prev === null ? null : prev.value,
          savedValue: cur === null ? null : cur.value,
          entered: cur !== null && !cur.carried, // 이 달에 적은 금액이 있음
          mode: e?.mode ?? defaultMode(kind),
          shown: shownValue(a, month, e, prev, cur),
        };
      });
      // 순자산에서 뺀 자산은 줄은 보이되 합계에 넣지 않음 (명세 8-6)
      if (rows.length) kinds.push({ kind, rows, subtotal: rows.reduce((s, r) => s + (r.asset.excluded === true ? 0 : r.shown.value ?? 0), 0) });
    }
    if (kinds.length) groups.push({ group: g, kinds, total: kinds.reduce((s, k) => s + k.subtotal, 0) });
  }
  return groups;
}

// 줄 하나가 지금 보여 줄 금액 { value, source: "typed" | "saved" | "carried" | "none" }
function shownValue(asset, month, edit, prev, cur) {
  if (edit && edit.text !== undefined && edit.text !== "") {
    const n = parseAmountText(edit.text);
    if (n === null) return { value: null, source: "typed", invalid: true };
    if (edit.mode === "delta") {
      const base = prev === null ? 0 : prev.value;
      return { value: base + (edit.sign === "-" ? -n : n), source: "typed" };
    }
    return { value: n, source: "typed" };
  }
  if (cur !== null) return { value: cur.value, source: cur.carried ? "carried" : "saved" };
  return { value: null, source: "none" };
}

// 저장 전 확인할 것 찾기. confirmed에는 사용자가 [저장]으로 넘긴 확인 종류가 들어 있다.
// 돌려주는 것: { issues: [{ assetId, name, kind: "invalid"|"tooLarge"|"negative"|"zeroMore"|"zeroLess" }], changes: [{ assetId, value }] }
export function planSave(state, month, edits, confirmed = {}) {
  const groups = buildRows(state, month, edits);
  const issues = [], changes = [];
  for (const g of groups) for (const k of g.kinds) for (const r of k.rows) {
    if (r.shown.source !== "typed") continue;
    const id = r.asset.id, name = r.asset.name;
    if (r.shown.invalid) { issues.push({ assetId: id, name, kind: "invalid" }); continue; }
    const v = r.shown.value;
    const bad = checkAmount(v, r.asset.allowNegative === true || confirmed[id] === "negative", g.group === "debt");
    if (bad === "notInteger") { issues.push({ assetId: id, name, kind: "invalid" }); continue; }
    if (bad === "tooLarge") { issues.push({ assetId: id, name, kind: "tooLarge" }); continue; }
    if (bad === "negative") { issues.push({ assetId: id, name, kind: g.group === "debt" ? "invalid" : "negative" }); continue; }
    const p = r.prevValue;
    if (p !== null && p >= ZERO_CHECK_MIN && !confirmed[id]) {
      if (v >= p * ZERO_CHECK_RATIO) { issues.push({ assetId: id, name, kind: "zeroMore" }); continue; }
      if (v >= 0 && v * ZERO_CHECK_RATIO <= p) { issues.push({ assetId: id, name, kind: "zeroLess" }); continue; }
    }
    changes.push({ assetId: id, value: v, allowNegative: v < 0 });
  }
  return { issues, changes };
}

// 원금 (명세 8-5): 원금 칸이 있는 양식과, 원금 칸에 적은 것 검사
export const PRINCIPAL_TEMPLATES = new Set(["invest", "isa", "pension", "retirement"]);
export function planPrincipal(state, month, edits) {
  const kindById = new Map(state.kinds.map((k) => [k.id, k]));
  const visible = new Set(visibleAssets(state, month).map((a) => a.id));
  const issues = [], changes = [];
  for (const a of state.assets) {
    const e = edits[a.id];
    if (!e || e.ptext === undefined || e.ptext === "") continue;
    if (!visible.has(a.id) || !PRINCIPAL_TEMPLATES.has(kindById.get(a.kindId)?.template)) continue;
    const n = parseAmountText(e.ptext);
    if (n === null) { issues.push({ assetId: a.id, name: a.name, kind: "principalInvalid" }); continue; }
    if (checkAmount(n, false)) { issues.push({ assetId: a.id, name: a.name, kind: "tooLarge" }); continue; }
    changes.push({ assetId: a.id, value: n });
  }
  return { issues, changes };
}
export function applyPrincipal(state, month, changes) {
  if (!changes.length) return state;
  const byId = new Map(changes.map((c) => [c.assetId, c.value]));
  const next = { ...state, assets: state.assets.map((a) => (byId.has(a.id) ? { ...a, principal: { ...(a.principal || {}), [month]: byId.get(a.id) } } : a)) };
  validateState(next);
  for (const a of next.assets) if (byId.has(a.id)) { const p = principalAt(a, month); if (!p || p.value !== byId.get(a.id)) throw new Error(`원금 저장 검산 실패: ${a.name}`); }
  return next;
}

// 바뀐 기록 만들기 (원래 기록은 건드리지 않음). 검사를 통과해야 돌려준다.
export function applyChanges(state, month, changes) {
  const byId = new Map(changes.map((c) => [c.assetId, c]));
  const next = {
    ...state,
    assets: state.assets.map((a) => {
      const c = byId.get(a.id);
      if (!c) return a;
      // 외화 통장 (명세 8-7): c.fx = { amt, rate }가 있으면 그 달 외화 기록도 같이 바꿈. 원화와 맞는지는 validateState가 확인
      const fx = c.fx ? { fx: { ...(a.fx || {}), [month]: { amt: c.fx.amt, rate: c.fx.rate } } } : {};
      return { ...a, records: { ...a.records, [month]: c.value === 0 ? 0 : c.value }, ...(c.allowNegative ? { allowNegative: true } : {}), ...fx };
    }),
  };
  validateState(next);
  // 저장 뒤 합계 검산: 바뀌지 않은 자산은 그대로여야 하고, 바뀐 자산은 적은 금액 그대로여야 함
  for (const a of next.assets) {
    const c = byId.get(a.id);
    const v = value(a, month);
    if (c && (v === null || v.value !== c.value)) throw new Error(`저장 검산 실패: ${a.name}`);
  }
  totals(next, month);
  return next;
}

// 저번 달을 하나도 안 적었는지 (어느 달을 적을까요? 묻기용)
export function prevMonthMissing(state, month) {
  const pm = prevMonth(month);
  const assets = visibleAssets(state, pm);
  if (!assets.length) return false;
  return assets.every((a) => { const v = value(a, pm); return v === null || v.carried; });
}

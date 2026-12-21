// 만기 알림 (Boaz_status.md 10번 '검토 4차' 문구). 화면과 분리한 판단·계산.
// 만기일이 오늘이거나 지난, 정리하지 않은 예금·적금·ISA·연금보험을 앱을 열 때 하나씩 묻는다.
// 선택지: 통장으로 받음 (받은 통장에 더하고 이 자산은 이번 달부터 정리) · 재예치 (이번 달 금액과 새 만기일만 바꿈) · 아직 (다음 달에 다시)
import { value, monthIndex, checkAmount, totals } from "./calc.js";
import { validateState } from "./backup.js";
import { closeAsset } from "./assetadd.js";

export const MATURITY_TEMPLATES = new Set(["deposit", "savings", "isa", "insurance"]);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const nextMonthOf = (ym) => { const [y, m] = ym.split("-").map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`; };

// 지금 물어볼 자산들 (만기일 빠른 순)
export function dueMaturities(state, today) {
  const month = today.slice(0, 7);
  const tpl = new Map(state.kinds.map((k) => [k.id, k.template]));
  return state.assets
    .filter((a) => MATURITY_TEMPLATES.has(tpl.get(a.kindId)))
    .filter((a) => typeof a.maturity === "string" && DATE_RE.test(a.maturity) && a.maturity <= today)
    .filter((a) => !a.closedMonth)
    .filter((a) => monthIndex(a.startMonth) < monthIndex(month)) // 이번 달에 추가한 자산은 묻지 않음 (정리할 수 없어서)
    .filter((a) => !(a.maturityRemind && a.maturityRemind > month))
    .sort((a, b) => (a.maturity < b.maturity ? -1 : a.maturity > b.maturity ? 1 : 0));
}

// 받을 수 있는 통장: 이번 달에 보이는(시작했고 정리 안 한) 통장 양식 자산
export function receivingBanks(state, month) {
  const tpl = new Map(state.kinds.map((k) => [k.id, k.template]));
  return state.assets.filter((a) => tpl.get(a.kindId) === "bank" && value(a, month) !== null);
}

// 통장으로 받았어요: 받은 통장의 이번 달 금액 = (이번 달 금액, 없으면 이어 쓴 금액) + 받은 금액. 만기 자산은 이번 달부터 정리.
export function receiveMaturity(state, assetId, bankId, amount, month) {
  const a = state.assets.find((x) => x.id === assetId);
  const bank = state.assets.find((x) => x.id === bankId);
  if (!a || !bank) throw new Error("자산 없음");
  if (a.closedMonth) throw new Error("이미 정리한 자산");
  if (checkAmount(amount, false) || amount === 0) throw new Error("받은 금액이 틀림");
  if (monthIndex(a.startMonth) >= monthIndex(month)) throw new Error("이번 달 시작한 자산");
  const bv = value(bank, month);
  if (bv === null) throw new Error("받을 통장이 이번 달에 없음");
  const nv = bv.value + amount;
  if (checkAmount(nv, bank.allowNegative === true)) throw new Error("통장 금액이 너무 큼");
  let next = { ...state, assets: state.assets.map((x) => (x.id === bankId ? { ...x, records: { ...x.records, [month]: nv } } : x)) };
  next = closeAsset(next, assetId, month);
  next = { ...next, assets: next.assets.map((x) => { if (x.id !== assetId) return x; const { maturityRemind, ...rest } = x; return rest; }) };
  validateState(next);
  // 검산: 순자산 변화 = 받은 금액 − 만기 자산의 이번 달 금액 (그 자산이 부채가 아니고 보이는 자산일 때)
  const before = totals(state, month), after = totals(next, month);
  const av = value(a, month);
  if (after.net - before.net !== amount - (av ? av.value : 0)) throw new Error("만기 검산 실패");
  return next;
}

// 재예치했어요: 이번 달 금액과 새 만기일만 바꾼다
export function reinvestMaturity(state, assetId, amount, newMaturity, month, today) {
  const a = state.assets.find((x) => x.id === assetId);
  if (!a) throw new Error("자산 없음");
  if (checkAmount(amount, false) || amount === 0) throw new Error("재예치 금액이 틀림");
  if (!DATE_RE.test(newMaturity || "") || newMaturity <= today) throw new Error("새 만기일이 틀림");
  if (monthIndex(a.startMonth) > monthIndex(month)) throw new Error("시작 달 전");
  const { maturityRemind, ...rest } = a;
  const next = { ...state, assets: state.assets.map((x) => (x.id === assetId ? { ...rest, maturity: newMaturity, records: { ...a.records, [month]: amount } } : x)) };
  validateState(next);
  if (value(next.assets.find((x) => x.id === assetId), month).value !== amount) throw new Error("재예치 검산 실패");
  return next;
}

// 아직 해지하지 않았어요: 다음 달에 다시 묻는다 (기록은 그대로)
export function remindNextMonth(state, assetId, month) {
  const next = { ...state, assets: state.assets.map((x) => (x.id === assetId ? { ...x, maturityRemind: nextMonthOf(month) } : x)) };
  validateState(next);
  return next;
}

// 이름 뒤 조사 '이/가' (마지막 글자에 받침이 있으면 '이')
export function iGa(word) {
  const c = word.trim().slice(-1);
  if (!c) return "이";
  const code = c.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 ? "이" : "가";
  if (/[013678]/.test(c)) return "이"; // 영·일·삼·육·칠·팔 (이·사·오·구는 받침 없음)
  if (/[LMNRlmnr]/.test(c)) return "이"; // 엘·엠·엔·알
  return "가";
}

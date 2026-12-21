// Boaz 기록 저장 (기기 안 localStorage)
// 기록은 이 기기에만 저장된다. 서버는 쓰지 않는다.
import { validateState } from "./backup.js";
import { upgradeFx } from "./fx.js";

const KEY = "boaz.state.v1";
const BEFORE_RESTORE_KEY = "boaz.beforeRestore.v1";

// 처음 쓸 때 기본 종류 (상세 양식 순서: 생활 → 노후 → 기타)
export function emptyState() {
  return {
    settings: { showDebt: false },
    kinds: [
      { id: "k-bank", name: "통장", group: "life", template: "bank" },
      FX_KIND,
      { id: "k-deposit", name: "예금", group: "life", template: "deposit" },
      { id: "k-savings", name: "적금", group: "life", template: "savings" },
      { id: "k-cash", name: "현금", group: "life", template: "cash" },
      { id: "k-invest", name: "투자", group: "life", template: "invest" }, // 주식·펀드·코인·금 (검토 3차 Tae 2026.12.19 토, 이름 바꿈 2026.12.22 화)
      { id: "k-isa", name: "ISA", group: "life", template: "isa" },
      { id: "k-pension", name: "연금저축", group: "retire", template: "pension", desc: "세액공제를 받는 연금저축 계좌예요." },
      { id: "k-irp", name: "IRP", group: "retire", template: "pension", desc: "세액공제를 받는 개인형 퇴직연금 계좌예요." },
      { id: "k-insurance", name: "연금보험", group: "retire", template: "insurance" },
      { id: "k-retire", name: "퇴직연금", group: "retire", template: "retirement" },
      { id: "k-etc", name: "기타", group: "life", template: "etc" },
      { id: "k-loan", name: "대출", group: "debt", template: "debt" },
    ],
    assets: [],
    goals: [],
  };
}

// 외화 통장 종류 (ver 0.25에서 더함). 예전 기록에는 없어서 읽을 때 통장 바로 뒤에 넣는다
export const FX_KIND = { id: "k-fx", name: "외화 통장", group: "life", template: "fx" };
export function withDefaultKinds(state) {
  if (!state || !Array.isArray(state.kinds)) return state;
  // 기본 종류 '주식'은 '투자'로 (코인·금도 같은 양식). 이름을 직접 바꾼 경우는 그대로
  if (state.kinds.some((k) => k.id === "k-invest" && k.name === "주식")) state = { ...state, kinds: state.kinds.map((k) => (k.id === "k-invest" && k.name === "주식" ? { ...k, name: "투자" } : k)) };
  if (state.kinds.some((k) => k.template === "fx" || k.id === FX_KIND.id)) return state;
  const i = state.kinds.findIndex((k) => k.id === "k-bank");
  const kinds = [...state.kinds];
  kinds.splice(i >= 0 ? i + 1 : 0, 0, { ...FX_KIND });
  return { ...state, kinds };
}

// 읽기: 없으면 빈 기록, 깨졌으면 null (앱이 알리고 아무것도 덮어쓰지 않음)
export function loadState(storage = globalThis.localStorage) {
  const text = storage.getItem(KEY);
  if (text === null) return emptyState();
  try {
    const state = upgradeFx(withDefaultKinds(JSON.parse(text))); // 예전 모양은 읽을 때 옮김
    validateState(state);
    return state;
  } catch {
    return null;
  }
}

// 저장: 검사 → 한 번에 쓰기 → 다시 읽어 같은지 확인. 하나라도 실패하면 예전 기록을 되돌려 놓고 오류를 낸다.
export function saveState(state, storage = globalThis.localStorage) {
  validateState(state);
  const text = JSON.stringify(state);
  const before = storage.getItem(KEY);
  try {
    storage.setItem(KEY, text);
    if (storage.getItem(KEY) !== text) throw new Error("저장한 기록을 다시 읽었더니 달라요");
  } catch (e) {
    try {
      if (before === null) storage.removeItem(KEY);
      else storage.setItem(KEY, before);
    } catch { /* 되돌리기도 실패하면 그대로 둠 */ }
    throw e;
  }
}

// 불러오기 전 기록 보관 (설정의 '불러오기 전으로 되돌리기'용)
export function keepBeforeRestore(storage = globalThis.localStorage) {
  const text = storage.getItem(KEY);
  if (text === null) return;
  storage.setItem(BEFORE_RESTORE_KEY, text);
  if (storage.getItem(BEFORE_RESTORE_KEY) !== text) throw new Error("불러오기 전 기록을 보관하지 못했어요");
}

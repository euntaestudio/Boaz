// 자산 추가 (화면과 분리한 계산·판단). 기준: Boaz_status.md 4번 '자산 추가 흐름'
import { appStartMonth, fillStart, applyFill, monthIndex, prevMonth, parseAmountText, checkAmount, backfill } from "./calc.js";
import { validateState } from "./backup.js";
import { currencyOf, parseDecimal, fxWon } from "./fx.js";

// 양식별 02칸 (비워 둬도 되는 칸)
export const TEMPLATE_FIELDS = {
  bank: ["purpose"],
  deposit: ["maturity", "rate"],
  savings: ["maturity", "monthly", "payDay", "rate", "expected"],
  isa: ["maturity"],
  insurance: ["maturity", "monthly", "payDay", "expected"],
  debt: ["initialLoan", "rate", "maturity", "monthly", "payDay"],
};
// 원금을 적을 수 있는 양식 (자산 추가 때 02칸 맨 위, 매달 입력에서 고침)
export const PRINCIPAL_FORM = new Set(["invest", "isa", "pension", "retirement"]);
// 월 납입액만큼 거슬러 줄여 채우는 양식 (부채는 갚을수록 줄어서 거꾸로 채우면 틀림 → 같은 금액으로 채움)
const MONTHLY_FILL = new Set(["savings", "insurance"]);

export const KIND_DESC = {
  bank: "입출금이 자유로운 통장이에요.",
  fx: "원화와 달러·엔화 같은 외화를 함께 넣어 두는 통장이에요.",
  deposit: "한 번에 맡기고 만기에 받는 정기예금이에요.",
  savings: "매달 납입하는 적금과 청약통장이에요.",
  cash: "지갑이나 집에 둔 현금이에요.",
  invest: "주식·펀드·코인·금처럼 평가액으로 기록하는 자산이에요.",
  isa: "절세 혜택이 있는 개인종합자산관리계좌예요.",
  etc: "전세보증금처럼 위에 맞지 않는 자산이에요.",
  pension: "세액공제를 받는 연금 계좌예요.",
  insurance: "적립금으로 기록하는 연금보험이에요.",
  retirement: "회사가 넣어 주는 DC형 퇴직연금이에요.",
  debt: "대출처럼 갚아야 할 금액이에요.",
};
export const kindDesc = (kind) => kind.desc || KIND_DESC[kind.template] || "";

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
export const monthOfDate = (d) => (d && DATE_RE.test(d) ? d.slice(0, 7) : null);

// 저장할 때 질문 A를 띄울지. 띄우면 질문에 쓸 값도 같이 돌려준다.
// 띄우지 않는 경우: 앱을 처음 쓰는 달, 개설일이 이번 달, 채울 이전 달이 없음
export function questionFor(state, form, thisMonth, kind) {
  const appStart = appStartMonth(state);
  const openMonth = monthOfDate(form.openDate);
  if (appStart === null) return null; // 앱을 처음 쓰는 달 (생활·노후 기록이 아직 없음)
  if (openMonth !== null && monthIndex(openMonth) >= monthIndex(thisMonth)) return null; // 이번 달에 개설
  const from = fillStart(appStart, openMonth, thisMonth);
  if (from === null) return null; // 채울 이전 달이 없음
  const amount = parseAmountText(form.amount);
  const monthly = MONTHLY_FILL.has(kind.template) ? parseAmountText(form.monthly || "") || 0 : 0;
  const filled = backfill(from, thisMonth, amount, monthly) || {};
  const last = prevMonth(thisMonth);
  return {
    appStart,
    openMonth,
    from,
    fromIsOpen: openMonth !== null && monthIndex(openMonth) > monthIndex(appStart),
    monthly,
    lastValue: filled[last],
    fromValue: filled[from],
    single: from === last,
  };
}

// 입력 검사: 저장 버튼을 켤지, 무엇이 틀렸는지
export function checkForm(form, thisMonth, kind) {
  const errors = {};
  if (!form.name || !form.name.trim()) errors.name = "empty";
  if (form.name && form.name.trim().length > 30) errors.name = "long";
  const amount = parseAmountText(form.amount || "");
  if (amount === null) errors.amount = "empty";
  else if (checkAmount(amount, false, kind.group === "debt")) errors.amount = checkAmount(amount, false, kind.group === "debt");
  const om = monthOfDate(form.openDate);
  if (form.openDate && !om) errors.openDate = "invalid";
  if (om && monthIndex(om) > monthIndex(thisMonth)) errors.openDate = "future";
  for (const f of ["monthly", "expected", "initialLoan", "principal"]) {
    if (form[f]) {
      const v = parseAmountText(form[f]);
      if (v === null || checkAmount(v, false, false)) errors[f] = "invalid";
    }
  }
  if (form.payDay) {
    const d = Number(form.payDay);
    if (!/^\d{1,2}$/.test(form.payDay) || d < 1 || d > 31) errors.payDay = "invalid";
  }
  if (form.rate && !/^\d{1,2}(\.\d{1,2})?$/.test(form.rate)) errors.rate = "invalid";
  if (form.maturity && !DATE_RE.test(form.maturity)) errors.maturity = "invalid";
  // 외화 통장 (명세 8-7, ver 0.08): 통화 줄 하나 이상. 추가할 때는 줄마다 외화 금액·환율, 편집할 때는 통화 목록만
  if (kind.template === "fx") {
    const rows = Array.isArray(form.fxRows) ? form.fxRows : [];
    const codes = rows.map((r) => r.currency);
    if (!rows.length || codes.some((c) => !currencyOf(c))) errors.fxRows = "empty";
    else if (new Set(codes).size !== codes.length) errors.fxRows = "dup";
    else if (!form.editing) {
      const entry = fxEntryOf(rows);
      if (!entry) errors.fxRows = rows.some((r) => !r.amt || !r.rate) ? "empty" : "invalid";
      else { const w = fxWon(entry); if (w === null || checkAmount(w, false)) errors.fxRows = "tooLarge"; else delete errors.amount; }
    }
  }
  return errors;
}

// 새 자산 만들기 → 새 기록 (원래 기록은 건드리지 않음). choice: null(질문 없음) | "fill" | "now"
// 외화 통장 양식의 통화 줄 → 그 달 외화 기록 { USD: { amt, rate }, ... } (명세 8-7). 틀리면 null
export function fxEntryOf(rows) {
  if (!Array.isArray(rows) || !rows.length) return null;
  const entry = {};
  for (const r of rows) {
    const cur = currencyOf(r.currency);
    if (!cur || entry[cur.code]) return null;
    const amt = parseDecimal(r.amt || "", cur.dec), rate = parseDecimal(r.rate || "", 4);
    if (amt === null || !rate) return null;
    entry[cur.code] = { amt, rate };
  }
  return fxWon(entry) === null ? null : entry;
}
function fxWonOf(form) {
  const e = fxEntryOf(form.fxRows);
  return e ? fxWon(e) : null;
}
export function addAsset(state, form, thisMonth, kind, choice, newId) {
  const errors = checkForm(form, thisMonth, kind);
  if (Object.keys(errors).length) throw new Error(`입력 오류: ${Object.keys(errors).join(", ")}`);
  const amount = kind.template === "fx" ? fxWonOf(form) : parseAmountText(form.amount);
  const fields = {};
  for (const f of TEMPLATE_FIELDS[kind.template] || []) {
    if (!form[f]) continue;
    fields[f] = ["monthly", "expected", "initialLoan"].includes(f) ? parseAmountText(form[f]) : f === "payDay" ? Number(form[f]) : form[f];
  }
  let asset = {
    id: newId,
    kindId: kind.id,
    name: form.name.trim(),
    startMonth: thisMonth,
    allowNegative: false,
    initialLoan: fields.initialLoan ?? null,
    history: "new",
    records: { [thisMonth]: amount },
    openDate: form.openDate || null,
    company: form.company?.trim() || null,
    memo: form.memo?.trim() || null,
    ...Object.fromEntries(Object.entries(fields).filter(([k]) => k !== "initialLoan")),
  };
  // 외화 통장 (명세 8-7): 통화와 이번 달 외화 금액·환율. 원화 기록은 위 amount(= fxToWon)와 같음
  if (kind.template === "fx") {
    const entry = fxEntryOf(form.fxRows);
    asset.currencies = Object.keys(entry);
    asset.fx = { [thisMonth]: entry };
    if (asset.records[thisMonth] !== fxWon(entry)) throw new Error("원화 금액이 맞지 않음");
  }
  // 원금 (명세 8-5): 원금 칸이 있는 양식에서 적었으면 이번 달 원금으로
  if (form.principal && PRINCIPAL_FORM.has(kind.template)) asset.principal = { [thisMonth]: parseAmountText(form.principal) };
  const q = questionFor(state, form, thisMonth, kind);
  if (q && choice === "fill") {
    asset = applyFill(asset, q.from, q.monthly);
  } else if (q && choice === "now") {
    asset.history = "now";
  } else if (q && choice !== "fill" && choice !== "now") {
    throw new Error("질문 A 답이 없음");
  }
  const next = { ...state, assets: [...state.assets, asset] };
  validateState(next);
  return next;
}

// 계좌 정보 편집: 이름·개설일·양식 칸·금융사·메모만 바꾼다. 금액 기록·시작 달·처음 기록 방식은 건드리지 않는다.
export function updateAsset(state, id, form, thisMonth) {
  const i = state.assets.findIndex((a) => a.id === id);
  if (i < 0) throw new Error("자산 없음");
  const old = state.assets[i];
  const kind = state.kinds.find((k) => k.id === old.kindId);
  const errors = checkForm({ ...form, amount: "0", editing: true }, thisMonth, kind);
  if (Object.keys(errors).length) throw new Error(`입력 오류: ${Object.keys(errors).join(", ")}`);
  const next = { ...old, name: form.name.trim(), openDate: form.openDate || null, company: form.company?.trim() || null, memo: form.memo?.trim() || null };
  for (const f of TEMPLATE_FIELDS[kind.template] || []) {
    const v = form[f];
    const parsed = !v ? null : ["monthly", "expected", "initialLoan"].includes(f) ? parseAmountText(v) : f === "payDay" ? Number(v) : v;
    if (f === "initialLoan") next.initialLoan = parsed;
    else if (parsed === null) delete next[f];
    else next[f] = parsed;
  }
  if (form.included === false) next.excluded = true; else delete next.excluded; // 순자산에 넣기 (명세 8-6)
  if (kind.template === "fx" && Array.isArray(form.fxRows)) next.currencies = form.fxRows.map((r) => r.currency); // 통화 목록만 바뀜 (지난 기록 그대로)
  const out = { ...state, assets: state.assets.map((a, j) => (j === i ? next : a)) };
  validateState(out);
  return out;
}

// 삭제: 잘못 만든 자산을 기록째 없앤다 (되돌릴 수 없음)
export function deleteAsset(state, id) {
  if (!state.assets.some((a) => a.id === id)) throw new Error("자산 없음");
  const out = { ...state, assets: state.assets.filter((a) => a.id !== id) };
  validateState(out);
  return out;
}

// 편집 창에 채울 값 (저장된 값 → 입력 칸 글자)
export function formFromAsset(a) {
  const g = (v) => (v === null || v === undefined ? "" : String(v));
  const w = (v) => (typeof v === "number" ? v.toLocaleString("en-US") : "");
  return {
    name: a.name, openDate: g(a.openDate), purpose: g(a.purpose), maturity: g(a.maturity), monthly: w(a.monthly), payDay: g(a.payDay),
    rate: g(a.rate), expected: w(a.expected), initialLoan: w(a.initialLoan), company: g(a.company), memo: g(a.memo),
    included: a.excluded !== true,
    ...(Array.isArray(a.currencies) ? { fxRows: a.currencies.map((c) => ({ currency: c })) } : {}),
  };
}

// 정리: 그 달부터 자산을 갖고 있지 않음 (기록은 그대로 둠, 명세 ver 0.04)
export function closeAsset(state, id, month) {
  const a = state.assets.find((x) => x.id === id);
  if (!a) throw new Error("자산 없음");
  const out = { ...state, assets: state.assets.map((x) => (x.id === id ? { ...x, closedMonth: month } : x)) };
  validateState(out); // 시작 달보다 늦지 않으면 여기서 막힘
  return out;
}
export function reopenAsset(state, id) {
  const out = { ...state, assets: state.assets.map((x) => { if (x.id !== id) return x; const { closedMonth, ...rest } = x; return rest; }) };
  validateState(out);
  return out;
}

// ISA는 의무 가입 기간이 3년이라, 개설일을 적으면 만기일을 3년 뒤 같은 날로 미리 넣는다 (고칠 수 있음).
// 2월 29일에 열었으면 3년 뒤에는 그날이 없어서 2월 28일.
export const ISA_DEFAULT_NAME = "ISA";
export function isaMaturity(openDate) {
  const m = DATE_RE.exec(openDate || "");
  if (!m) return null;
  const y = Number(m[1]) + 3, mo = Number(m[2]);
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const d = Math.min(Number(m[3]), last);
  return `${y}-${m[2]}-${String(d).padStart(2, "0")}`;
}

// 순자산에 넣을 자산 한 번에 바꾸기 (설정 화면). map: { 자산 id: true(넣기) | false(빼기) }
export function setIncluded(state, map) {
  const out = { ...state, assets: state.assets.map((a) => {
    if (!(a.id in map)) return a;
    const { excluded, ...rest } = a;
    return map[a.id] === false ? { ...rest, excluded: true } : rest;
  }) };
  validateState(out);
  return out;
}

// Boaz 앱 (ver 0.01): 앱 틀 + 매달 입력
// 사용자 글자(자산 이름 등)는 textContent로만 넣는다 (backup-spec.md 2번)
import { loadState, saveState, emptyState, keepBeforeRestore, withDefaultKinds } from "./store.js";
import { makeBackup, readBackup, makeCsv, backupFileName, csvFileName, recordRange, validateState } from "./backup.js";
import { buildRows, planSave, applyChanges, prevMonthMissing, PRINCIPAL_TEMPLATES, planPrincipal, applyPrincipal } from "./monthly.js";
import { totals, prevMonth, monthIndex, monthString, appStartMonth, value, change, monthlyTotals, roundTenths, parseAmountText, principalAt, gain, checkAmount, goalProgress } from "./calc.js";
import { won, groupDigits, monthDot, monthName, thisMonth, dateDot, dateKo, monthKo, monthNear, koreanWon, axisTicks, axisLabel } from "./format.js";
import { TEMPLATE_FIELDS, kindDesc, questionFor, checkForm, addAsset, updateAsset, deleteAsset, formFromAsset, closeAsset, reopenAsset, isaMaturity, ISA_DEFAULT_NAME, PRINCIPAL_FORM, setIncluded, fxEntryOf, KIND_DESC } from "./assetadd.js";
import { demoState } from "./demo.js";
import { CURRENCIES, currencyOf, fxToWon, parseDecimal, formatDecimal, groupDecimal, fetchRate, fxRecord, fxWon, upgradeFx } from "./fx.js";
import { dueMaturities, receivingBanks, receiveMaturity, reinvestMaturity, remindNextMonth, iGa } from "./maturity.js";

const VERSION = "0.41";
const app = document.getElementById("app");
const demo = new URLSearchParams(location.search).has("demo");
const memory = new Map();
const storage = demo ? { getItem: (k) => (memory.has(k) ? memory.get(k) : null), setItem: (k, v) => memory.set(k, String(v)), removeItem: (k) => memory.delete(k) } : localStorage;
if (demo) storage.setItem("boaz.state.v1", JSON.stringify(demoState()));

let state = loadState(storage);
let tab = "home";

// ---------- 작은 도구 ----------
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k === "html") el.innerHTML = v; // 고정된 아이콘에만 씀
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (v !== false && v !== null && v !== undefined) el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid !== null && kid !== undefined && kid !== false) el.append(kid);
  return el;
}
const unit = (cls) => h("span", { class: cls, text: "원" });
const ICON = {
  close: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  undo: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h11a5 5 0 0 1 0 10H8"/><path d="M8 5 4 9l4 4"/></svg>',
  grip: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8A8883" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  back: '<svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="#1C1C1E" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>',
  down: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#1C1C1E" stroke-width="2" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  open: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#8A8883" stroke-width="2.5" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  next: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8A8883" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>',
  eye: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#1C1C1E" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="8" cy="12" rx="4" ry="5.5"/><ellipse cx="16" cy="12" rx="4" ry="5.5"/><circle cx="9.3" cy="13.3" r="2" fill="#1C1C1E" stroke="none"/><circle cx="17.3" cy="13.3" r="2" fill="#1C1C1E" stroke="none"/></svg>',
  eyeOff: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#1C1C1E" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 12c1 2.2 2.2 3.3 3.5 3.3s2.5-1.1 3.5-3.3M12.5 12c1 2.2 2.2 3.3 3.5 3.3s2.5-1.1 3.5-3.3"/><path stroke-width="1.1" d="M5.3 13.6c-.5.3-1.2.5-1.9.5M7 14.9c-.3.6-.8 1.1-1.4 1.5M9 15.2c0 .7-.2 1.3-.5 1.9M18.7 13.6c.5.3 1.2.5 1.9.5M17 14.9c.3.6.8 1.1 1.4 1.5M15 15.2c0 .7.2 1.3.5 1.9"/></svg>',
  info: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8A8883" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01" stroke-linecap="round"/></svg>',
  prev: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#1C1C1E" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>',
  next2: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#1C1C1E" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>',
  chev: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#1C1C1E" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  plus: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1C1C1E" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  closed: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#8A8883" stroke-width="2.5" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>',
  home: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>',
  assets: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="14" rx="3"/><path d="M3 10h18M16 15h2"/></svg>',
  analysis: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  settings: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
};

// 작은 알림: 화면 가운데(가로·세로), 2초 뒤 또는 아무 데나 누르면 닫힘 (공통 규칙 15)
function toast(message) {
  const el = h("div", { class: "toast", role: "status", text: message });
  const close = () => { el.remove(); document.removeEventListener("pointerdown", close, true); };
  document.body.append(el);
  setTimeout(() => document.addEventListener("pointerdown", close, true), 0);
  setTimeout(close, 2000);
}

// 팝업: buttons = [{ label, primary, value }] → 누른 value를 돌려줌
// 창(아래 창·묻는 창)이 떠 있는 동안 뒤 화면은 스크롤되지 않게 잠금. 닫으면 보던 자리 그대로 (Tae 2026.12.23 수, 공통 규칙 26)
let lockCount = 0, lockY = 0;
function lockScroll() {
  if (lockCount++ > 0) return;
  lockY = window.scrollY;
  Object.assign(document.body.style, { position: "fixed", top: `-${lockY}px`, left: "0", right: "0", width: "100%" });
}
function unlockScroll() {
  if (lockCount === 0 || --lockCount > 0) return;
  Object.assign(document.body.style, { position: "", top: "", left: "", right: "", width: "" });
  window.scrollTo(0, lockY);
}
function ask(title, body, buttons, withX = false) {
  return new Promise((resolve) => {
    const close = (v) => { back.remove(); unlockScroll(); resolve(v); };
    const back = h("div", { class: "backdrop", role: "dialog", "aria-modal": "true" },
      h("div", { class: "dialog" + (withX ? " with-x" : "") },
        withX ? h("button", { class: "sheet-x", "aria-label": "닫기", html: ICON.close, onclick: () => close(false) }) : null,
        h("h2", { text: title }),
        body ? h("p", { text: body }) : null,
        h("div", { class: "btns" }, buttons.map((b) => h("button", { class: b.danger ? "danger" : b.primary ? "primary" : "", text: b.label, onclick: () => close(b.value) })))));
    lockScroll();
    document.body.append(back);
  });
}

// 저장하지 않은 값이 있을 때 나가기 전 묻기 (뒤로 버튼·밀어서 뒤로 같음, Tae 2026.12.22 화): "save" | "leave" | false
function askUnsaved() {
  return ask("저장하지 않은 값이 있어요.", "저장하고 나갈까요?", [{ label: "저장 안 함", value: "leave" }, { label: "저장", value: "save", primary: true }], true); // 취소는 오른쪽 위 ✕ (Tae 2026.12.22 화)
}
// 매달 입력에서 실제로 바뀐 값이 있는지 (적었다가 지웠거나 같은 금액을 다시 적은 건 바뀐 것 아님)
function monthlyChanged() {
  for (const g of buildRows(state, monthly.month, monthly.edits)) for (const k of g.kinds) for (const r of k.rows) {
    if (r.shown.source === "typed" && (r.shown.invalid || !r.entered || r.shown.value !== r.savedValue)) return true;
    const e = monthly.edits[r.asset.id];
    if (e?.ptext) { const n = parseAmountText(e.ptext), p = principalAt(r.asset, monthly.month); if (n === null || !p || p.carried || p.value !== n) return true; }
  }
  return false;
}

// ---------- 하단 탭 화면 ----------
const TABS = [["home", "홈"], ["assets", "자산"], ["analysis", "분석"], ["settings", "설정"]];
function tabbar() {
  return h("nav", { class: "tabbar" }, TABS.map(([id, label]) =>
    h("button", { class: tab === id ? "on" : "", "aria-label": label, onclick: () => { tab = id; render(); } },
      h("span", { class: "tab" }, h("span", { html: ICON[id] }), h("span", { text: label })))));
}

// ---------- 탭 화면 머리 (홈·자산·분석·설정 공통) ----------
// 기준: 제목 줄은 높이 44 고정, 안전 영역 아래 15. 제목·로고는 그 줄의 세로 가운데.
// 오른쪽 아이콘(+, 눈 등)이 생겨도 줄 높이가 같아서 제목이 움직이지 않음.
// 맨 위 버튼 줄(뒤로·편집·+·눈)과 그 아래 제목 줄. 버튼이 없어도 버튼 줄 자리를 비워 두어 제목은 늘 같은 자리.
function pageHead(title, right, left) {
  return [
    h("div", { class: "page-bar" }, h("div", { class: "pb-left" }, left || null), h("div", { class: "pb-right" }, right || null)),
    h("div", { class: "page-head" }, h("div", { class: "ph-left" }, title)),
  ];
}

// ---------- 홈 ----------
let hideAmounts = false;
try { hideAmounts = localStorage.getItem("boaz.hide") === "1"; } catch {}
let homeRange = 6; // 6 | 12 | 0(전체)
// 숨김: 보일 때와 같은 글자 수로 숫자만 •로 바꿈. 쉼표·'원' 자리가 숨기기 전과 같다 (Tae 2026.12.21 월)
const hiddenText = (n) => won(n).replace(/\d/g, "•");
const dateNoDay = (d) => d.replace(/-/g, ".");
const showWon = (n) => (hideAmounts ? hiddenText(n) : won(n));
// 숨김 글자: • 하나가 숫자 한 자리와 같은 폭이라 쉼표와 '원' 자리가 보일 때와 같다 (8자리 기준)
function mask(n) {
  return h("span", { class: "mask", "aria-label": "숨김" }, [...hiddenText(n)].map((c) => c === "•" ? h("i", {}, h("b", { text: "0" }), h("span", { text: "•" })) : c));
}
const wonNode = (n) => (hideAmounts ? mask(n) : won(n));

function homeScreen() {
  const now = thisMonth();
  const t = totals(state, now);
  const showDebt = !!state.settings?.showDebt;
  const ch = t.hasData ? change(state, now) : null;
  const eye = h("button", { class: "round-btn", "aria-label": hideAmounts ? "금액 보이기" : "금액 숨기기", html: hideAmounts ? ICON.eyeOff : ICON.eye,
    onclick: () => { hideAmounts = !hideAmounts; try { localStorage.setItem("boaz.hide", hideAmounts ? "1" : "0"); } catch {} render(); } });
  const head = pageHead(h("span", { class: "logo", text: "BOAZ" }), eye);
  const btn = h("div", { class: "home-btn" }, h("button", { class: "big-btn", onclick: () => openMonthly(now) }, h("span", { text: `${monthName(now)} 입력하기` }), h("span", { class: "arrow", text: "→" })));
  if (!t.hasData) {
    return h("div", { class: "screen tabbed" }, head,
      h("div", { class: "empty", text: "아직 기록한 자산이 없어요. 자산 탭의 +를 눌러 자산을 추가해 주세요." }),
      tabbar());
  }
  let changeLine = null;
  if (ch) {
    const up = ch.diff > 0, down = ch.diff < 0;
    const pct = ch.pctTenths === null ? "" : ` · ${(Math.abs(ch.pctTenths) / 10).toFixed(1)}%`;
    const txt = hideAmounts ? "\u00A0" : ch.diff === 0 ? `0원${pct}` : `${up ? "▲" : "▼"} ${won(Math.abs(ch.diff))}원${pct}`;
    changeLine = h("div", { class: "home-change" }, hideAmounts ? null : h("span", { class: "lb", text: `${prevName(now)}보다\u00A0 ` }), h("span", { class: "v" + (up ? " up" : down ? " down" : ""), text: txt }));
  }
  const parts = [["생활", t.life, "var(--ink)"], ["노후", t.retire, "var(--brass)"]];
  const barTotal = Math.max(0, t.life) + Math.max(0, t.retire);
  return h("div", { class: "screen tabbed fit" }, head,
    h("div", { class: "home-label" }, h("span", { text: "순자산" }), h("span", { text: monthDot(now) })),
    h("div", { class: "home-num" }, wonNode(t.net), h("small", { text: " 원" })),
    changeLine,
    !state.settings?.showDebt && state.assets.some((a) => !a.closedMonth && state.kinds.find((k) => k.id === a.kindId)?.group === "debt") ? h("div", { class: "home-debt-note", text: "숨긴 부채는 순자산에 넣지 않았어요." }) : null, // Tae 2026.12.22 화
    h("div", { class: "home-rule" }),
    homeChart(now),
    h("div", { class: "range" }, [[6, "6개월"], [12, "1년"], [0, "전체"]].map(([v, l]) =>
      h("button", { class: homeRange === v ? "on" : "", text: l, onclick: () => { homeRange = v; render(); } }))),
    h("div", { class: "home-split" },
      barTotal > 0 ? h("div", { class: "bar" }, parts.filter(([, v]) => v > 0).map(([, v, c]) => h("div", { style: `flex:${v};background:${c}` }))) : h("div", { class: "bar" }),
      h("div", { class: "cols" },
        parts.map(([l, v, c]) => h("div", { class: "col" }, h("div", { class: "k" }, h("i", { style: `background:${c}` }), l), h("div", { class: "v" }, wonNode(v), "원"))),
        showDebt ? h("div", { class: "col" }, h("div", { class: "k" }, h("i", { style: "background:var(--gray)" }), "부채"), h("div", { class: "v" }, t.debt > 0 ? wonNode(-t.debt) : wonNode(0), "원")) : null)),
    btn,
    tabbar());
}

// 순자산 선 그래프. 달마다 옅은 세로선, 마지막 달에만 점. 길게 누르면 그 달 값.
function homeChart(now) {
  const start = appStartMonth(state) || now;
  const endI = monthIndex(now);
  // 칸 수는 기간대로 고정 (6개월이면 늘 6칸). 앱 기록 시작 전 달은 빈칸으로 둠. 전체는 최소 6칸.
  const fromI = homeRange === 0 ? Math.min(monthIndex(start), endI - 5) : endI - homeRange + 1;
  const rows = monthlyTotals(state, monthString(fromI), now);
  const n = rows.length;
  const W = 300, H = 110;
  const step = W / n;
  const xs = rows.map((_, i) => step * (i + 0.5));
  const vals = rows.map((r) => r.net);
  const known = vals.filter((v) => v !== null);
  const { ticks, min: yMin, max: yMax } = axisTicks(Math.min(...known), Math.max(...known));
  const y = (v) => H * (1 - (v - yMin) / (yMax - yMin));
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("class", "chart");
  const add = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); svg.append(e); return e; };
  const dense = n > 12;
  // 옅은 칸선: 세로축 눈금마다 가로선, 달마다 세로선 (12칸 이하). 축(왼쪽 세로선·맨 아래 가로선)만 진하게
  ticks.forEach((v) => { if (v !== yMin) add("line", { x1: 0, x2: W, y1: y(v), y2: y(v), stroke: "#E8E6E1" }); });
  if (!dense) xs.forEach((x) => add("line", { x1: x, x2: x, y1: 0, y2: H, stroke: "#E8E6E1" }));
  add("line", { x1: 0.5, x2: 0.5, y1: 0, y2: H, stroke: "#8A8883" });
  add("line", { x1: 0, x2: W, y1: H - 0.5, y2: H - 0.5, stroke: "#8A8883" });
  // 세로축 글씨: 첫 글자를 위 구분선 시작(x 25)에 맞추고 그래프는 가장 긴 글씨 오른쪽부터 (Tae 2026.12.22 화)
  const yLabels = h("div", { class: "chart-y" },
    ticks.map((v) => h("span", { class: "sz", text: axisLabel(v) })), // 열 너비만 잡는 보이지 않는 글씨 (숨기기를 켜도 그래프가 옆으로 안 움직이게)
    ticks.map((v) => h("span", { class: "lbl", style: `top:${((y(v) / H) * 100).toFixed(3)}%`, text: hideAmounts ? "" : axisLabel(v) })));
  let d = "", prev = null;
  rows.forEach((r, i) => {
    if (r.net === null) { prev = null; return; }
    const X = xs[i], Y = y(r.net);
    if (prev === null) d += `M${X.toFixed(1)},${Y.toFixed(1)}`;
    else { const mx = ((prev[0] + X) / 2).toFixed(1); d += ` C${mx},${prev[1].toFixed(1)} ${mx},${Y.toFixed(1)} ${X.toFixed(1)},${Y.toFixed(1)}`; }
    prev = [X, Y];
  });
  add("path", { d, fill: "none", stroke: "#1C1C1E", "stroke-width": 1.5 });
  const last = rows[n - 1];
  if (last.net !== null) add("circle", { cx: xs[n - 1], cy: y(last.net), r: 4, fill: "#A68A5B" });
  // 길게 누르기
  const guide = add("line", { y1: 0, y2: H, stroke: "#8A8883", "stroke-dasharray": "3 3", visibility: "hidden" });
  const dot = add("circle", { r: 4, fill: "#1C1C1E", visibility: "hidden" });
  const tip = h("div", { class: "chart-tip hidden" });
  const plot = h("div", { class: "chart-plot" }, svg, tip);
  // 달 글씨: 6개 이하가 되게 건너뜀
  const every = Math.ceil(n / 6);
  const labels = h("div", { class: "chart-months" }, rows.map((r, i) => {
    const show = (n - 1 - i) % every === 0;
    const lb = r.month.slice(5) === "01" || i === 0 && r.month.slice(0, 4) !== now.slice(0, 4) ? `${r.month.slice(2, 4)}.${Number(r.month.slice(5))}월` : `${Number(r.month.slice(5))}월`;
    return h("span", { text: show ? lb : "" });
  }));
  const wrap = h("div", { class: "chart-wrap" }, yLabels, plot, labels);
  let timer = null, active = false;
  const pick = (clientX) => {
    const rect = svg.getBoundingClientRect();
    const rx = ((clientX - rect.left) / rect.width) * W;
    let i = Math.min(n - 1, Math.max(0, Math.floor(rx / step)));
    const r = rows[i];
    if (r.net === null) { guide.setAttribute("visibility", "hidden"); dot.setAttribute("visibility", "hidden"); tip.classList.add("hidden"); return; }
    guide.setAttribute("x1", xs[i]); guide.setAttribute("x2", xs[i]); guide.setAttribute("visibility", "visible");
    dot.setAttribute("cx", xs[i]); dot.setAttribute("cy", y(r.net)); dot.setAttribute("visibility", "visible");
    tip.textContent = `${monthDot(r.month)} · ${showWon(r.net)} 원`;
    tip.classList.remove("hidden");
    const px = (xs[i] / W) * rect.width;
    const tw = tip.offsetWidth;
    tip.style.left = `${Math.min(Math.max(0, px - tw / 2), rect.width - tw)}px`;
  };
  const end = () => { clearTimeout(timer); active = false; guide.setAttribute("visibility", "hidden"); dot.setAttribute("visibility", "hidden"); tip.classList.add("hidden"); };
  // 누르는 영역: 그래프 위아래로 넓힘(.home-chart 전체), 손가락이 조금(12) 움직여도 길게 누르기로 봄 (Tae 2026.12.22 화)
  let t0 = null;
  const area = h("div", { class: "home-chart" }, wrap);
  area.addEventListener("touchstart", (e) => { const x = e.touches[0].clientX; t0 = { x, y: e.touches[0].clientY }; timer = setTimeout(() => { active = true; pick(x); }, 250); }, { passive: true });
  area.addEventListener("touchmove", (e) => {
    const t = e.touches[0];
    if (active) { e.preventDefault(); pick(t.clientX); }
    else if (t0 && Math.hypot(t.clientX - t0.x, t.clientY - t0.y) > 12) clearTimeout(timer);
  }, { passive: false });
  area.addEventListener("touchend", end); area.addEventListener("touchcancel", end);
  area.addEventListener("mousedown", (e) => { active = true; pick(e.clientX); });
  area.addEventListener("mousemove", (e) => { if (active) pick(e.clientX); });
  window.addEventListener("mouseup", () => { if (active) end(); });
  return area;
}

function placeholder(title) {
  return h("div", { class: "screen tabbed" }, pageHead(h("span", { class: "t", text: title })), h("div", { class: "empty", text: "다음 순서에 만들어요." }), tabbar());
}

// ---------- 날짜 고르기 창 (F 시안 느낌: 선 목록·먹색 선택·황동 오늘) ----------
// value: "YYYY-MM-DD" | null, max: 고를 수 있는 마지막 날 | null, done(v): 선택(v) 또는 지우기(null)
function openDatePicker(value, max, done) {
  const today = todayStr();
  let view = (value || today).slice(0, 7); // 보고 있는 달
  let mode = "days"; // days | years | months
  const body = h("div", { class: "cal" });
  const ym = (s) => [Number(s.slice(0, 4)), Number(s.slice(5, 7))];
  const pad = (n) => String(n).padStart(2, "0");
  const maxYm = max ? max.slice(0, 7) : null;
  const clamp = (v) => (maxYm && v > maxYm ? maxYm : v);
  const shift = (n) => { const [y, m] = ym(view); const d = new Date(y, m - 1 + n, 1); const nv = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; if (maxYm && nv > maxYm) return; view = nv; draw(); };
  let yearPage = null; // 연도 고르기에서 보이는 첫 해 (12년씩)
  let close;
  function draw() {
    body.textContent = "";
    const [y, m] = ym(view);
    // 제목: 연도와 달을 따로 누름 (연도 → 연도 고르기, 달 → 1~12월). 화살표는 각자 옆에 (공통 규칙 33)
    const part = (label, which, cls) => h("button", { class: cls + (mode === which ? " on" : ""), "aria-label": which === "years" ? "연도 선택" : "달 선택",
      onclick: () => { mode = mode === which ? "days" : which; if (mode === "years") yearPage = maxYm ? Math.min(y - 5, Number(maxYm.slice(0, 4)) - 11) : y - 5; draw(); } },
      label, h("span", { class: "chev" + (mode === which ? " up" : ""), html: ICON.chev }));
    let prev = null, next = null, nextOff = false;
    if (mode === "days") { prev = () => shift(-1); next = () => shift(1); nextOff = !!(maxYm && view >= maxYm); }
    if (mode === "years") { prev = () => { yearPage -= 12; draw(); }; next = () => { yearPage += 12; draw(); }; nextOff = !!(maxYm && yearPage + 12 > Number(maxYm.slice(0, 4))); }
    const hide = mode === "months" ? " gone" : "";
    // 위 줄: 연도. 아래 줄: ‹ 달 › (달은 달력 가운데, Tae 2026.12.21 월)
    body.append(h("div", { class: "cal-yrow" }, part(`${y}년`, "years", "cal-year")));
    body.append(h("div", { class: "cal-head" },
      h("button", { class: "icon-btn" + hide, "aria-label": "이전", html: ICON.prev, disabled: !prev, onclick: () => prev?.() }),
      part(`${m}월`, "months", "cal-title"),
      h("button", { class: "icon-btn" + hide, "aria-label": "다음", html: ICON.next2, disabled: nextOff || !next, onclick: () => next?.() })));
    if (mode === "days") {
      body.append(h("div", { class: "cal-week" }, ["일", "월", "화", "수", "목", "금", "토"].map((w) => h("span", { text: w }))));
      const first = new Date(y, m - 1, 1).getDay(), days = new Date(y, m, 0).getDate();
      const cells = [];
      for (let i = 0; i < first; i++) cells.push(h("span"));
      for (let d = 1; d <= days; d++) {
        const ds = `${y}-${pad(m)}-${pad(d)}`;
        const off = max && ds > max;
        cells.push(h("button", { class: "cal-day" + (ds === value ? " sel" : "") + (ds === today ? " today" : ""), disabled: off, text: String(d),
          onclick: () => { close(); done(ds); } }));
      }
      while (cells.length < 42) cells.push(h("span"));
      body.append(h("div", { class: "cal-grid" }, cells));
    } else if (mode === "years") {
      body.append(h("div", { class: "cal-months" }, Array.from({ length: 12 }, (_, i) => {
        const yy = yearPage + i;
        const off = !!(maxYm && `${yy}-01` > maxYm) || yy < 1970 || yy > 2100;
        return h("button", { class: "cal-mon" + (yy === y ? " sel" : ""), disabled: off, text: `${yy}년`, onclick: () => { view = clamp(`${yy}-${pad(m)}`); mode = "days"; draw(); } });
      })));
    } else {
      body.append(h("div", { class: "cal-months" }, Array.from({ length: 12 }, (_, i) => {
        const v = `${y}-${pad(i + 1)}`;
        return h("button", { class: "cal-mon" + (v === view ? " sel" : ""), disabled: !!(maxYm && v > maxYm), text: `${i + 1}월`, onclick: () => { view = v; mode = "days"; draw(); } });
      })));
    }
  body.append(h("div", { class: "cal-foot" },
      h("button", { class: "text-btn", text: "삭제", onclick: () => { close(); done(null); } }),
      h("button", { class: "text-btn", text: "오늘", onclick: () => { if (max && today > max) return; close(); done(today); } })));
  }
  // 좌우로 밀면 이전·다음 달 (공통 규칙 34번)
  let x0 = null;
  body.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  body.addEventListener("touchend", (e) => { if (x0 === null || mode !== "days") return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 50) shift(dx < 0 ? 1 : -1); });
  draw();
  close = openSheet(() => [body]);
}

// ---------- 설정 ----------
const KEEP_BEFORE = "boaz.beforeRestore.v1";
function saveSettings(patch) {
  const next = { ...state, settings: { ...(state.settings || {}), ...patch } };
  saveState(next, storage);
  state = next;
}
function sw(on, label, onclick, disabled) {
  return h("button", { class: "sw", "aria-pressed": on ? "true" : "false", "aria-label": label, disabled: !!disabled, onclick });
}
function srow(label, sub, right, opts = {}) {
  const lbl = h("span", { class: "lbl" }, h("span", { text: label }), sub ? h("span", { class: "small", text: sub }) : null);
  return opts.onclick
    ? h("button", { class: "srow" + (opts.danger ? " danger" : ""), onclick: opts.onclick }, lbl, right === undefined ? h("span", { html: ICON.next }) : right)
    : h("div", { class: "srow" }, lbl, right);
}
function sgroup(no, title, rows) {
  return h("section", { class: "group" },
    h("div", { class: "group-head" }, h("span", { class: "group-no", text: no }), h("span", { class: "group-name", text: title })), rows);
}

// 묶음·순서·문구는 Weighly 설정을 기준으로 한다 (기록 · 알림 · 보안 · 데이터 · 앱)
// 순자산에 넣을 자산 한곳에서 관리 (설정 > 기록). 바꾸면 바로 저장
let subScreen = null;
function includedScreen() {
  const now = thisMonth();
  const kindById = new Map(state.kinds.map((k) => [k.id, k]));
  const open = state.assets.filter((a) => !a.closedMonth);
  const toggle = (a) => { try { const next = setIncluded(state, { [a.id]: a.excluded === true }); saveState(next, storage); state = next; render(); } catch { toast("저장하지 못했어요."); } };
  let no = 0;
  return h("div", { class: "screen" },
    pageHead(h("span", { class: "t", text: "순자산에 넣을 자산" }), null,
      h("button", { class: "back-link", "aria-label": "설정으로 돌아가기", onclick: () => { subScreen = null; render(); } }, h("span", { html: ICON.back }), h("span", { text: "설정" }))),
    h("div", { class: "desc", text: "끄면 그 자산은 순자산·합계·그래프에서 빠져요. 지난 달 합계도 같이 바뀌고, 기록은 지우지 않아요." }),
    open.length === 0 ? h("div", { class: "empty", text: "아직 추가한 자산이 없어요." }) : null,
    ["life", "retire", "debt"].map((g) => {
      const list = open.filter((a) => kindById.get(a.kindId)?.group === g);
      if (!list.length) return null;
      return sgroup(String(++no).padStart(2, "0"), GROUP_NAME[g], list.map((a) => {
        const v = value(a, now);
        return srow(a.name, `${kindById.get(a.kindId).name}${v ? ` · ${hideAmounts ? hiddenText(v.value) : won(v.value)}원` : ""}`, sw(a.excluded !== true, `${a.name} 순자산에 넣기`, () => toggle(a)));
      }));
    }));
}

function settingsScreen() {
  const st = state.settings || {};
  const hasBefore = (() => { try { return storage.getItem(KEEP_BEFORE) !== null; } catch { return false; } })();
  return h("div", { class: "screen tabbed" },
    pageHead(h("span", { class: "t", text: "설정" })),
    sgroup("01", "기록", [
      srow("부채 보이기", "대출처럼 갚아야 할 금액을 순자산에서 빼요.", sw(!!st.showDebt, "부채 보이기", toggleDebt)),
      srow("순자산에 넣을 자산", `${state.assets.filter((a) => !a.closedMonth).length}개 중 ${state.assets.filter((a) => !a.closedMonth && a.excluded !== true).length}개를 넣고 있어요.`, undefined, { onclick: () => { subScreen = "included"; render(); window.scrollTo(0, 0); } }),
    ]),
    sgroup("02", "알림", [
      srow("매달 입력 알림", "아이폰 앱 버전에서 지원할 예정이에요.", sw(false, "매달 입력 알림", null, true)),
      srow("백업 알림", "마지막 백업 후 30일이 지나면 알려 줘요.", sw(st.bkNag !== false, "백업 알림", () => { saveSettings({ bkNag: st.bkNag === false }); render(); })),
    ]),
    sgroup("03", "보안", [
      srow("앱 잠금", "아이폰 앱 버전에서 지원할 예정이에요.", sw(false, "앱 잠금", null, true)),
      srow("금액 숨기기", null, sw(hideAmounts, "금액 숨기기", () => { hideAmounts = !hideAmounts; try { localStorage.setItem("boaz.hide", hideAmounts ? "1" : "0"); } catch {} render(); })),
    ]),
    sgroup("04", "데이터", [
      srow("엑셀로 내보내기", null, undefined, { onclick: exportCsv }),
      srow("백업 파일 만들기", st.lastBackup ? `마지막 백업 ${dateKo(st.lastBackup)}` : null, undefined, { onclick: exportBackup }),
      srow("백업 불러오기", null, undefined, { onclick: openImport }),
      hasBefore ? srow("불러오기 전으로 되돌리기", null, undefined, { onclick: undoRestore }) : null,
      srow("모든 기록 삭제", null, null, { onclick: clearAll, danger: true }),
    ]),
    h("p", { class: "gnote", text: "기록은 이 기기에만 있어요. 기기를 바꾸기 전에 꼭 백업해 두세요. 백업 파일에는 실제 자산 금액이 들어 있으니 다른 사람에게 보내지 마세요." }),
    sgroup("05", "앱", [
      srow("버전", null, h("span", { class: "sval ver" }, `ver ${VERSION}`)),
      srow("평가하기", "앱스토어에 출시하면 열려요.", null),
      srow("문의하기", null, undefined, { onclick: openContact }),
      srow("오픈소스 라이선스", null, undefined, { onclick: openLicenses }),
    ]),
    h("p", { class: "copy", text: "© 2026 euntae studio. All rights reserved." }),
    tabbar());
}

function openContact() {
  const addr = "euntaestudio@gmail.com";
  openSheet(() => [
    h("div", { class: "q", text: "문의하기" }),
    h("p", { class: "sdesc", text: "문의, 오류 제보, 기능 제안을 보내 주세요." }),
    h("div", { class: "addr" }, h("span", { class: "sel", text: addr }),
      h("button", { class: "text-btn", text: "복사", onclick: async () => { try { await navigator.clipboard.writeText(addr); toast("복사했어요."); } catch { toast("복사하지 못했어요. 주소를 길게 눌러 복사해 주세요."); } } })),
    h("a", { class: "big-btn", href: `mailto:${addr}?subject=${encodeURIComponent("보아스 문의")}`, style: "text-decoration:none" }, h("span", { text: "메일 보내기" }), h("span", { class: "arrow", text: "→" })),
  ]);
}

async function toggleDebt() {
  const on = !state.settings?.showDebt;
  const ok = await ask(on ? "부채를 보이게 할까요?" : "부채를 숨길까요?", "지난 기록의 순자산도 바뀌어요.", [{ label: "취소", value: false }, { label: "확인", value: true, primary: true }]);
  if (!ok) return;
  saveSettings({ showDebt: on });
  render();
}

const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
function download(name, text, type) {
  try {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  } catch {}
}

// 아래에서 올라오는 창 (손잡이를 잡고 내리면 닫힘)
// strict: 바깥을 누르거나 아래로 끌어도 안 닫히고 오른쪽 위 ✕로만 닫힘 (만기 알림처럼 꼭 답해야 하는 창, Tae 2026.12.22 화)

// 창이 화면(키보드가 뜨면 키보드 위 보이는 곳)보다 길면 창 안에서 스크롤 (Tae 2026.12.24 목: 외화 통장 달 금액 고치기에서 창이 아래로 밀리고 위로 안 올라가던 것)
// 키보드가 뜨면 창 아래 끝을 키보드 위에 붙이고, 창 높이를 보이는 곳 안으로 줄임. 입력 중인 칸은 창 안에서 보이게 옮김
function fitSheet(sheet) {
  const vv = window.visualViewport;
  if (!vv) return () => {};
  const fit = () => {
    const covered = Math.max(0, window.innerHeight - (vv.offsetTop + vv.height));
    sheet.style.bottom = covered > 1 ? `${covered}px` : "";
    sheet.style.maxHeight = covered > 1 ? `${Math.max(200, vv.height - 20)}px` : "";
    const f = document.activeElement;
    if (covered > 1 && f && sheet.contains(f) && f.matches("input, textarea")) f.scrollIntoView({ block: "nearest" });
  };
  vv.addEventListener("resize", fit); vv.addEventListener("scroll", fit);
  return () => { vv.removeEventListener("resize", fit); vv.removeEventListener("scroll", fit); };
}
// 아래로 끌어 닫기: 창 안이 맨 위로 스크롤된 상태에서 아래로 끌 때만 (창 안을 스크롤하는 중에는 창이 따라 내려가지 않음)
function dragClose(sheet, close, skip) {
  let y0 = null;
  sheet.addEventListener("touchstart", (e) => { if (skip?.(e) || sheet.scrollTop > 0) { y0 = null; return; } y0 = e.touches[0].clientY; }, { passive: true });
  sheet.addEventListener("touchmove", (e) => { if (y0 === null) return; if (sheet.scrollTop > 0) { y0 = null; sheet.style.transform = ""; return; } sheet.style.transform = `translateY(${Math.max(0, e.touches[0].clientY - y0)}px)`; }, { passive: true });
  sheet.addEventListener("touchend", (e) => { if (y0 === null) return; const dy = e.changedTouches[0].clientY - y0; y0 = null; if (dy > 80) close(); else sheet.style.transform = ""; });
}
function openSheet(children, onClose, strict = false) {
  let closed = false, unfit = () => {};
  const close = () => { if (closed) return; closed = true; unfit(); back.remove(); sheet.remove(); unlockScroll(); onClose?.(); };
  lockScroll();
  const back = h("div", { class: "sheet-back", onclick: () => { if (!strict) close(); } });
  const sheet = h("div", { class: "sheet" + (strict ? " strict" : ""), role: "dialog", "aria-modal": "true" },
    strict ? h("button", { class: "sheet-x", "aria-label": "닫기", html: ICON.close, onclick: () => close() }) : h("div", { class: "handle" }), children(close));
  unfit = fitSheet(sheet);
  if (strict) { document.body.append(back, sheet); return close; }
  dragClose(sheet, close, (e) => e.target.closest("textarea"));
  document.body.append(back, sheet);
  return close;
}

// 다운로드 뒤 안내 창 (Weighly와 같은 흐름: 확인 + '파일이 안 보이나요?' → 글자 복사)
function savedSheet(title, help, text) {
  openSheet((close) => {
    const box = h("div", { class: "exbox hidden" },
      h("p", { class: "sdesc", text: help }),
      h("textarea", { readonly: true, "aria-label": title, text }),
      h("button", { class: "big-btn", onclick: async () => { try { await navigator.clipboard.writeText(text); toast("복사했어요."); } catch { toast("복사하지 못했어요. 글자를 길게 눌러 복사해 주세요."); } } }, h("span", { text: "복사" }), h("span", { class: "arrow", text: "→" })));
    box.querySelector("textarea").value = text;
    return [
      h("div", { class: "q", text: title }),
      h("p", { class: "sdesc", text: "파일 앱 > 다운로드 폴더에서 확인해 주세요." }),
      h("button", { class: "big-btn", style: "margin-top:25px", onclick: close }, h("span", { text: "확인" }), h("span", { class: "arrow", text: "→" })),
      h("button", { class: "text-btn center", text: "파일이 안 보이나요?", onclick: (e) => { box.classList.remove("hidden"); e.target.remove(); } }),
      box,
    ];
  });
}

function exportCsv() {
  let text;
  try { text = makeCsv(state, thisMonth()); } catch { toast("엑셀 파일을 만들지 못했어요."); return; }
  download(csvFileName(new Date()), text, "text/csv;charset=utf-8");
  savedSheet("엑셀 파일을 만들었어요", "아래 내용을 복사해 메모 앱 등에 붙여 두세요.", text);
}

function exportBackup() {
  let text;
  try { text = makeBackup(state, new Date()); } catch { toast("백업 파일을 만들지 못했어요. 기록은 그대로예요."); return; }
  download(backupFileName(new Date()), text, "application/json");
  try { saveSettings({ lastBackup: todayStr(), bkSnooze: null, bkYearSnooze: null }); } catch {}
  savedSheet("백업 파일을 만들었어요", "아래 내용을 복사해 메모 앱 등에 붙여 두세요. 백업 불러오기에 붙여 넣으면 기록을 되살릴 수 있어요.", text);
  render();
}

const READ_ERR = {
  tooLarge: "파일이 너무 커요. 보아스 백업 파일인지 확인해 주세요.",
  notJson: "백업 파일을 읽지 못했어요.",
  notBoaz: "보아스 백업 파일이 아니에요.",
  newerFormat: "새 버전의 보아스 파일이에요. 앱을 새로 고친 뒤 불러와 주세요.",
  brokenData: "파일 안의 기록이 깨져 있어요. 다른 백업 파일을 선택해 주세요.",
  checkMismatch: "합계가 맞지 않는 파일이라 불러오지 않았어요.",
};

function openImport() {
  openSheet((close) => {
    const err = h("p", { class: "err hidden" });
    const ta = h("textarea", { "aria-label": "백업 내용", placeholder: "{ ... }" });
    const file = h("input", { type: "file", accept: ".json,application/json,text/plain", class: "hidden", onchange: (e) => {
      const f = e.target.files[0]; if (!f) return;
      const rd = new FileReader(); rd.onload = () => { ta.value = rd.result; }; rd.readAsText(f);
    } });
    return [
      h("div", { class: "q", text: "백업 불러오기" }),
      h("p", { class: "sdesc", text: "백업 파일을 선택하거나, 백업 내용을 붙여 넣어 주세요." }),
      h("button", { class: "line-btn", text: "파일 선택", onclick: () => file.click() }), file,
      ta, err,
      h("button", { class: "big-btn", onclick: () => doImport(ta.value, err, close) }, h("span", { text: "불러오기" }), h("span", { class: "arrow", text: "→" })),
    ];
  });
}

async function doImport(text, err, close) {
  const r = readBackup(text);
  if (!r.ok) { err.textContent = READ_ERR[r.reason] || READ_ERR.notJson; err.classList.remove("hidden"); return; }
  err.classList.add("hidden");
  let body = "지금 기록은 이 백업으로 바뀌어요. 불러오기 전 기록은 설정에서 되돌릴 수 있어요.";
  const made = r.exported ? new Date(r.exported) : null;
  const madeKo = made && !isNaN(made) ? `${made.getFullYear()}년 ${made.getMonth() + 1}월 ${made.getDate()}일` : null;
  const cur = (() => { try { return recordRange(state); } catch { return null; } })();
  let lost = null;
  if (cur && r.lastMonth && monthIndex(cur.to) > monthIndex(r.lastMonth)) {
    const a = monthString(monthIndex(r.lastMonth) + 1), b = cur.to;
    lost = a === b ? monthNear(a, thisMonth()) : `${monthNear(a, thisMonth())}~${monthNear(b, thisMonth())}`;
  }
  if (madeKo) body = `이 백업은 ${madeKo}에 만들었어요. ` + (lost ? `지금 기록의 ${lost} 금액은 사라져요. ` : "") + "불러오기 전 기록은 설정에서 되돌릴 수 있어요.";
  const ok = await ask("이 백업을 불러올까요?", body, [{ label: "취소", value: false }, { label: "불러오기", value: true, primary: true }]);
  if (!ok) return;
  try {
    keepBeforeRestore(storage);
    const imported = withDefaultKinds(r.state); // 예전 백업에는 외화 통장 종류가 없을 수 있음
    saveState(imported, storage);
    state = imported;
  } catch { ask("불러오지 못했어요.", "지금 기록은 그대로예요.", [{ label: "확인", value: true, primary: true }]); return; }
  close(); render(); toast("백업을 불러왔어요.");
}

async function undoRestore() {
  let before;
  try { before = upgradeFx(withDefaultKinds(JSON.parse(storage.getItem(KEEP_BEFORE)))); } catch { before = null; }
  if (!before) { toast("되돌릴 기록이 없어요."); return; }
  const ok = await ask("불러오기 전으로 되돌릴까요?", "지금 기록은 백업을 불러오기 전 기록으로 바뀌어요.", [{ label: "취소", value: false }, { label: "되돌리기", value: true, primary: true }]);
  if (!ok) return;
  try { saveState(before, storage); state = before; storage.removeItem(KEEP_BEFORE); }
  catch { ask("되돌리지 못했어요.", "지금 기록은 그대로예요.", [{ label: "확인", value: true, primary: true }]); return; }
  render(); toast("불러오기 전으로 되돌렸어요.");
}

async function clearAll() {
  const ok = await ask("모든 기록을 삭제할까요?", "자산과 금액 기록이 모두 삭제되고, 되돌릴 수 없어요. 설정은 그대로 남아요.", [{ label: "취소", value: false }, { label: "삭제", value: true, danger: true }]);
  if (!ok) return;
  const next = { ...emptyState(), settings: { ...emptyState().settings, ...(state.settings || {}) } };
  try { saveState(next, storage); state = next; storage.removeItem(KEEP_BEFORE); }
  catch { ask("삭제하지 못했어요.", "지금 기록은 그대로예요.", [{ label: "확인", value: true, primary: true }]); return; }
  render(); toast("모든 기록을 삭제했어요.");
}

function openLicenses() {
  openSheet(() => [
    h("div", { class: "q", text: "오픈소스 라이선스" }),
    h("p", { class: "sdesc", text: "보아스는 Pretendard 글꼴을 써요. 이 글꼴은 SIL Open Font License 1.1을 따라요. Copyright (c) 2021, Kil Hyung-jin." }),
    h("a", { class: "text-btn", href: "fonts/OFL.txt", target: "_blank", rel: "noopener", text: "라이선스 전문 보기" }),
  ]);
}

// 앱을 열 때 백업 알림 (Weighly와 같은 규칙: 30일, 알림을 꺼도 1년이면 한 번 더)
const addDaysStr = (s, n) => { const [y, m, d] = s.split("-").map(Number); const x = new Date(y, m - 1, d + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
const daysBetween = (a, b) => { const p = (s) => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((p(b) - p(a)) / 86400000); };
async function checkBackupNag() {
  if (demo || !state.assets.length) return;
  const st = state.settings || {}, tk = todayStr();
  if (!st.bkFrom) { try { saveSettings({ bkFrom: tk }); } catch {} return; }
  const days = daysBetween(st.lastBackup || st.bkFrom, tk);
  if (days >= 365 && !(st.bkYearSnooze && st.bkYearSnooze > tk)) {
    const v = await ask("1년 동안 백업하지 않았어요.", "마지막 백업 후 1년이 지났어요. 기록을 잃지 않도록 백업 파일을 만들어 두세요.", [{ label: "30일 뒤 다시 알림", value: false }, { label: "지금 백업", value: true, primary: true }]);
    if (v) exportBackup(); else try { saveSettings({ bkYearSnooze: addDaysStr(tk, 30) }); } catch {}
    return;
  }
  if (st.bkNag === false || days < 30 || (st.bkSnooze && st.bkSnooze > tk)) return;
  const v = await ask("백업할 때가 됐어요.", "마지막 백업 후 30일이 지났어요. 백업 파일은 ‘다운로드’ 폴더에 두고, 새로 백업하면 예전 파일은 지워 주세요.", [{ label: "30일 뒤 다시 알림", value: false }, { label: "지금 백업", value: true, primary: true }]);
  if (v) exportBackup(); else try { saveSettings({ bkSnooze: addDaysStr(tk, 30) }); } catch {}
}

// ---------- 만기 알림 (앱을 열 때, 만기일이 지난 자산을 하나씩) ----------
const eunNeun = (w) => (iGa(w) === "이" ? "은" : "는");
const eulReul = (w) => (iGa(w) === "이" ? "을" : "를"); // 받침 있으면 을, 없으면 를
function amountRow(label, initial) {
  const kor = h("div", { class: "kor kw", text: korOf(initial) });
  const input = h("input", { type: "text", inputmode: "numeric", autocomplete: "off", "aria-label": label, value: initial, placeholder: "0", maxlength: 17,
    oninput: (e) => { e.target.value = groupDigits(e.target.value); kor.textContent = korOf(e.target.value); } });
  return { input, el: h("div", { class: "frow" }, h("div", { class: "line" }, h("span", { class: "lb", text: label }), h("div", { class: "field" }, input, unit("u18"))), kor) };
}
// 원금 + 이자(세후) 두 칸과 합계 줄. 합계가 받은 금액·재예치한 금액
function principalInterest(curText, totalLabel) {
  const p = amountRow("원금", curText), i = amountRow("이자 (세후)", "");
  const sumV = h("span", { class: "v" });
  const sum = h("div", { class: "sum-line" }, h("span", { class: "lb", text: totalLabel }), sumV);
  const read = () => { const a = parseAmountText(p.input.value || "0"), b = parseAmountText(i.input.value || "0"); return a === null || b === null ? null : a + b; };
  const draw = () => { const v = read(); sumV.replaceChildren(v === null ? "숫자를 확인해 주세요" : won(v), v === null ? "" : unit("u18")); }; // '원'은 위 칸의 '원'과 같은 자리
  p.input.addEventListener("input", draw); i.input.addEventListener("input", draw); draw();
  return { els: [p.el, i.el, sum], read };
}
const strictSheet = (build) => sheetDone(build, true); // 만기 알림 창들
function sheetDone(build, strict = false) {
  return new Promise((resolve) => { let result = null; openSheet((close) => build((v) => { result = v; close(); }), () => resolve(result), strict); });
}
async function checkMaturities() {
  if (demo) return;
  const asked = new Set();
  for (;;) {
    const today = todayStr(), month = thisMonth();
    const a = dueMaturities(state, today).find((x) => !asked.has(x.id));
    if (!a) return;
    asked.add(a.id);
    await maturityFlow(a, today, month);
  }
}
async function maturityFlow(a, today, month) {
  const kind = state.kinds.find((k) => k.id === a.kindId);
  const cur = value(a, month);
  const curText = cur ? groupDigits(String(cur.value)) : "";
  const pick = await strictSheet((done) => [
    h("div", { class: "meta", text: `만기일 ${dateKo(a.maturity)} · ${kind.name}` }),
    h("div", { class: "q" }, `${a.name}${iGa(a.name)} 만기되었어요.`, h("br"), "만기 금액은 어떻게 처리했나요?"),
    h("button", { class: "choice", onclick: () => done("receive") },
      h("span", { class: "top" }, h("span", { text: "입출금 통장으로 받았어요" }), h("span", { class: "ar", text: "→" })),
      h("span", { class: "d", text: `받은 통장에 금액을 더하고, 이 ${kind.name}${eunNeun(kind.name)} 정리해요.` })),
    h("button", { class: "choice", onclick: () => done("reinvest") },
      h("span", { class: "top" }, h("span", { text: "재예치했어요" }), h("span", { class: "ar", text: "→" })),
      h("span", { class: "d", text: "재예치한 금액과 새 만기일만 수정해요." })),
    h("button", { class: "choice", onclick: () => done("later") },
      h("span", { class: "top" }, h("span", { text: "아직 해지하지 않았어요" }), h("span", { class: "ar", text: "→" })),
      h("span", { class: "d", text: "다음 달에 다시 알려 드릴게요." })),
  ]);
  if (pick === "later") { try { commitState(remindNextMonth(state, a.id, month), "다음 달에 다시 알려 드릴게요."); } catch { toast("저장하지 못했어요."); } return; }
  if (pick === "receive") {
    const banks = receivingBanks(state, month);
    if (!banks.length) { await ask("받을 통장이 없어요.", "자산 탭에서 입출금 통장을 먼저 추가해 주세요. 다음에 앱을 열면 다시 물어볼게요.", [{ label: "확인", value: true, primary: true }]); return; }
    let sel = banks[0].id;
    const amt = principalInterest(curText, "받은 금액");
    const err = h("p", { class: "err hidden" });
    const list = h("div", { class: "bank-list" });
    const drawList = () => list.replaceChildren(...banks.map((b) => h("button", { class: "bank-opt" + (b.id === sel ? " on" : ""), "aria-pressed": String(b.id === sel), onclick: () => { sel = b.id; drawList(); } },
      h("span", { class: "nm", text: b.name }), h("span", { class: "ck", text: b.id === sel ? "✓" : "" }))));
    drawList();
    await strictSheet((done) => [
      h("div", { class: "meta", text: `${a.name} · 만기일 ${dateKo(a.maturity)}` }),
      h("div", { class: "q", text: "어느 통장으로 받았나요?" }),
      list, ...amt.els, err,
      h("button", { class: "big-btn", onclick: () => {
        const v = amt.read();
        if (!v) { err.textContent = "받은 금액을 적어 주세요."; err.classList.remove("hidden"); return; }
        try { commitState(receiveMaturity(state, a.id, sel, v, month), `${a.name}${eunNeun(a.name)} 정리하고 통장에 더했어요.`); done(true); }
        catch (e) { err.textContent = String(e.message).includes("이번 달 시작") ? "이번 달에 추가한 자산이라 정리할 수 없어요. 편집에서 삭제해 주세요." : "저장하지 못했어요. 금액을 확인해 주세요."; err.classList.remove("hidden"); }
      } }, h("span", { text: "저장" }), h("span", { class: "arrow", text: "→" })),
    ]);
    return;
  }
  if (pick === "reinvest") {
    const amt = principalInterest(curText, "재예치한 금액");
    let newDate = "";
    const shown = h("span", { class: "shown ph", text: "선택" });
    const dateRow = h("div", { class: "frow" }, h("div", { class: "line" }, h("span", { class: "lb", text: "새 만기일" }),
      h("div", { class: "field" }, shown, h("button", { class: "date-btn", "aria-label": "새 만기일", onclick: () => openDatePicker(newDate || null, null, (v) => { newDate = v || ""; shown.textContent = v ? dateNoDay(v) : "선택"; shown.classList.toggle("ph", !v); }) }))));
    const err = h("p", { class: "err hidden" });
    await strictSheet((done) => [
      h("div", { class: "meta", text: `${a.name} · 만기일 ${dateKo(a.maturity)}` }),
      h("div", { class: "q", text: "재예치한 금액과 새 만기일" }),
      ...amt.els, dateRow, err,
      h("button", { class: "big-btn", onclick: () => {
        const v = amt.read();
        if (!v) { err.textContent = "재예치한 금액을 적어 주세요."; err.classList.remove("hidden"); return; }
        if (!newDate || newDate <= today) { err.textContent = "새 만기일은 오늘 이후로 선택해 주세요."; err.classList.remove("hidden"); return; }
        try { commitState(reinvestMaturity(state, a.id, v, newDate, month, today), "재예치한 금액과 새 만기일을 저장했어요."); done(true); }
        catch { err.textContent = "저장하지 못했어요. 금액을 확인해 주세요."; err.classList.remove("hidden"); }
      } }, h("span", { text: "저장" }), h("span", { class: "arrow", text: "→" })),
    ]);
  }
}
function commitState(next, message) {
  saveState(next, storage); state = next; render(); if (message) toast(message);
}

// ---------- 매달 입력 ----------
let monthly = null; // { month, edits, collapsed }

async function openMonthly(month) {
  if (month === thisMonth() && prevMonthMissing(state, month)) {
    const pm = prevMonth(month);
    const pick = await ask(`${monthName(pm)}을 아직 안 적었어요.`, "어느 달을 적을까요?", [
      { label: monthName(pm), value: pm }, { label: monthName(month), value: month, primary: true }]);
    month = pick;
  }
  monthly = { month, edits: {}, collapsed: new Set() };
  render();
  window.scrollTo(0, 0);
}

function monthChoices() {
  const now = monthIndex(thisMonth());
  const start = appStartMonth(state);
  const from = start ? Math.min(monthIndex(start), now) - 12 : now - 12;
  const out = [];
  for (let m = now; m >= from; m--) out.push(monthString(m));
  return out;
}

const isDirtyEdit = (e) => (e.text !== undefined && e.text !== "") || (e.ptext !== undefined && e.ptext !== "");
function monthlyScreen() {
  const { month, edits, collapsed } = monthly;
  const groups = buildRows(state, month, edits);
  const dirty = Object.values(edits).some(isDirtyEdit);
  const select = h("select", { "aria-label": "입력할 달", onchange: (e) => { monthly = { month: e.target.value, edits: {}, collapsed }; render(); } },
    monthChoices().map((m) => h("option", { value: m, text: monthDot(m), ...(m === month ? { selected: true } : {}) })));
  const groupName = { life: "생활 자산", retire: "노후 자산", debt: "부채" };

  return h("div", { class: "screen with-save" },
    h("div", { class: "topbar" },
      h("button", { class: "icon-btn", "aria-label": "뒤로", html: ICON.back, onclick: leaveMonthly }),
      h("div", { class: "tb-right" },
        // 매달 입력에서 바로 자산 추가 (Tae 2026.12.23 수)
        h("button", { class: "icon-btn", "aria-label": "자산 추가", html: ICON.plus, onclick: () => { adding = { step: "kind", from: "monthly" }; render(); window.scrollTo(0, 0); } }))),
    // 달 고르기는 제목에: '12월 입력 ⌄'를 누르면 다른 달 (지난 달 여러 자산을 한꺼번에 적을 때, Tae 2026.12.23 수)
    h("label", { class: "title title-pick" }, `${monthName(month)} 입력`, h("span", { class: "chev", html: ICON.chev }), select),
    h("div", { class: "desc" }, `비워 둔 자산은 ${prevName(month)} 금액을 이어 써요. `, // 짧게 (Tae 2026.12.22 화)
      h("button", { class: "desc-link", text: "알림 설정 ›", onclick: () => { monthly = null; tab = "settings"; render(); } })),
    groups.length === 0 ? h("div", { class: "empty", text: "이 달에 기록할 자산이 없어요. 자산을 먼저 추가해 주세요." }) : null,
    groups.map((g, gi) => h("section", { class: "group" },
      h("div", { class: "group-head" },
        h("span", { class: "group-no", text: String(gi + 1).padStart(2, "0") }),
        h("span", { class: "group-name", text: groupName[g.group] }),
        h("span", { class: "group-total" }, g.group === "debt" && g.total > 0 ? won(-g.total) : won(g.total), unit("u18"))),
      g.kinds.map((k) => {
        const closed = collapsed.has(k.kind.id);
        return [
          h("button", { class: "kind-row", "aria-expanded": String(!closed), onclick: () => { closed ? collapsed.delete(k.kind.id) : collapsed.add(k.kind.id); render(); } },
            h("span", { class: "left" }, h("span", { html: closed ? ICON.closed : ICON.open }), h("span", { class: "name", text: k.kind.name }), h("span", { class: "count", text: `· ${k.rows.length}개` })),
            h("span", { class: "sum" }, won(k.subtotal), unit("u12"))),
          closed ? null : k.rows.map((r) => assetRow(r)),
        ];
      }))),
    h("div", { class: "save-wrap" },
      h("button", { class: "big-btn", disabled: !dirty, onclick: saveMonthly }, h("span", { text: "저장" }), h("span", { class: "arrow", text: "→" }))));
}

// 외화 통장 줄 (명세 8-7, ver 0.08): 통화마다 외화 금액과 환율. 원화 합계를 총액으로 넣음
function fxAssetRow(r) {
  const a = r.asset, month = monthly.month;
  const saved = a.fx?.[month] || null, last = lastFx(a, month);
  const e = monthly.edits[a.id] || (monthly.edits[a.id] = { mode: "total", sign: "+",
    rows: a.currencies.map((c) => ({ currency: c,
      amt: saved?.[c] ? amtText(saved[c].amt, c) : "",
      rate: saved?.[c] ? rateText(saved[c].rate) : last?.[c] ? rateText(last[c].rate) : "",
      rateAuto: !saved?.[c] })) });
  const placeholders = Object.fromEntries(a.currencies.filter((c) => last?.[c] && !saved?.[c]).map((c) => [c, amtText(last[c].amt, c)]));
  const sync = () => {
    const entry = monthlyFxEntry(a, e, month);
    if (entry === undefined) delete e.text;
    else e.text = entry === null ? "?" : groupDigits(String(fxWon(entry)));
    refreshTotals();
  };
  const block = fxBlock(e.rows, { amounts: true, editCurrencies: false, fetch: month === thisMonth() && !saved, placeholders, onChange: sync, addCurrency: pickCurrency });
  const node = h("div", { class: "asset" },
    h("div", { class: "asset-top" }, h("span", { class: "asset-name" }, a.name, a.excluded === true ? h("small", { class: "ex-tag", text: "순자산 제외" }) : null)),
    block,
    r.prevValue === null ? null : h("div", { class: "sub" }, `${prevName(monthly.month)} ${won(r.prevValue)}`, unit("u12")),
    block.addEl);
  return node;
}

function assetRow(r) {
  if (r.kind.template === "fx" && Array.isArray(r.asset.currencies)) return fxAssetRow(r);
  const e = monthly.edits[r.asset.id] || {};
  const mode = r.mode;
  const setEdit = (patch) => { monthly.edits[r.asset.id] = { mode, sign: "+", ...e, ...(monthly.edits[r.asset.id] || {}), ...patch }; }; // 지금 값 위에 합침 (그린 뒤 적은 금액이 +/− 누를 때 지워지던 것 고침)
  const placeholder = mode === "delta" ? "0" : r.shown.source === "carried" ? won(r.shown.value) : "";
  const value = e.text !== undefined ? e.text : mode === "total" && r.entered ? groupDigits(r.savedValue) : "";
  const input = h("input", {
    type: "text", inputmode: "numeric", autocomplete: "off", "aria-label": `${r.asset.name} 금액`, placeholder, value,
    oninput: (ev) => {
      const pos = ev.target.value.length - ev.target.selectionStart;
      const g = groupDigits(ev.target.value);
      ev.target.value = g;
      ev.target.setSelectionRange(Math.max(0, g.length - pos), Math.max(0, g.length - pos));
      setEdit({ text: g });
      kor.textContent = korOf(g, mode === "delta" && (monthly.edits[r.asset.id]?.sign === "-"));
      refreshTotals();
    },
  });
  const kor = h("div", { class: "kor kw", text: korOf(value, mode === "delta" && e.sign === "-") });
  if (r.savedValue !== null && r.savedValue < 0 && mode === "total" && e.text === undefined && r.entered) input.value = `-${groupDigits(-r.savedValue)}`;
  const prevLine = r.prevValue === null ? null : h("div", { class: "sub" }, `${prevName(monthly.month)} ${won(r.prevValue)}`, unit("u12"));
  const typedOk = r.shown.source === "typed" && !r.shown.invalid;
  const nowLine = mode === "delta" ? h("div", { class: "sub now-line" + (typedOk ? "" : " hidden"), "data-asset": r.asset.id }, `${monthName(monthly.month)} ${typedOk ? won(r.shown.value) : ""}`, unit("u12")) : null;
  return h("div", { class: "asset" },
    h("div", { class: "asset-top" },
      h("span", { class: "asset-name" }, r.asset.name, r.asset.excluded === true ? h("small", { class: "ex-tag", text: "순자산 제외" }) : null),
      h("div", { class: "modes", role: "radiogroup", "aria-label": "넣는 방식" },
        [["total", "총액"], ["delta", "증감"]].map(([m, label]) => h("button", {
          class: mode === m ? "on" : "", role: "radio", "aria-checked": String(mode === m), text: label,
          onclick: () => { monthly.edits[r.asset.id] = { mode: m, sign: "+", text: "" }; render(); },
        })))),
    h("div", { class: "entry" },
      mode === "delta" ? h("button", { class: "sign", "aria-label": e.sign === "-" ? "빼기" : "더하기", text: e.sign === "-" ? "−" : "+", onclick: () => { setEdit({ sign: e.sign === "-" ? "+" : "-" }); render(); } }) : null,
      h("div", { class: "field" }, input, unit("u18"))),
    kor, prevLine, nowLine, principalRow(r));
}

// 원금 칸 (투자·ISA·연금저축·IRP·퇴직연금, 명세 8-5). 비워 두면 저번 원금을 이어 씀
function principalRow(r) {
  if (!PRINCIPAL_TEMPLATES.has(r.kind.template)) return null;
  const e = monthly.edits[r.asset.id] || {};
  const p = principalAt(r.asset, monthly.month);
  const placeholder = p && p.carried ? won(p.value) : "";
  const val = e.ptext !== undefined ? e.ptext : p && !p.carried ? groupDigits(String(p.value)) : "";
  const kor = h("div", { class: "kor kw", text: korOf(val) });
  const input = h("input", { type: "text", inputmode: "numeric", autocomplete: "off", "aria-label": `${r.asset.name} 원금`, placeholder, value: val, maxlength: 17,
    oninput: (ev) => { const g = groupDigits(ev.target.value); ev.target.value = g; monthly.edits[r.asset.id] = { mode: r.mode, sign: "+", ...(monthly.edits[r.asset.id] || {}), ptext: g }; kor.textContent = korOf(g); refreshTotals(); } });
  return h("div", { class: "prow" }, h("div", { class: "entry" }, h("span", { class: "plb", text: "원금" }), h("div", { class: "field" }, input, unit("u18"))), kor);
}

// 입력 칸 아래 한글 금액 (1,000,000 → 백만원)
function korOf(text, minus) {
  const v = parseAmountText(String(text || "").replace(/^[-−]/, ""));
  if (v === null || v === 0) return "";
  const neg = minus || /^[-−]/.test(String(text));
  return koreanWon(neg ? -v : v).replace(/원$/, ""); // '원'은 CSS(.kw::after)로 붙여 입력 칸의 숫자 끝·'원' 자리에 맞춤 (Tae 2026.12.22 화)
}

// 입력할 때마다 합계만 다시 그림 (입력 칸은 그대로 두어 키보드가 닫히지 않게)
function refreshTotals() {
  const groups = buildRows(state, monthly.month, monthly.edits);
  const totalsEls = app.querySelectorAll(".group-total");
  const sums = app.querySelectorAll(".kind-row .sum");
  let ki = 0;
  groups.forEach((g, gi) => {
    if (totalsEls[gi]) totalsEls[gi].firstChild.textContent = g.group === "debt" && g.total > 0 ? won(-g.total) : won(g.total);
    for (const k of g.kinds) {
      if (sums[ki]) sums[ki].firstChild.textContent = won(k.subtotal);
      ki++;
      for (const r of k.rows) {
        const line = app.querySelector(`.now-line[data-asset="${CSS.escape(r.asset.id)}"]`);
        if (!line) continue;
        const ok = r.shown.source === "typed" && !r.shown.invalid;
        line.classList.toggle("hidden", !ok);
        line.firstChild.textContent = `${monthName(monthly.month)} ${ok ? won(r.shown.value) : ""}`;
      }
    }
  });
  const dirty = Object.values(monthly.edits).some(isDirtyEdit);
  app.querySelector(".save-wrap .big-btn").disabled = !dirty;
}

async function leaveMonthly() {
  if (monthlyChanged()) {
    const r = await askUnsaved();
    if (!r) return;
    if (r === "save") { await saveMonthly(); return; } // 저장이 끝나면 saveMonthly가 화면을 닫음 (0 확인 등에서 멈추면 그대로)
  }
  monthly = null;
  render();
}

// 외화 통장: 저장하는 원화 금액에 그 달 외화 금액·환율을 붙임 (명세 8-7). 원화가 다르면 저장 멈춤
function withFx(changes, month, edits) {
  return changes.map((c) => {
    const a = state.assets.find((x) => x.id === c.assetId), e = edits[c.assetId];
    if (!Array.isArray(a?.currencies) || !e?.rows) return c;
    const entry = monthlyFxEntry(a, e, month);
    if (entry === undefined) return c;
    if (!entry || fxWon(entry) !== c.value) throw new Error("원화 금액이 맞지 않음");
    return { ...c, fx: entry };
  });
}

// 매달 입력에서 더한 통화 중 금액을 적은 것만 통장 통화 목록 끝에 더함
function withAddedCurrencies(st, edits) {
  let changed = false;
  const assets = st.assets.map((a) => {
    const add = (edits[a.id]?.rows || []).filter((r) => r.added && r.amt && !a.currencies?.includes(r.currency)).map((r) => r.currency);
    if (!add.length) return a;
    changed = true;
    return { ...a, currencies: [...a.currencies, ...add] };
  });
  return changed ? { ...st, assets } : st;
}
async function saveMonthly() {
  const { month, edits } = monthly;
  const confirmed = {};
  for (;;) {
    const plan = planSave(state, month, edits, confirmed);
    const pplan = planPrincipal(state, month, edits);
    const issue = plan.issues[0] || pplan.issues[0];
    if (!issue) {
      try {
        const next = applyPrincipal(applyChanges(withAddedCurrencies(state, edits), month, withFx(plan.changes, month, edits)), month, pplan.changes);
        saveState(next, storage);
        state = next;
      } catch {
        await ask("저장하지 못했어요.", "기존 기록은 그대로예요. 다시 시도해 주세요.", [{ label: "확인", value: true, primary: true }]);
        return;
      }
      monthly = null;
      render();
      toast(`${monthName(month)} 금액을 저장했어요.`);
      return;
    }
    const msg = {
      invalid: [`${issue.name} 금액을 확인해 주세요.`, "숫자만 넣을 수 있어요."],
      principalInvalid: [`${issue.name} 원금을 확인해 주세요.`, "숫자만 넣을 수 있어요."],
      tooLarge: [`${issue.name} 금액을 확인해 주세요.`, "1조 원보다 작은 금액만 넣을 수 있어요."],
      negative: [`${issue.name} 금액이 0원 아래예요.`, "마이너스 통장처럼 0원 아래로 기록할까요?"],
      zeroMore: [issue.name, "0을 하나 더 넣지 않았는지 확인해 주세요."],
      zeroLess: [issue.name, "0을 빠뜨리지 않았는지 확인해 주세요."],
    }[issue.kind];
    const canConfirm = issue.kind === "negative" || issue.kind === "zeroMore" || issue.kind === "zeroLess";
    const choice = await ask(msg[0], msg[1], canConfirm
      ? [{ label: "수정", value: "edit" }, { label: "저장", value: "save", primary: true }]
      : [{ label: "확인", value: "edit", primary: true }]);
    if (choice !== "save") {
      const el = [...app.querySelectorAll(".asset")].find((a) => a.querySelector(".asset-name")?.textContent === issue.name);
      el?.querySelector("input")?.focus();
      return;
    }
    confirmed[issue.assetId] = issue.kind === "negative" ? "negative" : "checked";
  }
}

// ---------- 자산 탭 ----------
const GROUP_NAME = { life: "생활 자산", retire: "노후 자산", debt: "부채" };
function visibleGroups() { return state.settings?.showDebt ? ["life", "retire", "debt"] : ["life", "retire"]; }

// ---------- 저축 목표 (명세 8, 화면은 F '자산 2' 시안) ----------
// state.goals[0] 하나만 씀: { kind: "net" | "period", target, start?, title? }
function goalTitle(g) {
  if (g.title) return g.title;
  return g.kind === "net" ? "순자산 목표" : "저축 목표"; // 이름을 비우면 종류 이름 그대로 (기간은 목표 줄의 '○개월 남음'으로, Tae 2026.12.22 화)
}
function goalBlock(now) {
  const g = (state.goals || [])[0];
  if (!g) return h("button", { class: "goal-empty text-btn", text: "+ 저축 목표 정하기", onclick: () => openGoalSheet() });
  const p = goalProgress(state, now, g.target, g.kind, g.start, g.end);
  // 기간 목표의 남은 달 (끝 달까지, 이번 달은 빼고 셈)
  const left = g.kind === "period" && g.end ? monthIndex(g.end) - monthIndex(now) : null;
  const when = left === null || now < g.start ? "" : left < 0 ? " · 끝났어요" : left === 0 ? " · 이번 달까지" : ` · ${left}개월 남음`;
  const pct = p === null ? null : Math.max(0, Math.min(100, p.tenths / 10));
  return h("button", { class: "goal", "aria-label": `${goalTitle(g)} 고치기`, onclick: () => openGoalSheet(g) },
    h("div", { class: "goal-top" },
      h("div", {}, h("div", { class: "goal-lb", text: goalTitle(g) + when }),
        h("div", { class: "goal-pct", text: p === null ? "-" : hideAmounts ? "•••" : `${(p.tenths / 10).toFixed(1)}%` })),
      h("div", { class: "goal-amt" },
        p === null ? h("span", { text: g.kind !== "period" ? "기록이 쌓이면 보여요" : now < g.start ? "기간이 시작되면 보여요" : `${monthDot(prevMonth(g.start))} 기록이 있어야 계산돼요` }) : h("span", {}, wonNode(p.value), "원"),
        h("br"), h("span", { class: "of" }, "/ ", wonNode(g.target), "원"))),
    h("div", { class: "goal-bar" }, h("div", { style: `width:${hideAmounts || pct === null ? 0 : pct}%` })));
}
function openGoalSheet(g) {
  const now = thisMonth();
  const f = { kind: g?.kind || "net", target: g ? groupDigits(String(g.target)) : "", start: g?.start || `${now.slice(0, 4)}-01`, end: g?.end || `${(g?.start || now).slice(0, 4)}-12`, title: g?.title || "" };
  const err = h("p", { class: "err hidden" });
  const fail = (msg) => { err.textContent = msg; err.classList.remove("hidden"); };
  const body = h("div", {});
  const help = { net: "지금 순자산이 목표 금액에 얼마나 가까운지 보여요.", period: "기간 동안 늘어난 순자산을 모은 금액으로 세요. 주식·코인이 오른 만큼도 들어가요. 기간이 끝나면 끝 달 결과로 멈춰요." };
  const months = []; const base = monthIndex(now);
  for (let i = base + 12; i >= base - 36; i--) months.push(monthString(i));
  const paint = () => {
    const kindBtns = h("div", { class: "modes goal-kind", role: "radiogroup", "aria-label": "목표 종류" },
      [["net", "순자산 목표"], ["period", "기간 내 모으기"]].map(([k, label]) => h("button", { class: f.kind === k ? "on" : "", role: "radio", "aria-checked": String(f.kind === k), text: label,
        onclick: () => { f.kind = k; paint(); } })));
    const amt = amountRow("목표 금액", f.target);
    amt.input.addEventListener("input", () => { f.target = amt.input.value; err.classList.add("hidden"); });
    // 기간: 시작 달 ~ 끝 달 (명세 8 ②, ver 0.10). 끝 달 기본은 시작 달이 있는 해의 12월
    const monthSel = (label, key, list) => {
      const shown = h("span", { class: "shown", text: monthDot(f[key]) });
      const sel = h("select", { "aria-label": label, onchange: (e) => {
        f[key] = e.target.value;
        if (key === "start" && f.end < f.start) f.end = `${f.start.slice(0, 4)}-12`;
        paint();
      } }, list.map((m) => h("option", { value: m, text: monthDot(m), ...(m === f[key] ? { selected: true } : {}) })));
      return h("div", { class: "frow" }, h("div", { class: "line" }, h("span", { class: "lb", text: label }), h("div", { class: "field sel-field" }, shown, sel)));
    };
    const ends = []; for (let i = monthIndex(f.start); i <= monthIndex(f.start) + 120; i++) ends.push(monthString(i));
    const startRow = f.kind !== "period" ? null : [monthSel("시작 달", "start", months), monthSel("끝 달", "end", ends)];
    const title = h("input", { type: "text", autocomplete: "off", maxlength: 30, class: "txt", "aria-label": "목표 이름", placeholder: goalTitle({ ...f, title: "" }), value: f.title, oninput: (e) => { f.title = e.target.value; } });
    body.replaceChildren(...[kindBtns, h("p", { class: "goal-help", text: help[f.kind] }), amt.el, startRow,
      h("div", { class: "frow" }, h("div", { class: "line" }, h("span", { class: "lb", text: "이름" }), h("div", { class: "field" }, title)))].flat().filter(Boolean));
  };
  paint();
  sheetDone((done) => [
    h("div", { class: "q", text: g ? "저축 목표 고치기" : "저축 목표 정하기" }),
    body, err,
    h("button", { class: "big-btn", onclick: () => {
      const n = parseAmountText(f.target);
      if (n === null || n < 1) return fail("목표 금액을 넣어 주세요.");
      if (checkAmount(n, false)) return fail("1조 원보다 작은 금액만 넣을 수 있어요.");
      const goal = { kind: f.kind, target: n, ...(f.kind === "period" ? { start: f.start, end: f.end } : {}), ...(f.title.trim() ? { title: f.title.trim() } : {}) };
      try { commitState({ ...state, goals: [goal] }, g ? "저축 목표를 수정했어요." : "저축 목표를 정했어요."); done(true); window.scrollTo(0, 0); } // 저장 뒤 자산 화면 맨 위 (Tae 2026.12.22 화)
      catch { fail("저장하지 못했어요. 기존 기록은 그대로예요."); }
    } }, h("span", { text: "저장" }), h("span", { class: "arrow", text: "→" })),
    g ? h("button", { class: "text-btn danger center", text: "삭제", onclick: async () => {
      done(false);
      const ok = await ask("저축 목표를 삭제할까요?", "자산 기록은 그대로예요.", [{ label: "취소", value: false }, { label: "삭제", value: true, danger: true }]);
      if (ok) { commitState({ ...state, goals: [] }, "저축 목표를 삭제했어요."); window.scrollTo(0, 0); }
    } }) : null,
  ]);
}

function assetsScreen() {
  const now = thisMonth();
  const t = totals(state, now);
  const kindById = new Map(state.kinds.map((k) => [k.id, k]));
  const groups = visibleGroups().map((g) => ({ g, kinds: state.kinds.filter((k) => k.group === g).map((k) => ({ k, assets: state.assets.filter((a) => a.kindId === k.id && value(a, now) !== null) })).filter((x) => x.assets.length) })).filter((x) => x.kinds.length);
  let no = 0;
  return h("div", { class: "screen tabbed" },
    pageHead([h("span", { class: "t", text: "자산" }), h("span", { class: "tabs" }, h("span", { class: "on", text: "목록" }))],
      h("button", { class: "icon-btn", "aria-label": "자산 추가", html: ICON.plus, onclick: openAdd })),
    goalBlock(now),
    groups.length === 0 ? h("div", { class: "empty", text: "아직 추가한 자산이 없어요. 오른쪽 위 +를 눌러 추가해 주세요." }) : null,
    groups.map(({ g, kinds }) => h("section", { class: "list-group" },
      h("div", { class: "group-head" },
        h("span", { class: "group-no", text: String(++no).padStart(2, "0") }),
        h("span", { class: "group-name", text: GROUP_NAME[g] }),
        h("span", { class: "group-total" }, g === "debt" ? wonNode(t.debt > 0 ? -t.debt : 0) : wonNode(g === "life" ? t.life : t.retire), unit("u18"))),
      kinds.map(({ k, assets }) => [
        assets.length === 1 && assets[0].name === k.name ? null
          : h("div", { class: "kind-label" }, h("span", { text: k.name }), h("span", {}, wonNode(assets.reduce((s, a) => s + (a.excluded === true ? 0 : value(a, now).value), 0)), unit("u12"))),
        assets.map((a) => {
          const sub = a.purpose ? a.purpose : a.maturity ? `만기 ${dateNoDay(a.maturity)}` : null;
          const ex = a.excluded === true;
          // 순자산 제외는 금액 아래 (이름 아래는 만기·용도 자리, Tae 2026.12.21 월)
          return h("button", { class: "item" + (ex ? " soft" : ""), onclick: () => { openDetail(a.id); } },
            h("div", {}, h("div", { class: "nm", text: a.name }), sub ? h("div", { class: "sm", text: sub }) : null),
            h("div", { class: "amt-col" }, h("span", { class: "amt" }, wonNode(value(a, now).value), unit("u15")), ex ? h("div", { class: "sm ex", text: "순자산 제외" }) : null));
        }),
      ]))),
    closedSection(now, no),
    tabbar());
}

// 정리한 자산: 목록 맨 아래 따로 (금액은 합계에 넣지 않음)
let showClosed = false;
function closedSection(now, no) {
  const list = state.assets.filter((a) => a.closedMonth && monthIndex(now) >= monthIndex(a.closedMonth));
  if (!list.length) return null;
  return h("section", { class: "list-group" },
    h("button", { class: "group-head closed-head", onclick: () => { showClosed = !showClosed; render(); } },
      h("span", { class: "group-no", text: String(no + 1).padStart(2, "0") }),
      h("span", { class: "group-name", text: "정리한 자산" }),
      h("span", { class: "group-count", text: `${list.length}개` }),
      h("span", { class: "chev" + (showClosed ? " up" : ""), html: ICON.chev })),
    showClosed ? list.map((a) => h("button", { class: "item", onclick: () => { openDetail(a.id); } },
      h("div", {}, h("div", { class: "nm", text: a.name }), h("div", { class: "sm", text: `${monthDot(a.closedMonth)} 정리` })),
      h("span", { class: "amt soft", text: "-" }))) : null);
}

// ---------- 자산 상세 ----------
let detail = null; // { id }
// 자산 목록에서 상세로 들어갈 때 목록 스크롤 자리를 기억해 두고, 돌아오면 그 자리로 (Tae 2026.12.22 화)
let listScroll = 0;
function openDetail(id) { listScroll = window.scrollY; detail = { id }; render(); window.scrollTo(0, 0); }
function backToList() { detail = null; render(); window.scrollTo(0, listScroll); }

// 한 달 기록 삭제 (확인 창 뒤). 삭제하면 그 달은 저번 달 금액을 이어 씀. 시작 달은 삭제하지 않음
async function deleteMonthRecord(a, m) {
  if (m === a.startMonth || !a.records || !(m in a.records)) return;
  const ok = await ask(`${monthName(m)} 기록을 삭제할까요?`, `삭제하면 ${monthName(m)}은 ${prevName(m)} 금액을 이어 써요.`, [{ label: "취소", value: false }, { label: "삭제", value: true, danger: true }]);
  if (!ok) return;
  try {
    const { [m]: _, ...rest } = a.records;
    const next = { ...state, assets: state.assets.map((x) => (x.id === a.id ? { ...x, records: rest, ...(x.filledMonths ? { filledMonths: x.filledMonths.filter((f) => f !== m) } : {}), ...(x.fx && m in x.fx ? { fx: (({ [m]: _f, ...r }) => r)(x.fx) } : {}) } : x)) };
    validateState(next);
    commitState(next, `${monthName(m)} 기록을 삭제했어요.`);
  } catch { toast("삭제하지 못했어요."); }
}
// 달 줄을 오른쪽에서 왼쪽으로 밀면 삭제 확인 (적은 달만, 시작 달 제외)
function swipeToDelete(row, a, m) {
  let s = null;
  row.addEventListener("touchstart", (e) => { s = { x: e.touches[0].clientX, y: e.touches[0].clientY, moved: false }; }, { passive: true });
  row.addEventListener("touchmove", (e) => {
    if (!s) return;
    const dx = e.touches[0].clientX - s.x, dy = e.touches[0].clientY - s.y;
    if (Math.abs(dy) > Math.abs(dx)) return;
    if (dx < 0) { s.moved = true; row.style.transform = `translateX(${Math.max(dx, -80)}px)`; }
  }, { passive: true });
  row.addEventListener("touchend", (e) => {
    if (!s) return;
    const dx = e.changedTouches[0].clientX - s.x; const moved = s.moved; s = null;
    row.style.transition = "transform .2s"; row.style.transform = ""; setTimeout(() => (row.style.transition = ""), 200);
    if (moved) { row.dataset.swiped = "1"; setTimeout(() => delete row.dataset.swiped, 400); }
    if (dx < -60) deleteMonthRecord(a, m);
  });
}

// 자산 상세 달별 기록에서 한 달을 눌러 그 달 금액 고치기 (Tae 2026.12.21 월)
// 외화 통장의 달 고치기: 외화 금액과 환율을 고치면 원화 금액을 다시 계산 (명세 8-7)
async function openFxMonthEdit(a, m) {
  const saved = a.fx?.[m] || null, last = lastFx(a, m);
  const codes = [...new Set([...a.currencies, ...Object.keys(saved || {})])];
  const rows = codes.map((c) => {
    const src = saved?.[c] || last?.[c];
    return { currency: c, amt: src ? amtText(src.amt, c) : "", rate: src ? rateText(src.rate) : "", rateAuto: !src };
  });
  const err = h("p", { class: "err hidden" });
  const fail = (msg) => { err.textContent = msg; err.classList.remove("hidden"); };
  const block = fxBlock(rows, { amounts: true, editCurrencies: false, fetch: m === thisMonth(), onChange: () => err.classList.add("hidden"), addCurrency: pickCurrency });
  const pv = value(a, prevMonth(m));
  const v = value(a, m);
  const canClear = v && !v.carried && m !== a.startMonth;
  await sheetDone((done) => [
    pv ? h("div", { class: "meta", text: `${prevName(m)} 금액 ${won(pv.value)}원` }) : null,
    h("div", { class: "q", text: `${monthName(m)} 금액 고치기` }),
    block,
    block.addEl, // '+ 통화 더하기' (Tae 2026.12.23 수: 달 금액 고치기에서도)
    err,
    h("button", { class: "big-btn", onclick: async () => {
      const use = rows.filter((r) => !(r.added && !r.amt)); // 더했다가 비워 둔 통화는 빼고
      if (use.some((r) => !r.amt || !r.rate)) return fail("통화마다 외화 금액과 환율을 넣어 주세요.");
      const entry = fxEntryOf(use);
      if (!entry) return fail("외화 금액과 환율을 숫자로 넣어 주세요.");
      const w = fxWon(entry);
      if (checkAmount(w, false)) return fail("1조 원보다 작은 금액만 넣을 수 있어요.");
      try {
        const plan = planSave(state, m, { [a.id]: { mode: "total", sign: "+", text: groupDigits(String(w)) } });
        const z = plan.issues.find((i) => i.kind === "zeroMore" || i.kind === "zeroLess");
        if (z) {
          const go = await ask(a.name, z.kind === "zeroMore" ? "0을 하나 더 넣지 않았는지 확인해 주세요." : "0을 빠뜨리지 않았는지 확인해 주세요.", [{ label: "수정", value: false }, { label: "저장", value: true, primary: true }]);
          if (!go) return;
        }
        const next = applyChanges(withAddedCurrencies(state, { [a.id]: { rows } }), m, [{ assetId: a.id, value: w, fx: entry }]);
        commitState(next, `${monthName(m)} 금액을 수정했어요.`); done(true);
      } catch { fail("저장하지 못했어요. 기존 기록은 그대로예요."); }
    } }, h("span", { text: "저장" }), h("span", { class: "arrow", text: "→" })),
    canClear ? h("button", { class: "text-btn danger center", text: "이 달 기록 삭제", onclick: () => { done(false); deleteMonthRecord(a, m); } }) : null,
  ]);
}

// 저번 달 대신 달 이름 (Tae 2026.12.22 화: '저번 달' 말고 숫자로). 해가 바뀌면 연도도
function prevName(m) { const p = prevMonth(m); return p.slice(0, 4) === m.slice(0, 4) ? monthName(p) : `${p.slice(0, 4)}년 ${monthName(p)}`; }

async function openMonthEdit(a, m) {
  if (Array.isArray(a.currencies)) return openFxMonthEdit(a, m);
  const kind = state.kinds.find((k) => k.id === a.kindId);
  const v = value(a, m);
  const entered = v && !v.carried;
  const amt = amountRow(`${monthName(m)} 금액`, entered ? groupDigits(String(v.value)) : "");
  // 이 창은 총액만 고침. 증감으로 생각하기 쉽게 저번 달 금액을 칸 아래에 보여 줌
  const pv = value(a, prevMonth(m));
  // 저번 달 금액은 맨 위 회색 줄에 (칸 아래 글은 한 줄로, Tae 2026.12.22 화)
  if (!entered && v) amt.input.placeholder = won(v.value);
  const hasP = PRINCIPAL_TEMPLATES.has(kind.template);
  const p = hasP ? principalAt(a, m) : null;
  const prow = hasP ? amountRow("원금", p && !p.carried ? groupDigits(String(p.value)) : "") : null;
  if (prow && p && p.carried) prow.input.placeholder = won(p.value);
  const err = h("p", { class: "err hidden" });
  const fail = (msg) => { err.textContent = msg; err.classList.remove("hidden"); };
  const canClear = entered && m !== a.startMonth;
  await sheetDone((done) => [
    pv ? h("div", { class: "meta", text: `${prevName(m)} 금액 ${won(pv.value)}원` }) : null, // 맨 위 회색 줄은 저번 달 금액 하나만 (Tae 2026.12.22 화)
    h("div", { class: "q", text: `${monthName(m)} 금액 고치기` }),
    amt.el, prow ? prow.el : null, err,
    h("button", { class: "big-btn", onclick: async () => {
      const text = amt.input.value.trim();
      const n = text === "" ? null : parseAmountText(text.replace(/^[-−]/, ""));
      if (text !== "" && n === null) return fail("숫자만 넣을 수 있어요.");
      const ptext = prow ? prow.input.value.trim() : "";
      const pn = ptext === "" ? null : parseAmountText(ptext);
      if (ptext !== "" && pn === null) return fail("원금은 숫자만 넣을 수 있어요.");
      if (n === null && pn === null) return done(false);
      try {
        let next = state;
        if (n !== null) {
          const val = /^[-−]/.test(text) ? -n : n;
          const bad = checkAmount(val, a.allowNegative === true, kind.group === "debt");
          if (bad) return fail(bad === "tooLarge" ? "1조 원보다 작은 금액만 넣을 수 있어요." : "0원 아래로는 매달 입력에서 기록해 주세요.");
          // 매달 입력과 같은 0 확인 (0을 하나 더/덜 넣은 것 같을 때)
          const plan = planSave(state, m, { [a.id]: { mode: "total", sign: "+", text: groupDigits(String(val)) } });
          const z = plan.issues.find((i) => i.kind === "zeroMore" || i.kind === "zeroLess");
          if (z) {
            const go = await ask(a.name, z.kind === "zeroMore" ? "0을 하나 더 넣지 않았는지 확인해 주세요." : "0을 빠뜨리지 않았는지 확인해 주세요.", [{ label: "수정", value: false }, { label: "저장", value: true, primary: true }]);
            if (!go) return;
          }
          next = applyChanges(next, m, [{ assetId: a.id, value: val }]);
        }
        if (pn !== null) next = applyPrincipal(next, m, [{ assetId: a.id, value: pn }]);
        commitState(next, `${monthName(m)} 금액을 수정했어요.`); done(true);
      } catch { fail("저장하지 못했어요. 기존 기록은 그대로예요."); }
    } }, h("span", { text: "저장" }), h("span", { class: "arrow", text: "→" })),
    canClear ? h("button", { class: "text-btn danger center", text: "이 달 기록 삭제", onclick: () => { done(false); deleteMonthRecord(a, m); } }) : null,
  ]);
}

// 원금이 있으면 평가 손익 (명세 8-5): "원금 3,300,000원 · 평가 손익 ▲ 150,000원 · 4.5%"
function gainLine(a, m) {
  const g = gain(a, m);
  if (!g || hideAmounts) return null;
  const pct = g.pctTenths === null ? "" : ` · ${(Math.abs(g.pctTenths) / 10).toFixed(1)}%`;
  // 원금 한 줄, 평가 손익 다음 줄 (Tae 2026.12.22 화)
  return h("div", { class: "gain-lines" },
    h("div", { class: "home-change" }, h("span", { class: "lb", text: `원금 ${won(g.principal)}원` })),
    h("div", { class: "home-change gain-line" },
      h("span", { class: "lb", text: "평가 손익\u00A0 " }),
      h("span", { class: "v" + (g.diff > 0 ? " up" : g.diff < 0 ? " down" : ""), text: g.diff === 0 ? `0원${pct}` : `${g.diff > 0 ? "▲" : "▼"} ${won(Math.abs(g.diff))}원${pct}` })));
}
// 외화 통장: 이 달 외화 금액과 환율 "1,200.50 USD · 환율 1,468.35원"
function fxLine(a, m) {
  if (!Array.isArray(a.currencies) || hideAmounts) return null;
  const ms = Object.keys(a.fx || {}).filter((x) => x <= m).sort();
  if (!ms.length) return null;
  const f = a.fx[ms.at(-1)];
  const order = [...a.currencies.filter((c) => f[c]), ...Object.keys(f).filter((c) => !a.currencies.includes(c))];
  return h("div", { class: "fx-lines" }, order.map((c) => [c, f[c]]).map(([c, v]) =>
    h("div", { class: "home-change" }, h("span", { class: "lb", text: c === "KRW" ? `원화 ${amtText(v.amt, c)}원` : `${amtText(v.amt, c)} ${c} · 환율 ${rateText(v.rate)}원` }))));
}
function detailScreen() {
  const a = state.assets.find((x) => x.id === detail.id);
  if (!a) { detail = null; return assetsScreen(); }
  const kind = state.kinds.find((k) => k.id === a.kindId);
  const now = thisMonth();
  const cur = value(a, now), prev = value(a, prevMonth(now));
  let changeLine = null;
  const newHere = a.history === "now" && !prev;
  if (cur && prev && !newHere && !hideAmounts) {
    const diff = cur.value - prev.value;
    const pct = prev.value === 0 ? "" : ` · ${(Math.abs(roundTenths(diff, Math.abs(prev.value))) / 10).toFixed(1)}%`;
    changeLine = h("div", { class: "home-change" }, h("span", { class: "lb", text: `${prevName(now)}보다\u00A0 ` }),
      h("span", { class: "v" + (diff > 0 ? " up" : diff < 0 ? " down" : ""), text: diff === 0 ? `0원${pct}` : `${diff > 0 ? "▲" : "▼"} ${won(Math.abs(diff))}원${pct}` }));
  }
  // 달별 기록: 이번 달부터 시작 달까지. 적은 달은 먹색, 이어 쓴 달·채운 달은 회색
  const filled = new Set(a.filledMonths || []);
  const rows = [];
  for (let i = monthIndex(now); i >= monthIndex(a.startMonth); i--) {
    const m = monthString(i), v = value(a, m);
    if (!v) continue;
    const tag = !v.carried && filled.has(m) ? "채움" : null;
    const row = h("button", { class: "mrow" + (tag || v.carried ? " soft" : ""), "aria-label": `${monthDot(m)} 금액 고치기`, onclick: () => { if (!row.dataset.swiped) openMonthEdit(a, m); } },
      h("span", { class: "m" }, monthDot(m), tag ? h("small", { text: tag }) : null),
      v.carried ? h("span", { class: "amt dash", text: "-" }) : h("span", { class: "amt" }, wonNode(v.value), unit("u15")));
    if (!v.carried && m !== a.startMonth) swipeToDelete(row, a, m);
    rows.push(row);
  }
  const last = a.closedMonth ? value(a, prevMonth(a.closedMonth)) : null; // 정리한 자산은 정리 전 마지막 금액을 회색으로
  const shownV = cur || last;
  const showVal = shownV ? wonNode(kind.group === "debt" ? -shownV.value : shownV.value) : "-";
  return h("div", { class: "screen" },
    pageHead([h("span", { class: "t", text: a.name }), h("button", { class: "info-btn", "aria-label": "계좌 정보", html: ICON.info, onclick: () => openInfo(a) })],
      h("button", { class: "head-text", text: "편집", onclick: () => openEdit(a) }),
      h("button", { class: "back-link", "aria-label": "자산으로 돌아가기", onclick: backToList }, h("span", { html: ICON.back }), h("span", { text: "자산" }))),
    h("div", { class: "detail-label", text: a.closedMonth ? `${kind.name} · ${GROUP_NAME[kind.group]} · ${monthDot(a.closedMonth)} 정리` : `${kind.name} · ${GROUP_NAME[kind.group]}` }),
    h("div", { class: "detail-num" + (cur ? "" : " soft") }, showVal, h("small", { text: " 원" })),
    changeLine,
    gainLine(a, now),
    fxLine(a, now),
    h("section", { class: "group", style: "margin-top:40px" },
      h("div", { class: "group-head" }, h("span", { class: "group-no", text: "01" }), h("span", { class: "group-name", text: "달별 기록" })),
      rows),
    h("p", { class: "gnote", text: "달을 누르면 금액을 고치고, 왼쪽으로 밀면 그 달 기록을 삭제해요. '-'는 적지 않은 달이라 저번 달 금액으로 계산해요." }),
    h("div", { style: "height:40px" }));
}

function openEdit(a) {
  const form = formFromAsset(a);
  // ISA 만기일이 개설일 3년 뒤 그대로면, 편집에서 개설일을 바꿀 때 만기일도 따라 바뀜
  const tpl = state.kinds.find((k) => k.id === a.kindId)?.template;
  if (tpl === "isa" && form.maturity && form.maturity === isaMaturity(form.openDate)) form.maturityAuto = true;
  if (tpl === "isa" && !form.maturity) form.maturityAuto = true;
  adding = { step: "form", kindId: a.kindId, form, touched: {}, editId: a.id };
  detail = null; render(); window.scrollTo(0, 0);
}

const INFO_LABEL = { company: "금융사", openDate: "개설일", maturity: "만기일", startMonth: "시작 달", purpose: "용도", monthly: "월 납입액", payDay: "납입일", rate: "금리", expected: "만기 예상 수령액", initialLoan: "처음 빌린 금액", memo: "메모" };
function openInfo(a) {
  const kind = state.kinds.find((k) => k.id === a.kindId);
  const debt = kind.group === "debt";
  const keys = ["company", "openDate", ...(TEMPLATE_FIELDS[kind.template] || []).filter((f) => f === "maturity"), "startMonth",
    ...(TEMPLATE_FIELDS[kind.template] || []).filter((f) => f !== "maturity"), "memo"];
  const show = (k) => {
    const v = a[k];
    if (v === null || v === undefined || v === "") return h("span", { text: "-" });
    if (["monthly", "expected", "initialLoan"].includes(k)) return h("span", {}, wonNode(v), unit("u15"));
    if (k === "openDate") return h("span", { text: dateNoDay(v) });
    if (k === "maturity") return h("span", { text: dateNoDay(v) });
    if (k === "startMonth") return h("span", { text: monthDot(v) });
    if (k === "payDay") return h("span", { text: `매달 ${v}일` });
    if (k === "rate") return h("span", { text: `${v}%` });
    return h("span", { text: String(v) });
  };
  const close = openSheet((close) => [
    h("div", { class: "info-head" }, h("span", { text: "계좌 정보" }), h("button", { class: "head-text", text: "편집", onclick: () => { close(); openEdit(a); } })),
    keys.map((k) => h("div", { class: "info-row" }, h("span", { class: "k", text: k === "monthly" && debt ? "월 상환액" : k === "payDay" && debt ? "상환일" : INFO_LABEL[k] }), show(k))),
  ]);
}

// ---------- 자산 추가 ----------
let adding = null; // { step: "kind" } | { step: "form", kindId, form, touched }

function openAdd() { adding = { step: "kind" }; render(); window.scrollTo(0, 0); }

// ---------- 새 종류 만들기 (Tae 2026.12.22 화) ----------
// 이름 · 양식(상세 칸이 정해짐) · 묶음. 묶음 기본은 양식을 따름 (연금 양식은 노후, 부채는 부채)
const TEMPLATE_LABEL = [["bank", "통장"], ["fx", "외화 통장"], ["deposit", "예금"], ["savings", "적금"], ["cash", "현금"], ["invest", "투자"], ["isa", "ISA"],
  ["pension", "연금 계좌"], ["insurance", "연금보험"], ["retirement", "퇴직연금"], ["etc", "기타"], ["debt", "부채"]];
// 양식마다 더 생기는 칸 안내 (예: '만기일 · 금리 칸이 더 있어요.')
const EXTRA_LABEL = { purpose: "용도", maturity: "만기일", rate: "금리", monthly: "월 납입액", payDay: "납입일", expected: "만기 예상 수령액", initialLoan: "처음 빌린 금액" };
function templateNote(tpl) {
  const extra = (TEMPLATE_FIELDS[tpl] || []).map((k) => (tpl === "debt" && k === "monthly" ? "월 상환액" : tpl === "debt" && k === "payDay" ? "상환일" : EXTRA_LABEL[k]));
  if (PRINCIPAL_FORM.has(tpl)) extra.unshift("원금");
  if (tpl === "fx") extra.unshift("통화별 외화 금액 · 환율");
  return extra.length ? `${extra.join(" · ")} 칸이 더 있어요.` : "이름 · 금액 · 개설일 · 금융사 · 메모 칸만 있어요.";
}
const defaultGroup = (tpl) => (tpl === "debt" ? "debt" : ["pension", "insurance", "retirement"].includes(tpl) ? "retire" : "life");
function openNewKind() {
  const f = { name: "", template: "etc", group: "life", groupTouched: false };
  const err = h("p", { class: "err hidden" });
  const fail = (msg) => { err.textContent = msg; err.classList.remove("hidden"); };
  const body = h("div", {});
  const paint = () => {
    const name = h("input", { type: "text", autocomplete: "off", maxlength: 20, class: "txt", "aria-label": "종류 이름", placeholder: "예: 청약, 전세보증금", value: f.name,
      oninput: (e) => { f.name = e.target.value; err.classList.add("hidden"); } });
    const shown = h("span", { class: "shown", text: TEMPLATE_LABEL.find(([v]) => v === f.template)[1] });
    const sel = h("select", { "aria-label": "양식", onchange: (e) => { f.template = e.target.value; if (!f.groupTouched) f.group = defaultGroup(f.template); paint(); } },
      TEMPLATE_LABEL.filter(([v]) => v !== "debt" || state.settings?.showDebt).map(([v, l]) => h("option", { value: v, text: l, ...(v === f.template ? { selected: true } : {}) })));
    const groups = f.template === "debt" ? ["debt"] : ["life", "retire"];
    body.replaceChildren(
      h("div", { class: "frow" }, h("div", { class: "line" }, h("span", { class: "lb", text: "이름" }), h("div", { class: "field" }, name))),
      h("div", { class: "frow" }, h("div", { class: "line" }, h("span", { class: "lb", text: "양식" }), h("div", { class: "field sel-field" }, shown, sel)),
        h("div", { class: "note", text: templateNote(f.template) })),
      h("div", { class: "frow" }, h("div", { class: "line" }, h("span", { class: "lb", text: "묶음" }),
        h("div", { class: "modes kind-group", role: "radiogroup", "aria-label": "묶음" }, groups.map((g) => h("button", { class: f.group === g ? "on" : "", role: "radio", "aria-checked": String(f.group === g), text: GROUP_NAME[g].replace(" 자산", ""),
          onclick: () => { f.group = g; f.groupTouched = true; paint(); } }))))));
  };
  paint();
  sheetDone((done) => [
    h("div", { class: "q", text: "새 종류 만들기" }),
    body, err,
    h("button", { class: "big-btn", onclick: () => {
      const name = f.name.trim();
      if (!name) return fail("종류 이름을 적어 주세요.");
      if (state.kinds.some((k) => k.group === f.group && k.name === name)) return fail("같은 묶음에 같은 이름의 종류가 있어요.");
      const id = `k-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      const kind = { id, name, group: f.group, template: f.template };
      // 같은 묶음의 끝에 넣되 '기타'는 늘 맨 뒤로 남김 (목록 순서 = 종류 순서)
      const kinds = [...state.kinds];
      const etc = kinds.findIndex((k) => k.group === f.group && k.template === "etc");
      let at = -1; kinds.forEach((k, i) => { if (k.group === f.group) at = i; });
      kinds.splice(etc >= 0 ? etc : at + 1, 0, kind);
      try {
        commitState({ ...state, kinds }, `'${name}' 종류를 만들었어요.`); done(true);
        adding = { from: adding?.from, step: "form", kindId: id, form: f.template === "fx" ? { fxRows: [{ currency: "USD", amt: "", rate: "", rateAuto: true }] } : {}, touched: {} };
        render(); window.scrollTo(0, 0);
      } catch { fail("만들지 못했어요. 기존 기록은 그대로예요."); }
    } }, h("span", { text: "만들기" }), h("span", { class: "arrow", text: "→" })),
  ]);
}

function kindScreen() {
  let no = 0;
  return h("div", { class: "screen" },
    h("div", { class: "topbar" }, h("button", { class: "icon-btn", "aria-label": "뒤로", html: ICON.back, onclick: () => { adding = null; render(); } })),
    h("div", { class: "title", text: "자산 추가" }),
    h("div", { class: "desc", text: "추가할 자산의 종류를 선택해 주세요. 맞는 종류가 없으면 맨 아래에서 새로 만들어요." }),
    visibleGroups().map((g) => {
      const kinds = state.kinds.filter((k) => k.group === g);
      if (!kinds.length) return null;
      return h("section", { class: "group" },
        h("div", { class: "group-head" }, h("span", { class: "group-no", text: String(++no).padStart(2, "0") }), h("span", { class: "group-name", text: GROUP_NAME[g] })),
        kinds.map((k) => h("button", { class: "pick", onclick: () => { adding = { from: adding?.from, step: "form", kindId: k.id, form: (k.template === "isa" || k.id === "k-irp") && !state.assets.some((x) => x.kindId === k.id && !x.closedMonth && x.name.trim() === (k.template === "isa" ? ISA_DEFAULT_NAME : "IRP")) ? { name: k.template === "isa" ? ISA_DEFAULT_NAME : "IRP" } : k.template === "fx" ? { fxRows: [{ currency: "USD", amt: "", rate: "", rateAuto: true }] } : {}, touched: {} }; render(); window.scrollTo(0, 0); } },
          h("span", { class: "txt" }, h("span", { class: "n", text: k.name }), h("span", { class: "d", text: kindDesc(k) })),
          h("span", { html: ICON.next }))));
    }),
    h("div", { style: "margin:25px 25px 40px" }, h("button", { class: "text-btn", text: "+ 새 종류 만들기", onclick: openNewKind })));
}

const FIELD = {
  name: { label: "이름", kind: "text", max: 30 },
  amount: { label: (m, debt) => `${monthName(m)} ${debt ? "남은 금액" : "금액"}`, kind: "won" },
  openDate: { label: "개설일", kind: "date", note: "개설일로 이전 기록을 어떻게 할지 정해요." },
  purpose: { label: "용도", kind: "text", max: 20 },
  maturity: { label: "만기일", kind: "date" },
  monthly: { label: (m, debt) => (debt ? "월 상환액" : "월 납입액"), kind: "won" },
  payDay: { label: (m, debt) => (debt ? "매달 상환일" : "매달 납입일"), kind: "day" },
  rate: { label: "금리", kind: "rate" },
  expected: { label: "만기 예상 수령액", kind: "won", note: "금융사가 안내한 금액을 적어요." },
  initialLoan: { label: "처음 빌린 금액", kind: "won" },
  company: { label: "금융사", kind: "text", max: 20 },
  memo: { label: "메모", kind: "text", max: 100 },
  principal: { label: "원금", kind: "won", note: "지금까지 넣은 금액이에요. 평가 손익을 보여 줄 때 써요." },
};
// 환율 글자: 소수 넷째 자리까지, 끝의 0은 둘째 자리까지만 남김 (14683500 → 1,468.35)
const rateText = (r4) => formatDecimal(r4, 4).replace(/(\.\d\d)0{1,2}$/, "$1");
// ---------- 외화 통장 통화 줄 (명세 8-7, ver 0.08) ----------
// rows: [{ currency, amt, rate, rateAuto, touched, note }]. amt·rate는 칸에 보이는 글자
const decOf = (c) => currencyOf(c)?.dec ?? 2;
const amtText = (n, c) => groupDecimal(formatDecimal(n, decOf(c)), decOf(c));
function rowWon(r) {
  const cur = currencyOf(r.currency);
  if (!cur) return null;
  const amt = parseDecimal(r.amt || "", cur.dec), rate = parseDecimal(r.rate || "", 4);
  return amt !== null && rate ? fxToWon(amt, rate, cur.dec) : null;
}
// 환율을 받아 자동 칸에 넣음. 받는 사이 통화를 바꿨으면 버림. 끝나면 그 줄의 지금 칸을 다시 찾아 고침
async function fillRate(row, done) {
  const code = row.currency;
  row.fetched = code;
  row.note = "환율을 받아 오는 중이에요.";
  const r = await fetchRate(code);
  if (row.currency !== code) return;
  if (!r) row.note = "환율을 받아 오지 못했어요. 직접 적어 주세요.";
  else {
    row.ref = r.rate4;
    if (row.rateAuto || !row.rate) { row.rate = rateText(r.rate4); row.rateAuto = true; }
    row.note = `한국은행 매매기준율 (${r.date.replace(/-/g, ".")})이에요.`;
  }
  done(row);
}
// opt: { amounts, editCurrencies, fetch, amtLabel, placeholders: { USD: "1,000.00" }, onChange }
function fxBlock(rows, opt) {
  const box = h("div", { class: "fx-block" });
  const totalV = h("span", { class: "v" });
  const totalEl = h("div", { class: "sum-line fx-total hidden" }, h("span", { class: "lb", text: "원화 합계" }), totalV); // '받은 금액' 합계 줄과 같은 모양 (Tae 2026.12.22 화)
  const upd = () => {
    for (const row of rows) if (row.els) {
      const w = rowWon(row);
      row.els.won.textContent = opt.amounts && w !== null && row.currency !== "KRW" ? `원화 ${won(w)}` : ""; // '원'은 다른 작은 금액 줄처럼 ::after로 (띄움 같게)
      // 적은 환율이 오늘 환율과 20% 넘게 다르면 알림 (원화 금액을 환율 칸에 적는 실수 막기, Tae 2026.12.21 월)
      const r4 = parseDecimal(row.rate || "", 4);
      const off = row.currency !== "KRW" && row.ref && r4 && Math.abs(r4 - row.ref) * 5 > row.ref;
      const msg = off ? `오늘 환율(${rateText(row.ref)}원)과 많이 달라요. 확인해 주세요.` : row.note || "";
      row.els.note.textContent = msg;
      row.els.note.classList.toggle("hidden", !msg);
      row.els.note.classList.toggle("bad", !!off);
      if (row.undoEl) row.undoEl.classList.toggle("same", !row.ref || r4 === row.ref);
    }
    const ws = rows.map((row) => rowWon(row.amt ? row : { ...row, amt: opt.placeholders?.[row.currency] || "" })); // 비운 칸은 저번 금액을 이어 씀
    const showTotal = opt.amounts && rows.length > 1 && ws.every((w) => w !== null);
    totalV.replaceChildren(showTotal ? won(ws.reduce((s, w) => s + w, 0)) : "", showTotal ? unit("u18") : "");
    totalEl.classList.toggle("hidden", !showTotal);
    box.classList.toggle("has-total", showTotal); // 합계가 있으면 바로 위 얇은 선은 빼고 두꺼운 선 하나만
  };
  const done = (row) => {
    if (row.els && document.activeElement !== row.els.rate) row.els.rate.value = row.rate || "";
    upd(); opt.onChange();
  };
  const fetchIfNeeded = (row) => {
    if (opt.fetch && row.rateAuto && row.fetched !== row.currency) return fillRate(row, done);
    if (opt.amounts && row.currency !== "KRW" && row.refFor !== row.currency) { // 고쳐 쓰는 칸도 오늘 환율을 기준으로 알림만
      const code = row.currency; row.refFor = code;
      fetchRate(code).then((r) => { if (r && row.currency === code) { row.ref = r.rate4; upd(); } });
    }
  };
  const input = (row, key, label, unitText) => {
    const el = h("input", { type: "text", inputmode: "decimal", autocomplete: "off", "aria-label": label, value: row[key] || "", maxlength: 20,
      placeholder: key === "amt" ? opt.placeholders?.[row.currency] || "" : "",
      oninput: (e) => {
        e.target.value = groupDecimal(e.target.value, key === "rate" ? 4 : decOf(row.currency));
        row[key] = e.target.value; row.touched = true;
        if (key === "rate") row.rateAuto = false;
        upd(); opt.onChange();
      } });
    // 환율 칸 왼쪽 끝 되돌리기: 앱이 받아 온 환율로 다시 (Tae 2026.12.21 월). 이미 같으면 옅게
    const undo = key !== "rate" ? null : h("button", { class: "rate-undo", "aria-label": `${row.currency} 환율 되돌리기`, html: ICON.undo, onclick: async () => {
      if (!row.ref) { const r = await fetchRate(row.currency); if (!r) { row.note = "환율을 받아 오지 못했어요. 직접 적어 주세요."; upd(); return; } row.ref = r.rate4; }
      row.rate = rateText(row.ref); row.rateAuto = true; el.value = row.rate; upd(); opt.onChange();
    } });
    if (undo) row.undoEl = undo;
    return { el, field: h("div", { class: "field" + (undo ? " has-undo" : "") }, undo, el, h("span", { class: "u18" + (unitText === "원" ? "" : " cur"), text: unitText })) };
  };
  const line = (label, field) => h("div", { class: "line" }, h("span", { class: "lb", text: label }), field);
  // ≡ 손잡이를 잡고 위아래로 끌어 통화 순서 바꾸기 (Tae 2026.12.21 월). 놓은 자리의 가운데 높이로 새 순서를 정함
  const dragHandle = (group, i) => {
    const hd = h("span", { class: "grip", role: "button", "aria-label": "끌어서 순서 바꾸기", html: ICON.grip });
    hd.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      hd.setPointerCapture(e.pointerId);
      const groups = [...box.querySelectorAll(":scope > .fx-row")];
      const mids = groups.map((g) => { const r = g.getBoundingClientRect(); return r.top + r.height / 2; });
      const y0 = e.clientY;
      const H = group.getBoundingClientRect().height;
      group.classList.add("dragging");
      box.classList.add("sorting");
      // 끄는 동안 놓일 자리를 미리 보여 줌: 지나간 통화들이 빈자리 쪽으로 밀려남 (Tae 2026.12.21 월)
      const target = (dy) => mids.filter((m, j) => j !== i && m < mids[i] + dy).length;
      const move = (ev) => {
        const dy = ev.clientY - y0, to = target(dy);
        group.style.transform = `translateY(${dy}px)`;
        groups.forEach((g, j) => {
          if (j === i) return;
          const shift = i < to && j > i && j <= to ? -H : to < i && j >= to && j < i ? H : 0;
          g.style.transform = shift ? `translateY(${shift}px)` : "";
        });
      };
      const up = (ev) => {
        hd.removeEventListener("pointermove", move); hd.removeEventListener("pointerup", up); hd.removeEventListener("pointercancel", up);
        const to = target(ev.clientY - y0);
        groups.forEach((g) => { g.style.transform = ""; });
        group.classList.remove("dragging"); box.classList.remove("sorting");
        if (to !== i) { const [x] = rows.splice(i, 1); rows.splice(to, 0, x); paint(); opt.onChange(); }
      };
      hd.addEventListener("pointermove", move); hd.addEventListener("pointerup", up); hd.addEventListener("pointercancel", up);
    });
    return hd;
  };
  // 매달 입력: '+ 통화 더하기'는 블록 밖(그 자산 줄 맨 아래, '11월 ○원' 아래)에 붙임
  if (opt.addCurrency) box.addEl = h("button", { class: "text-btn fx-add", text: "+ 통화 더하기", onclick: async () => {
    const code = await opt.addCurrency(rows.map((x) => x.currency));
    if (!code || rows.some((x) => x.currency === code)) return;
    const row = { currency: code, amt: "", rate: "", rateAuto: true, added: true };
    rows.push(row); paint(); opt.onChange(); fetchIfNeeded(row);
  } });
  const paint = () => {
    const kids = [];
    for (const row of rows) if (row.currency === "KRW") { row.rate = "1"; row.rateAuto = false; row.note = ""; } // 원화는 환율 1원 고정 (명세 8-7)
    rows.forEach((row, i) => {
      const used = new Set(rows.filter((x) => x !== row).map((x) => x.currency));
      const group = h("div", { class: "fx-row" + (i === rows.length - 1 ? " last" : "") });
      if (opt.editCurrencies) {
        const sel = h("select", { "aria-label": `통화 ${i + 1}`, onchange: (e) => {
          row.currency = e.target.value; row.rate = ""; row.rateAuto = true; row.note = ""; row.touched = true; row.ref = null;
          row.amt = row.amt ? groupDecimal(row.amt, decOf(row.currency)) : "";
          paint(); opt.onChange(); fetchIfNeeded(row);
        } }, CURRENCIES.map((c) => h("option", { value: c.code, text: `${c.code} · ${c.name}`, ...(c.code === row.currency ? { selected: true } : {}), ...(used.has(c.code) ? { disabled: true } : {}) })));
        const lb = rows.length > 1 ? `통화 ${i + 1}` : "통화";
        const labelEl = rows.length > 1 ? h("span", { class: "lb fx-lb" }, dragHandle(group, i), lb) : null;
        group.append(h("div", { class: "frow" }, labelEl ? h("div", { class: "line" }, labelEl, h("div", { class: "field sel-field" }, h("span", { class: "shown", text: `${row.currency} · ${currencyOf(row.currency)?.name || ""}` }), sel)) : line(lb, h("div", { class: "field sel-field" }, h("span", { class: "shown", text: `${row.currency} · ${currencyOf(row.currency)?.name || ""}` }), sel))));
      }
      if (opt.amounts) {
        const krw = row.currency === "KRW";
        const amtLb = opt.editCurrencies ? (krw ? opt.amtLabel.replace("외화", "원화") : opt.amtLabel) : krw ? "원화 금액" : `${row.currency} 금액`;
        const a = input(row, "amt", amtLb, krw ? "원" : row.currency);
        const rateLb = opt.editCurrencies ? `환율 (1 ${row.currency})` : `${row.currency} 환율`;
        const r = input(row, "rate", rateLb, "원");
        row.els = { rate: r.el, won: h("div", { class: "kor kw" }), note: h("div", { class: "note" }) };
        // 원화는 환율 칸 없이 금액만 (원화 = 적은 금액)
        // 환율 칸이 위, 외화 금액 칸이 아래. '원화 ○원'은 외화 금액 칸 아래, 환율 칸 아래는 안내 글만 (Tae 2026.12.22 화)
        group.append(...[krw ? null : h("div", { class: "frow" }, line(rateLb, r.field), row.els.note),
          h("div", { class: "frow" }, line(amtLb, a.field), krw ? row.els.note : row.els.won)].filter(Boolean));
      }
      if ((opt.editCurrencies && rows.length > 1) || row.added) { // 매달 입력에서 새로 더한 통화도 뺄 수 있음
        group.append(h("div", { class: "fx-acts" },
          h("button", { class: "text-btn", text: "− 통화 없애기", onclick: () => { rows.splice(i, 1); paint(); opt.onChange(); } })));
      }
      kids.push(group);
    });
    kids.push(totalEl); // 합계는 통화 줄 바로 아래, '+ 통화 더하기'는 그 아래
    // 매달 입력: 그 자리에서 통화 더하기 (Tae 2026.12.22 화). 저장할 때 금액을 적은 통화만 통장 통화 목록에 더함
    if (box.addEl) box.addEl.classList.toggle("hidden", rows.length >= CURRENCIES.length);
    if (opt.editCurrencies && rows.length < CURRENCIES.length) kids.push(h("button", { class: "text-btn fx-add", text: "+ 통화 더하기", onclick: () => {
      const code = CURRENCIES.find((c) => !rows.some((x) => x.currency === c.code)).code;
      const row = { currency: code, amt: "", rate: "", rateAuto: true };
      rows.push(row); paint(); opt.onChange(); fetchIfNeeded(row);
    } }));
    box.replaceChildren(...kids);
    upd();
  };
  paint();
  rows.forEach(fetchIfNeeded);
  return box;
}
// 통화 고르기 창 (매달 입력 '+ 통화 더하기'): 아직 없는 통화만
function pickCurrency(used) {
  return sheetDone((done) => [
    h("div", { class: "q", text: "어떤 통화를 더할까요?" }),
    h("div", { class: "bank-list" }, CURRENCIES.filter((c) => !used.includes(c.code)).map((c) =>
      h("button", { class: "bank-opt", onclick: () => done(c.code) }, h("span", { text: `${c.code} · ${c.name}` })))),
  ]);
}
// 매달 입력 외화 줄 → 그 달 기록. 아무 칸도 안 고쳤으면 undefined, 틀리면 null.
// 비운 외화 금액은 저번 금액(없으면 0)을 이어 씀, 환율은 칸 값 (명세 8-7, Tae 2026.12.21 월)
function monthlyFxEntry(a, e, month) {
  if (!e?.rows || !e.rows.some((r) => r.touched && r.amt)) return undefined;
  const last = lastFx(a, month);
  const rows = e.rows.filter((r) => !(r.added && !r.amt)).map((r) => ({ ...r, amt: r.amt || (last?.[r.currency] ? amtText(last[r.currency].amt, r.currency) : "0") }));
  return fxEntryOf(rows);
}
function lastFx(a, month) {
  const ms = Object.keys(a.fx || {}).filter((m) => m < month).sort();
  if (!ms.length) return null;
  // 통화마다 가장 늦은 기록
  const out = {};
  for (const m of ms) Object.assign(out, a.fx[m]);
  return out;
}

// 입력 화면 검사: 계산 쪽 검사 + 같은 종류에 같은 이름 (정리한 자산은 빼고, Tae 2026.12.22 화)
function formErrors(kind) {
  const e = checkForm(adding.editId ? { ...adding.form, amount: "0", editing: true } : adding.form, thisMonth(), kind);
  const nm = (adding.form.name || "").trim();
  if (nm && state.assets.some((a) => a.id !== adding.editId && a.kindId === adding.kindId && !a.closedMonth && a.name.trim() === nm)) e.name = "dupName";
  return e;
}
const BAD = { empty: "입력해 주세요.", dupName: "같은 종류에 같은 이름의 자산이 있어요.", dup: "같은 통화가 두 번 있어요.", invalid: "숫자를 확인해 주세요.", tooLarge: "1조 원보다 작은 금액만 넣을 수 있어요.", future: "오늘 이후 날짜는 넣을 수 없어요.", long: "30자 안으로 적어 주세요.", negative: "0원 이상만 넣을 수 있어요." };

function formScreen() {
  if (adding.orig === undefined) adding.orig = JSON.stringify(adding.form); // 처음 값: 바꿨다가 되돌리면 '바뀐 것 없음' (Tae 2026.12.22 화)
  const now = thisMonth();
  const kind = state.kinds.find((k) => k.id === adding.kindId);
  const debt = kind.group === "debt";
  const f = adding.form;
  const row = (key) => {
    if (key === "fxRows") {
      // 외화 통장 통화 줄 (명세 8-7). 추가할 때는 금액·환율까지, 편집할 때는 통화 목록만
      const block = fxBlock(f.fxRows, { amounts: !adding.editId, editCurrencies: true, fetch: !adding.editId, amtLabel: `${monthName(now)} 외화 금액`,
        onChange: () => { const e = fxEntryOf(f.fxRows); f.amount = e ? groupDigits(String(fxWon(e))) : ""; adding.touched.fxRows = true; refreshForm(); } });
      return h("div", { "data-row": "fxRows" }, block, h("div", { class: "note hidden" }));
    }
    const def0 = FIELD[key];
    const def = key === "maturity" && kind.template === "isa" ? { ...def0, note: "ISA 의무 가입 기간은 3년이에요. 만기일이 다르면 고쳐 주세요." } : def0;
    const label = typeof def.label === "function" ? def.label(now, debt) : def.label;
    const note = h("div", { class: "note hidden" });
    let field;
    const onChange = (v) => { f[key] = v; adding.touched[key] = true; refreshForm(); };
    let korEl = null;
    if (def.kind === "date") {
      const fmt = dateNoDay; // 개설일·만기일 모두 요일 없이 (Tae 2026.12.21 월)
      const shown = h("span", { class: "shown", text: f[key] ? fmt(f[key]) : "" });
      const btn = h("button", { class: "date-btn", "aria-label": label, "data-key": key, onclick: () => openDatePicker(f[key] || null, key === "openDate" ? todayStr() : null, (v) => {
        shown.textContent = v ? fmt(v) : "";
        if (key === "maturity") f.maturityAuto = false;
        if (key === "openDate" && kind.template === "isa" && (!f.maturity || f.maturityAuto)) {
          const mt = isaMaturity(v);
          f.maturity = mt || ""; f.maturityAuto = !!mt;
          const ms = app.querySelector('.date-btn[data-key="maturity"]')?.previousElementSibling;
          if (ms) ms.textContent = mt ? dateNoDay(mt) : "";
        }
        onChange(v || "");
      }) });
      field = h("div", { class: "field" }, shown, btn);
    } else {
      const unitText = { won: "원", day: "일", rate: "%" }[def.kind];
      const input = h("input", {
        type: "text", "aria-label": label, autocomplete: "off", value: f[key] || "", "data-key": key, placeholder: def.kind === "won" ? "0" : "",
        class: unitText ? "" : "txt", maxlength: def.max || (def.kind === "rate" ? 5 : def.kind === "day" ? 2 : 17),
        inputmode: def.kind === "text" ? "text" : def.kind === "rate" ? "decimal" : "numeric",
        oninput: (e) => {
          if (def.kind === "won") e.target.value = groupDigits(e.target.value);
          if (def.kind === "day") e.target.value = e.target.value.replace(/[^0-9]/g, "");
          if (def.kind === "rate") e.target.value = e.target.value.replace(/[^0-9.]/g, "");
          onChange(e.target.value);
        },
      });
      field = h("div", { class: "field" }, input, unitText ? h("span", { class: "u18", text: unitText }) : null);
      if (def.kind === "won") { korEl = h("div", { class: "kor", text: korOf(f[key]) }); input.addEventListener("input", () => { korEl.textContent = korOf(input.value); }); }
    }
    const r = h("div", { class: "frow" + (def.note && !(adding.editId && key === "openDate") ? " has-note" : ""), "data-row": key },
      h("div", { class: "line" }, h("span", { class: "lb", text: label }), field),
      korEl,
      def.note && !(adding.editId && key === "openDate") ? h("div", { class: "note", text: def.note, "data-default": def.note }) : note);
    return r;
  };
  const section = (no, title, keys, optional) => keys.length ? h("section", { class: "group" },
    h("div", { class: "group-head" }, h("span", { class: "group-no", text: no }), h("span", { class: "group-name", text: title }), optional ? h("span", { class: "opt", text: "비워 둬도 돼요" }) : null),
    keys.map(row)) : null;
  const extra = [...(!adding.editId && PRINCIPAL_FORM.has(kind.template) ? ["principal"] : []), ...(TEMPLATE_FIELDS[kind.template] || [])];
  return h("div", { class: "screen with-save" },
    h("div", { class: "topbar" }, h("button", { class: "icon-btn", "aria-label": "뒤로", html: ICON.back, onclick: leaveForm })),
    h("div", { class: "title", text: adding.editId ? "계좌 정보 편집" : `${kind.name} 추가` }),
    h("div", { class: "detail-label", text: `${GROUP_NAME[kind.group]} · ${kind.name}` }),
    h("div", { class: "desc", text: adding.editId ? "금액은 자산 화면의 달별 기록이나 매달 입력에서 고쳐요." : `이름과 ${monthName(now)} ${debt ? "남은 금액" : "금액"}만 입력하면 저장할 수 있어요. 나머지는 나중에 적어도 돼요.` }),
    section("01", "기본 정보", kind.template === "fx" || adding.editId ? ["name", "openDate"] : ["name", "amount", "openDate"], false),
    // 외화 통장은 통화를 따로 묶음으로: 통화와 통화 사이 먹색 선이 묶음 안에서만 쓰이게 (Tae 2026.12.22 화)
    kind.template === "fx" ? section("02", "통화", ["fxRows"], false) : null,
    ...(() => { let n = kind.template === "fx" ? 3 : 2; const out = [];
      if (extra.length) out.push(section(String(n++).padStart(2, "0"), `${kind.name} 정보`, extra, true));
      out.push(section(String(n).padStart(2, "0"), "추가 정보", ["company", "memo"], true)); return out; })(),
    // 순자산에 넣기: 추가 정보 아래, 정리·삭제 위 (Tae 2026.12.21 월)
    adding.editId ? h("div", { class: "inc-row" }, h("span", { class: "lb", text: "순자산에 넣기" }),
      sw(f.included !== false, "순자산에 넣기", (e) => { f.included = f.included === false; e.currentTarget.setAttribute("aria-pressed", String(f.included)); refreshForm(); })) : null,
    h("div", { style: "height:40px" }),
    adding.editId ? h("div", { class: "edit-actions" },
      state.assets.find((x) => x.id === adding.editId)?.closedMonth
        ? h("button", { class: "text-btn", text: "정리 취소", onclick: reopenThis })
        : h("button", { class: "text-btn", text: "정리", onclick: closeThis }),
      h("button", { class: "text-btn danger", text: "삭제", onclick: removeAsset })) : null,
    h("div", { class: "save-wrap" }, h("button", { class: "big-btn", disabled: true, onclick: adding.editId ? saveEdit : saveAsset }, h("span", { text: "저장" }), h("span", { class: "arrow", text: "→" }))));
}

// 입력할 때마다: 틀린 칸 아래 안내, 저장 버튼 켜고 끄기 (다시 그리지 않아 키보드가 닫히지 않게)
function refreshForm() {
  const kind = state.kinds.find((k) => k.id === adding.kindId);
  const errors = formErrors(kind);
  for (const r of app.querySelectorAll("[data-row]")) {
    const key = r.dataset.row;
    const note = r.querySelector(":scope > .note");
    const err = adding.showAll && errors[key] ? BAD[errors[key]] || BAD.invalid
      : (adding.touched[key] || errors[key] === "dupName") && adding.form[key] && errors[key] && errors[key] !== "empty" ? BAD[errors[key]] || BAD.invalid : null;
    if (err) { note.textContent = err; note.classList.add("bad"); note.classList.remove("hidden"); }
    else if (note.dataset.default) { note.textContent = note.dataset.default; note.classList.remove("bad"); }
    else { note.classList.add("hidden"); note.classList.remove("bad"); }
  }
  app.querySelector(".save-wrap .big-btn").disabled = Object.keys(errors).length > 0;
}

async function leaveForm() {
  const typed = JSON.stringify(adding.form) !== adding.orig; // 처음 값과 같으면 묻지 않음
  if (typed) {
    const kind = state.kinds.find((k) => k.id === adding.kindId);
    const r = await askUnsaved();
    if (!r) return;
    if (r === "save") {
      const errs = formErrors(kind);
      if (Object.keys(errs).length) { // 저장할 수 없으면 나가지 않고 틀린 칸으로 안내 (버건디 안내가 그 칸 아래에 뜸, Tae 2026.12.22 화)
        adding.showAll = true; refreshForm();
        const row = app.querySelector(`[data-row="${Object.keys(errs)[0]}"]`);
        if (row) { row.scrollIntoView({ block: "center", behavior: "smooth" }); row.querySelector("input")?.focus({ preventScroll: true }); }
        return;
      }
      if (adding.editId) saveEdit(); else saveAsset(); return;
    }
  }
  if (adding.editId) { detail = { id: adding.editId }; adding = null; }
  else adding = { step: "kind", from: adding.from };
  render();
}

function saveEdit() {
  try {
    const next = updateAsset(state, adding.editId, adding.form, thisMonth());
    saveState(next, storage);
    state = next;
  } catch { ask("저장하지 못했어요.", "기존 기록은 그대로예요. 다시 시도해 주세요.", [{ label: "확인", value: true, primary: true }]); return; }
  detail = { id: adding.editId }; adding = null; render(); window.scrollTo(0, 0); toast("계좌 정보를 저장했어요.");
}

async function closeThis() {
  const a = state.assets.find((x) => x.id === adding.editId);
  const now = thisMonth();
  if (monthIndex(now) <= monthIndex(a.startMonth)) {
    ask("이번 달에 시작한 자산은 정리할 수 없어요.", "잘못 만든 자산이면 삭제를 써 주세요.", [{ label: "확인", value: true, primary: true }]);
    return;
  }
  const ok = await ask(`${a.name}${eulReul(a.name)} 정리할까요?`, `만기·해지로 끝난 자산을 정리해요. ${monthName(now)}부터 순자산에서 빠지고, 지난 기록은 그대로 남아요. 받은 금액은 매달 입력에서 받은 통장에 더해 주세요. 정리는 나중에 취소할 수 있어요.`, [{ label: "취소", value: false }, { label: "정리", value: true, primary: true }]);
  if (!ok) return;
  try { const next = closeAsset(state, a.id, now); saveState(next, storage); state = next; }
  catch { ask("정리하지 못했어요.", "기존 기록은 그대로예요.", [{ label: "확인", value: true, primary: true }]); return; }
  adding = null; detail = { id: a.id }; render(); window.scrollTo(0, 0); toast("정리했어요.");
}

async function reopenThis() {
  const a = state.assets.find((x) => x.id === adding.editId);
  const ok = await ask(`${a.name} 정리를 취소할까요?`, `${monthDot(a.closedMonth)}부터 다시 순자산에 들어가요.`, [{ label: "취소", value: false }, { label: "정리 취소", value: true, primary: true }]);
  if (!ok) return;
  try { const next = reopenAsset(state, a.id); saveState(next, storage); state = next; }
  catch { ask("정리를 취소하지 못했어요.", "기존 기록은 그대로예요.", [{ label: "확인", value: true, primary: true }]); return; }
  adding = null; detail = { id: a.id }; render(); window.scrollTo(0, 0); toast("정리를 취소했어요.");
}

async function removeAsset() {
  const a = state.assets.find((x) => x.id === adding.editId);
  const ok = await ask(`${a.name}${eulReul(a.name)} 삭제할까요?`, "이 자산의 모든 달 기록이 함께 삭제되고, 되돌릴 수 없어요. 만기·해지로 끝난 자산은 삭제 대신 정리를 쓰게 될 거예요.", [{ label: "취소", value: false }, { label: "삭제", value: true, danger: true }]);
  if (!ok) return;
  try { const next = deleteAsset(state, a.id); saveState(next, storage); state = next; }
  catch { ask("삭제하지 못했어요.", "기존 기록은 그대로예요.", [{ label: "확인", value: true, primary: true }]); return; }
  adding = null; detail = null; tab = "assets"; render(); window.scrollTo(0, 0); toast("삭제했어요.");
}

const newId = () => `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function commitAsset(choice) {
  const kind = state.kinds.find((k) => k.id === adding.kindId);
  try {
    const next = addAsset(state, adding.form, thisMonth(), kind, choice, newId());
    saveState(next, storage);
    state = next;
  } catch {
    ask("저장하지 못했어요.", "기존 기록은 그대로예요. 다시 시도해 주세요.", [{ label: "확인", value: true, primary: true }]);
    return;
  }
  const fromMonthly = adding.from === "monthly";
  adding = null;
  if (!fromMonthly) tab = "assets"; // 매달 입력에서 왔으면 매달 입력으로 (적던 값 그대로)
  render();
  window.scrollTo(0, 0);
  toast("자산을 추가했어요.");
}

function saveAsset() {
  const now = thisMonth();
  const kind = state.kinds.find((k) => k.id === adding.kindId);
  if (Object.keys(formErrors(kind)).length) return;
  const q = questionFor(state, adding.form, now, kind);
  if (!q) { commitAsset(null); return; }
  openQuestionSheet(q, now);
}

function openQuestionSheet(q, now) {
  const nbsp = (s) => s.replace(/ /g, "\u00A0");
  const close = () => { back.remove(); sheet.remove(); };
  const back = h("div", { class: "sheet-back", onclick: close });
  const fromM = monthNear(q.from, now), lastM = monthNear(prevMonth(now), now);
  const how = q.monthly > 0 ? ` ${nbsp(`월 납입액 ${won(q.monthly)}원만큼`)} ${nbsp("한 달씩")} 줄여서 채워요.` : " 지금 금액과 같은 금액으로 채워요.";
  const ex = q.single ? `${lastM}은 ${won(q.lastValue)}원으로 채워요.` : `${lastM}은 ${won(q.lastValue)}원, ${fromM}은 ${won(q.fromValue)}원으로 채워요.`;
  const openSet = q.openMonth !== null;
  const sheet = h("div", { class: "sheet" + (openSet ? "" : " with-btn"), role: "dialog", "aria-modal": "true", "aria-label": "이번 달 이전의 기록은 어떻게 할까요?" },
    h("div", { class: "handle" }),
    h("div", { class: "meta", text: `${openSet ? `개설일 ${dateKo(adding.form.openDate)}` : "개설일을 비워 두었어요"} · 앱 기록 시작 ${monthKo(q.appStart)}` }),
    h("div", { class: "q" }, "이번 달 이전의 기록은", h("br"), "어떻게 할까요?"),
    h("button", { class: "choice", onclick: () => { close(); commitAsset("fill"); } },
      h("span", { class: "top" }, h("span", { text: `${fromM}부터 채워 주세요` }), h("span", { class: "ar", text: "→" })),
      h("span", { class: "d", text: `${q.fromIsOpen ? "개설한" : "앱 기록을 시작한"} ${fromM}부터 ${prevName(thisMonth())}까지 채워요.${how}` }),
      h("span", { class: "d", text: ex })),
    h("button", { class: "choice", onclick: () => { close(); commitAsset("now"); } },
      h("span", { class: "top" }, h("span", { text: "이번 달부터 기록할게요" }), h("span", { class: "ar", text: "→" })),
      h("span", { class: "d", text: "이전 기록은 비워 둬요. 이번 달 순자산 변화는 이 자산을 빼고 계산해요." })),
    openSet
      ? h("div", { class: "foot", text: "선택한 방식은 나중에 계좌 정보 창에서 바꿀 수 있어요." })
      : h("div", { class: "foot" }, `개설일이 ${monthKo(q.appStart)} 이후라면 개설일을 적어 주세요.`,
          h("button", { class: "text-btn", text: "개설일 적기", onclick: () => {
            close();
            const inp = app.querySelector('button[data-key="openDate"]');
            inp?.scrollIntoView({ block: "center" });
            inp?.click();
          } })));
  // 손잡이를 잡고 아래로 내리면 닫힘
  dragClose(sheet, close);
  document.body.append(back, sheet);
}

// 입력 중(키보드가 떠 있을 때)에는 화면 아래 고정 버튼을 숨겨, 키보드 위아래로 떠다니지 않게 한다
document.addEventListener("focusin", (e) => { if (e.target.matches("input, textarea")) document.body.classList.add("typing"); });
// 입력 칸을 누르면 칸을 비우고 원래 값은 회색 안내 글씨로 둠. 치면 새로 적히고, 아무것도 안 치고 나가면 원래 값으로 돌아감 (Weighly와 같은 방식, Tae 2026.12.21 월)
// 이름·금융사·메모 같은 글자 칸도 같은 방식 (Tae 2026.12.22 화). 여러 줄 글(문의하기)은 빼요
const NUM_INPUT = 'input[type="text"], input:not([type])';
document.addEventListener("focusin", (e) => {
  const el = e.target;
  if (!el.matches?.(NUM_INPUT) || !el.value) return;
  el.dataset.old = el.value; el.dataset.ph = el.getAttribute("placeholder") || "";
  el.setAttribute("placeholder", el.value); el.value = "";
});
document.addEventListener("focusout", (e) => {
  const el = e.target;
  if (!el.matches?.(NUM_INPUT) || el.dataset.old == null) return;
  if (el.value === "") { el.value = el.dataset.old; el.dispatchEvent(new Event("input", { bubbles: true })); }
  el.setAttribute("placeholder", el.dataset.ph); delete el.dataset.old; delete el.dataset.ph;
});
document.addEventListener("focusout", (e) => { if (e.target.matches("input, textarea")) setTimeout(() => { if (!document.activeElement?.matches("input, textarea")) { document.body.classList.remove("typing"); window.scrollBy(0, 0); } }, 50); });

// ---------- 그리기 ----------
let titleObs = null;
// 버튼 줄 작은 제목: 큰 제목(.title 또는 .page-head .t)이 버튼 줄 밑으로 가려지면 보임
function wireBarTitle() {
  titleObs?.disconnect(); titleObs = null;
  const scr = app.querySelector(".screen"); if (!scr) return;
  const bar = scr.querySelector(":scope > .page-bar, :scope > .topbar");
  const big = scr.querySelector(":scope > .title, :scope > .page-head .t, :scope > .page-head .ph-left");
  if (!bar || !big || scr.classList.contains("fit") ) return;
  const text = big.matches(".title-pick") ? big.firstChild.textContent.trim() : (big.matches(".ph-left") ? (big.querySelector(".t") || big) : big).textContent.trim();
  bar.append(h("div", { class: "bar-title", text }));
  titleObs = new IntersectionObserver(([e]) => bar.classList.toggle("titled", !e.isIntersecting && e.boundingClientRect.top < bar.getBoundingClientRect().bottom),
    { rootMargin: `-${bar.getBoundingClientRect().height}px 0px 0px 0px`, threshold: 0 });
  titleObs.observe(big);
}
function render() {
  app.replaceChildren();
  if (state === null) {
    app.append(h("div", { class: "screen" }, h("div", { class: "title", text: "기록을 읽지 못했어요." }), h("div", { class: "empty", text: "기록은 지우지 않았어요. 백업 파일이 있으면 설정에서 불러올 수 있어요." })));
    return;
  }
  // 매달 입력에서 연 자산 추가는 매달 입력 위에 (끝나면 매달 입력으로, 적던 값 그대로)
  if (adding?.from === "monthly" && adding.step === "kind") app.append(kindScreen());
  else if (adding?.from === "monthly" && adding.step === "form") { app.append(formScreen()); refreshForm(); }
  else if (monthly) app.append(monthlyScreen());
  else if (adding?.step === "kind") app.append(kindScreen());
  else if (detail) app.append(detailScreen());
  else if (adding?.step === "form") { app.append(formScreen()); refreshForm(); }
  else if (tab === "home") app.append(homeScreen());
  else if (tab === "assets") app.append(assetsScreen());
  else if (tab === "settings" && subScreen === "included") app.append(includedScreen());
  else if (tab === "settings") app.append(settingsScreen());
  else app.append(placeholder({ analysis: "분석" }[tab]));
  wireBarTitle();
}

render();
setTimeout(() => { const s = document.getElementById("splash"); s.style.opacity = "0"; setTimeout(async () => { s.remove(); await checkMaturities(); checkBackupNag(); }, 300); }, 1500);

if ("serviceWorker" in navigator && !demo) navigator.serviceWorker.register(`sw.js?v=${VERSION}`).catch(() => {});

// 더 볼 내용이 없는 화면과 창은 끌어도 움직이지 않게 (공통 규칙 20, Tae 2026.12.21 월). 넘치는 곳(긴 목록, 긴 창)만 스크롤
function canScroll(el) {
  for (let n = el; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
    if (n.scrollHeight > n.clientHeight + 1) {
      const oy = getComputedStyle(n).overflowY;
      if (oy === "auto" || oy === "scroll") return true;
    }
  }
  const root = document.scrollingElement || document.documentElement;
  return !document.querySelector(".sheet") && root.scrollHeight > window.innerHeight + 1;
}
document.addEventListener("touchmove", (e) => {
  if (e.touches && e.touches.length > 1) return;
  const tg = e.target;
  if (!tg.closest || tg.closest("input, textarea, select")) return;
  if (!canScroll(tg)) e.preventDefault();
}, { passive: false });

// 화면 어디서든 왼쪽에서 오른쪽으로 밀면 이전 화면 (Tae 2026.12.22 화: 왼쪽 50에서 화면 전체로 넓힘). 입력 칸·≡ 손잡이에서 시작하면 안 됨.
// 매달 입력·자산 추가·편집 화면도 됨: 저장하지 않은 값이 있으면 뒤로 버튼처럼 묻고, [저장]이면 저장까지 (Tae 2026.12.22 화)
let edge = null;
const canBack = () => !document.querySelector(".sheet, .backdrop") && (monthly || adding?.step === "form" || detail || subScreen || adding?.step === "kind");
document.addEventListener("touchstart", (e) => {
  const t = e.target;
  // 입력 중인 칸(커서를 옮길 수 있음)·≡ 손잡이에서 시작하면 안 됨. 입력하지 않는 칸 위에서는 됨
  edge = e.touches.length === 1 && canBack() && !t.closest?.(".grip, textarea, select") && !(t.matches?.("input") && document.activeElement === t)
    ? { x: e.touches[0].clientX, y: e.touches[0].clientY, dir: null } : null;
}, { passive: true });
// 옆으로 미는 게 분명하면(옆 10 이상, 위아래의 1.5배) 그 뒤로는 화면이 위아래로 스크롤되지 않게 막음
// (아이폰은 스크롤이 시작되면 손을 떼도 끝 신호가 안 올 수 있어서, 막지 않으면 긴 화면에서 안 됨)
document.addEventListener("touchmove", (e) => {
  if (!edge) return;
  const dx = e.touches[0].clientX - edge.x, dy = Math.abs(e.touches[0].clientY - edge.y);
  if (!edge.dir && (dx > 10 || Math.abs(dx) > 10 || dy > 10)) edge.dir = dx > 10 && dx > dy * 1.5 ? "back" : "other";
  if (edge.dir === "other") { edge = null; return; }
  if (edge.dir === "back") { e.preventDefault(); edge.last = dx; }
}, { passive: false });
const finishSwipe = (e) => {
  if (!edge) return;
  const dx = e.changedTouches?.[0] ? e.changedTouches[0].clientX - edge.x : edge.last || 0;
  const ok = edge.dir === "back" && dx >= 60;
  edge = null;
  if (!ok) return;
  if (adding?.step === "form") { leaveForm(); return; }
  if (adding?.from === "monthly" && adding.step === "kind") { adding = null; render(); return; }
  if (monthly) { leaveMonthly(); return; }
  if (detail) { backToList(); return; } else if (subScreen) subScreen = null; else if (adding?.step === "kind") adding = null;
  render(); window.scrollTo(0, 0);
};
document.addEventListener("touchend", finishSwipe);
document.addEventListener("touchcancel", finishSwipe);

// 칸 아래 안내 글: 마지막 글자를 입력 칸 '원' 끝에 맞추고 문장 끝 온점·쉼표만 그 밖으로 (Tae 2026.12.22 화)
function hangEnd(el) {
  const t = el.lastChild;
  if (!t || t.nodeType !== 3 || !/[.,]$/.test(t.data) || t.data.length < 2) return;
  const p = t.data.slice(-1);
  t.data = t.data.slice(0, -1);
  el.append(h("span", { class: "hp", text: p }));
}
new MutationObserver(() => { for (const n of document.querySelectorAll(".frow .note")) hangEnd(n); })
  .observe(document.body, { childList: true, subtree: true, characterData: true });

// Boaz 앱 (ver 0.01): 앱 틀 + 매달 입력
// 사용자 글자(자산 이름 등)는 textContent로만 넣는다 (backup-spec.md 2번)
import { loadState, saveState } from "./store.js";
import { buildRows, planSave, applyChanges, prevMonthMissing } from "./monthly.js";
import { totals, prevMonth, monthIndex, monthString, appStartMonth, value, change, monthlyTotals } from "./calc.js";
import { won, groupDigits, monthDot, monthName, thisMonth, dateDot, dateKo, monthKo, monthNear } from "./format.js";
import { TEMPLATE_FIELDS, kindDesc, questionFor, checkForm, addAsset } from "./assetadd.js";
import { demoState } from "./demo.js";

const VERSION = "0.03";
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
  back: '<svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="#1C1C1E" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>',
  down: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#1C1C1E" stroke-width="2" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  open: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#8A8883" stroke-width="2.5" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  next: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#8A8883" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>',
  eye: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#1C1C1E" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="8" cy="12" rx="4" ry="5.5"/><ellipse cx="16" cy="12" rx="4" ry="5.5"/><circle cx="9.3" cy="13.3" r="2" fill="#1C1C1E" stroke="none"/><circle cx="17.3" cy="13.3" r="2" fill="#1C1C1E" stroke="none"/></svg>',
  eyeOff: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#1C1C1E" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12.5c1 1.6 2.4 2.5 4 2.5s3-.9 4-2.5"/><path d="M12 12.5c1 1.6 2.4 2.5 4 2.5s3-.9 4-2.5"/></svg>',
  plus: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1C1C1E" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  closed: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#8A8883" stroke-width="2.5" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>',
  home: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>',
  assets: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="14" rx="3"/><path d="M3 10h18M16 15h2"/></svg>',
  analysis: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  settings: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
};

function toast(message) {
  const el = h("div", { class: "toast", role: "status", text: message, onclick: () => el.remove() });
  document.body.append(el);
  setTimeout(() => el.remove(), 2000);
}

// 팝업: buttons = [{ label, primary, value }] → 누른 value를 돌려줌
function ask(title, body, buttons) {
  return new Promise((resolve) => {
    const close = (v) => { back.remove(); resolve(v); };
    const back = h("div", { class: "backdrop", role: "dialog", "aria-modal": "true" },
      h("div", { class: "dialog" },
        h("h2", { text: title }),
        body ? h("p", { text: body }) : null,
        h("div", { class: "btns" }, buttons.map((b) => h("button", { class: b.primary ? "primary" : "", text: b.label, onclick: () => close(b.value) })))));
    document.body.append(back);
  });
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
function pageHead(left, right) {
  return h("div", { class: "page-head" }, h("div", { class: "ph-left" }, left), h("div", { class: "ph-right" }, right || null));
}

// ---------- 홈 ----------
let hideAmounts = false;
try { hideAmounts = localStorage.getItem("boaz.hide") === "1"; } catch {}
let homeRange = 6; // 6 | 12 | 0(전체)
const HIDDEN = "••••••";
const showWon = (n) => (hideAmounts ? HIDDEN : won(n));

function homeScreen() {
  const now = thisMonth();
  const t = totals(state, now);
  const showDebt = !!state.settings?.showDebt;
  const ch = t.hasData ? change(state, now) : null;
  const eye = h("button", { class: "icon-btn", "aria-label": hideAmounts ? "금액 보이기" : "금액 숨기기", html: hideAmounts ? ICON.eyeOff : ICON.eye, style: "margin-right:-12px",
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
    const txt = hideAmounts ? HIDDEN : ch.diff === 0 ? `0원${pct}` : `${up ? "▲" : "▼"} ${won(Math.abs(ch.diff))}원${pct}`;
    changeLine = h("div", { class: "home-change" }, h("span", { class: "lb", text: "저번 달보다\u00A0 " }), h("span", { class: "v" + (up ? " up" : down ? " down" : ""), text: txt }));
  }
  const parts = [["생활", t.life, "var(--ink)"], ["노후", t.retire, "var(--brass)"]];
  const barTotal = Math.max(0, t.life) + Math.max(0, t.retire);
  return h("div", { class: "screen tabbed" }, head,
    h("div", { class: "home-label" }, h("span", { text: "순자산" }), h("span", { text: monthDot(now) })),
    h("div", { class: "home-num" }, showWon(t.net), h("small", { text: " 원" })),
    changeLine,
    h("div", { class: "home-rule" }),
    homeChart(now),
    h("div", { class: "range" }, [[6, "6개월"], [12, "1년"], [0, "전체"]].map(([v, l]) =>
      h("button", { class: homeRange === v ? "on" : "", text: l, onclick: () => { homeRange = v; render(); } }))),
    h("div", { class: "home-split" },
      barTotal > 0 ? h("div", { class: "bar" }, parts.filter(([, v]) => v > 0).map(([, v, c]) => h("div", { style: `flex:${v};background:${c}` }))) : h("div", { class: "bar" }),
      h("div", { class: "cols" },
        parts.map(([l, v, c]) => h("div", { class: "col" }, h("div", { class: "k" }, h("i", { style: `background:${c}` }), l), h("div", { class: "v", text: showWon(v) }))),
        showDebt ? h("div", { class: "col" }, h("div", { class: "k" }, h("i", { style: "background:var(--gray)" }), "부채"), h("div", { class: "v", text: hideAmounts ? HIDDEN : t.debt > 0 ? won(-t.debt) : "0" })) : null)),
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
  const W = 340, H = 110, PADY = 15;
  const step = W / n;
  const xs = rows.map((_, i) => step * (i + 0.5));
  const vals = rows.map((r) => r.net);
  const known = vals.filter((v) => v !== null);
  const lo = Math.min(...known), hi = Math.max(...known);
  const y = (v) => (hi === lo ? H / 2 : PADY + (H - 2 * PADY) * (1 - (v - lo) / (hi - lo)));
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("class", "chart");
  const add = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); svg.append(e); return e; };
  const dense = n > 12;
  if (!dense) xs.forEach((x) => add("line", { x1: x, x2: x, y1: 0, y2: H, stroke: "#DAD8D2" }));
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
  const wrap = h("div", { class: "chart-wrap" }, svg, tip);
  // 달 글씨: 6개 이하가 되게 건너뜀
  const every = Math.ceil(n / 6);
  const labels = h("div", { class: "chart-months" }, rows.map((r, i) => {
    const show = (n - 1 - i) % every === 0;
    const lb = r.month.slice(5) === "01" || i === 0 && r.month.slice(0, 4) !== now.slice(0, 4) ? `${r.month.slice(2, 4)}.${Number(r.month.slice(5))}월` : `${Number(r.month.slice(5))}월`;
    return h("span", { text: show ? lb : "" });
  }));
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
  wrap.addEventListener("touchstart", (e) => { const x = e.touches[0].clientX; timer = setTimeout(() => { active = true; pick(x); }, 300); }, { passive: true });
  wrap.addEventListener("touchmove", (e) => { if (active) { e.preventDefault(); pick(e.touches[0].clientX); } else clearTimeout(timer); }, { passive: false });
  wrap.addEventListener("touchend", end); wrap.addEventListener("touchcancel", end);
  wrap.addEventListener("mousedown", (e) => { active = true; pick(e.clientX); });
  wrap.addEventListener("mousemove", (e) => { if (active) pick(e.clientX); });
  window.addEventListener("mouseup", () => { if (active) end(); });
  return h("div", { class: "home-chart" }, wrap, labels);
}

function placeholder(title) {
  return h("div", { class: "screen tabbed" }, pageHead(h("span", { class: "t", text: title })), h("div", { class: "empty", text: "다음 순서에 만들어요." }), tabbar());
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

function monthlyScreen() {
  const { month, edits, collapsed } = monthly;
  const groups = buildRows(state, month, edits);
  const dirty = Object.values(edits).some((e) => e.text !== undefined && e.text !== "");
  const select = h("select", { "aria-label": "입력할 달", onchange: (e) => { monthly = { month: e.target.value, edits: {}, collapsed }; render(); } },
    monthChoices().map((m) => h("option", { value: m, text: monthDot(m), ...(m === month ? { selected: true } : {}) })));
  const groupName = { life: "생활 자산", retire: "노후 자산", debt: "부채" };

  return h("div", { class: "screen with-save" },
    h("div", { class: "topbar" },
      h("button", { class: "icon-btn", "aria-label": "뒤로", html: ICON.back, onclick: leaveMonthly }),
      h("label", { class: "month-pick" }, monthDot(month), h("span", { html: ICON.down }), select)),
    h("div", { class: "title", text: `${monthName(month)} 입력` }),
    h("div", { class: "desc" }, "총액은 지금 금액을, 증감은 저번 달보다 늘거나 줄어든 만큼을 넣어요. 비워 두면 저번 달 금액을 이어 써요. 매달 같은 날 잔액을 적으면 변화가 정확해요.",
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
      h("button", { class: "big-btn", disabled: !dirty, onclick: saveMonthly }, h("span", { text: "저장하기" }), h("span", { class: "arrow", text: "→" }))));
}

function assetRow(r) {
  const e = monthly.edits[r.asset.id] || {};
  const mode = r.mode;
  const setEdit = (patch) => { monthly.edits[r.asset.id] = { mode, sign: "+", ...e, ...patch }; };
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
      refreshTotals();
    },
  });
  if (r.savedValue !== null && r.savedValue < 0 && mode === "total" && e.text === undefined && r.entered) input.value = `-${groupDigits(-r.savedValue)}`;
  const prevLine = r.prevValue === null ? null : h("div", { class: "sub" }, `저번 달 ${won(r.prevValue)}`, unit("u12"));
  const typedOk = r.shown.source === "typed" && !r.shown.invalid;
  const nowLine = mode === "delta" ? h("div", { class: "sub now-line" + (typedOk ? "" : " hidden"), "data-asset": r.asset.id }, `이번 달 ${typedOk ? won(r.shown.value) : ""}`, unit("u12")) : null;
  return h("div", { class: "asset" },
    h("div", { class: "asset-top" },
      h("span", { class: "asset-name", text: r.asset.name }),
      h("div", { class: "modes", role: "radiogroup", "aria-label": "넣는 방식" },
        [["total", "총액"], ["delta", "증감"]].map(([m, label]) => h("button", {
          class: mode === m ? "on" : "", role: "radio", "aria-checked": String(mode === m), text: label,
          onclick: () => { monthly.edits[r.asset.id] = { mode: m, sign: "+", text: "" }; render(); },
        })))),
    h("div", { class: "entry" },
      mode === "delta" ? h("button", { class: "sign", "aria-label": e.sign === "-" ? "빼기" : "더하기", text: e.sign === "-" ? "−" : "+", onclick: () => { setEdit({ sign: e.sign === "-" ? "+" : "-" }); render(); } }) : null,
      h("div", { class: "field" }, input, unit("u18"))),
    prevLine, nowLine);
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
        line.firstChild.textContent = `이번 달 ${ok ? won(r.shown.value) : ""}`;
      }
    }
  });
  const dirty = Object.values(monthly.edits).some((e) => e.text !== undefined && e.text !== "");
  app.querySelector(".save-wrap .big-btn").disabled = !dirty;
}

async function leaveMonthly() {
  const dirty = Object.values(monthly.edits).some((e) => e.text !== undefined && e.text !== "");
  if (dirty) {
    const ok = await ask("저장하지 않고 나갈까요?", "적은 금액은 저장되지 않아요.", [{ label: "취소", value: false }, { label: "나가기", value: true, primary: true }]);
    if (!ok) return;
  }
  monthly = null;
  render();
}

async function saveMonthly() {
  const { month, edits } = monthly;
  const confirmed = {};
  for (;;) {
    const plan = planSave(state, month, edits, confirmed);
    const issue = plan.issues[0];
    if (!issue) {
      try {
        const next = applyChanges(state, month, plan.changes);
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

function assetsScreen() {
  const now = thisMonth();
  const t = totals(state, now);
  const kindById = new Map(state.kinds.map((k) => [k.id, k]));
  const groups = visibleGroups().map((g) => ({ g, kinds: state.kinds.filter((k) => k.group === g).map((k) => ({ k, assets: state.assets.filter((a) => a.kindId === k.id && value(a, now) !== null) })).filter((x) => x.assets.length) })).filter((x) => x.kinds.length);
  let no = 0;
  return h("div", { class: "screen tabbed" },
    pageHead([h("span", { class: "t", text: "자산" }), h("span", { class: "tabs" }, h("span", { class: "on", text: "목록" }))],
      h("button", { class: "icon-btn", "aria-label": "자산 추가", html: ICON.plus, onclick: openAdd, style: "margin-right:-11px" })),
    groups.length === 0 ? h("div", { class: "empty", text: "아직 추가한 자산이 없어요. 오른쪽 위 +를 눌러 추가해 주세요." }) : null,
    groups.map(({ g, kinds }) => h("section", { class: "list-group" },
      h("div", { class: "group-head" },
        h("span", { class: "group-no", text: String(++no).padStart(2, "0") }),
        h("span", { class: "group-name", text: GROUP_NAME[g] }),
        h("span", { class: "group-total" }, g === "debt" ? (t.debt > 0 ? won(-t.debt) : "0") : won(g === "life" ? t.life : t.retire), unit("u18"))),
      kinds.map(({ k, assets }) => [
        assets.length === 1 && assets[0].name === k.name ? null
          : h("div", { class: "kind-label" }, h("span", { text: k.name }), h("span", {}, won(assets.reduce((s, a) => s + value(a, now).value, 0)), unit("u12"))),
        assets.map((a) => {
          const sub = a.purpose ? a.purpose : a.maturity ? `만기 ${dateDot(a.maturity)}` : null;
          return h("div", { class: "item" },
            h("div", {}, h("div", { class: "nm", text: a.name }), sub ? h("div", { class: "sm", text: sub }) : null),
            h("span", { class: "amt" }, won(value(a, now).value), unit("u15")));
        }),
      ]))),
    tabbar());
}

// ---------- 자산 추가 ----------
let adding = null; // { step: "kind" } | { step: "form", kindId, form, touched }

function openAdd() { adding = { step: "kind" }; render(); window.scrollTo(0, 0); }

function kindScreen() {
  let no = 0;
  return h("div", { class: "screen" },
    h("div", { class: "topbar" }, h("button", { class: "icon-btn", "aria-label": "뒤로", html: ICON.back, onclick: () => { adding = null; render(); } })),
    h("div", { class: "title", text: "자산 추가" }),
    h("div", { class: "desc", text: "추가할 자산의 종류를 선택해 주세요. 종류는 자산 화면의 편집에서 더하고 고칠 수 있어요." }),
    visibleGroups().map((g) => {
      const kinds = state.kinds.filter((k) => k.group === g);
      if (!kinds.length) return null;
      return h("section", { class: "group" },
        h("div", { class: "group-head" }, h("span", { class: "group-no", text: String(++no).padStart(2, "0") }), h("span", { class: "group-name", text: GROUP_NAME[g] })),
        kinds.map((k) => h("button", { class: "pick", onclick: () => { adding = { step: "form", kindId: k.id, form: {}, touched: {} }; render(); window.scrollTo(0, 0); } },
          h("span", { class: "txt" }, h("span", { class: "n", text: k.name }), h("span", { class: "d", text: kindDesc(k) })),
          h("span", { html: ICON.next }))));
    }),
    h("div", { style: "margin:25px 25px 40px" }, h("button", { class: "text-btn", text: "+ 새 종류 만들기", onclick: () => toast("새 종류 만들기는 다음 버전에서 열려요.") })));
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
};
const BAD = { invalid: "숫자를 확인해 주세요.", tooLarge: "1조 원보다 작은 금액만 넣을 수 있어요.", future: "오늘 이후 날짜는 넣을 수 없어요.", long: "30자 안으로 적어 주세요.", negative: "0원 이상만 넣을 수 있어요." };

function formScreen() {
  const now = thisMonth();
  const kind = state.kinds.find((k) => k.id === adding.kindId);
  const debt = kind.group === "debt";
  const f = adding.form;
  const row = (key) => {
    const def = FIELD[key];
    const label = typeof def.label === "function" ? def.label(now, debt) : def.label;
    const note = h("div", { class: "note hidden" });
    let field;
    const onChange = (v) => { f[key] = v; adding.touched[key] = true; refreshForm(); };
    if (def.kind === "date") {
      const shown = h("span", { class: "shown", text: f[key] ? dateDot(f[key]) : "" });
      const input = h("input", { type: "date", "aria-label": label, value: f[key] || "", max: new Date().toISOString().slice(0, 10), "data-key": key,
        onchange: (e) => { shown.textContent = e.target.value ? dateDot(e.target.value) : ""; onChange(e.target.value); } });
      if (key === "maturity") input.removeAttribute("max");
      field = h("div", { class: "field" }, shown, input);
    } else {
      const unitText = { won: "원", day: "일", rate: "%" }[def.kind];
      const input = h("input", {
        type: "text", "aria-label": label, autocomplete: "off", value: f[key] || "", "data-key": key,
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
    }
    const r = h("div", { class: "frow" + (def.note ? " has-note" : ""), "data-row": key },
      h("div", { class: "line" }, h("span", { class: "lb", text: label }), field),
      def.note ? h("div", { class: "note", text: def.note, "data-default": def.note }) : note);
    return r;
  };
  const section = (no, title, keys, optional) => keys.length ? h("section", { class: "group" },
    h("div", { class: "group-head" }, h("span", { class: "group-no", text: no }), h("span", { class: "group-name", text: title }), optional ? h("span", { class: "opt", text: "비워 둬도 돼요" }) : null),
    keys.map(row)) : null;
  const extra = TEMPLATE_FIELDS[kind.template] || [];
  return h("div", { class: "screen with-save" },
    h("div", { class: "topbar" }, h("button", { class: "icon-btn", "aria-label": "뒤로", html: ICON.back, onclick: leaveForm })),
    h("div", { class: "label-top", text: `${GROUP_NAME[kind.group]} · ${kind.name}` }),
    h("div", { class: "title", text: `${kind.name} 추가` }),
    h("div", { class: "desc", text: `이름과 ${monthName(now)} ${debt ? "남은 금액" : "금액"}만 적으면 저장할 수 있어요. 나머지는 나중에 적어도 돼요.` }),
    section("01", "기본 정보", ["name", "amount", "openDate"], false),
    section("02", `${kind.name} 정보`, extra, true),
    section(extra.length ? "03" : "02", "더 적기", ["company", "memo"], true),
    h("div", { style: "height:40px" }),
    h("div", { class: "save-wrap" }, h("button", { class: "big-btn", disabled: true, onclick: saveAsset }, h("span", { text: "저장" }), h("span", { class: "arrow", text: "→" }))));
}

// 입력할 때마다: 틀린 칸 아래 안내, 저장 버튼 켜고 끄기 (다시 그리지 않아 키보드가 닫히지 않게)
function refreshForm() {
  const kind = state.kinds.find((k) => k.id === adding.kindId);
  const errors = checkForm(adding.form, thisMonth(), kind);
  for (const r of app.querySelectorAll("[data-row]")) {
    const key = r.dataset.row;
    const note = r.querySelector(".note");
    const err = adding.touched[key] && adding.form[key] && errors[key] && errors[key] !== "empty" ? BAD[errors[key]] || BAD.invalid : null;
    if (err) { note.textContent = err; note.classList.add("bad"); note.classList.remove("hidden"); }
    else if (note.dataset.default) { note.textContent = note.dataset.default; note.classList.remove("bad"); }
    else { note.classList.add("hidden"); note.classList.remove("bad"); }
  }
  app.querySelector(".save-wrap .big-btn").disabled = Object.keys(errors).length > 0;
}

async function leaveForm() {
  const typed = Object.values(adding.form).some((v) => v);
  if (typed) {
    const ok = await ask("저장하지 않고 나갈까요?", "적은 내용은 저장되지 않아요.", [{ label: "취소", value: false }, { label: "나가기", value: true, primary: true }]);
    if (!ok) return;
  }
  adding = { step: "kind" };
  render();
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
  adding = null;
  tab = "assets";
  render();
  window.scrollTo(0, 0);
  toast("자산을 추가했어요.");
}

function saveAsset() {
  const now = thisMonth();
  const kind = state.kinds.find((k) => k.id === adding.kindId);
  if (Object.keys(checkForm(adding.form, now, kind)).length) return;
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
      h("span", { class: "d", text: `${q.fromIsOpen ? "개설한" : "앱 기록을 시작한"} ${fromM}부터 저번 달까지 채워요.${how}` }),
      h("span", { class: "d", text: ex })),
    h("button", { class: "choice", onclick: () => { close(); commitAsset("now"); } },
      h("span", { class: "top" }, h("span", { text: "이번 달부터 기록할게요" }), h("span", { class: "ar", text: "→" })),
      h("span", { class: "d", text: "이전 기록은 비워 둬요. 이번 달 순자산 변화는 이 자산을 빼고 계산해요." })),
    openSet
      ? h("div", { class: "foot", text: "선택한 방식은 나중에 계좌 정보 창에서 바꿀 수 있어요." })
      : h("div", { class: "foot" }, `개설일이 ${monthKo(q.appStart)} 이후라면 개설일을 적어 주세요.`,
          h("button", { class: "text-btn", text: "개설일 적기", onclick: () => {
            close();
            const inp = app.querySelector('input[data-key="openDate"]');
            inp?.scrollIntoView({ block: "center" });
            try { inp?.showPicker(); } catch { inp?.focus(); }
          } })));
  // 손잡이를 잡고 아래로 내리면 닫힘
  let y0 = null;
  sheet.addEventListener("touchstart", (e) => { y0 = e.touches[0].clientY; }, { passive: true });
  sheet.addEventListener("touchmove", (e) => { if (y0 === null) return; const dy = Math.max(0, e.touches[0].clientY - y0); sheet.style.transform = `translateY(${dy}px)`; }, { passive: true });
  sheet.addEventListener("touchend", (e) => { if (y0 === null) return; const dy = e.changedTouches[0].clientY - y0; y0 = null; if (dy > 80) close(); else sheet.style.transform = ""; });
  document.body.append(back, sheet);
}

// ---------- 그리기 ----------
function render() {
  app.replaceChildren();
  if (state === null) {
    app.append(h("div", { class: "screen" }, h("div", { class: "title", text: "기록을 읽지 못했어요." }), h("div", { class: "empty", text: "기록은 지우지 않았어요. 백업 파일이 있으면 설정에서 불러올 수 있어요." })));
    return;
  }
  if (monthly) app.append(monthlyScreen());
  else if (adding?.step === "kind") app.append(kindScreen());
  else if (adding?.step === "form") { app.append(formScreen()); refreshForm(); }
  else if (tab === "home") app.append(homeScreen());
  else if (tab === "assets") app.append(assetsScreen());
  else app.append(placeholder({ analysis: "분석", settings: "설정" }[tab]));
}

render();
setTimeout(() => { const s = document.getElementById("splash"); s.style.opacity = "0"; setTimeout(() => s.remove(), 300); }, 800);

if ("serviceWorker" in navigator && !demo) navigator.serviceWorker.register(`sw.js?v=${VERSION}`).catch(() => {});

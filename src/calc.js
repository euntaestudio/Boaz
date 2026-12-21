import { fxWon, currencyOf } from "./fx.js";
// Boaz 계산 (ver 0.02)
// 기준: docs/calc-spec.md. 금액은 모두 원 단위 정수. 부동소수점 계산을 쓰지 않는다.

export const AMOUNT_LIMIT = 1_000_000_000_000; // 1조 원 (이 값 이상은 막음)

// ---------- 달 ----------

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function monthIndex(ym) {
  const m = MONTH_RE.exec(ym);
  if (!m) throw new Error(`잘못된 달: ${ym}`);
  return Number(m[1]) * 12 + (Number(m[2]) - 1);
}

export function monthString(idx) {
  const y = Math.floor(idx / 12);
  const mo = idx - y * 12 + 1;
  return `${String(y).padStart(4, "0")}-${String(mo).padStart(2, "0")}`;
}

export function prevMonth(ym) {
  return monthString(monthIndex(ym) - 1);
}

// ---------- 정수 검사 ----------

// -0은 0으로 바꿔서 돌려준다 (−/+ 버튼과 0원이 만나면 -0이 생길 수 있음)
function assertSafe(n, what) {
  if (!Number.isSafeInteger(n)) throw new Error(`안전한 정수가 아님: ${what} = ${n}`);
  return n === 0 ? 0 : n;
}

// ---------- 반올림 (10분의 1 퍼센트) ----------
// numerator / denominator * 100 을 소수 첫째 자리까지, 0에서 먼 쪽으로 반올림.
// 돌려주는 값은 10분의 1 퍼센트 정수 (7.1% → 71). denominator는 0보다 커야 한다.
export function roundTenths(numerator, denominator) {
  assertSafe(numerator, "numerator");
  assertSafe(denominator, "denominator");
  if (denominator <= 0) return null;
  const n = BigInt(numerator);
  const d = BigInt(denominator);
  const neg = n < 0n;
  const a = (neg ? -n : n) * 1000n; // 100(퍼센트) × 10(소수 첫째 자리)
  let q = a / d;
  const r = a % d;
  if (r * 2n >= d) q += 1n; // 반 이상이면 올림 (절댓값 기준이라 0에서 먼 쪽)
  const out = Number(neg ? -q : q);
  return out === 0 ? 0 : out; // -0 방지
}

// ---------- 한 자산의 그 달 금액 ----------

function sortedRecordMonths(asset) {
  // 캐시 없이 매번 계산 (기록을 믿지 않고 원래 기록에서 다시)
  return Object.keys(asset.records || {})
    .map((k) => monthIndex(k))
    .sort((a, b) => a - b);
}

export function value(asset, ym) {
  const m = monthIndex(ym);
  const start = monthIndex(asset.startMonth);
  if (m < start) return null;
  if (asset.closedMonth && m >= monthIndex(asset.closedMonth)) return null; // 정리한 달부터는 없음 (명세 2번)
  const months = sortedRecordMonths(asset);
  let found = null;
  for (const r of months) {
    if (r < start) continue; // 시작 달 앞 기록은 쓰지 않음
    if (r > m) break;
    found = r;
  }
  if (found === null) return null;
  const v = asset.records[monthString(found)];
  return { value: assertSafe(v, `기록 ${asset.id} ${monthString(found)}`), carried: found !== m };
}

// ---------- 데이터 검사 ----------
// 깨진 데이터는 조용히 빼지 않고 계산을 멈춘다 (명세 1번).
export function validateData(data) {
  if (!data || !Array.isArray(data.kinds) || !Array.isArray(data.assets)) throw new Error("데이터 모양이 틀림");
  const ids = new Set();
  for (const k of data.kinds) {
    if (ids.has(k.id)) throw new Error(`종류 id 중복: ${k.id}`);
    ids.add(k.id);
    if (k.group !== "life" && k.group !== "retire" && k.group !== "debt") throw new Error(`잘못된 묶음: ${k.group}`);
    if (typeof k.name !== "string") throw new Error(`종류 이름이 글자가 아님: ${k.id}`);
  }
  const assetIds = new Set();
  for (const a of data.assets) {
    if (assetIds.has(a.id)) throw new Error(`자산 id 중복: ${a.id}`);
    assetIds.add(a.id);
    if (typeof a.name !== "string") throw new Error(`자산 이름이 글자가 아님: ${a.id}`);
    if (!ids.has(a.kindId)) throw new Error(`종류 없음: ${a.kindId}`);
    const h = a.history === undefined ? "new" : a.history;
    if (h !== "new" && h !== "now" && h !== "filled") throw new Error(`잘못된 처음 기록 방식: ${a.history}`);
    if (a.filledMonths !== undefined) {
      if (!Array.isArray(a.filledMonths)) throw new Error("filledMonths 모양이 틀림");
      const st = monthIndex(a.startMonth);
      for (const fm of a.filledMonths) {
        if (monthIndex(fm) < st) throw new Error(`채운 달이 시작 달보다 앞: ${fm}`);
        if (!a.records || !(fm in a.records)) throw new Error(`채운 달에 기록 없음: ${fm}`);
      }
    }
    inYearRange(a.startMonth);
    if (a.closedMonth !== undefined && a.closedMonth !== null) {
      inYearRange(a.closedMonth); // 모양도 함께 검사 (monthIndex)
      if (monthIndex(a.closedMonth) <= monthIndex(a.startMonth)) throw new Error(`정리한 달이 시작 달보다 늦지 않음: ${a.id}`);
    }
    if (a.principal !== undefined && a.principal !== null) {
      if (typeof a.principal !== "object" || Array.isArray(a.principal)) throw new Error(`원금 모양이 틀림: ${a.id}`);
      for (const [k, v] of Object.entries(a.principal)) {
        inYearRange(k);
        assertSafe(v, `원금 ${a.id} ${k}`);
        if (v < 0 || v >= AMOUNT_LIMIT) throw new Error(`원금이 범위 밖: ${a.id} ${k}`);
      }
    }
    if (a.excluded !== undefined && typeof a.excluded !== "boolean") throw new Error(`순자산 제외 값이 틀림: ${a.id}`);
    // 외화 통장 (명세 8-7, ver 0.08): 통화 목록, 달마다 통화별 외화 금액·환율, 원화 기록 = fxWon
    if (a.currency !== undefined) throw new Error(`예전 외화 모양이 남아 있음: ${a.id}`);
    if (a.currencies !== undefined) {
      if (!Array.isArray(a.currencies) || !a.currencies.length) throw new Error(`통화 목록이 틀림: ${a.id}`);
      if (new Set(a.currencies).size !== a.currencies.length) throw new Error(`통화가 겹침: ${a.id}`);
      for (const c of a.currencies) if (!currencyOf(c)) throw new Error(`모르는 통화: ${a.id}`);
    }
    if (a.fx !== undefined) {
      if (a.fx === null || typeof a.fx !== "object" || Array.isArray(a.fx)) throw new Error(`외화 기록 모양이 틀림: ${a.id}`);
      if (a.currencies === undefined) throw new Error(`외화 기록에 통화 목록이 없음: ${a.id}`);
      for (const [k, f] of Object.entries(a.fx)) {
        inYearRange(k);
        const w = fxWon(f);
        if (w === null) throw new Error(`외화 금액·환율이 틀림: ${a.id} ${k}`);
        if (!a.records || a.records[k] !== w) throw new Error(`외화 기록과 원화 기록이 다름: ${a.id} ${k}`);
      }
    }
    const isDebt = data.kinds.find((k) => k.id === a.kindId).group === "debt";
    for (const [k, v] of Object.entries(a.records || {})) {
      inYearRange(k);
      assertSafe(v, `기록 ${a.id} ${k}`);
      const bad = checkAmount(v, a.allowNegative === true, isDebt);
      if (bad) throw new Error(`기록 금액이 입력 규칙에 어긋남 (${bad}): ${a.id} ${k}`);
    }
  }
}

// 달은 1970-01 ~ 2100-12만 (엉뚱한 해의 기록 하나로 계산이 수천 달로 늘어나는 것을 막음)
export const MIN_MONTH = "1970-01", MAX_MONTH = "2100-12";
function inYearRange(ym) {
  const m = monthIndex(ym);
  if (m < monthIndex(MIN_MONTH) || m > monthIndex(MAX_MONTH)) throw new Error(`달이 범위 밖: ${ym}`);
}

// ---------- 합계 ----------

function groupOf(data, asset) {
  const kind = data.kinds.find((k) => k.id === asset.kindId);
  if (!kind) throw new Error(`종류 없음: ${asset.kindId}`);
  if (kind.group !== "life" && kind.group !== "retire" && kind.group !== "debt") {
    throw new Error(`잘못된 묶음: ${kind.group}`);
  }
  return kind.group;
}

export function totals(data, ym) {
  validateData(data);
  const showDebt = !!(data.settings && data.settings.showDebt);
  let life = 0, retire = 0, debt = 0;
  let visible = false;
  for (const asset of data.assets) {
    if (asset.excluded === true) continue; // 순자산에서 뺀 자산 (명세 8-6)
    const v = value(asset, ym);
    if (v === null) continue;
    const g = groupOf(data, asset);
    if (g === "life") { life = assertSafe(life + v.value, "life"); visible = true; }
    else if (g === "retire") { retire = assertSafe(retire + v.value, "retire"); visible = true; }
    else { debt = assertSafe(debt + v.value, "debt"); if (showDebt) visible = true; }
  }
  const assetsTotal = assertSafe(life + retire, "assetsTotal");
  const net = visible ? assertSafe(showDebt ? assetsTotal - debt : assetsTotal, "net") : null;
  return { life, retire, debt, assetsTotal, net, hasData: visible };
}

// ---------- 저번 달 대비 ----------

// 자산 하나가 net에 더해지는 부호: 생활·노후 +1, 보이는 부채 −1, 숨긴 부채 0
function signOf(data, asset) {
  const g = groupOf(data, asset);
  if (g === "debt") return data.settings && data.settings.showDebt ? -1 : 0;
  return 1;
}

const historyOf = (asset) => (asset.history === undefined ? "new" : asset.history);

export function change(data, ym) {
  const now = totals(data, ym); // 데이터 검사 포함
  const pm = prevMonth(ym);
  const before = totals(data, pm);
  if (!now.hasData || !before.hasData) return null;
  let diff = 0;
  for (const a of data.assets) {
    if (a.excluded === true) continue; // 순자산에서 뺀 자산 (명세 8-6)
    const sign = signOf(data, a);
    if (sign === 0) continue;
    const cur = value(a, ym);
    const prev = value(a, pm);
    const curV = cur === null ? 0 : cur.value;
    let base = prev === null ? 0 : prev.value;
    if (historyOf(a) === "now" && prev === null && cur !== null) base = curV; // 처음 적은 달은 변화로 안 봄
    diff = assertSafe(diff + sign * (curV - base), "diff");
  }
  const pctTenths = before.net === 0 ? null : roundTenths(diff, Math.abs(before.net));
  return { diff, pctTenths };
}

// ---------- 원금과 평가 손익 (명세 8-5) ----------
export function principalAt(asset, ym) {
  const m = monthIndex(ym);
  const start = monthIndex(asset.startMonth);
  if (m < start) return null;
  if (asset.closedMonth && m >= monthIndex(asset.closedMonth)) return null;
  const p = asset.principal;
  if (!p || typeof p !== "object") return null;
  let found = null;
  for (const k of Object.keys(p)) {
    const r = monthIndex(k);
    if (r < start || r > m) continue;
    if (found === null || r > found) found = r;
  }
  if (found === null) return null;
  return { value: p[monthString(found)], carried: found !== m };
}
export function gain(asset, ym) {
  const v = value(asset, ym);
  const p = principalAt(asset, ym);
  if (v === null || p === null) return null;
  const diff = assertSafe(v.value - p.value, "gain");
  return { value: v.value, principal: p.value, diff, pctTenths: p.value > 0 ? roundTenths(diff, p.value) : null };
}

// ---------- 입력 ----------

export function checkAmount(v, allowNegative, isDebt = false) {
  if (typeof v !== "number" || !Number.isInteger(v)) return "notInteger";
  if (Math.abs(v) >= AMOUNT_LIMIT) return "tooLarge";
  if (v < 0 && (isDebt || !allowNegative)) return "negative";
  return null;
}

// 입력 칸 글자 → 금액. 쉼표는 있어도 되고 없어도 됨. 숫자 말고 다른 글자(소수점 포함)가 있으면 null.
export function parseAmountText(text) {
  if (typeof text !== "string") return null;
  const raw = text.trim();
  // 쉼표 없이 숫자만, 또는 세 자리마다 쉼표 (1,111,000). 그 밖은 null
  if (!/^\d+$/.test(raw) && !/^\d{1,3}(,\d{3})+$/.test(raw)) return null;
  const s = raw.replace(/,/g, "");
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : null;
}

export function applyDelta(asset, ym, delta) {
  const before = value(asset, prevMonth(ym));
  const base = before === null ? 0 : before.value;
  return assertSafe(base + delta, "applyDelta");
}

// ---------- 앞 달 채우기 ----------

export function backfill(startMonth, firstMonth, firstValue, monthly) {
  if (!Number.isSafeInteger(firstValue) || !Number.isSafeInteger(monthly)) return null;
  if (firstValue < 0 || monthly < 0) return null; // 앞 달 채우기는 0원 이상 자산, 0원 이상 납입액만
  const s = monthIndex(startMonth);
  const f = monthIndex(firstMonth);
  const out = {};
  for (let k = s; k < f; k++) {
    const v = firstValue - monthly * (f - k);
    out[monthString(k)] = v < 0 ? 0 : assertSafe(v, "backfill");
  }
  return out;
}

// ---------- 부채 갚은 비율 ----------

export function repaidTenths(initialLoan, remaining) {
  if (initialLoan === null || initialLoan === undefined || initialLoan <= 0) return null;
  if (remaining === null || remaining === undefined) return null;
  assertSafe(remaining, "remaining");
  if (remaining > initialLoan) return null;
  const r = roundTenths(initialLoan - remaining, initialLoan);
  return remaining > 0 && r >= 1000 ? 999 : r; // 다 갚기 전에는 99.9%까지만
}

// ---------- 저축 목표 ----------

function capBelowTarget(numerator, target, r) {
  return numerator < target && r >= 1000 ? 999 : r; // 목표에 닿기 전에는 99.9%까지만
}

// 달성률과 그때 쓴 분자 (① 순자산, ② 모은 금액)를 같이 돌려줌. 화면의 '9,360,000원 / 12,000,000원'용
export function goalTenths(data, ym, target, kind, periodStartMonth, periodEndMonth) {
  const p = goalProgress(data, ym, target, kind, periodStartMonth, periodEndMonth);
  return p === null ? null : p.tenths;
}
export function goalProgress(data, ym, target, kind, periodStartMonth, periodEndMonth) {
  validateData(data);
  if (!(target > 0)) return null;
  assertSafe(target, "target");
  // 기간 목표의 끝 달 (명세 8 ②, ver 0.10): 끝 달이 지나면 끝 달 결과로 멈춤
  if (kind === "period" && periodEndMonth !== undefined && periodEndMonth !== null) {
    const e = monthIndex(periodEndMonth);
    if (e < monthIndex(periodStartMonth)) throw new Error("끝 달이 시작 달보다 앞");
    if (monthIndex(ym) < monthIndex(periodStartMonth)) return null; // 기간 시작 전
    if (monthIndex(ym) > e) ym = periodEndMonth;
  }
  const now = totals(data, ym);
  if (!now.hasData) return null;
  if (kind === "net") return { value: now.net, tenths: capBelowTarget(now.net, target, roundTenths(now.net, target)) };
  if (kind === "period") {
    const m = monthIndex(ym);
    const s = monthIndex(periodStartMonth);
    if (m < s) return null; // 기간 시작 전
    const baseMonth = monthString(s - 1);
    if (!totals(data, baseMonth).hasData) return null;
    let saved = 0;
    for (const a of data.assets) {
      if (a.excluded === true) continue; // 순자산에서 뺀 자산 (명세 8-6)
      const sign = signOf(data, a);
      if (sign === 0) continue;
      const cur = value(a, ym);
      const curV = cur === null ? 0 : cur.value;
      const b = value(a, baseMonth);
      let base = b === null ? 0 : b.value;
      if (b === null && historyOf(a) === "now") {
        base = 0;
        for (let k = s; k <= m; k++) {
          const v = value(a, monthString(k));
          if (v !== null) { base = v.value; break; }
        }
      }
      saved = assertSafe(saved + sign * (curV - base), "saved");
    }
    return { value: saved, tenths: capBelowTarget(saved, target, roundTenths(saved, target)) };
  }
  throw new Error(`잘못된 목표 종류: ${kind}`);
}

// ---------- 앱 기록을 시작한 달 ----------

export function appStartMonth(data) {
  validateData(data);
  let best = null;
  for (const a of data.assets) {
    if (a.excluded === true) continue; // 순자산에서 뺀 자산 (명세 8-6)
    if (groupOf(data, a) === "debt") continue; // 부채는 세지 않음 (명세 8-1)
    const start = monthIndex(a.startMonth);
    const end = a.closedMonth ? monthIndex(a.closedMonth) : Infinity;
    for (const k of Object.keys(a.records || {})) {
      const r = monthIndex(k);
      if (r >= start && r < end && (best === null || r < best)) best = r;
    }
  }
  return best === null ? null : monthString(best);
}

export function applyFill(asset, from, monthly) {
  if (from === null || from === undefined) return asset;
  const start = monthIndex(asset.startMonth);
  let first = null;
  for (const k of Object.keys(asset.records || {})) {
    const r = monthIndex(k);
    if (r >= start && (first === null || r < first)) first = r;
  }
  if (first === null) return asset;
  const firstYm = monthString(first);
  const filled = backfill(from, firstYm, asset.records[firstYm], monthly);
  if (filled === null) return asset;
  const records = { ...asset.records };
  const filledMonths = [];
  for (const k of Object.keys(filled).sort()) {
    if (k in records) continue; // 이미 적은 달은 덮어쓰지 않음
    records[k] = filled[k];
    filledMonths.push(k);
  }
  const newStart = Math.min(start, monthIndex(from));
  return { ...asset, records, filledMonths, history: "filled", startMonth: monthString(newStart) };
}

export function fillStart(appStart, openMonth, firstMonth) {
  if (appStart === null || appStart === undefined) return null;
  let s = monthIndex(appStart);
  if (openMonth !== null && openMonth !== undefined) s = Math.max(s, monthIndex(openMonth));
  return s < monthIndex(firstMonth) ? monthString(s) : null;
}

// ---------- 앱 안 검산 ----------
// totals()와 다른 길로 다시 더해서 맞춰 본다.

export function verify(data, ym) {
  try {
    const t = totals(data, ym);
    const showDebt = !!(data.settings && data.settings.showDebt);
    const lifeRetireIds = new Set(data.kinds.filter((k) => k.group !== "debt").map((k) => k.id));
    let lifeRetire = 0, all = 0;
    for (const a of data.assets) {
      if (a.excluded === true) continue; // 순자산에서 뺀 자산 (명세 8-6)
      const v = value(a, ym);
      if (v === null) continue;
      all += v.value;
      if (lifeRetireIds.has(a.kindId)) lifeRetire += v.value;
    }
    const ok =
      t.life + t.retire === lifeRetire &&
      t.life + t.retire + t.debt === all &&
      t.assetsTotal === t.life + t.retire &&
      (t.net === null) === !t.hasData &&
      (t.net === null || t.net === (showDebt ? t.assetsTotal - t.debt : t.assetsTotal)) &&
      [t.life, t.retire, t.debt, t.assetsTotal, lifeRetire, all].every(Number.isSafeInteger);
    return ok;
  } catch {
    return false;
  }
}

// ---------- 여러 달 합계를 한 번에 (백업·엑셀·그래프용) ----------
// from~to 달마다 totals()와 같은 { life, retire, debt, assetsTotal, net, hasData }를 돌려준다.
// totals()를 달마다 부르면 느려서, 자산마다 기록을 한 번 정렬하고 달을 따라 한 번 훑는다.
export function monthlyTotals(data, fromYm, toYm) {
  validateData(data);
  const showDebt = !!(data.settings && data.settings.showDebt);
  const from = monthIndex(fromYm), to = monthIndex(toYm);
  const n = Math.max(0, to - from + 1);
  const life = new Array(n).fill(0), retire = new Array(n).fill(0), debt = new Array(n).fill(0);
  const visible = new Array(n).fill(false);
  for (const a of data.assets) {
    if (a.excluded === true) continue; // 순자산에서 뺀 자산 (명세 8-6)
    const g = groupOf(data, a);
    const start = monthIndex(a.startMonth);
    const recs = Object.keys(a.records || {})
      .map((k) => [monthIndex(k), a.records[k]])
      .filter(([r]) => r >= start)
      .sort((x, y) => x[0] - y[0]);
    let j = -1, cur = null;
    const end = a.closedMonth ? monthIndex(a.closedMonth) : Infinity; // 정리한 달부터는 없음 (명세 2번)
    // from 이전 기록 중 마지막을 찾아 둠 (이어 쓰기)
    while (j + 1 < recs.length && recs[j + 1][0] < from) { j++; cur = recs[j][1]; }
    for (let i = 0; i < n; i++) {
      const m = from + i;
      if (m >= end) break;
      while (j + 1 < recs.length && recs[j + 1][0] <= m) { j++; cur = recs[j][1]; }
      if (j < 0) continue;
      if (g === "life") { life[i] = assertSafe(life[i] + cur, "life"); visible[i] = true; }
      else if (g === "retire") { retire[i] = assertSafe(retire[i] + cur, "retire"); visible[i] = true; }
      else { debt[i] = assertSafe(debt[i] + cur, "debt"); if (showDebt) visible[i] = true; }
    }
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const assetsTotal = assertSafe(life[i] + retire[i], "assetsTotal");
    const net = visible[i] ? assertSafe(showDebt ? assetsTotal - debt[i] : assetsTotal, "net") : null;
    out.push({ month: monthString(from + i), life: life[i] === 0 ? 0 : life[i], retire: retire[i] === 0 ? 0 : retire[i], debt: debt[i] === 0 ? 0 : debt[i], assetsTotal, net, hasData: visible[i] });
  }
  return out;
}

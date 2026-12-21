// Boaz independent reference implementation (written from docs/calc-spec.md only).
// Technique: all money/percent arithmetic in BigInt; months as BigInt counts;
// value() walks months downward one by one. Results are converted to Number at the end.

const ZERO = 0n;

// ---- month helpers ----------------------------------------------------------
function isDigit(ch) {
  return ch >= "0" && ch <= "9" && ch.length === 1;
}
function allDigits(s) {
  if (s.length === 0) return false;
  for (let i = 0; i < s.length; i++) if (!isDigit(s[i])) return false;
  return true;
}
function isMonthString(str) {
  if (typeof str !== "string") return false;
  const parts = str.split("-");
  if (parts.length !== 2) return false;
  if (parts[0].length !== 4 || parts[1].length !== 2) return false;
  if (!allDigits(parts[0]) || !allDigits(parts[1])) return false;
  const mo = Number(parts[1]);
  return mo >= 1 && mo <= 12;
}
function monthIndex(str) {
  if (!isMonthString(str)) throw new Error("bad month: " + String(str));
  const parts = str.split("-");
  let y = 0n;
  for (const ch of parts[0]) y = y * 10n + BigInt(ch.charCodeAt(0) - 48);
  const mo = BigInt((parts[1].charCodeAt(0) - 48) * 10 + (parts[1].charCodeAt(1) - 48));
  return y * 12n + (mo - 1n);
}
function monthString(idx) {
  const y = idx / 12n; // idx assumed >= 0 for real years
  const mo = idx % 12n + 1n;
  return String(y).padStart(4, "0") + "-" + String(mo).padStart(2, "0");
}
function prevMonth(str) {
  return monthString(monthIndex(str) - 1n);
}

function big(v) {
  if (typeof v === "bigint") return v;
  if (typeof v !== "number" || !Number.isInteger(v)) throw new Error("non-integer amount: " + v);
  return BigInt(v);
}
function bigAbs(v) {
  return v < ZERO ? -v : v;
}

// ---- rounding ---------------------------------------------------------------
// round_half_away_from_zero(n * 1000 / d), d > 0, exact via BigInt.
function roundTenthsBig(n, d) {
  if (d <= ZERO) return null;
  const num = n * 1000n;
  let q = num / d; // truncates toward zero
  const r = num % d; // same sign as num
  if (bigAbs(r) * 2n >= d) q += num < ZERO ? -1n : 1n;
  return q;
}

export function refRoundTenths(numerator, denominator) {
  const r = roundTenthsBig(big(numerator), big(denominator));
  return r === null ? null : Number(r);
}

// ---- data validation (spec section 1) ----------------------------------------
// stored months must lie in 1970-01 .. 2100-12 (ver 0.03)
const DATA_MIN = 1970n * 12n;
const DATA_MAX = 2100n * 12n + 11n;
function isDataMonth(str) {
  if (!isMonthString(str)) return false;
  const i = monthIndex(str);
  return i >= DATA_MIN && i <= DATA_MAX;
}
// isDebt: null when the group is unknown here (standalone asset); then the debt rule is checked by refValidateData
function validateAsset(asset, isDebt = false) {
  if (!asset || typeof asset !== "object") throw new Error("bad asset");
  if (!isDataMonth(asset.startMonth)) throw new Error("bad startMonth: " + String(asset.startMonth));
  const recs = asset.records;
  if (recs === null || typeof recs !== "object") throw new Error("bad records on asset " + asset.id);
  const allowNeg = asset.allowNegative === true;
  for (const key of Object.keys(recs)) {
    if (!isDataMonth(key)) throw new Error("bad record month: " + key);
    const v = recs[key];
    if (typeof v !== "number" || !Number.isSafeInteger(v)) throw new Error("bad record value at " + key + ": " + String(v));
    const why = refCheckAmount(v, allowNeg, isDebt);
    if (why !== null) throw new Error("record at " + key + " fails checkAmount: " + why);
  }
  // ver 0.04: closedMonth (null/undefined = not closed) must be a data month strictly after startMonth
  const cm = asset.closedMonth;
  if (cm !== null && cm !== undefined) {
    if (!isDataMonth(cm)) throw new Error("bad closedMonth: " + String(cm));
    if (monthIndex(cm) <= monthIndex(asset.startMonth)) throw new Error("closedMonth not after startMonth: " + cm);
  }
  // ver 0.05: principal (absent/undefined = none) must be a plain object of data months -> 0 <= safe int < 1조
  const pr = asset.principal;
  if (pr !== undefined) {
    if (pr === null || typeof pr !== "object" || Array.isArray(pr)) throw new Error("bad principal");
    for (const key of Object.keys(pr)) {
      if (!isDataMonth(key)) throw new Error("bad principal month: " + key);
      const v = pr[key];
      if (typeof v !== "number" || !Number.isSafeInteger(v)) throw new Error("bad principal value at " + key);
      if (v < 0 || BigInt(v) >= LIMIT) throw new Error("principal out of range at " + key);
    }
  }
  // ver 0.08 (8-7): a leftover ver 0.07 `currency` is an error (undefined = absent).
  if (asset.currency !== undefined) throw new Error("leftover currency (ver 0.07 shape)");
  // currencies (absent/undefined = 원화 자산): non-empty array, no duplicates, all in the 8-7 table; null is an error.
  const curs = asset.currencies;
  if (curs !== undefined) {
    if (!Array.isArray(curs)) throw new Error("bad currencies");
    if (curs.length === 0) throw new Error("empty currencies");
    const seenCur = new Set();
    for (const c of curs) {
      if (!isFxCode(c)) throw new Error("bad currency in currencies: " + String(c));
      if (seenCur.has(c)) throw new Error("duplicate currency: " + c);
      seenCur.add(c);
    }
  }
  // fx (absent/undefined = none): plain object, needs currencies, months in range,
  // each month a non-empty object of table codes, each code converts, sum (refFxWon) equals records[month].
  // fx month codes need not be in currencies (8-7).
  const fx = asset.fx;
  if (fx !== undefined) {
    if (fx === null || typeof fx !== "object" || Array.isArray(fx)) throw new Error("bad fx");
    if (curs === undefined) throw new Error("fx without currencies");
    for (const key of Object.keys(fx)) {
      if (!isDataMonth(key)) throw new Error("bad fx month: " + key);
      const e = fx[key];
      if (e === null || typeof e !== "object" || Array.isArray(e)) throw new Error("fx month not an object at " + key);
      const codes = Object.keys(e);
      if (codes.length === 0) throw new Error("empty fx month at " + key);
      for (const c of codes) {
        if (!isFxCode(c)) throw new Error("unknown currency in fx at " + key + ": " + c);
        const x = e[c];
        const w = x !== null && typeof x === "object" ? refFxToWon(x.amt, x.rate, REF_FX_DECIMALS[c]) : null;
        if (w === null) throw new Error("fx not convertible at " + key + " " + c);
        if (c === "KRW" && x.rate !== REF_KRW_RATE) throw new Error("KRW rate not 10000 at " + key); // ver 0.09
      }
      const won = refFxWon(e);
      if (won === null) throw new Error("fx sum not convertible at " + key);
      if (!Object.prototype.hasOwnProperty.call(recs, key) || recs[key] !== won) throw new Error("records differ from fx at " + key);
    }
  }
  // ver 0.06: excluded (absent/undefined = false) must be a boolean
  const ex = asset.excluded;
  if (ex !== undefined && ex !== true && ex !== false) throw new Error("bad excluded: " + String(ex));
  const h = asset.history;
  if (h !== undefined && h !== "new" && h !== "now" && h !== "filled") throw new Error("bad history: " + String(h));
  // 8-3 additions: filledMonths entries valid, not before startMonth, present in records
  const fm = asset.filledMonths;
  if (fm !== undefined) {
    if (!Array.isArray(fm)) throw new Error("bad filledMonths");
    const st = monthIndex(asset.startMonth);
    for (const f of fm) {
      if (!isMonthString(f)) throw new Error("bad filledMonths entry: " + String(f));
      if (monthIndex(f) < st) throw new Error("filledMonths entry before startMonth: " + f);
      if (!Object.prototype.hasOwnProperty.call(recs, f)) throw new Error("filledMonths entry not in records: " + f);
    }
  }
}
// closedMonth as BigInt index, or null when the asset is not closed.
// Records at or after this month stay stored but are ignored by every calculation.
function closedIndex(asset) {
  const cm = asset.closedMonth;
  return cm === null || cm === undefined ? null : monthIndex(cm);
}
// 8-6: assets with excluded === true are left out of every multi-asset calculation
function counted(data) {
  return (data.assets || []).filter((a) => a.excluded !== true);
}
function historyOf(asset) {
  return asset.history === undefined ? "new" : asset.history;
}

export function refValidateData(data) {
  if (!data || typeof data !== "object") throw new Error("bad data");
  const kinds = data.kinds;
  if (!Array.isArray(kinds)) throw new Error("bad kinds");
  const seen = new Map();
  for (const k of kinds) {
    if (!k || typeof k !== "object") throw new Error("bad kind");
    if (seen.has(k.id)) throw new Error("duplicate kind id: " + String(k.id));
    if (k.group !== "life" && k.group !== "retire" && k.group !== "debt") throw new Error("bad group: " + String(k.group));
    if (typeof k.name !== "string") throw new Error("kind name not a string: " + String(k.id));
    seen.set(k.id, k.group);
  }
  const assets = data.assets;
  if (!Array.isArray(assets)) throw new Error("bad assets");
  const ids = new Set();
  for (const a of assets) {
    if (!a || typeof a !== "object") throw new Error("bad asset");
    if (!seen.has(a.kindId)) throw new Error("missing kind for asset " + String(a.id) + ": " + String(a.kindId));
    validateAsset(a, seen.get(a.kindId) === "debt");
    if (ids.has(a.id)) throw new Error("duplicate asset id: " + String(a.id));
    ids.add(a.id);
    if (typeof a.name !== "string") throw new Error("asset name not a string: " + String(a.id));
  }
}

// ---- value ------------------------------------------------------------------
function valueBig(asset, month) {
  validateAsset(asset);
  const start = monthIndex(asset.startMonth);
  let cur = monthIndex(month);
  if (cur < start) return null;
  const closed = closedIndex(asset);
  if (closed !== null && cur >= closed) return null; // closed from closedMonth on (section 2)
  const recs = asset.records || {};
  const target = cur;
  while (cur >= start) {
    const key = monthString(cur);
    if (Object.prototype.hasOwnProperty.call(recs, key)) {
      return { value: big(recs[key]), carried: cur !== target };
    }
    cur -= 1n;
  }
  return null;
}

export function refValue(asset, month) {
  const v = valueBig(asset, month);
  return v === null ? null : { value: Number(v.value), carried: v.carried };
}

// ---- totals -----------------------------------------------------------------
function groupOf(data, asset) {
  const k = (data.kinds || []).find((x) => x.id === asset.kindId);
  return k ? k.group : undefined;
}

function totalsBig(data, month) {
  refValidateData(data);
  monthIndex(month);
  let life = ZERO, retire = ZERO, debt = ZERO;
  let hasLife = false, hasRetire = false, hasDebt = false;
  for (const a of counted(data)) {
    const g = groupOf(data, a);
    const v = valueBig(a, month);
    if (v === null) continue;
    if (g === "life") { life += v.value; hasLife = true; }
    else if (g === "retire") { retire += v.value; hasRetire = true; }
    else if (g === "debt") { debt += v.value; hasDebt = true; }
    else throw new Error("unreachable: bad group");
  }
  const showDebt = !!(data.settings && data.settings.showDebt);
  const assetsTotal = life + retire;
  const hasData = hasLife || hasRetire || (showDebt && hasDebt);
  const net = hasData ? (showDebt ? assetsTotal - debt : assetsTotal) : null;
  return { life, retire, debt, assetsTotal, net, hasData };
}

export function refTotals(data, month) {
  const t = totalsBig(data, month);
  return {
    life: Number(t.life),
    retire: Number(t.retire),
    debt: Number(t.debt),
    assetsTotal: Number(t.assetsTotal),
    net: t.net === null ? null : Number(t.net),
    hasData: t.hasData,
  };
}

// ---- per-asset movement (sections 4 and 8) ------------------------------------
// sign of an asset in net: +1 life/retire, -1 debt when shown, 0 when debt hidden
function signOf(data, asset) {
  const g = groupOf(data, asset);
  if (g === "life" || g === "retire") return 1n;
  if (g === "debt") return data.settings && data.settings.showDebt ? -1n : 0n;
  throw new Error("unreachable: bad group");
}

export function refChange(data, month) {
  const now = totalsBig(data, month).net;
  const pm = prevMonth(month);
  const prev = totalsBig(data, pm).net;
  if (now === null || prev === null) return null;
  let diff = ZERO;
  for (const a of counted(data)) {
    const sg = signOf(data, a);
    if (sg === ZERO) continue;
    const cur = valueBig(a, month);
    const before = valueBig(a, pm);
    const amt = cur === null ? ZERO : cur.value;
    let base = before === null ? ZERO : before.value;
    if (historyOf(a) === "now" && before === null && cur !== null) base = cur.value;
    diff += sg * (amt - base);
  }
  const pct = prev === ZERO ? null : roundTenthsBig(diff, bigAbs(prev));
  return { diff: Number(diff), pctTenths: pct === null ? null : Number(pct) };
}

// ---- input checks -----------------------------------------------------------
const LIMIT = 1000000000000n;
export function refCheckAmount(value, allowNegative, isDebt) {
  if (typeof value !== "number" || !Number.isInteger(value)) return "notInteger";
  const b = BigInt(value);
  if (bigAbs(b) >= LIMIT) return "tooLarge";
  if (b < ZERO && (isDebt || !allowNegative)) return "negative";
  return null;
}

// Section 5: trim, then digits only or digits grouped by commas every three.
export function refParseAmountText(text) {
  if (typeof text !== "string") return null;
  const t = text.trim();
  if (t.length === 0) return null;
  let value = 0n;
  let hasComma = false;
  for (let i = 0; i < t.length; i++) if (t[i] === ",") hasComma = true;
  if (!hasComma) {
    for (let i = 0; i < t.length; i++) {
      if (!isDigit(t[i])) return null;
      value = value * 10n + BigInt(t.charCodeAt(i) - 48);
    }
    return value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : null;
  }
  // comma form: group of 1-3 digits, then one or more ",ddd"
  let i = 0, lead = 0;
  while (i < t.length && isDigit(t[i])) {
    value = value * 10n + BigInt(t.charCodeAt(i) - 48);
    i++; lead++;
  }
  if (lead < 1 || lead > 3) return null;
  while (i < t.length) {
    if (t[i] !== ",") return null;
    i++;
    for (let j = 0; j < 3; j++) {
      if (i >= t.length || !isDigit(t[i])) return null;
      value = value * 10n + BigInt(t.charCodeAt(i) - 48);
      i++;
    }
  }
  return value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : null;
}

export function refApplyDelta(asset, month, delta) {
  const p = valueBig(asset, prevMonth(month));
  const base = p === null ? ZERO : p.value;
  return Number(base + big(delta));
}

// ---- backfill ---------------------------------------------------------------
export function refBackfill(startMonth, firstMonth, firstValue, monthly) {
  const okNum = (x) => typeof x === "number" && Number.isInteger(x) && x >= 0;
  if (!okNum(firstValue) || !okNum(monthly)) return null;
  const out = {};
  const s = monthIndex(startMonth);
  const f = monthIndex(firstMonth);
  const fv = big(firstValue);
  const m = big(monthly);
  for (let k = s; k < f; k += 1n) {
    let v = fv - m * (f - k);
    if (v < ZERO) v = ZERO;
    out[monthString(k)] = Number(v);
  }
  return out;
}

// ---- repaid -----------------------------------------------------------------
export function refRepaidTenths(initialLoan, remaining) {
  if (initialLoan === null || initialLoan === undefined) return null;
  const L = big(initialLoan);
  if (L <= ZERO) return null;
  if (remaining === null || remaining === undefined) return null;
  const R = big(remaining);
  if (R > L) return null;
  let r = roundTenthsBig(L - R, L);
  if (R > ZERO && r >= 1000n) r = 999n;
  return Number(r);
}

// ---- goal -------------------------------------------------------------------
// ver 0.10: 기간 목표(②)에 끝 달 e (periodEndMonth, 없으면 undefined/null). e < s면 데이터 오류.
// m > e면 m 대신 e로 계산 (끝 달 결과로 멈춤). net 기록 없음 검사도 바꾼 달로 본다.
function goalCore(data, month, target, kind, periodStartMonth, periodEndMonth) {
  refValidateData(data);
  const hasEnd = periodEndMonth !== undefined && periodEndMonth !== null;
  if (kind === "period" && hasEnd) {
    if (!isMonthString(periodEndMonth)) throw new Error("bad period end month: " + periodEndMonth);
    if (monthIndex(periodEndMonth) < monthIndex(periodStartMonth)) throw new Error("period end before start");
  }
  const T = big(target);
  if (T <= ZERO) return null;
  const capped = (num) => {
    let r = roundTenthsBig(num, T);
    if (num < T && r >= 1000n) r = 999n;
    return { value: Number(num), tenths: Number(r) };
  };
  if (kind === "net") {
    const now = totalsBig(data, month).net;
    if (now === null) return null;
    return capped(now);
  }
  if (kind === "period") {
    let m = month;
    if (hasEnd && monthIndex(m) > monthIndex(periodEndMonth)) m = periodEndMonth;
    const mi = monthIndex(m);
    const si = monthIndex(periodStartMonth);
    if (mi < si) return null;
    if (totalsBig(data, m).net === null) return null;
    const sp = prevMonth(periodStartMonth);
    const baseNet = totalsBig(data, sp).net;
    if (baseNet === null) return null;
    let saved = ZERO;
    for (const a of counted(data)) {
      const sg = signOf(data, a);
      if (sg === ZERO) continue;
      const cur = valueBig(a, m);
      const before = valueBig(a, sp);
      const amt = cur === null ? ZERO : cur.value;
      let base = ZERO;
      if (before !== null) base = before.value;
      else if (historyOf(a) === "now") {
        // first month k with s <= k <= m where the asset has a value: walk upward
        for (let k = si; k <= mi; k += 1n) {
          const v = valueBig(a, monthString(k));
          if (v !== null) { base = v.value; break; }
        }
      }
      saved += sg * (amt - base);
    }
    return capped(saved);
  }
  throw new Error("unknown goal kind: " + kind);
}
export function refGoalProgress(data, month, target, kind, periodStartMonth, periodEndMonth) {
  return goalCore(data, month, target, kind, periodStartMonth, periodEndMonth);
}
export function refGoalTenths(data, month, target, kind, periodStartMonth, periodEndMonth) {
  const r = goalCore(data, month, target, kind, periodStartMonth, periodEndMonth);
  return r === null ? null : r.tenths;
}

// ---- 8-1 appStartMonth ---------------------------------------------------------
export function refAppStartMonth(data) {
  refValidateData(data);
  let best = null;
  for (const a of counted(data)) {
    const g = groupOf(data, a);
    if (g !== "life" && g !== "retire") continue; // debt not counted (8-1)
    const st = monthIndex(a.startMonth);
    const closed = closedIndex(a);
    for (const key of Object.keys(a.records)) {
      const k = monthIndex(key);
      if (k < st) continue;
      if (closed !== null && k >= closed) continue; // records from closedMonth on are ignored (8-1)
      if (best === null || k < best) best = k;
    }
  }
  return best === null ? null : monthString(best);
}

// ---- 8-2 fillStart -------------------------------------------------------------
export function refFillStart(appStart, openMonth, firstMonth) {
  if (appStart === null || appStart === undefined) return null;
  let k = monthIndex(appStart);
  if (openMonth !== null && openMonth !== undefined) {
    const o = monthIndex(openMonth);
    if (o > k) k = o;
  }
  if (k >= monthIndex(firstMonth)) return null;
  return monthString(k);
}

// ---- verify -----------------------------------------------------------------
export function refVerify(data, month) {
  const t = totalsBig(data, month);
  if ((t.net === null) !== !t.hasData) return false;
  // second path: one pass over assets, grouped sums done differently
  let lifeRetire = ZERO, all = ZERO;
  const groups = new Map((data.kinds || []).map((k) => [k.id, k.group]));
  for (const a of counted(data)) {
    const g = groups.get(a.kindId);
    const v = valueBig(a, month);
    if (v === null) continue;
    if (g === "life" || g === "retire") lifeRetire += v.value;
    if (g === "life" || g === "retire" || g === "debt") all += v.value;
  }
  if (t.life + t.retire !== lifeRetire) return false;
  if (t.life + t.retire + t.debt !== all) return false;
  const showDebt = !!(data.settings && data.settings.showDebt);
  if (t.net !== null && t.net !== (showDebt ? t.assetsTotal - t.debt : t.assetsTotal)) return false;
  const MAX = BigInt(Number.MAX_SAFE_INTEGER);
  for (const x of [t.life, t.retire, t.debt, t.assetsTotal, t.net, lifeRetire, all]) {
    if (x === null) continue;
    if (bigAbs(x) > MAX) return false;
  }
  return true;
}

// ---- 8-3 applyFill -------------------------------------------------------------
// Returns the same asset object when nothing changes; otherwise a new object.
export function refApplyFill(asset, from, monthly) {
  validateAsset(asset);
  if (from === null || from === undefined) return asset;
  const fromIdx = monthIndex(from);
  const st = monthIndex(asset.startMonth);
  // first amount month: earliest record month >= startMonth, found by walking upward
  const closed = closedIndex(asset);
  let lastKey = null;
  for (const key of Object.keys(asset.records)) {
    const k = monthIndex(key);
    if (closed !== null && k >= closed) continue; // ignored records (closedMonth)
    if (lastKey === null || k > lastKey) lastKey = k;
  }
  if (lastKey === null || lastKey < st) return asset;
  let first = st;
  while (!Object.prototype.hasOwnProperty.call(asset.records, monthString(first))) first += 1n;
  const firstMonth = monthString(first);
  const filled = refBackfill(from, firstMonth, asset.records[firstMonth], monthly);
  if (filled === null) return asset;
  const records = {};
  for (const key of Object.keys(asset.records)) records[key] = asset.records[key];
  const added = [];
  for (let k = fromIdx; k < first; k += 1n) {
    const key = monthString(k);
    if (!Object.prototype.hasOwnProperty.call(filled, key)) continue;
    if (Object.prototype.hasOwnProperty.call(records, key)) continue;
    records[key] = filled[key];
    added.push(key);
  }
  const out = {};
  for (const key of Object.keys(asset)) out[key] = asset[key];
  out.records = records;
  out.filledMonths = added;
  out.history = "filled";
  out.startMonth = fromIdx < st ? from : asset.startMonth;
  return out;
}

// ---- 8-5 principal and gain ------------------------------------------------------
// Same lookup rules as value (section 2), walked downward month by month over asset.principal.
function principalBig(asset, month) {
  validateAsset(asset);
  const start = monthIndex(asset.startMonth);
  let cur = monthIndex(month);
  if (cur < start) return null;
  const closed = closedIndex(asset);
  if (closed !== null && cur >= closed) return null;
  const pr = asset.principal;
  if (pr === undefined || pr === null) return null;
  if (Object.keys(pr).length === 0) return null;
  const target = cur;
  while (cur >= start) {
    const key = monthString(cur);
    if (Object.prototype.hasOwnProperty.call(pr, key)) {
      return { value: big(pr[key]), carried: cur !== target };
    }
    cur -= 1n;
  }
  return null;
}

export function refPrincipalAt(asset, month) {
  const p = principalBig(asset, month);
  return p === null ? null : { value: Number(p.value), carried: p.carried };
}

export function refGain(asset, month) {
  const v = valueBig(asset, month);
  const p = principalBig(asset, month);
  if (v === null || p === null) return null;
  const diff = v.value - p.value;
  let pct = null;
  if (p.value > ZERO) {
    pct = roundTenthsBig(diff, p.value);
    if (pct === ZERO) pct = ZERO; // BigInt has no -0; Number(0n) === +0
  }
  return {
    value: Number(v.value),
    principal: Number(p.value),
    diff: Number(diff),
    pctTenths: pct === null ? null : Number(pct),
  };
}

// ---- 8-7 foreign currency ----------------------------------------------------------
// currency -> decimals (spec 8-7 table; KRW added ver 0.09)
// ver 0.09: KRW's rate must be exactly 10,000 (1원); otherwise fxWon is null (data error).
export const REF_KRW_RATE = 10000;
export const REF_FX_DECIMALS = Object.freeze({
  KRW: 0, USD: 2, JPY: 0, EUR: 2, CNY: 2, GBP: 2, AUD: 2, CAD: 2, CHF: 2, HKD: 2, SGD: 2,
});
// amt >= 0 and rate >= 1 must be safe integers (Number); dec a non-negative integer
// (the formula is defined for any dec; the table only uses 0 and 2).
// won = round_half_up(amt * rate / (10^dec * 10000)), all BigInt; null when not a safe integer.
export function refFxToWon(amt, rate, dec) {
  if (typeof amt !== "number" || !Number.isSafeInteger(amt) || amt < 0) return null;
  if (typeof rate !== "number" || !Number.isSafeInteger(rate) || rate < 1) return null;
  if (typeof dec !== "number" || !Number.isSafeInteger(dec) || dec < 0 || dec > 3) return null; // 명세 8-7: dec는 0~3 (ver 0.07 보충)
  let den = 10000n;
  for (let i = 0; i < dec; i++) den *= 10n;
  const num = BigInt(amt) * BigInt(rate);
  let q = num / den;
  if ((num % den) * 2n >= den) q += 1n;
  if (q > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(q);
}

function isFxCode(c) {
  return typeof c === "string" && Object.prototype.hasOwnProperty.call(REF_FX_DECIMALS, c);
}

// 8-7 (ver 0.08): entry = { CODE: { amt, rate }, ... } (one or more codes).
// Sum of per-code refFxToWon (each already rounded to won), in BigInt; null when the entry is
// not a plain object, empty, has an unknown code, any part is null, or the sum is not a safe integer.
// Codes are visited in sorted order (order must not matter).
export function refFxWon(entry) {
  if (entry === null || typeof entry !== "object" || Array.isArray(entry)) return null;
  const codes = Object.keys(entry).sort();
  if (codes.length === 0) return null;
  let sum = ZERO;
  for (const c of codes) {
    if (!isFxCode(c)) return null;
    const x = entry[c];
    if (x === null || typeof x !== "object") return null;
    if (c === "KRW" && x.rate !== REF_KRW_RATE) return null; // ver 0.09
    const w = refFxToWon(x.amt, x.rate, REF_FX_DECIMALS[c]);
    if (w === null) return null;
    sum += BigInt(w);
  }
  if (sum > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(sum);
}

// 8-7 ver 0.07 -> 0.08 migration. Pure: returns a new state; input untouched.
// An asset with a `currency` key (not undefined) is migrated:
//   currencies = [currency], fx[m] = { [currency]: { amt, rate } }, currency deleted, records untouched.
// Other assets (원화, already new shape) are returned as-is.
export function refUpgradeFx(state) {
  if (!state || typeof state !== "object" || !Array.isArray(state.assets)) return state;
  const assets = state.assets.map((a) => {
    if (!a || typeof a !== "object" || a.currency === undefined) return a;
    const cur = a.currency;
    const out = {};
    for (const k of Object.keys(a)) if (k !== "currency") out[k] = a[k];
    out.currencies = [cur];
    if (a.fx !== undefined && a.fx !== null && typeof a.fx === "object") {
      const fx = {};
      for (const m of Object.keys(a.fx)) {
        const e = a.fx[m];
        fx[m] = { [cur]: { amt: e.amt, rate: e.rate } };
      }
      out.fx = fx;
    }
    return out;
  });
  const out = {};
  for (const k of Object.keys(state)) out[k] = state[k];
  out.assets = assets;
  return out;
}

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
function validateAsset(asset) {
  if (!asset || typeof asset !== "object") throw new Error("bad asset");
  if (!isMonthString(asset.startMonth)) throw new Error("bad startMonth: " + String(asset.startMonth));
  const recs = asset.records;
  if (recs === null || typeof recs !== "object") throw new Error("bad records on asset " + asset.id);
  for (const key of Object.keys(recs)) {
    if (!isMonthString(key)) throw new Error("bad record month: " + key);
    const v = recs[key];
    if (typeof v !== "number" || !Number.isSafeInteger(v)) throw new Error("bad record value at " + key + ": " + String(v));
  }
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
    seen.set(k.id, k.group);
  }
  const assets = data.assets;
  if (!Array.isArray(assets)) throw new Error("bad assets");
  for (const a of assets) {
    validateAsset(a);
    if (!seen.has(a.kindId)) throw new Error("missing kind for asset " + String(a.id) + ": " + String(a.kindId));
  }
}

// ---- value ------------------------------------------------------------------
function valueBig(asset, month) {
  validateAsset(asset);
  const start = monthIndex(asset.startMonth);
  let cur = monthIndex(month);
  if (cur < start) return null;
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
  for (const a of data.assets || []) {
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

// ---- change -----------------------------------------------------------------
export function refChange(data, month) {
  const now = totalsBig(data, month).net;
  const prev = totalsBig(data, prevMonth(month)).net;
  if (now === null || prev === null) return null;
  const diff = now - prev;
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
  return Number(roundTenthsBig(L - R, L));
}

// ---- goal -------------------------------------------------------------------
export function refGoalTenths(data, month, target, kind, periodStartMonth) {
  refValidateData(data);
  const T = big(target);
  if (T <= ZERO) return null;
  const now = totalsBig(data, month).net;
  if (now === null) return null;
  if (kind === "net") return Number(roundTenthsBig(now, T));
  if (kind === "period") {
    if (monthIndex(month) < monthIndex(periodStartMonth)) return null;
    const base = totalsBig(data, prevMonth(periodStartMonth)).net;
    if (base === null) return null;
    return Number(roundTenthsBig(now - base, T));
  }
  throw new Error("unknown goal kind: " + kind);
}

// ---- verify -----------------------------------------------------------------
export function refVerify(data, month) {
  const t = totalsBig(data, month);
  if ((t.net === null) !== !t.hasData) return false;
  // second path: one pass over assets, grouped sums done differently
  let lifeRetire = ZERO, all = ZERO;
  const groups = new Map((data.kinds || []).map((k) => [k.id, k.group]));
  for (const a of data.assets || []) {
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

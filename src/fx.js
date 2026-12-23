// 외화 통장 (계산 명세 8-7). 외화 금액과 환율을 정수로 저장하고 원화로 바꾼다.
// 외화 금액: 그 통화의 가장 작은 단위 정수 (USD 1,200.50 → 120050, JPY 5,000 → 5000)
// 환율: 외화 1단위가 몇 원인지 × 10,000 정수 (1,468.35원 → 14683500, 9.4712원 → 94712)
// 원화 = 외화 금액 × 환율 ÷ (10^소수 자리 × 10,000), 원 단위로 반올림 (반 이상 올림). 음수는 없음.

export const CURRENCIES = [
  { code: "KRW", name: "원화", dec: 0 }, // 외화 통장 안의 원화. 환율 1원 고정 (명세 8-7, ver 0.09)
  { code: "USD", name: "미국 달러", dec: 2 },
  { code: "JPY", name: "일본 엔", dec: 0 },
  { code: "EUR", name: "유로", dec: 2 },
  { code: "CNY", name: "중국 위안", dec: 2 },
  { code: "GBP", name: "영국 파운드", dec: 2 },
  { code: "AUD", name: "호주 달러", dec: 2 },
  { code: "CAD", name: "캐나다 달러", dec: 2 },
  { code: "CHF", name: "스위스 프랑", dec: 2 },
  { code: "HKD", name: "홍콩 달러", dec: 2 },
  { code: "SGD", name: "싱가포르 달러", dec: 2 },
];
export const currencyOf = (code) => CURRENCIES.find((c) => c.code === code) || null;
export const RATE_SCALE = 10000;

// 외화 금액·환율 → 원화 (정수). 틀린 값이면 null
export function fxToWon(amountMinor, rate4, dec) {
  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) return null;
  if (!Number.isSafeInteger(rate4) || rate4 <= 0) return null;
  if (!Number.isInteger(dec) || dec < 0 || dec > 3) return null;
  const num = BigInt(amountMinor) * BigInt(rate4);
  const den = 10n ** BigInt(dec) * BigInt(RATE_SCALE);
  let q = num / den;
  if ((num % den) * 2n >= den) q += 1n;
  const out = Number(q);
  return Number.isSafeInteger(out) ? out : null;
}

// 입력 글자 → 정수. "1,200.5" (소수 2자리 통화) → 120050. 소수 자리가 넘치거나 틀리면 null
export function parseDecimal(text, dec) {
  if (typeof text !== "string") return null;
  const raw = text.trim().replace(/,/g, "");
  const re = dec > 0 ? new RegExp(`^(\\d+)(?:\\.(\\d{0,${dec}}))?$`) : /^(\d+)$/;
  const m = re.exec(raw);
  if (!m) return null;
  const frac = (m[2] || "").padEnd(dec, "0");
  const n = Number(m[1] + frac);
  return Number.isSafeInteger(n) ? n : null;
}
// 정수 → 보여 줄 글자. 120050, 2 → "1,200.50"
export function formatDecimal(n, dec) {
  const s = String(n).padStart(dec + 1, "0");
  const int = s.slice(0, s.length - dec) || "0";
  const frac = dec ? s.slice(s.length - dec) : "";
  return Number(int).toLocaleString("en-US") + (dec ? `.${frac}` : "");
}
// 입력하는 동안 쉼표 넣기 (소수점 아래는 그대로)
export function groupDecimal(text, dec) {
  const t = String(text).replace(/[^0-9.]/g, "");
  const [i, ...rest] = t.split(".");
  const int = i.replace(/^0+(?=\d)/, "");
  const grouped = int ? Number(int).toLocaleString("en-US") : "";
  if (dec === 0 || !t.includes(".")) return grouped;
  return `${grouped || "0"}.${rest.join("").slice(0, dec)}`;
}

// 환율 받아 오기: 한국은행 매매기준율 (ECOS). GitHub Actions가 매일 받아 앱 옆에 둔 rates.json만 읽음 (Tae 2026.12.22 화).
// 바깥 서버로는 아무것도 보내지 않음 (같은 주소의 파일). 하루 한 번만 받아 폰에 보관. 실패하면 null (앱은 저번 값이나 직접 입력)
export async function fetchRate(code, storage = globalThis.localStorage, today = new Date().toISOString().slice(0, 10)) {
  if (code === "KRW") return { rate4: RATE_SCALE, date: today, day: today }; // 원화는 받을 것 없음
  const key = `boaz.fx2.${code}`;
  try {
    const c = JSON.parse(storage.getItem(key) || "null");
    if (c && c.day === today && Number.isSafeInteger(c.rate4)) return c;
  } catch {}
  try {
    const r = await fetch("rates.json", { cache: "no-store" });
    if (!r.ok) return null;
    const d = await r.json();
    const e = d && d.rates && d.rates[code];
    const rate4 = e && typeof e.rate === "string" ? parseDecimal(e.rate, 4) : null;
    if (!(rate4 > 0) || rate4 > 100000 * RATE_SCALE || !/^\d{4}-\d{2}-\d{2}$/.test(e.date || "")) return null;
    const out = { rate4, date: e.date, day: today };
    try { storage.setItem(key, JSON.stringify(out)); } catch {}
    return out;
  } catch { return null; }
}

// 그 달 외화 기록 저장: fx[month] = { amt, rate }, records[month] = 원화. 둘이 늘 맞게 함께 씀
// 그 달 여러 통화의 원화 합 (명세 8-7, ver 0.08): 통화마다 먼저 원 단위로 반올림한 뒤 더함. 틀리면 null
export function fxWon(entry) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return null;
  const codes = Object.keys(entry);
  if (!codes.length) return null;
  let sum = 0;
  for (const c of codes) {
    const cur = currencyOf(c), f = entry[c];
    if (!cur || !f || typeof f !== "object" || Array.isArray(f)) return null;
    if (c === "KRW" && f.rate !== RATE_SCALE) return null; // 원화는 환율 1원 고정
    const w = fxToWon(f.amt, f.rate, cur.dec);
    if (w === null) return null;
    sum += w;
    if (!Number.isSafeInteger(sum)) return null;
  }
  return sum;
}

// ver 0.07 모양(currency 하나, fx[m] = { amt, rate })을 ver 0.08 모양으로 (명세 8-7). 새 상태를 돌려줌
export function upgradeFx(state) {
  if (!state || !Array.isArray(state.assets) || !state.assets.some((a) => a && a.currency !== undefined)) return state;
  return { ...state, assets: state.assets.map((a) => {
    if (!a || a.currency === undefined) return a;
    const { currency, fx, ...rest } = a;
    const out = { ...rest, currencies: [currency] };
    if (fx !== undefined) {
      out.fx = fx && typeof fx === "object" && !Array.isArray(fx)
        ? Object.fromEntries(Object.entries(fx).map(([m, f]) => [m, { [currency]: f }]))
        : fx;
    }
    return out;
  }) };
}

// 그 달 외화 기록 넣기: fx[month] = entry, records[month] = fxWon(entry)
export function fxRecord(asset, month, entry) {
  const won = fxWon(entry);
  if (won === null) throw new Error("외화 금액이나 환율이 틀림");
  return { ...asset, fx: { ...(asset.fx || {}), [month]: entry }, records: { ...asset.records, [month]: won } };
}

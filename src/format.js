// 화면에 보여 주는 숫자 모양 (계산은 하지 않음)

// 1234567 → "1,234,567". 음수는 빼기 기호(−) 뒤 한 칸: "− 1,234,567"
export function won(n) {
  const s = Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return n < 0 ? `− ${s}` : s;
}

// 입력 칸 글자에 쉼표 넣기 (숫자 말고는 지움)
export function groupDigits(text) {
  const d = String(text).replace(/[^0-9]/g, "").replace(/^0+(?=\d)/, "");
  return d.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

// "2026-12" → "2026.12", "12월"
export const monthDot = (ym) => ym.replace("-", ".");
export const monthName = (ym) => `${Number(ym.slice(5, 7))}월`;

// 오늘이 속한 달 (기기의 현지 날짜)
export function thisMonth(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

const DAYS = ["일", "월", "화", "수", "목", "금", "토"];
// "2027-06-30" → "2027.06.30 수" (입력 칸·목록)
export function dateDot(d) {
  const [y, m, dd] = d.split("-").map(Number);
  const w = DAYS[new Date(y, m - 1, dd).getDay()];
  return `${d.replace(/-/g, ".")} ${w}`;
}
// "2026-03-15" → "2026년 3월 15일", "2026-06" → "2026년 6월" (문구 속 날짜)
export const dateKo = (d) => `${d.slice(0, 4)}년 ${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
export const monthKo = (ym) => `${ym.slice(0, 4)}년 ${Number(ym.slice(5, 7))}월`;
// 이번 달과 해가 같으면 "11월", 다르면 "2025년 11월"
export const monthNear = (ym, now) => (ym.slice(0, 4) === now.slice(0, 4) ? `${Number(ym.slice(5, 7))}월` : monthKo(ym));

// 금액을 한글로 (입력 칸 아래 읽기용). 1,000,000 → "백만원", 12,345,678 → "천이백삼십사만 오천육백칠십팔원"
// 십·백·천·만 앞의 '일'은 뺀다 (일백만원 대신 백만원). 억·조 앞의 '일'은 남긴다 (일억원).
const DIG = ["", "일", "이", "삼", "사", "오", "육", "칠", "팔", "구"];
function four(n) {
  let s = "";
  [[1000, "천"], [100, "백"], [10, "십"], [1, ""]].forEach(([u, name]) => {
    const d = Math.floor(n / u) % 10;
    if (!d) return;
    s += (d === 1 && u > 1 ? "" : DIG[d]) + name;
  });
  return s;
}
export function koreanWon(n) {
  if (typeof n !== "number" || !Number.isSafeInteger(n) || n === 0) return "";
  const neg = n < 0;
  let x = Math.abs(n);
  const parts = [];
  [[1e12, "조"], [1e8, "억"], [1e4, "만"], [1, ""]].forEach(([u, name]) => {
    const g = Math.floor(x / u);
    x -= g * u;
    if (!g) return;
    parts.push((name === "만" && g === 1 ? "" : four(g)) + name);
  });
  return (neg ? "마이너스 " : "") + parts.join(" ") + "원";
}

// 세로축 눈금: 1·2·2.5·5 × 10^k 원 간격으로 3~4칸 (최소 1만 원). 맨 아래·맨 위는 눈금에 맞춰 넓힘
export function axisTicks(lo, hi) {
  const span = hi - lo;
  const rough = span > 0 ? span / 3 : Math.max(Math.abs(hi) * 0.05, 10000);
  let stepV = 10000;
  for (let p = 10000; p <= 1e13; p *= 10) {
    const c = [1, 2, 2.5, 5].map((k) => k * p).find((s) => s >= rough);
    if (c) { stepV = c; break; }
  }
  let min = Math.floor(lo / stepV) * stepV, max = Math.ceil(hi / stepV) * stepV;
  if (max === min) { min -= stepV; max += stepV; }
  const ticks = [];
  for (let v = min; v <= max + stepV / 2; v += stepV) ticks.push(v);
  return { ticks, min, max };
}
// 세로축 글씨: 1억 아래는 '5,800만', 1억부터는 '1.25억'
export function axisLabel(v) {
  if (v === 0) return "0";
  const s = v < 0 ? "−" : "", a = Math.abs(v);
  if (a >= 1e8) return `${s}${Number((a / 1e8).toFixed(2))}억`;
  return `${s}${Math.round(a / 1e4).toLocaleString("en-US")}만`;
}


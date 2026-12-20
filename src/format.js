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

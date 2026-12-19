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

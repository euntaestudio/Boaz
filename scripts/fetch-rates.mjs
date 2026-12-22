// 한국은행 ECOS에서 매매기준율을 받아 rates.json으로 저장 (GitHub Actions에서 매일 실행).
// 인증키는 GitHub 비밀값 ECOS_API_KEY에서만 읽고, 파일·로그에 남기지 않음.
import { writeFileSync, readFileSync, existsSync } from "node:fs";

const KEY = process.env.ECOS_API_KEY;
if (!KEY) { console.error("ECOS_API_KEY 없음"); process.exit(1); }
const STAT = "731Y001"; // 주요국 통화의 대원화환율 (일별)
const WANT = { USD: "미국", JPY: "일본", EUR: "유로", CNY: "위안", GBP: "영국", AUD: "호주", CAD: "캐나다", CHF: "스위스", HKD: "홍콩", SGD: "싱가포르" };
const base = `https://ecos.bok.or.kr/api`;
const get = async (path) => {
  const res = await fetch(`${base}/${path.replace("{KEY}", KEY)}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};
const ymd = (d) => d.toISOString().slice(0, 10).replaceAll("-", "");

const diag = { stat: STAT, items: [], errors: [] };
const items = (await get(`StatisticItemList/{KEY}/json/kr/1/200/${STAT}`))?.StatisticItemList?.row || [];
diag.items = items.map((r) => `${r.ITEM_CODE} ${r.ITEM_NAME} ${r.CYCLE || ""}`);
const end = new Date(), start = new Date(end.getTime() - 14 * 864e5);
const old = existsSync("rates.json") ? JSON.parse(readFileSync("rates.json", "utf8")) : { rates: {} };
const rates = { ...old.rates };
for (const [code, word] of Object.entries(WANT)) {
  const it = items.find((r) => r.ITEM_NAME.includes(word) && (r.CYCLE ? r.CYCLE.includes("D") : true));
  if (!it) { diag.errors.push(`${code}: 항목 없음`); continue; }
  try {
    const rows = (await get(`StatisticSearch/{KEY}/json/kr/1/100/${STAT}/D/${ymd(start)}/${ymd(end)}/${it.ITEM_CODE}`))?.StatisticSearch?.row || [];
    const last = rows.filter((r) => r.DATA_VALUE && !isNaN(Number(r.DATA_VALUE))).at(-1);
    if (!last) { diag.errors.push(`${code}: 값 없음`); continue; }
    const per = /100/.test(it.ITEM_NAME) || /100/.test(last.UNIT_NAME || "") ? 100 : 1; // 엔화처럼 100단위로 고시하는 통화
    const rate = (Number(last.DATA_VALUE) / per).toFixed(4).replace(/\.?0+$/, "");
    rates[code] = { date: `${last.TIME.slice(0, 4)}-${last.TIME.slice(4, 6)}-${last.TIME.slice(6, 8)}`, rate, item: it.ITEM_NAME };
  } catch (e) { diag.errors.push(`${code}: ${e.message}`); }
}
const out = { source: "한국은행 매매기준율", rates };
writeFileSync("rates.json", JSON.stringify(out, null, 1) + "\n");
writeFileSync("rates-log.json", JSON.stringify(diag, null, 1) + "\n");
console.log(`받은 통화 ${Object.keys(rates).length}개, 오류 ${diag.errors.length}개`);

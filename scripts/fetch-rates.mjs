// 한국은행 ECOS에서 매매기준율을 받아 rates.json으로 저장 (GitHub Actions에서 매일 실행).
// 인증키는 GitHub 비밀값 ECOS_API_KEY에서만 읽고, 파일·로그에 남기지 않음.
import { writeFileSync, readFileSync, existsSync } from "node:fs";

const KEY = process.env.ECOS_API_KEY;
if (!KEY) { console.error("ECOS_API_KEY 없음"); process.exit(1); }
const STAT = "731Y001"; // 주요국 통화의 대원화환율 (일별)
// 통화 → ECOS 항목 코드와 이름 (2026.12.22 항목 목록에서 확인. 이름이 바뀌면 받지 않고 rates-log.json에 오류로 남김)
const WANT = { USD: ["0000001", "원/미국달러(매매기준율)"], JPY: ["0000002", "원/일본엔(100엔)"], EUR: ["0000003", "원/유로"], CNY: ["0000053", "원/위안(매매기준율)"], GBP: ["0000012", "원/영국파운드"], AUD: ["0000017", "원/호주달러"], CAD: ["0000013", "원/캐나다달러"], CHF: ["0000014", "원/스위스프랑"], HKD: ["0000015", "원/홍콩달러"], SGD: ["0000024", "원/싱가포르달러"] };
const base = `https://ecos.bok.or.kr/api`;
const get = async (path) => {
  const res = await fetch(`${base}/${path.replace("{KEY}", KEY)}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};
const ymd = (d) => d.toISOString().slice(0, 10).replaceAll("-", "");

const diag = { stat: STAT, items: [], errors: [] };
const items = (await get(`StatisticItemList/{KEY}/json/kr/1/200/${STAT}`))?.StatisticItemList?.row || [];
diag.items = items.length;
const end = new Date(), start = new Date(end.getTime() - 14 * 864e5);
const old = existsSync("rates.json") ? JSON.parse(readFileSync("rates.json", "utf8")) : { rates: {} };
const rates = { ...old.rates };
for (const [code, [itemCode, name]] of Object.entries(WANT)) {
  const it = items.find((r) => r.ITEM_CODE === itemCode && r.ITEM_NAME === name);
  if (!it) { diag.errors.push(`${code}: 항목 ${itemCode} ${name} 없음`); continue; }
  try {
    const rows = (await get(`StatisticSearch/{KEY}/json/kr/1/100/${STAT}/D/${ymd(start)}/${ymd(end)}/${it.ITEM_CODE}`))?.StatisticSearch?.row || [];
    const last = rows.filter((r) => r.DATA_VALUE && !isNaN(Number(r.DATA_VALUE))).at(-1);
    if (!last) { diag.errors.push(`${code}: 값 없음`); continue; }
    const per = /\(100/.test(it.ITEM_NAME) ? 100 : 1; // 엔화처럼 100단위로 고시하는 통화
    const rate = (Number(last.DATA_VALUE) / per).toFixed(4).replace(/\.?0+$/, "");
    rates[code] = { date: `${last.TIME.slice(0, 4)}-${last.TIME.slice(4, 6)}-${last.TIME.slice(6, 8)}`, rate, item: it.ITEM_NAME };
  } catch (e) { diag.errors.push(`${code}: ${e.message}`); }
}
const out = { source: "한국은행 매매기준율", rates };
writeFileSync("rates.json", JSON.stringify(out, null, 1) + "\n");
writeFileSync("rates-log.json", JSON.stringify(diag, null, 1) + "\n");
console.log(`받은 통화 ${Object.keys(rates).length}개, 오류 ${diag.errors.length}개`);

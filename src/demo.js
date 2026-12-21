// 미리 보기용 가짜 기록 (?demo 주소에서만, 기기에 저장하지 않음). 숫자는 시안과 같은 가짜 숫자.
import { emptyState } from "./store.js";

export function demoState() {
  const s = emptyState();
  const a = (id, kindId, name, records) => ({ id, kindId, name, startMonth: "2026-10", allowNegative: false, initialLoan: null, records });
  s.assets = [
    a("a1", "k-bank", "급여 통장", { "2026-10": 10200000, "2026-11": 11050000 }),
    a("a2", "k-bank", "생활비 통장", { "2026-10": 870000, "2026-11": 920000 }),
    a("a3", "k-bank", "비상금 통장", { "2026-10": 1200000 }),
    { ...a("a11", "k-fx", "달러 통장", { "2026-10": 1400000, "2026-11": 1456000 }), currencies: ["USD"], fx: { "2026-10": { USD: { amt: 100000, rate: 14000000 } }, "2026-11": { USD: { amt: 100000, rate: 14560000 } } } },
    a("a4", "k-savings", "자유 적금", { "2026-10": 3941000, "2026-11": 4141000 }),
    a("a5", "k-deposit", "정기예금", { "2026-10": 8888000 }),
    a("a6", "k-invest", "주식 계좌", { "2026-10": 9500000, "2026-11": 9811000 }),
    a("a7", "k-isa", "ISA", { "2026-10": 5000000 }),
    a("a8", "k-pension", "연금저축", { "2026-10": 5800000, "2026-11": 6000000 }),
    a("a9", "k-irp", "IRP", { "2026-10": 3100000, "2026-11": 3200000 }),
    a("a10", "k-retire", "퇴직연금", { "2026-10": 8000000 }),
  ];
  s.goals = [{ kind: "period", target: 12000000, start: "2026-11", end: "2027-10" }];
  return s;
}

# Boaz 계산 명세 (ver 0.10)

이 문서가 계산의 기준이다. 본 코드(src/calc.js)와 검산용 코드(tests/reference.mjs)는 둘 다 이 문서만 보고 따로 짠다.
금액은 모두 원 단위 정수다. 소수(부동소수점) 계산은 하지 않는다.

## 1. 데이터

```
data = {
  settings: { showDebt: boolean },            // 부채 보이기 (기본 false)
  kinds: [ { id, name, group } ],             // group: "life"(생활) | "retire"(노후) | "debt"(부채)
  assets: [ {
    id, kindId, name,
    startMonth: "YYYY-MM",                    // 시작 달
    allowNegative: boolean,                   // 0원 아래를 허락한 자산 (사용자가 팝업에서 고른 경우만 true)
    initialLoan: integer | null,              // 부채만: 처음 빌린 금액 (없으면 null)
    history: "new" | "now" | "filled",        // 처음 기록 방식 (없으면 "new")
                                              //   new: 새 자산 · now: 이번 달부터 기록(이전부터 있던 자산) · filled: 이전 달을 채움
    filledMonths: [ "YYYY-MM", ... ],         // filled일 때 앱이 채운 달 (계산에는 쓰지 않음, 되돌릴 때 앱이 씀)
    records: { "YYYY-MM": integer, ... },     // 그 달에 적은 금액 (총액). 증감 입력도 저장은 총액
    closedMonth: "YYYY-MM" | null,            // 정리한 달: 이 달부터 그 자산을 갖고 있지 않음 (만기·해지). 없으면 정리 안 함
    principal: { "YYYY-MM": integer, ... },   // (ver 0.05, 없어도 됨) 그 달까지 넣은 원금 누적. 순자산 계산에는 안 씀
    excluded: boolean,                        // (ver 0.06, 없으면 false) true면 순자산에서 뺀 자산 (8-6)
    currencies: ["USD", "EUR", ...],          // (ver 0.08, 외화 통장만) 입력 칸에 보이는 통화들 (8-7)
    fx: { "YYYY-MM": { "USD": { amt: integer, rate: integer }, ... }, ... }  // (ver 0.08) 그 달 통화별 외화 금액·환율 (8-7)
  } ]
}
```

- 달은 "YYYY-MM" 문자열이다. 계산할 때는 달 번호 = 연도 × 12 + (월 − 1)로 바꿔 비교한다.
- history가 없으면 "new"로 본다. "new" · "now" · "filled" 말고 다른 값이면 데이터 검사에서 오류.
- 데이터 검사: 아래 중 하나라도 있으면 데이터가 깨진 것이므로 어느 달을 계산하든 멈추고 오류를 낸다 (조용히 빼지 않음). 앱은 저장할 때 이런 값이 들어가지 않게 막는다.
  - 종류 id가 겹침, group이 셋 중 하나가 아님, 자산의 kindId에 맞는 종류가 없음
  - startMonth나 기록의 달이 "YYYY-MM" 모양이 아님
  - 기록 금액이 안전한 정수가 아님 (null 포함)
  - 기록 금액이 5번 checkAmount를 통과하지 못함 (1조 이상, 부채인데 음수, allowNegative가 true가 아닌데 음수)
  - 자산 id가 겹침, 자산 이름이나 종류 이름이 글자(string)가 아님
  - startMonth나 기록의 달이 1970-01 ~ 2100-12 밖 (엉뚱한 해의 기록 하나로 계산이 수천 달로 늘어나는 것을 막음)
  - closedMonth가 있는데 "YYYY-MM" 모양이 아니거나 범위 밖이거나, startMonth보다 늦지 않음 (closedMonth ≤ startMonth)
  - excluded가 있는데 true/false가 아님 (ver 0.06)
  - currencies가 있는데 배열이 아니거나, 비었거나, 겹치거나, 8-7 표에 없는 통화가 있음. fx가 있는데 객체가 아니거나 currencies가 없음. fx의 달이 모양·범위 밖, 그 달 값이 객체가 아니거나 비었거나 표에 없는 통화가 있음, 통화별 fxToWon이 null, KRW의 rate가 10,000이 아님 (ver 0.09), 그 달 records 금액이 fxWon(그 달)과 다름. currency(ver 0.07 모양)가 남아 있음 (ver 0.08)
  - principal이 있는데 객체가 아니거나, 달이 "YYYY-MM" 모양·범위 밖이거나, 금액이 안전한 정수가 아니거나 0보다 작거나 1조 이상 (ver 0.05)
- closedMonth 이후(closedMonth 포함)의 기록은 지우지 않고 남겨 두되 계산에는 쓰지 않는다. 정리 취소(closedMonth를 없앰)하면 다시 쓴다.
- 자산의 묶음(생활·노후·부채)은 그 자산의 종류(kindId)가 가진 group을 따른다. 종류나 묶음을 바꾸면 지난 달 기록까지 전부 새 묶음으로 계산된다 (Tae 2026.12.19 토).

## 2. 한 자산의 그 달 금액: value(asset, m)

1. m이 startMonth보다 앞이면: 없음 (합계에 넣지 않음).
   closedMonth가 있고 m이 closedMonth와 같거나 늦으면: 없음 (정리한 달부터는 합계에 넣지 않음).
2. startMonth ≤ r ≤ m 인 기록 달 r 중 가장 늦은 달을 찾는다 (1번에서 걸러졌으니 r은 closedMonth보다 앞).
   - 없으면: 없음 (합계에 넣지 않음). startMonth보다 앞에 적힌 기록은 쓰지 않는다.
   - r = m 이면: 그 기록 금액, 적은 달 (carried = false).
   - r < m 이면: 그 기록 금액을 이어 씀 (carried = true, 화면에 '-').

## 3. 그 달 합계: totals(data, m)

- life = 그 달 금액이 있는 생활 자산 금액의 합
- retire = 그 달 금액이 있는 노후 자산 금액의 합
- debt = 그 달 금액이 있는 부채 자산 금액의 합 (부채는 양수로 저장)
- assetsTotal = life + retire
- net (순자산) = showDebt가 true면 life + retire − debt, false면 life + retire
- hasData = 보이는 묶음(생활·노후, showDebt가 true면 부채도)에 그 달 금액이 있는 자산이 하나라도 있으면 true
- hasData가 false면 그 달의 순자산은 "기록 없음"이다 (net = null).

## 4. 저번 달 대비 변화: change(data, m)

- 정리한 자산은 정리한 달(closedMonth)에 금액이 없으니 0으로 보고, 저번 달 금액만큼 줄어든 것으로 센다. 받은 금액을 통장에 더하면 그 통장이 늘어서 순자산 변화는 0이 된다 (이체와 같음).

- 이번 달(m) 또는 저번 달(m − 1)이 기록 없음이면: 변화 없음 (null, 화면에 변화 줄을 보여 주지 않음).
- diff는 자산마다 '기준 금액'과의 차이를 더한 값이다. 보이는 묶음의 자산만 더하고, 부채는 빼는 쪽(−)으로 더한다. 그 달 금액이 없는 자산은 0으로 본다.
  - 기준 금액 = 그 자산의 m − 1 금액. m − 1 금액이 없으면 0.
  - 다만 history가 "now"이고 m − 1 금액이 없고 m 금액이 있으면, 기준 금액 = m 금액 (처음 적은 달의 금액은 변화로 보지 않음).
  - 그래서 "now" 자산이 없으면 diff = net(m) − net(m − 1)과 같다.
- 변화율: 저번 달 순자산이 0이면 null (금액만 보여 줌). 아니면 diff ÷ |저번 달 순자산| × 100을 소수 첫째 자리에서 반올림한다.
  - 반올림은 0에서 먼 쪽으로 (half away from zero): 0.05 → 0.1, −5.55… → −5.6, −0.05 → −0.1.
  - 결과는 "10분의 1 퍼센트" 정수로 돌려준다 (7.1% → 71). 부동소수점을 쓰지 않고 정수 나눗셈과 나머지로 정확히 계산한다.

## 5. 입력

- 금액 검사 checkAmount(value, allowNegative):
  - 정수가 아니면 거절 ("notInteger")
  - |value| ≥ 1,000,000,000,000 (1조)이면 거절 ("tooLarge")
  - value < 0 이고 allowNegative가 false면 거절 ("negative"). 앱은 이때 팝업으로 마이너스 통장처럼 0원 아래를 허락할지 묻는다
  - 부채 자산은 0 이상만 (allowNegative와 상관없이 음수 거절)
- 입력 칸 글자 parseAmountText(text): 앞뒤 빈칸은 무시한다. 숫자만 있거나, 세 자리마다 쉼표가 있는 모양(1,111,000)만 읽는다. 그 밖(소수점, 잘못된 쉼표 자리, 전각 숫자, 빈 글자)과 안전한 정수 범위를 넘는 아주 긴 숫자는 null. 부호(−)는 입력 칸이 아니라 +/− 버튼으로 정한다
- 증감 입력 applyDelta(base, delta): 새 총액 = base + delta. base는 늘 저번 달 금액(value(asset, m − 1), 없으면 0)이다. 이번 달에 이미 적은 금액이 있어도 base는 저번 달이다 (화면의 '저번 달 ○원' + 늘어난 금액 = '이번 달 ○원'). 결과도 checkAmount를 통과해야 저장한다.

## 6. 앞 달 채우기 (처음 입력한 달이 시작 달보다 늦을 때)

- firstValue나 monthly가 정수가 아니거나 0보다 작으면 null (채우지 않음).
- backfill(startMonth, firstMonth, firstValue, monthly): startMonth ≤ k < firstMonth 인 달 k마다 금액 = firstValue − monthly × (firstMonth − k). 0 아래가 되면 0으로 둔다.
- 결과는 보통 기록처럼 records에 넣는다 (어느 달을 채웠는지는 앱이 따로 표시).

## 7. 부채 갚은 비율: repaidTenths(initialLoan, remaining)

- initialLoan이 null이거나 0 이하면 null (막대를 보여 주지 않음)
- remaining(그 달 남은 금액)이 없으면 null
- remaining > initialLoan 이면 null (갚은 비율이 음수라 막대를 보여 주지 않음)
- 아니면 (initialLoan − remaining) ÷ initialLoan × 100을 4번과 같은 방식으로 반올림한 10분의 1 퍼센트 정수
- 다만 remaining > 0 인데 반올림 결과가 1000(100.0%) 이상이면 999 (다 갚기 전에는 99.9%까지만, Tae 2026.12.20 일)

## 8. 저축 목표 달성률: goalTenths(...)

- target이 0 이하면 null
- ① 순자산 목표: net(m) ÷ target × 100
- ② 기간 안에 모으기 (기간 시작 달 s, 끝 달 e, ver 0.10에서 끝 달 더함, Tae 2026.12.21 월): 모은 금액 ÷ target × 100. m이 s보다 앞이거나 net(s − 1)이 기록 없음이면 null
  - 기간이 끝난 뒤(m > e)에는 m 대신 e로 계산한다 (끝 달 결과로 멈춤). 아래 "m"은 모두 이렇게 바꾼 달이고, "net(m)이 기록 없음이면 null"도 바꾼 달로 본다.
  - e가 없으면 (undefined 또는 null, ver 0.09까지의 목표) 끝 달 없이 m 그대로 쓴다. e가 있는데 e < s이면 데이터 오류. 다만 target이 0 이하면 먼저 null을 돌려준다 (위 첫 줄이 먼저). ① 순자산 목표는 e를 보지 않는다. 저장된 목표의 e는 데이터 검사에서 "YYYY-MM" 모양·범위와 e ≥ s를 확인한다.
  - 모은 금액은 4번 diff와 같은 방식으로, 자산마다 m 금액 − 기준 금액을 더한다 (보이는 묶음만, 부채는 −).
  - 기준 금액 = s − 1 금액. 없으면 0. 다만 history가 "now"이고 s − 1 금액이 없으면, 기준 금액 = 그 자산이 처음 금액을 가진 달(s ≤ 그 달 ≤ m)의 금액. 그런 달이 없으면 0.
- net(m)이 기록 없음이면 null
- 반올림은 4번과 같다. 100%를 넘거나 음수여도 계산값 그대로 돌려준다 (막대를 자르는 건 화면이 한다)
- 다만 계산에 쓴 분자(① net(m), ② 모은 금액)가 target보다 작은데 반올림 결과가 1000 이상이면 999 (목표에 닿기 전에는 99.9%까지만)

## 8-1. 앱 기록을 시작한 달: appStartMonth(data)

- 생활·노후 자산 중 그 달 금액이 있는(2번 기준) 가장 이른 달. 부채는 세지 않는다 (숨긴 부채만 있던 달까지 채우면 순자산이 그 자산 하나뿐인 달이 생겨 가짜 변화가 생김). 없으면 null.
- 각 자산의 '첫 금액 달' = startMonth 이상이고 closedMonth보다 앞인 기록 달 중 가장 이른 달. 그중 가장 이른 달이 답이다.

## 8-2. 이전 달 채우기 범위: fillStart(appStart, openMonth, firstMonth)

- 질문 A의 '○월부터 채워 주세요'가 채우기 시작하는 달. appStart는 새 자산을 저장하기 전의 데이터로 계산한다.
- appStart(앱 기록을 시작한 달)와 openMonth(개설일이 있는 달, 없으면 null) 중 늦은 달. appStart가 null이면 null.
- 그 달이 firstMonth(처음 적은 달)보다 앞이 아니면 null (채울 달이 없음).
- 이 달부터 firstMonth 직전까지를 6번 backfill로 채운다. monthly는 월 납입액이 있으면 그 값, 없으면 0.

## 8-3. 채운 자산 만들기: applyFill(asset, from, monthly)

- from = 8-2 fillStart 결과 (null이면 아무것도 바꾸지 않고 asset을 그대로 돌려준다).
- firstMonth = 그 자산의 첫 금액 달, firstValue = 그 달 금액. 첫 금액 달이 없으면 그대로 돌려준다.
- 새 자산 = 원래 자산에 다음을 바꾼 복사본 (원래 객체는 바꾸지 않는다):
  - records: backfill(from, firstMonth, firstValue, monthly)의 달을 더한다. 이미 기록이 있는 달은 덮어쓰지 않는다.
  - filledMonths: 실제로 더한 달 (오름차순)
  - history: "filled"
  - startMonth: from과 원래 startMonth 중 이른 달 (채운 달이 시작 달 앞이라 무시되는 일이 없게)
- backfill이 null이면 (금액이 음수이거나 정수가 아니면) 그대로 돌려준다.
- 앱은 applyFill을 자산 추가 때(기록이 첫 금액 달 하나뿐일 때)에만 쓴다. 그래서 채우는 범위에 원래 기록이 있는 경우는 생기지 않는다.
- 데이터 검사(1번)에 더함: filledMonths의 달은 모두 "YYYY-MM" 모양이고 startMonth보다 앞이면 안 되며, records에 있어야 한다.

## 8-4. 여러 달 합계: monthlyTotals(data, from, to)

- from부터 to까지 달마다 3번 totals와 똑같은 값({ month, life, retire, debt, assetsTotal, net, hasData })을 차례로 돌려준다. from > to면 빈 목록.
- 백업·엑셀·그래프처럼 여러 달을 한꺼번에 볼 때 쓴다 (달마다 totals를 부르면 느려서). 결과는 totals와 1원도 달라서는 안 된다.

## 8-5. 원금과 평가 손익 (ver 0.05, Tae 2026.12.21 월)

원금을 적을 수 있는 양식: 투자(invest) · ISA(isa) · 연금저축·IRP(pension) · 퇴직연금(retirement). 그 밖의 양식이라도 principal이 있으면 계산은 같다.
원금은 순자산·합계·변화·목표 어디에도 쓰지 않는다. 보여 주기만 한다.

### principalAt(asset, m): 그 달의 원금
- 2번 value와 같은 규칙으로 찾는다: m < startMonth 이면 없음, closedMonth ≤ m 이면 없음.
- startMonth ≤ r ≤ m 인 principal 기록 달 r 중 가장 늦은 달. 없으면 없음. r = m 이면 carried = false, r < m 이면 그 값을 이어 씀 (carried = true).
- principal이 없거나 빈 객체면 없음.

### gain(asset, m): 평가 손익
- v = value(asset, m), p = principalAt(asset, m). 둘 중 하나라도 없으면 없음 (null).
- diff = v − p (원 단위 정수, 음수 가능)
- pctTenths = p > 0 이면 roundTenths(diff, p) (4번 변화율과 같은 반올림: 절댓값 기준 반 이상 올림, −0은 0), p = 0 이면 null (나눌 수 없음)
- 돌려주는 값: { value: v, principal: p, diff, pctTenths }

## 8-6. 순자산에서 뺀 자산 (ver 0.06, Tae 2026.12.21 월)

- excluded가 true인 자산은 여러 자산을 모으는 모든 계산에서 없는 자산처럼 뺀다: 3번 totals, 4번 change, 8번 goalTenths, 8-1 appStartMonth, 8-4 monthlyTotals, 9번 verify.
- 한 자산만 보는 계산(2번 value, 8-5 principalAt·gain, 7번 repaidTenths)은 그대로 한다 (자산 상세에는 금액이 보임).
- excluded를 바꾸면 지난 달 합계까지 전부 바뀐다 (종류·묶음 옮기기와 같음).
- 기록(records·principal)은 지우지 않는다. excluded를 false로 돌리면 다시 들어간다.

## 8-7. 외화 통장 (ver 0.07, 여러 통화는 ver 0.08, Tae 2026.12.21 월)

- 통화와 소수 자리: KRW 0 · USD 2 · JPY 0 · EUR 2 · CNY 2 · GBP 2 · AUD 2 · CAD 2 · CHF 2 · HKD 2 · SGD 2
- KRW (ver 0.09, Tae 2026.12.21 월): 외화 통장 안의 원화. 환율은 늘 1원 (rate = 10,000). KRW의 rate가 10,000이 아니면 fxWon은 null (데이터 오류). 그래서 KRW의 원화 = amt 그대로.
- 외화 금액 amt: 그 통화의 가장 작은 단위 정수 (USD 1,200.50 → 120050). 0 이상.
- 환율 rate: 외화 1단위가 몇 원인지 × 10,000 정수 (1,468.35원 → 14683500). 1 이상.
- fxToWon(amt, rate, dec) = amt × rate ÷ (10^dec × 10,000)을 원 단위로 반올림 (나머지 × 2 ≥ 나누는 수이면 올림). 결과가 안전한 정수가 아니면 null. 정수(BigInt)로만 계산한다. dec는 0~3 정수만 받고, 그 밖이면 null. amt·rate가 안전한 정수가 아니거나 범위 밖이어도 null.
- 외화 통장 하나에 여러 통화를 둘 수 있다 (ver 0.08). fx[m] = { 통화: { amt, rate }, ... } (통화 1개 이상).
- fxWon(fx[m]) = 통화마다 fxToWon(amt, rate, 그 통화 dec)을 먼저 원 단위로 반올림한 뒤 더한 값. 하나라도 null이거나 (KRW rate가 10,000이 아닌 경우 포함) 합이 안전한 정수가 아니면 null. 통화 순서는 결과에 영향 없음.
- 외화 통장의 그 달 금액은 records에 원화로 저장한다 (records[m] = fxWon(fx[m])). 그래서 2~8-6의 모든 계산은 원화 records만 쓰고 바뀌지 않는다.
- fx가 없는 달의 records(앞 달 채우기 등)는 원화 그대로다.
- currencies는 입력 칸에 보일 통화 목록일 뿐이다. fx[m]의 통화가 currencies에 없어도 된다 (통화를 목록에서 뺀 뒤에도 지난 달 기록은 그대로).
- currencies·fx는 없으면 키 자체가 없다 (undefined). null은 "없음"이 아니라 데이터 오류다 (principal과 같음).
- ver 0.07 모양 옮기기 (읽을 때 한 번): currency: "USD", fx[m] = { amt, rate } → currencies: ["USD"], fx[m] = { USD: { amt, rate } }, currency 키는 지운다. records는 그대로 (통화 1개면 fxWon = fxToWon이라 같음).

## 9. 앱 안 검산: verify(data, m)

다른 길로 다시 더해서 맞춰 본다. 하나라도 다르면 false.
- life + retire = 생활·노후 자산 전부를 한 번에 더한 값
- life + retire + debt = 모든 자산 금액의 합
- net = (showDebt ? assetsTotal − debt : assetsTotal), net이 null인 것과 hasData가 false인 것이 같음
- 모든 값이 안전한 정수 범위(Number.isSafeInteger) 안

## 10. 이번 범위에서 뺀 것

- ISA 한도·이월 (1.0 이후, 이월 규정은 법규 점검으로 확인)
- 2.0 가계부 (지출·이체·카드값)

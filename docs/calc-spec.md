# Boaz 계산 명세 (ver 0.01)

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
    records: { "YYYY-MM": integer, ... }      // 그 달에 적은 금액 (총액). 증감 입력도 저장은 총액
  } ]
}
```

- 달은 "YYYY-MM" 문자열이다. 계산할 때는 달 번호 = 연도 × 12 + (월 − 1)로 바꿔 비교한다.
- 데이터 검사: 아래 중 하나라도 있으면 데이터가 깨진 것이므로 어느 달을 계산하든 멈추고 오류를 낸다 (조용히 빼지 않음). 앱은 저장할 때 이런 값이 들어가지 않게 막는다.
  - 종류 id가 겹침, group이 셋 중 하나가 아님, 자산의 kindId에 맞는 종류가 없음
  - startMonth나 기록의 달이 "YYYY-MM" 모양이 아님
  - 기록 금액이 안전한 정수가 아님 (null 포함)
- 자산의 묶음(생활·노후·부채)은 그 자산의 종류(kindId)가 가진 group을 따른다. 종류나 묶음을 바꾸면 지난 달 기록까지 전부 새 묶음으로 계산된다 (Tae 2026.12.19 토).

## 2. 한 자산의 그 달 금액: value(asset, m)

1. m이 startMonth보다 앞이면: 없음 (합계에 넣지 않음).
2. startMonth ≤ r ≤ m 인 기록 달 r 중 가장 늦은 달을 찾는다.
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

- 이번 달(m) 또는 저번 달(m − 1)이 기록 없음이면: 변화 없음 (null, 화면에 변화 줄을 보여 주지 않음).
- diff = net(m) − net(m − 1)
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

## 8. 저축 목표 달성률: goalTenths(...)

- target이 0 이하면 null
- ① 순자산 목표: net(m) ÷ target × 100
- ② 기간 안에 모으기 (기간 시작 달 s): (net(m) − net(s − 1)) ÷ target × 100. m이 s보다 앞이거나 net(s − 1)이 기록 없음이면 null
- net(m)이 기록 없음이면 null
- 반올림은 4번과 같다. 100%를 넘거나 음수여도 계산값 그대로 돌려준다 (막대를 자르는 건 화면이 한다)

## 9. 앱 안 검산: verify(data, m)

다른 길로 다시 더해서 맞춰 본다. 하나라도 다르면 false.
- life + retire = 생활·노후 자산 전부를 한 번에 더한 값
- life + retire + debt = 모든 자산 금액의 합
- net = (showDebt ? assetsTotal − debt : assetsTotal), net이 null인 것과 hasData가 false인 것이 같음
- 모든 값이 안전한 정수 범위(Number.isSafeInteger) 안

## 10. 이번 범위에서 뺀 것

- ISA 한도·이월 (1.0 이후, 이월 규정은 법규 점검으로 확인)
- 2.0 가계부 (지출·이체·카드값)

# Boaz (보아스)

자산과 가계부를 한 앱에서 기록하는 웹앱. 기록은 기기에만 저장한다. 현재 ver 0.34 (앱 틀 + 매달 입력). 주소 뒤에 ?demo를 붙이면 가짜 기록으로 미리 볼 수 있다 (기기에 저장하지 않음).

- 계산 기준: [docs/calc-spec.md](docs/calc-spec.md)
- 계산 코드: `src/calc.js`
- 백업 기준: [docs/backup-spec.md](docs/backup-spec.md), 코드: `src/backup.js`
- 시험: `npm test` (계산 시험 사례 + 검산용 코드와 무작위 10만 건 대조 + 백업 왕복·거절·엑셀 합계)

© 2026 euntae studio. All rights reserved.

- 글꼴: Pretendard (SIL Open Font License 1.1, fonts/OFL.txt)

## 바깥 연결

기록은 폰 안에만 저장해요. 바깥으로 나가는 요청은 외화 통장 환율 하나예요: 통화 이름(예: USD)만 Frankfurter(api.frankfurter.dev, 유럽중앙은행 기준 환율)에 보내고, 받은 환율은 하루 동안 폰에 보관해요. 금액은 보내지 않아요.

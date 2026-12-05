# 계산 검증 표본 사본

계산 검증팀이 백엔드 저장소(`loakraken/loakraken`)의 `src/test/resources/verification/`에 둔 표본의 사본이다. 지금 규칙 표본은 원본과 바이트까지 같고, `cross-check`는 파일 이름과 대조 대상 이름을 바꾼 사본이다. 원본을 고치면 여기도 같이 고친다. 공개 저장소 규칙(10-12)에 따라 대조 대상은 '대조 A·B'로만 적었다.

`auction/official-share-fee-whole-bid-2026-12-05.json`은 지금 규칙(공식 업데이트 공지 2025-07-23부터 분배 수수료는 낙찰액 전체의 5%) 표본 16개다. `tests/verification.test.ts`가 모든 기대값(전략 6줄의 입찰가와 1인 분배금 포함)을 `calculateAuction`과 대조한다.

`auction/cross-check-2026-10-09.json`은 2025-07-23 이전 규칙 때 두 계산기의 대조 기록이다. 두 계산기는 분배 수수료를 계산하지 않았고 표본이 모두 10만 골드 이하라 그때 규칙과 값이 같았지만, 지금 규칙과는 다르다. 기록으로만 두고 어떤 시험도 읽지 않는다.

| 파일 | 출처 | 백엔드 develop 병합 커밋 |
|---|---|---|
| `auction/official-share-fee-whole-bid-2026-12-05.json` | 백엔드 PR #1356 | `6bec6dfc` |
| `auction/cross-check-2026-10-09.json` | 값은 백엔드 PR #157(백엔드 파일 이름은 #1238에서 정리), `status`는 #1356. 파일 이름과 대조 대상 이름은 이 저장소 #621에서 바꿈 | `2c964529`, `6bec6dfc` |

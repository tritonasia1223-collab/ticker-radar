# 2026-12-23 적용·검증 상태

- 원본: revision-001, 사용자 승인 또는 피드백으로 간주하지 않음.
- 작성 작업트리: C:/ticker-radar-master/.deploy/credit-monitor (기존 변경 보존).
- 배포 후보: C:/ticker-radar-master/.deploy/liquidity-jan01, 최신 origin/master ab907b9 기준.
- 해당 주차 JSON은 원본과 동일, registry에 세 주차만 연결.
- TypeScript: PASS. 전체 테스트: 110개 파일 808개 PASS. 운영 도구 12개 검사 PASS. production build PASS.
- 실제 로컬 http://127.0.0.1:5050/#/liquidity-read 에서 12/30→12/23→12/16→최신 이동, 해당 문안 분리·위치·부호·단위와 12px 빨간 유지 안내 확인.
- 12/30 창구: 수요일 레포와 주간 평균 모두0을 공식 H.4.1에서 확인. CP 최신 공통일12/29, 결측과 휴일 구분.
- 비교 기록에 전 계열·새 관측·같은 관측·결측·수정치·4/13주 롤링 및6개월/1년/2년 근거 보존.
- 보유 차트는 정적2분기 데이터여서 해당 해설 생략. 이번 변경은 정적 수집 구조를 바꾸지 않음.
- 운영 배포: 아직 진행 전. 성공 확인 전 완료로 기록하지 않음.

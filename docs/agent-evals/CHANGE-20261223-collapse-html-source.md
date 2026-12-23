# 인사이트 HTML 코드 입력칸 기본 접기

사용자 요청: 인사이트 전체에서 HTML 코드를 숨기되 실제 구조도·표는 유지한다. 필요하면 코드를 다시 펼쳐 편집할 수 있도록 한다.

공통 `BlockStack`의 HTML 편집 UI에서 기존 textarea를 기본 닫힘 상태의 기본 HTML `details`/`summary`로 감쌌다. 미리보기 iframe, 높이 입력, 원본 HTML, 저장 콜백은 그대로다. 추가 패키지나 저장 스키마 변경은 없다. 변경 범위는 표시 전용이며 운영 연구 카드에 검증 문구를 기록하지 않았다.

검증:

- `npm.cmd run check`: 통과.
- `npm.cmd test`: 97개 파일, 738개 테스트 통과.
- `npm.cmd run build`: 통과. 기존 대용량 청크 경고만 발생.
- 실제 공통 컴포넌트와 합성 HTML 블록을 사용한 로컬 브라우저 검증: 최초 textarea 비표시, 펼친 후 표시, 다시 접은 후 비표시, iframe 미리보기 유지 확인. 펼치기/접기 동안 저장 콜백 0회 확인.

별도 콘텐츠 수정: 유로달러 자금 흐름 미니앱의 표를 구조도와 같은 963px 폭으로 조정했다. 콘텐츠는 최신 before 값을 사용한 협업 API 비교 저장 후 재조회로 확인했다. 이 커밋에는 연구 본문을 포함하지 않는다. 해당 기록은 루트 작업트리 `data/insight-local/eurodollar/fund-flow-2000-2004/match-table-1798010534882.json`에 보존했다.

운영 배포 결과는 루트 작업트리의 `data/collaboration/collapse-html-source-deployment.json`에 기록한다.

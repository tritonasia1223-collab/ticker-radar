# 기존 5개 회의의 Gemini 전체 전사

사용자 지시: 기존 5개 녹음을 Gemini로 전체 전사해 품질을 먼저 확인한다. 앞으로 업로드하는 녹음의 Gemini 자동 전사는 사용자가 이 결과를 확인한 뒤 별도로 연결한다. 이번 작업은 자동 전사 정책을 변경하지 않는다.

## 처리와 보존

- 기존 원본 ID·바이트·SHA-256·길이를 유지한다. 대상과 작업 ID·요청 내용은 `output/meeting-gemini-batch.json`에 고정한다.
- `gemini-transcribe-1`의 `verbatim`, 한국어/영어 힌트, 금융 용어·약어를 사용한다. 화자 구분의 15분 제한 안에서 약 10분씩 겹치지 않게 나누며 원본 기준 시각을 더한다.
- 응답 원문, UTF-8 단어 인덱스, 화자·시각을 보존한다. 문장을 요약하거나 연도·수치를 추측해 고치지 않는다. 정렬되지 않은 문자가 있으면 원문을 유지하고 없는 시각을 만들지 않는다.
- 조각마다 화자 번호를 독립적으로 표시한다. 다른 조각의 같은 번호를 같은 사람으로 합치지 않는다. 기계 전사 결과는 `unreviewed`이며 첫 전사 버전이 없으면 읽기용 현재 버전으로 제공한다. 기존 교정본이 있으면 새 자동 결과로 교체하지 않는다.
- 전체 TXT·Markdown·JSON을 제공한다. 전체 JSON 다운로드의 `body`는 TXT와 같은 전문이며 `segments`에는 출처·화자·시각이 있다. 기본 JSON 페이지는 버전을 고정하고 마지막 커서까지 순회한다.

## 작업자와 중복 요청 방지

기존 `GEMINI_TOKEN`은 로컬 작업자가 읽는다. 키 값은 Git·채팅·일괄 작업 기록에 저장하지 않는다. 이 시험을 위해 GitHub에 키를 복사하지 않는다. 키 없는 예약 작업자는 Gemini 전사 요청을 가져가지 못하며, 로컬 `MEETING_WORKER_JOB_IDS`로 이번 다섯 작업만 처리한다.

각 조각의 응답을 저장한 뒤 구간으로 변환한다. 원문이나 파싱이 이미 완료된 조각은 재사용한다. 접수 여부가 불확실하면 자동 유료 재제출을 중단한다. 비동기 접수는 토큰으로 조회하고 완료 원문을 다시 확정한다. Google 업로드는 완료 후 삭제하며 비동기 진행 중에는 입력을 유지한다.

새 코드를 배포하고 이전 버전 작업자가 종료됐는지 확인한 뒤 등록한다. 기본 20분 종료 제한보다 긴 로컬 실행에는 `MEETING_WORKER_MINUTES`를 충분히 잡는다. 여러 작업자를 쓰더라도 임대와 `SKIP LOCKED`로 한 조각을 동시에 제출하지 않는다.

```powershell
npx.cmd tsx script/meeting-gemini-batch.ts --plan
npx.cmd tsx script/meeting-gemini-batch.ts --enqueue --confirmed
npx.cmd tsx script/meeting-gemini-batch.ts --status
# 작업 ID 범위와 실제 환경변수를 설정한 로컬 작업자에서만 실행
npm.cmd run meetings:worker -- --drain
# 완료 후 읽기 전용 검증
npx.cmd tsx script/verify-meeting-gemini-full.ts --db
```

## 품질 확인

완료 여부는 작업 성공 표시와 함께 모든 조각의 시각이 원본 전체를 연속해서 덮는지, 전문이 각 형식과 DB에서 일치하는지 확인한다. 성공한 파일의 재다운로드·재전사는 필요 없다. 결과와 검증 기록은 `output/meeting-gemini-full` 및 `output/meeting-gemini-full-verification.json`에 보관한다.

이는 원음 대비 정확도 승인과 별개다. 사용자가 연도·금액·고유명사·금융 약어와 중첩 발언을 원음으로 검수한 뒤 수정할 수 있다. 긴 공백·정렬되지 않은 문자는 검토 정보로 제공하며, 공백만으로 발언이 누락됐다고 단정하지 않는다. Gemini의 향후 업로드 자동 전사 연결은 이 품질 검토 후 진행한다.

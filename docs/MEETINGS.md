# 회의 기록 운영

## 목록 진입 속도

일반 화면은 `/api/meetings?page=…`로 현재 페이지 최대 15개 요약만 조회한다. 원본·전사 전문·분석은 목록에서 선조회하지 않는다. 2026-12-30 지연 점검에서 기존 5건의 응답은 4,003바이트였지만 약 3.7~3.9초가 걸렸고 DB 실행 자체는 약 1ms였다. 서버리스의 사전 확인 연결 외에 회의 저장소가 두 번째 연결을 열던 비용과 SQL 왕복이 원인이었다.

회의 조회는 현재 요청에서 확인한 DB 연결을 빌려 쓰며, 다른 요청 사이의 소켓은 공유하지 않는다. 목록 건수·보정된 페이지·요약은 단일 SQL로 받는다. 원래 요청 소유자가 응답 후 연결을 닫으며, 로컬 작업자는 직접 만든 연결만 닫는다.

Drizzle 연결은 JSON 직렬화를 이미 끝낸 값으로 취급하므로, 회의 저장소가 빌려 쓴 트랜잭션의 `sql.json()`만 미리 JSON으로 변환한다. 공유 연결의 serializer를 바꾸거나 독립 작업자의 native 변환을 이중 적용하지 않는다. 이 호환 처리가 없으면 요약 SELECT는 성공해도 JSON을 저장하는 외부 목록 스냅샷·메타데이터 작업이 실패한다. 연결 소유권 검사에 객체·배열·JSON null·스칼라와 Drizzle 혼합 저장·롤백도 포함한다.

공개 목록 요약은 메모리에 5분 보존하며, 새로고침용으로 세션 저장소에 최근 한 페이지만 최대 256KiB·5분 보관한다. 재진입과 새로고침에서 이를 먼저 표시하고 서버 확인은 항상 다시 진행한다. 확인 중·갱신 실패를 화면에 표시한다. 전사 검색 구절·본문·메모·원본 URL·휴지통은 세션 보관 대상이 아니며 관리 권한을 잃으면 관리 목록을 숨기고 제거한다. 편집본이나 녹음 파일 보관 용도로 이 캐시를 사용하지 않는다.

연결 소유권과 트랜잭션 롤백·독립 요청 분리는 `script/test-meeting-request-db.ts`, 15/15/1 페이지·필터·정렬·빈 목록은 `script/test-meeting-list-query.ts`, 목록 캐시·즉시 표시·관리 캐시 제거는 `tests/meeting-list-cache.test.ts`에서 검증한다. 운영 전후 시각은 `output/meeting-loading-baseline.json`과 후속 검증 산출물에 남긴다.

모든 방문자가 별도 로그인 없이 녹음을 올리고 원본·전사문을 읽을 수 있다. 목록은 최신 업로드순 15개, 상세에서만 재생·전사·분석을 연다. 전체 구현과 의도적인 차이, 미검증 항목은 [명세 대조](MEETINGS-SPEC-CROSSCHECK.md)에 정리한다.

## 사용

- **녹음 업로드:** 여러 파일 선택/드래그, 날짜·제목 확인, 필요한 파일만 한 회의로 묶는다. 실제 오디오와 해시 검사는 서버 작업으로 이어진다.
- **전사문·확보 대기 등록:** 원본 없이 TXT/전체 구간 JSON 또는 메모부터 등록한다. 이후 관리 모드에서 같은 자료 ID에 원본을 연결한다.
- **관리 모드:** 정보·주제·관련 연구·순서·묶기·분리·휴지통·전사 교정·검수·원본 ZIP·백업을 다룬다. 관리키는 채팅/Git에 올리지 않는다. 세션은 HttpOnly 쿠키로 7일 유지하며 종료할 수 있다.
- **전사문:** 구간 시각 클릭으로 재생하고 출처를 복사한다. 교정은 새 버전이며 과거 인용은 보존한다. ‘재생 구간 따라가기’는 수동 스크롤 시 해제된다.
- **AI 자료 받기:** 전체 또는 선택 회의의 JSON/TXT/MD와 경제 연구를 반출한다. 원본 ZIP은 별도 작업으로 만든다.
- **자동 전사·AI 분석:** 관리자가 서비스와 자동 전사 정책을 설정하면 새 녹음은 검증 후 자동 대기열로 들어간다. 기존 녹음은 일괄 요청할 수 있다. AI 분석은 별도 요청이다. 서비스 키가 없으면 설정 대기를 표시한다. 분석은 승인/반려할 초안이며 연구소를 자동 수정하지 않는다.

## 저장과 작업자

Postgres의 `meeting_*` 전용 스키마와 기존 비공개 Vercel Blob을 사용한다. 원본은 브라우저에서 경로·형식·크기가 제한된 토큰으로 직접 multipart 전송한다. 파일당 1GiB. 제목/일자 추정은 제안이며 날짜만으로 합치지 않는다. 업로드 저널에는 파일 자체를 저장하지 않는다. 기기 복구 후에는 같은 파일을 다시 선택하고 서버의 완료 상태를 확인한다.

운영 DDL은 `npx tsx script/db-push-meetings.ts`만 사용한다. 기존 `meeting_recordings`/전사 테이블에 열을 추가하고 회의·자산·이벤트·이력·작업/조각·세션·속도 제한·백업 준비 테이블을 만든다. 예전 ID/원본/버전을 보존하고 구버전 업로드 호환 트리거를 둔다. `cap_*` 및 다른 연구 테이블은 변경하지 않는다. 공유 DB 전체 schema push는 금지한다.

`npm run meetings:worker`는 로컬 연속 작업자, `--drain`은 대기 작업 처리 후 종료다. `.github/workflows/meeting-worker.yml`은 5분 예약과 수동 실행을 제공한다. 작업마다 임대와 heartbeat, 조각별 결과가 있어 프로세스가 멈춰도 다시 처리한다. 접수 여부가 불명확한 유료 제출은 `needs_attention`으로 두며 관리자 확인 전 재제출하지 않는다. 동일 바이트의 완료 전사를 재사용하고 명시적인 재전사에만 추가 요청을 만든다.

GitHub 예약 지연·설치 시간이 있다. 실제 작업자 연결/서비스 키 여부는 상세의 작업 화면에서 확인한다. Vercel 함수에는 FFmpeg 바이너리를 포함하지 않는다. ZIP은 약 512MiB 단위(단일 대형 원본은 더 큼)로 스트림 생성하며 24시간 뒤 정리한다. 다운로드를 이미 외부에 저장했다면 서버에서 회수하지 못한다.

## 환경변수 이름

웹 서버: `DATABASE_URL`, `BLOB_READ_WRITE_TOKEN`, `MEETINGS_ADMIN_SECRET`(32자 이상), 선택 `ARCHIVE_PUBLIC_ORIGIN`.

GitHub Actions 비밀 설정: `MEETING_DATABASE_URL`, `MEETING_BLOB_TOKEN`, `MEETING_ADMIN_SECRET`, 선택 `MEETING_ANTHROPIC_API_KEY`, `MEETING_OPENAI_API_KEY`, `MEETING_CLOVA_SPEECH_SECRET`, `MEETING_CLOVA_SPEECH_INVOKE_URL`.

로컬 작업자: `DATABASE_URL`, `BLOB_READ_WRITE_TOKEN`, `MEETINGS_ADMIN_SECRET`; 전사는 `OPENAI_API_KEY` 또는 `CLOVA_SPEECH_SECRET`+`CLOVA_SPEECH_INVOKE_URL`, 분석은 `ANTHROPIC_API_KEY`/`OPENAI_API_KEY`. 선택 `MEETING_TRANSCRIBE_MODEL`, `MEETING_ANALYSIS_MODEL`, `MEETING_WORKER_MINUTES`, `FFMPEG_PATH`, `FFPROBE_PATH`, `MEETING_ENV_FILE`, `DOTENV_CONFIG_PATH`. `.env*`는 Git 제외이며 `[SENSITIVE]` 자리표시자는 실제 키로 쓰지 않는다.

사용자가 2026-12-30 해당 GitHub 저장소/Vercel 프로젝트 비밀 설정 등록을 명시적으로 승인했다. 관리키의 로컬 보관 위치는 `C:\ticker-radar-master\.env.meetings-worker.local`이다. 키 자체는 문서나 최종 응답에 기록하지 않는다. 음성 서비스 키는 없는 상태이며 실제 STT 검증은 남겨둔다.

공급자 문서: [OpenAI 파일 전사](https://developers.openai.com/api/docs/guides/speech-to-text), [CLOVA Speech](https://api.ncloud-docs.com/docs/ai-application-service-clovaspeech-longsentence-local). 현재 OpenAI 기본 모델은 `gpt-transcribe`이며 지원하지 않는 화자/시각을 추정하지 않는다.

## 백업과 복구

관리 모드에서 전사 버전 전체를 담은 서명 JSON, 또는 원본과 `backup.json`을 포함한 ZIP을 받는다. 복원 시 ZIP을 풀어 `backup.json`을 먼저 올리고, 표시된 자료 ID에 원본을 다시 연결한다. 해시가 다르면 연결을 거부한다. 같은 ID의 회의가 이미 있으면 덮어쓰지 않으며 휴지통/이력을 먼저 사용한다. 관리키는 백업 서명키이기도 하므로 회전 전에 예전 백업 검증에 필요한 키를 보관한다.

앱 롤백은 이전 커밋을 다시 배포하고 새 DB 열/테이블과 Blob은 보존한다. 자동 DROP이나 원본 덮어쓰기를 하지 않는다. 영구 삭제는 정확한 제목 확인 후 별도 작업이다. 이 회의의 공개 API·전사/분석·파생 파일과 독점 원본을 정리하며 다른 회의가 공유하는 객체와 이미 반출한 외부 사본은 남을 수 있다. 휴지통 이동 직전에 발급한 중간 객체 URL도 짧은 만료 시간까지 남을 수 있다.

## 검사

```powershell
npm.cmd run check
npm.cmd test
npm.cmd run build
node script/test-archive-native.mjs
npx.cmd tsx script/test-meeting-media.ts
npx.cmd tsx script/test-meeting-manifest.ts
npx.cmd tsx script/test-meetings-db.ts
# 격리 UI와 검사 작업자. 종료하면 임시 DB/파일 정리.
npx.cmd tsx script/test-meetings-db.ts --ui-only
```

격리 테스트에는 실제 음성에서 얻지 않은 가상 전사문이 포함되며 운영에 이관하지 않는다. 실계정 ChatGPT 연구 URL 확인은 사용자 실행으로 통과했고, 회의 실음성·실계정 MCP는 별도 검증이다.

## 업로드 자동 전사 보완

최신 사용자 요청에 따라 시간 표시는 PC/모바일 목록·파일별 요약·상세에서 HH:MM:SS로 통일했다. 실제 5건의 길이와 원본 해시는 기존 파일 재업로드 없이 검사·저장했다. 목록은 여전히 15개 요약과 작은 파일 메타데이터만 읽는다.

관리 모드의 **자동 전사·일괄 처리**에서 CLOVA 연결 상태와 전문용어 부스팅을 관리한다. 신규 원본이 검증되면 자동 전사를 등록하고, 기존 파일은 전체/선택 일괄 요청한다. 키가 없으면 `awaiting_configuration`으로 보관하고 공개 전사 상태는 `queued`, 사유는 `provider_not_configured`다. 실제 전사문이 생기기 전에는 버전/URL을 null로 유지한다.

자동 설정 해제는 새 자동 요청 생성을 멈춘다. 이미 등록된 작업과 명시적인 일괄 요청은 계속 처리한다. 동일 원본은 공급자 작업을 공유하고 완료 결과를 재사용한다. 실패/접수 불확실은 해당 파일에서 확인·재시도하며 성공 조각과 교정본을 보존한다.

CLOVA는 현재 5건을 각 원본별 비동기 URL 요청으로 처리해 화자 구분을 파일 전체에서 유지한다. 6시간/2GB 한도 밖은 원본을 보존한 사본 분할로 처리한다. 한국어/영어, 화자·시각·전문과 경제·금융 용어 부스팅을 요청한다. 누락된 화자 실명이나 발언 시각을 추정하지 않는다.

[키 발급·연결 절차](MEETING-STT-SETUP.md)와 [공식 비용 및 실제 5건 계산](MEETING-STT-COSTS.md)을 참고한다. 서비스 키는 사용자가 등록하며 키 값은 채팅이나 Git에 남기지 않는다. 키 연결 전 실제 음성 인식·전사 접근 검증을 완료로 표시하지 않는다.

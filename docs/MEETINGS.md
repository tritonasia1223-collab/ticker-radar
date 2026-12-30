# 회의 기록 운영

모든 방문자가 별도 로그인 없이 녹음을 올리고 원본·전사문을 읽을 수 있다. 목록은 최신 업로드순 15개, 상세에서만 재생·전사·분석을 연다. 전체 구현과 의도적인 차이, 미검증 항목은 [명세 대조](MEETINGS-SPEC-CROSSCHECK.md)에 정리한다.

## 사용

- **녹음 업로드:** 여러 파일 선택/드래그, 날짜·제목 확인, 필요한 파일만 한 회의로 묶는다. 실제 오디오와 해시 검사는 서버 작업으로 이어진다.
- **전사문·확보 대기 등록:** 원본 없이 TXT/전체 구간 JSON 또는 메모부터 등록한다. 이후 관리 모드에서 같은 자료 ID에 원본을 연결한다.
- **관리 모드:** 정보·주제·관련 연구·순서·묶기·분리·휴지통·전사 교정·검수·원본 ZIP·백업을 다룬다. 관리키는 채팅/Git에 올리지 않는다. 세션은 HttpOnly 쿠키로 7일 유지하며 종료할 수 있다.
- **전사문:** 구간 시각 클릭으로 재생하고 출처를 복사한다. 교정은 새 버전이며 과거 인용은 보존한다. ‘재생 구간 따라가기’는 수동 스크롤 시 해제된다.
- **AI 자료 받기:** 전체 또는 선택 회의의 JSON/TXT/MD와 경제 연구를 반출한다. 원본 ZIP은 별도 작업으로 만든다.
- **자동 전사·AI 분석:** 관리자가 외부 전달/비용을 확인하고 요청한다. 서비스 키가 없으면 설정 대기를 표시한다. 분석은 승인/반려할 초안이며 연구소를 자동 수정하지 않는다.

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
npx.cmd tsx script/test-meetings-db.ts
# 격리 UI와 검사 작업자. 종료하면 임시 DB/파일 정리.
npx.cmd tsx script/test-meetings-db.ts --ui-only
```

격리 테스트에는 실제 음성에서 얻지 않은 가상 전사문이 포함되며 운영에 이관하지 않는다. 실계정 ChatGPT 연구 URL 확인은 사용자 실행으로 통과했고, 회의 실음성·실계정 MCP는 별도 검증이다.

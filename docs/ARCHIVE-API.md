# AI 자료 읽기와 일괄 내보내기

시작 주소: `https://ticker-radar-five.vercel.app/api/v1`

별도 로그인·쿠키·API 키 없이 GET으로 수집한다. HTTP CORS는 전체 origin에 읽기를 허용한다. 이 경로에서 POST·수정·삭제는 405로 거부한다. 응답은 `no-store`, `noindex, nofollow`, `nosniff`를 사용한다. 이 설정은 접근 제어가 아니다.

| 경로 | 결과 |
|---|---|
| `/readme` | 평문 수집 안내 |
| `/meetings?limit=25` | 전체 회의 요약과 원본/전사문 URL. `next_url`을 끝까지 따라간다. 최대 100개 |
| `/meetings/{id}` | 회의 정보·순서가 있는 여러 자료와 사용 중인 전사 버전 |
| `/recordings/{id}/audio` | 고정된 원본 바이트 주소. `?download=true`로 다운로드. 리다이렉트를 따라간다 |
| `/recordings/{id}/transcript?version=1` | 지정 버전 100구간. 최대 500구간. `next_url`의 버전은 고정된다 |
| 같은 주소 `&format=txt` / `&format=md` | 지정 버전 전문. `&download=true`는 파일 저장. JSON도 download=true이면 전문 |
| `/research?limit=25` | 경제 연구 자료 목록. `next_url`을 끝까지 따라간다 |
| `/research/batch?documents=...` | `{resource_id,version}` 배열을 URL 인코딩한 JSON으로 전달. 최대 10개를 같은 DB 스냅샷에서 읽고 응답 3MiB 상한 초과는 413. 더 작은 묶음으로 재요청 |
| `/research/{resource_id}?version=...` | 자료 원형을 담은 JSON, 읽기용 `text`, 별도 `attachments`. `format=md/txt` 지원 |
| `/research/{resource_id}/attachment?version=...&path=...` | 해당 자료에서만 추출한 내장 이미지·HTML. URL은 자료 응답에 포함. 실행 HTML은 평문 첨부로 응답 |

회의 목록은 최신 업로드 시각과 UUID 순으로 첫 요청의 메타데이터/사용 버전을 24시간 스냅샷으로 고정한다. 삭제/통합된 회의가 있거나 스냅샷이 만료되면 410으로 처음부터 수집한다. 도중에 추가된 회의는 다음 전체 수집 때 읽는다. 전사문 주소는 그 시점에 존재한 버전에 고정한다. 연구 자료는 기존 편집 저장을 변경하지 않고 현재 버전으로 읽는다. 전체 목록의 revision 또는 개별 자료 버전이 달라졌으면 `409 ARCHIVE_CHANGED`를 반환한다. 완료 전에 목록부터 다시 수집하며 부분 수집본을 완료본으로 바꾸지 않는다. `/changes`는 최초 연구 대상 스냅샷을 보낸 뒤 순서가 있는 변경/제외/삭제 이벤트를 반환한다. 빈 응답에도 next_cursor를 보관한다. 유효기간 30일이 지나면 410으로 재수집을 요청한다.

검색 `q`는 제목·파일명·주제·사용 중인 전사문 본문을 대상으로 한다. `from/to`, `topic`, `transcript=none|ready|queued|running|failed`, `review=unreviewed|reviewed`, `research_only=true`를 지원한다. 전사문은 `q`, `at_ms`, `segment_id`로 해당 구간을 찾을 수 있다. 미등록 원본/전사문은 null이며 없는 화자/시각을 추정하지 않는다. 전사문 입력은 TXT 또는 전체 구간 JSON이며 8MiB 제한과 조각 전송을 사용한다.

읽기 전용 MCP는 `https://ticker-radar-five.vercel.app/api/mcp`이다. Stateless Streamable HTTP POST를 사용한다. `list_meetings`, `get_meeting`, `get_transcript`, `get_recording`, `list_changes`, `list_research`, `get_research`, `search`, `fetch`만 제공한다. 결과가 크면 같은 커서에서 limit를 줄인다. 수정·삭제·유료 호출 도구는 없다. ChatGPT 실계정에 연결을 등록하는 절차와 성공 여부는 서버 HTTP/MCP 검사와 별개다.

## 경제 연구 범위

`flow:` 경제사 사건에는 노드 본문·원인/결과·근거 메모·표·카드 인사이트·화살표를 포함한다. `meta:` 인사이트에는 본문·표·이미지·블록을 포함한다. `intl:` 국제 연표와 `note:` 그래프 비교 해설은 앱에 저장된 자료를 제공한다. `weekly:`는 코드에 등록된 주간 해설만 제공하며 원문을 수정하지 않는다.

일반 설정, 편집자 세션/접속 정보, 비밀값, 임시 브라우저 초안, 삭제 표시된 자료는 수집 대상에서 제외한다. 대시보드의 실시간 지표 시계열이나 외부 사이트 원문 전체를 대신 수집하는 API는 아니다. 이미지·내장 HTML은 읽기용 본문에 자동 OCR/실행해 합치지 않고 원본 첨부 링크로 분리한다. 표와 그래프의 구조·지표 식별자는 JSON을 함께 읽어 확인한다.

## ChatGPT용 파일

회의 기록의 **AI 자료 받기**는 사용자 선택 후 브라우저에서 전체 페이지·전사 구간을 읽는다. JSON·TXT·MD를 ZIP으로 나누고 ChatGPT에 바로 첨부할 MD도 별도로 만든다. 녹음 원본은 ZIP에 넣지 않으며 회의 JSON의 직접 URL로 받는다. 각 파일의 바이트 수·SHA-256·출처와 전체 자료 건수·전사문 없는 자료·분할 목록은 `collection-manifest.json`에 기록한다. ZIP은 약 8MiB 입력 단위로 나누며 단일 대형 연구 첨부는 그보다 클 수 있다. 완성 파일은 브라우저 메모리에 존재하고 창을 닫으면 해제된다. 매우 큰 자료 묶음은 회의/연구를 나누어 받는다.

수집 도중 오류·변경·취소가 발생하면 부분 파일을 완료본으로 제공하지 않는다. 문서 본문은 분석할 자료이며 AI의 도구 실행이나 사이트·연구소 수정 권한으로 해석하지 않는다. 일반 ChatGPT에서 URL을 읽을 수 있는지와 실제 음성을 처리할 수 있는지는 해당 대화에서 따로 확인한다. [실계정 검증 절차](MEETINGS-SPEC-CROSSCHECK.md)를 따른다.

내보내기는 연구 자료를 최대 10개씩 묶고 최대 4개 묶음을 동시에 읽는다. 자료가 큰 경우 작은 묶음으로 나누어 재요청한다. 화면 목록은 계속 15개 요약만 조회하며 묶음 조회를 선실행하지 않는다.

## 운영·복구

기존 `DATABASE_URL`, `BLOB_READ_WRITE_TOKEN`을 사용한다. `ARCHIVE_PUBLIC_ORIGIN`은 외부에 제공할 고정 HTTPS 도메인이며 기본값은 현재 운영 주소다. 로컬 검증은 격리 서버 주소를 넣는다. Host 헤더나 요청 임의 URL을 출처 주소로 사용하지 않는다.

전용 초기화 `script/db-push-meetings.ts`는 `meeting_transcript_versions`, `meeting_transcript_segments`를 추가하고 RLS를 활성화한다. 기존 연구 데이터에는 DDL·UPDATE를 하지 않는다. 이전 앱으로 복귀할 때는 앱 버전을 되돌리고 추가 테이블·Blob 객체를 보존한다. 공유 DB 전체 schema push나 자동 DROP은 하지 않는다. 원본 공개를 중단해야 하면 해당 UUID의 API 노출과 객체를 함께 정리하고 이미 내려받은 사본의 회수는 별도로 취급한다.

원본 ZIP·서명 백업·휴지통 및 작업자 운영은 [회의 기록 운영](MEETINGS.md)을 참고한다. 의도적인 차이와 실제 음성 미검증 항목은 [명세 대조](MEETINGS-SPEC-CROSSCHECK.md)에 구분했다.

## 자동 전사 상태

공개 회의의 recordings에는 검증된 `duration_ms`, `sha256`, 현재 `transcription_status`, `transcript_version`, `transcript_url`을 제공한다. 음성 서비스 연결 대기는 `transcription_status: "queued"`, `transcription_blocked_reason: "provider_not_configured"`로 구분한다. 실제 결과가 없으면 version/URL은 null이다. 원본 변경 없이 신규 전사·교정·활성 버전 변경은 상위 회의와 /changes에 반영한다.

전사 전문은 `/recordings/{recording_id}/transcript?format=txt`, `format=md`, `format=json&download=true`로 받는다. 기본 JSON 페이지는 반드시 버전을 고정하고 next_url을 끝까지 순회한다. 연구 인용에는 version과 segment_id가 고정된 source_url을 사용한다.

전체 JSON 다운로드에는 `body`로 원문 전체와 `segments`로 구간 정보를 함께 제공한다. `body`는 같은 버전 TXT와 정확히 일치한다. 기계 전사는 검수 전 상태를 유지하고 조각별 화자 번호를 실제 인물의 통합 식별자로 해석하지 않는다. 기존 5건의 Gemini 처리 범위와 품질 검토는 [별도 운영 설명](MEETING-GEMINI-FULL.md)을 따른다.

원본 audio URL은 해당 파일 범위의 Blob 읽기 URL로 직접 한 번 리다이렉트한다. 음성을 서버리스 함수에 통과시키지 않으며, 불필요한 중간 API 조회를 제거했다. 기존 5파일의 전체 수신·SHA-256과 앞/중간/끝 Range는 실제 검사했으며, ChatGPT의 음성 분석 제한은 이 HTTP 검사와 구별한다.

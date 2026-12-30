# 녹음 시간·자동 전사 배포 확인

확인일: 2026-12-30. 기능 커밋 `2d93950`을 운영 master에 반영했다. Vercel 배포 `dpl_8X8SSjKhkb9hiPf6qFfLn42Rf5BV`의 Ready와 정식 도메인 연결을 확인했다.

## 확인한 동작

- 기존 5개 녹음의 원본·검사값·버전을 보존하며 자동 전사 설정만 추가했다. 목록은 최신 업로드순 15개 요약이며 원음·전사·분석을 선조회하지 않는다.
- 실제 PC와 390px 모바일에서 파일 용량 옆의 `HH:MM:SS`를 확인했다. 모바일 가로 넘침과 브라우저 오류는 없었다. 표시 시간은 `01:14:03`, `02:00:39`, `02:30:18`, `00:31:56`, `02:32:04`다.
- 배포 후 5개 원본 전체 `432,434,621`바이트를 저장하지 않고 스트림으로 읽었다. 모두 200이며 Content-Length·수신 바이트·SHA-256이 저장값과 일치했다. 각 파일의 앞/중간/끝 64KiB 요청 15건은 모두 206이며 범위·내용이 전체 원본과 일치했다. 원본 API는 저장소로 한 번만 리다이렉트한다. 전체 수신 시간은 약 4.7~15.9초였으며 이 실행 환경의 관측값이다.
- [원격 작업자 실행](https://github.com/tritonasia1223-collab/ticker-radar/actions/runs/52679495540)이 완료됐고 공개 API에서도 실제 5건 모두 키 연결 대기 상태임을 대조했다. 작업자의 초록 표시만으로 전사 성공을 판단하지 않았다.
- 실제 격리 DB와 무음 파일·모의 공급자를 이용한 자동 처리, 전체 전문·두 화자·시각 저장, 동일 원본 유료 요청 중복 방지, 일괄 멱등, 접수 경합·늦은 콜백·교정 버전 보존 검사를 통과했다. 단위 테스트 764건, 최종 타입·빌드·네이티브 API/MCP 시작 검사도 통과했다. 임시 브라우저·서버·스키마·무음 원본 폴더는 정리했다.

## 실제 공개 API 예시

[전체 회의 목록](https://ticker-radar-five.vercel.app/api/v1/meetings?limit=100), [예시 회의 상세](https://ticker-radar-five.vercel.app/api/v1/meetings/234bb8fc-f6da-4647-9378-a0137f47602a)에서 recordings 항목 일부는 아래와 같다.

```json
{
  "recording_id": "234bb8fc-f6da-4647-9378-a0137f47602a",
  "duration_ms": 4443515,
  "sha256": "b02fbe3658ee9eb5c3759d7bf05f7670b1ab2778780cd259ef90f0c8c4d389c2",
  "transcription_status": "queued",
  "transcription_blocked_reason": "provider_not_configured",
  "transcript_version": null,
  "transcript_url": null
}
```

원본: [직접 다운로드](https://ticker-radar-five.vercel.app/api/v1/recordings/234bb8fc-f6da-4647-9378-a0137f47602a/audio?download=true).

전사 결과를 제공할 고정 경로는 [전체 TXT](https://ticker-radar-five.vercel.app/api/v1/recordings/234bb8fc-f6da-4647-9378-a0137f47602a/transcript?format=txt), [Markdown](https://ticker-radar-five.vercel.app/api/v1/recordings/234bb8fc-f6da-4647-9378-a0137f47602a/transcript?format=md), [전체 JSON](https://ticker-radar-five.vercel.app/api/v1/recordings/234bb8fc-f6da-4647-9378-a0137f47602a/transcript?format=json&download=true)이다. **현재는 실제 전사 결과가 없으므로 세 경로 모두 409 `TRANSCRIPT_NOT_READY`다.** 완료 후 공개 목록의 버전 고정 transcript_url을 사용한다. JSON 기본 페이지를 이용하면 버전을 고정하고 next_url을 마지막까지 순회한다.

## 남은 실제 음성 검증

현재 CLOVA 키와 Invoke URL이 없다. 실제 5건의 한국어·금융 용어·중첩 발언·화자 정확도 시험과 실제 요금 청구는 실행하지 않았다. [발급·등록 절차](MEETING-STT-SETUP.md)를 마치면 이미 대기 중인 녹음을 재업로드 없이 처리한다. 예상 금액은 [비용 문서](MEETING-STT-COSTS.md)의 시간당 1,848원, 현재 5건 약 16,316원, 100시간 184,800원이며 부가세 포함·저장소 등 별도다.

이 세션의 웹 읽기 도구는 운영 API URL에 접근하지 못했다. 일반 HTTP·브라우저 접근 성공과 ChatGPT 도구별 접근 성공을 구별한다. 이전 일반 ChatGPT에서 경제 연구 원문 읽기는 사용자가 성공을 확인했다. 실제 회의 전사문 분석과 실계정 MCP 등록은 이후 결과를 따로 확인해야 한다. 직접 URL에 제약이 있으면 기존 읽기 전용 `/api/mcp`와 화면의 **AI 자료 받기**를 사용한다.

상세 HTTP 증빙은 배포 작업트리의 `output/meeting-large-download-verification.json`, `output/meeting-automatic-public-verification.json`, 화면은 `output/playwright/meeting-duration-production-*.png`다. 서명된 저장소 URL이나 비밀값은 이 문서에 보관하지 않는다.

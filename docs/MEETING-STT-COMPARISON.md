# 기존 회의 5건 전사 비교

사용자가 승인한 기존 5개 원본(08:49:03.186)을 Gemini로 전체 전사한 뒤 동일 파일을 OpenAI로 비교한다. 새 업로드의 자동 전사 정책은 품질 검토 후 별도 연결한다. 이 비교 CLI는 정책을 변경하지 않는다.

Gemini 기준은 `output/meeting-gemini-batch.json`이다. `script/meeting-openai-batch.ts`는 이 5개 작업과 모든 조각의 성공을 확인한 뒤에만 비교를 등록한다. 원본의 자산 ID·해시·크기·길이와 Gemini의 조각 시각·FLAC 해시·크기를 고정한다. OpenAI는 같은 경계와 인코더로 조각을 재생성해 바이트 일치를 검사한 후 제출하며, 같은 경제·금융 용어와 한국어·영어 힌트를 전달한다.

OpenAI 결과는 `provider=openai`, `model=gpt-transcribe`인 별도 비활성 버전으로 보관한다. 기존 Gemini 또는 사용자 교정본은 사용 중인 상태를 유지한다. 화면의 전사 버전 선택기에 공급자와 모델을 표시한다. 현행 OpenAI 텍스트 전사는 검증된 화자·발언 시각을 제공하지 않으므로 Gemini 정렬 정보를 복사하거나 임의로 만들지 않는다.

## 실행

사용 가능한 `OPENAI_API_KEY`를 로컬 `.env`에 직접 등록한다. 채팅·명령줄·Git에 값을 넣지 않는다. 키가 없는 작업자는 OpenAI 작업을 선점하지 않는다. 이전 버전으로 시작한 GitHub 작업자가 남아 있다면 종료를 확인한 뒤 등록한다.

배포 작업트리에서 읽기 전용 계획을 확인한다.

```powershell
$env:DOTENV_CONFIG_PATH='C:/ticker-radar-master/.env'
npx.cmd tsx script/meeting-openai-batch.ts --plan
```

사용자의 동일 5건 비교 요청 범위 안에서 `--enqueue --confirmed`로 등록한다. 실제 과금은 작업자가 실행할 때 발생한다. 저장된 `output/meeting-openai-batch.json`의 `jobId`만 `MEETING_WORKER_JOB_IDS`에 지정하고 `script/meeting-worker.ts --drain`을 실행한다. 이미 받은 응답은 DB에 먼저 보존해 파싱 실패로 유료 재제출하지 않는다. 결제 한도 부족과 일시적인 요청 제한을 구분한다.

완료 후 `npx.cmd tsx script/verify-meeting-openai-full.ts --db`로 두 공급자의 고정 버전 TXT·Markdown·전체/페이지 JSON을 대조하고, 원본·조각·활성 버전·자동 정책이 보존됐는지 검증한다. 실행 증빙과 전문은 `output`에 보관하며 Git에 올리지 않는다.

## 비용과 품질 해석

2026-12-30 공식 단가: Gemini Transcribe 1은 입력 $1.25/백만 토큰·출력 $7.50/백만 토큰, GPT-Transcribe는 $0.0045/분이다. 비용 보고서는 실제 응답 사용량을 우선 사용한다. OpenAI가 과금 초를 반환하지 않으면 검증된 제출 길이로 산정한 추정치임을 명시한다. 보존한 실패 시도의 사용량도 중복 없이 별도로 합산한다. API 추정액은 청구서 확정액이 아니며 저장소·전송료·세금은 포함하지 않는다.

문자 수·처리 시간·모델 간 불일치는 검토 자료이며 정확도 점수가 아니다. 실제 원음에서 날짜·숫자·경제 용어·중첩 발언을 대조해야 인식 품질의 우열을 판단할 수 있다. 화자 구분과 발언 시각 지원은 텍스트 정확도와 별도 비교한다.

- [Google 공식 가격](https://aistudio.google.com/docs/pricing#gemini-transcribe-1)
- [OpenAI 모델·가격](https://developers.openai.com/api/docs/models/gpt-transcribe)
- [OpenAI 파일 전사 안내](https://developers.openai.com/api/docs/guides/speech-to-text)

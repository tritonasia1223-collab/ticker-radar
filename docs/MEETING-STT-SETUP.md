# CLOVA Speech 자동 전사 연결

확인일: 2026-12-30. 이 절차는 전사 서비스의 최초 연결용이다. 설정을 등록한 것과 실제 5건의 음성 인식·정확도 검증을 완료한 것은 구별한다.

## 1. CLOVA Speech 이용 신청

1. [네이버 클라우드 콘솔](https://console.ncloud.com/)에 로그인한다. 계정이나 결제 수단 등록을 요구하면 서비스 소유자가 진행한다.
2. 우측 상단에서 사용할 리전과 플랫폼을 선택한다. 이 앱에는 한국 리전의 장문 인식 도메인을 준비한다.
3. `Menu → All Services → AI Services → CLOVA Speech → Subscription`으로 이동한다.
4. `이용 신청`을 누르고 서비스 약관을 확인하여 신청을 완료한다.

[공식 이용 신청 안내](https://guide.ncloud-docs.com/docs/clovaspeech-start)

## 2. 비공개 Object Storage 버킷 준비

도메인 생성에 필요한 저장 경로를 먼저 만든다. 콘솔의 Object Storage에서 이용 신청 후 버킷을 생성하고, 버킷 안에 `input/`, `output/` 폴더를 준비한다. 이름은 예를 들어 `fiscus-speech-고유번호`처럼 지정한다. 버킷과 파일의 공개 설정은 모두 비공개로 둔다. 도메인 화면의 `Object Storage 바로가기`로 해당 저장소 콘솔에 이동할 수도 있다.

한 버킷 안의 두 폴더를 각각 입력·결과 경로로 선택하면 된다. 구성원이 여기에 회의 파일을 수동으로 다시 올릴 필요는 없다. 앱의 자동 전사는 홈페이지에 이미 등록된 원본 주소를 이용한다. [공식 도메인 생성 안내](https://guide.ncloud-docs.com/docs/clovaspeech-domain), [Object Storage 안내](https://guide.ncloud-docs.com/docs/storage-storage-6-1)

## 3. 장문 인식 도메인 생성

`CLOVA Speech → Domain → 도메인 생성`에서 아래와 같이 설정한다.

| 항목 | 설정 |
|---|---|
| 도메인 이름 | 예: `FISCUS 회의 전사` |
| 도메인 코드 | 예: `fiscus-meetings` — 생성 후 수정할 수 없음 |
| 도메인 유형 | 장문 인식 |
| 서비스 플랜 | Basic |
| 추가 기능 | `(장문인식) 화자인식` 사용 |
| 인식 대상 저장 경로 | 앞서 만든 버킷의 `input/` |
| 결과 파일 저장 경로 | 앞서 만든 버킷의 `output/` |

이벤트 탐지는 선택하지 않고 설정을 저장한다. [공식 도메인 안내](https://guide.ncloud-docs.com/docs/clovaspeech-domain)

## 4. 도메인의 연동 정보 확인

1. 생성한 장문 도메인의 `빌더 실행`을 누른다.
2. 빌더의 `설정 → 연동 정보`를 연다.
3. 도메인의 `Secret Key`와 `CLOVA Speech Invoke URL`을 확인한다. 키가 아직 없으면 `생성`을 누른다.
4. 각각의 복사 버튼으로 다음 단계에 직접 입력한다. 필요한 값은 이 도메인의 연동 정보이며, 네이버 클라우드 계정 전체의 Access Key가 아니다.

[공식 빌더 연동 정보 안내](https://guide.ncloud-docs.com/docs/clovaspeech-builder-long)

## 5. GitHub Actions 비밀 설정에 등록

[ticker-radar 저장소의 Actions secrets](https://github.com/tritonasia1223-collab/ticker-radar/settings/secrets/actions)를 연다. `Repository secrets`의 `New repository secret`으로 다음 두 항목을 각각 등록한다.

| Name | Secret에 입력할 값 |
|---|---|
| `MEETING_CLOVA_SPEECH_SECRET` | 빌더에서 복사한 Secret Key |
| `MEETING_CLOVA_SPEECH_INVOKE_URL` | 빌더에서 복사한 CLOVA Speech Invoke URL 전체 |

Invoke URL 뒤에 `/recognizer/url` 등을 직접 붙이지 않는다. 작업자가 API 경로를 붙인다. 워크플로는 위 저장소 secrets를 실행 환경의 `CLOVA_SPEECH_SECRET`, `CLOVA_SPEECH_INVOKE_URL`로 전달하도록 구성되어 있다.

키 값은 채팅이나 Git에 남기지 않는다. 두 항목이 저장되면 **“두 설정 등록 완료”**라고만 알려준다. 이후 연결 상태를 확인하고 현재 등록된 5건의 일괄 전사를 진행할 수 있다. 기존 녹음의 다운로드·재업로드는 필요 없다.

## 비용과 검증 범위

현재 5건의 실제 길이는 총 `08:49:03.186`이다. 음성 인식과 화자 구분을 함께 쓰면 예상 약 **16,316원**, 정확히 100시간은 **184,800원**이다. 부가세 포함, 파일별 15초 올림 기준이며 저장소·네트워크·재시도 비용은 별도다. 단가, 계산식과 공식 링크는 [전사 비용 메모](MEETING-STT-COSTS.md)에 기록했다.

서비스 키 연결 전에는 실제 전사 성공이나 음성 분석 완료로 표시하지 않는다. 연결 후에는 우선 첫 결과의 전체 문장, 화자, 시각과 경제·금융 용어를 원본과 대조한다. 완료한 전체 전사문은 앱의 TXT·Markdown·JSON 읽기 API에서 확인하며, 원본 녹음도 함께 유지한다.

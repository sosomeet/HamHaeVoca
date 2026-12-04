# 함해보카

함해보카는 개인 단어장을 만들고 낱말카드, 시험, 맞추기로 어휘를 학습하는 서비스입니다. Android 앱과 웹은 한 저장소에서 각각 독립적으로 개발합니다.

| 경로 | 구성 |
| --- | --- |
| [app/](app/) | Android 프로젝트 루트와 Gradle Wrapper |
| [app/app/](app/app/) | Java·Android XML·SQLite로 구성된 Android 앱 모듈 |
| [app/APK_Builder/](app/APK_Builder/) | Windows Debug APK 빌더 |
| [web/](web/) | HTML·CSS·JavaScript 웹 버전 |

## 웹 실행

저장소 루트에서 아래 명령을 실행하고 [http://127.0.0.1:8000/](http://127.0.0.1:8000/)을 엽니다. Python은 로컬 정적 서버 실행에 사용합니다. 웹 자체에는 별도의 패키지 설치나 빌드 과정이 없습니다.

```powershell
python -m http.server 8000 --bind 127.0.0.1 --directory web
```

웹은 기존 앱의 민트색 `#1FE1B6`과 아이콘을 사용합니다. 홈에는 학습 현황을 표시하고, 데스크톱 단어장에서는 단어 목록과 학습 도구를 나란히 배치합니다.

- 단어장과 폴더 관리, 검색·정렬·즐겨찾기·상단 고정, 단어별 암기 상태와 오답 횟수를 지원합니다.
- XLSX의 첫 시트 또는 CSV·TSV·TXT 파일을 가져와 새 단어장을 만들거나 기존 단어장을 갱신할 수 있습니다.
- 낱말카드, 객관식·품사·쓰기 시험, 시간제 맞추기와 학습 기록을 제공합니다. 품사 시험은 뜻에 포함된 `(n)`, `(v)`, `(adj)` 같은 태그나 분류의 품사 이름을 사용합니다.

| 단어장 형식 | 열 순서 |
| --- | --- |
| 일반·예문형 | 단어 → 뜻 → Day → 분류 → 예문 |
| 동사 변화형 | 현재형 → 과거형 → 과거분사 → 뜻 → Day → 분류 |

동사 변화형 파일에는 헤더 행이 필요합니다. 기존 앱의 `Vocabulary, Vocabulary, Vocabulary, Mean, Day, Category` 형식을 지원합니다.

웹은 한국어 UI와 연습용 단어장 한 개로 시작합니다. 단어장과 학습 기록은 접속 주소별 브라우저 저장소에 저장됩니다. Android와 웹의 데이터는 각각 저장되며, 기존 단어장 파일은 웹에서 가져올 수 있습니다.

## Android 실행

Android Studio에서 저장소의 `app/` 폴더를 엽니다. Windows에서 Debug APK를 직접 빌드하려면 저장소 루트에서 아래 명령을 실행합니다.

```powershell
Set-Location app
.\gradlew.bat :app:assembleDebug
```

APK는 저장소 기준 `app/app/build/outputs/apk/debug/app-debug.apk`에 생성됩니다. [Windows APK 빌더](app/APK_Builder/Build_HamHaeVoca.bat)와 앱 세부 기능 및 빌드 환경은 [Android 문서](app/README.md)에서 확인할 수 있습니다.

## 검증 현황

- **Android** — 폴더 이동 후 `:app:testDebugUnitTest`와 `:app:assembleDebug`를 실행해 성공했습니다. 실기기 동작, 데이터 마이그레이션, Windows APK 빌더 실행은 미검증입니다.
- **웹** — 브라우저에서 쓰기 시험의 오답 반영과 맞추기 결과의 새로고침 후 유지를 확인했습니다. 테스트용 CSV와 XLSX는 브라우저에서 파싱을 확인했습니다.

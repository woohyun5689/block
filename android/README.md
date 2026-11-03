# 네온핏 Android APK

`dist/`의 최신 게임 파일 전체를 포함하는 오프라인 Android 앱입니다. 웹 게임 파일을 수정한 뒤 다시 빌드하면 APK에 바로 반영됩니다. 패키지는 `com.neonfit.game`, 버전은 `1.1.2`(versionCode 4)입니다. 앱 이름은 기기 언어에 따라 네온핏 / NEON FIT / ネオンフィット / 霓虹拼图로 표시합니다.

1.1.2에서는 타이틀과 모드 선택 화면의 로고 이미지도 게임에서 선택한 언어에 맞게 바뀝니다. 네 언어의 로고를 앱에 포함하므로 오프라인에서도 전환됩니다.

1.1.1에서는 배치할 수 없는 블록의 ‘공간 부족’ 표시도 선택한 언어로 표시합니다. CSS에 고정되어 있던 문구를 일반 번역 대상으로 옮겼습니다.

타이틀 하단과 **옵션 → 언어**에서 한국어·영어·일본어·중국어(간체)를 즉시 전환할 수 있습니다. 선택한 언어와 플레이 기록은 각각 저장합니다. 첫 실행은 기기 언어를 따릅니다. Android의 앱 이름과 화면 복구 안내는 기기 언어를 사용합니다.

Android 8.0(API 26) 이상을 설치 대상으로 하며, 게임의 HTML dialog·CSS 기능을 지원하는 최신 Android System WebView가 필요합니다. 세로 화면을 기본으로 하고 상태 표시줄, 디스플레이 컷아웃, 하단 탐색 영역을 피해 게임을 표시합니다. 인터넷 및 저장소 권한은 요청하지 않습니다.

게임은 Android 공식 `WebViewAssetLoader`를 통해 앱에 포함된 파일에서 실행합니다. 파일 접근과 외부 페이지 탐색을 차단하고, `localStorage`는 앱 전용 저장 영역에서 사용합니다. 웹 브라우저에서 플레이하던 기록은 자동으로 가져오지 않습니다. 같은 서명의 APK로 업데이트하면 앱 기록이 유지되며, 앱을 삭제하거나 데이터를 초기화하면 기록이 삭제됩니다.

## 빌드

필요 도구: JDK 17 이상(이 작업에서는 Microsoft OpenJDK 21), Android SDK Platform 36, Build Tools 35.0.0. Gradle 8.13과 Android Gradle Plugin 8.13.2를 사용합니다.

Windows에서 프로젝트 루트의 다음 명령을 실행합니다.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\build-android.ps1
```

스크립트는 `JAVA_HOME`과 `ANDROID_HOME`을 우선 사용하고, 없다면 프로젝트 상위 폴더의 `.android-tools`에서 이번 작업에 준비한 도구를 찾습니다. 빌드와 Android lint를 수행하고 APK 서명을 검증합니다. 결과:

```text
artifacts/android/neon-fit-debug.apk
artifacts/android/neon-fit-debug.apk.sha256
```

Android Studio에서는 이 `android/` 폴더를 엽니다. 다른 환경에서는 SDK와 JDK를 설정한 뒤 `./gradlew assembleDebug lintDebug`를 실행할 수 있습니다.

## 휴대폰 설치 및 확인

APK를 Android 휴대폰으로 복사한 뒤 파일 앱에서 엽니다. 설치를 요청한 파일 앱에 대해 Android가 표시하는 ‘이 출처의 앱 설치 허용’을 승인하면 설치할 수 있습니다. 이 APK는 로컬 테스트용 디버그 키로 서명하며 스토어 배포용 서명은 포함하지 않습니다.

USB 디버깅을 설정한 기기라면 다음 명령도 사용할 수 있습니다.

```powershell
adb install -r .\artifacts\android\neon-fit-debug.apk
```

확인할 동작: 타이틀 → 모드 선택, 클래식 터치·드래그 배치와 자르기, 챌린지 선택, 효과음, 앱을 나갔다 돌아왔을 때 기록 유지. 인터넷 연결 없이 실행할 수 있습니다.

뒤로가기는 열린 팝업 닫기 → 블록 선택 취소 → 게임 옵션 표시 순으로 동작합니다. 모드 선택에서는 타이틀로 돌아가며, 타이틀에서는 앱을 백그라운드로 보냅니다.

참고: [Android 로컬 콘텐츠 로딩](https://developer.android.com/develop/ui/views/layout/webapps/load-local-content), [AGP 8.13 호환 버전](https://developer.android.com/build/releases/agp-8-13-0-release-notes).

## 다국어 1.1.0 빌드 검증 — 2026-11-03

- 게임 규칙·번역 테스트 62개 및 JavaScript 문법 검사 통과.
- 한국어·영어·일본어·중국어(간체)를 320×640, 360×640, 393×780에서 확인. 200개 스테이지의 제목·목표·힌트, 도움말, 자르기, 언어 전환 후 상태 유지 및 재실행 시 언어 복원 확인.
- 4개 언어 × 5개 결과 유형(스테이지 성공·챕터 성공·전체 성공·실패·클래식 종료), 컷 보상 안내 및 단일 HTML 오프라인 실행 확인.
- 기존 모바일 터치·드래그·뒤로가기·저장 테스트를 360×640, 393×780, 412×850에서 통과.
- `assembleDebug`, `lintDebug`, APK v2 서명 검증 통과. 실제 Android 기기에서 설치·실행은 미확인.

## 초기 한국어 1.0.0 빌드 검증 — 2026-11-03

- 기존 게임 규칙 테스트 57개 및 JavaScript 문법 검사 통과.
- `assembleDebug`, `lintDebug` 성공. Lint 오류 0개이며 의도한 세로 화면 설정, 최신 라이브러리 안내 등의 경고는 8개 남아 있습니다.
- APK v2 서명 및 ZIP 정렬 검사 통과. APK 안의 게임 파일 7개가 현재 `dist/`와 바이트 단위로 일치합니다.
- Chromium 모바일 모의 환경 360×640, 393×780, 412×850에서 오프라인 자산 로딩, 화면 이동, 터치 배치·드래그, 자르기·취소, 뒤로가기, 효과음 설정, 저장 복원, 챌린지 선택을 확인했습니다.
- 연결된 Android 기기가 없어 실제 APK 설치·실기기 실행과 소리 출력은 아직 확인하지 않았습니다.

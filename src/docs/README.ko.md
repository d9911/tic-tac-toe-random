<div align="center">
  <img src="../assets/icons/icon-192.png" width="104" height="104" alt="Tic Tac Random">

  # Tic Tac Random

  **세 칸 잇기에 작은 변화를 더했어요.**

  [English](../../README.md) · [Русский](README.ru.md) · [한국어](README.ko.md) · [Español](README.es.md)

  [![Play online](https://img.shields.io/badge/Play%20online-GitHub%20Pages-23786b?style=for-the-badge)](https://den9911.github.io/tic-tac-toe-random/)
  [![CI](https://github.com/den9911/tic-tac-toe-random/actions/workflows/pages.yml/badge.svg)](https://github.com/den9911/tic-tac-toe-random/actions/workflows/pages.yml)
  [![MIT](https://img.shields.io/badge/License-MIT-c9513e)](../../LICENSE)

  ![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=222)
  ![PWA](https://img.shields.io/badge/PWA-23786b?logo=pwa&logoColor=white)
</div>

라운드마다 규칙이 바뀌는 틱택토 게임입니다. 컴퓨터와 겨루거나 한 기기를 친구와 함께 쓰고, 오늘의 퍼즐에도 도전할 수 있습니다.


![데스크톱에서 실행한 한국어 다크 테마](images/desktop-ko-dark.png)

*이전 버전의 화면입니다. 새 버전은 스페인어와 개선된 조작 요소를 제공합니다.*

[휴대전화 화면](images/phone-ko-dark.png) · [영어 밝은 테마](images/desktop-en-light.png)

## 시작하기

프로젝트를 다운로드하고 폴더 전체를 압축 해제한 다음 **`index.html`**을 여세요. `src` 폴더는 그 옆에 있어야 합니다. 플레이에 서버, 패키지 설치나 빌드는 필요하지 않습니다.

영어·러시아어·한국어·스페인어, 밝은 테마·어두운 테마·시스템 테마, 키보드와 터치 조작, 켜고 끌 수 있는 합성 효과음을 지원합니다. 게임에 필요한 파일은 모두 프로젝트에 들어 있습니다.

## 모드와 규칙

- **랜덤**은 라운드 시작 전에 네 가지 규칙 중 하나를 고릅니다. 직전 랜덤 라운드의 규칙은 바로 반복하지 않습니다.
- **클래식**은 일반 틱택토 규칙입니다.
- **오늘의 퍼즐**은 UTC 날짜를 기준으로 모두에게 같은 포지션을 제공합니다. 이기는 첫 수는 하나이며, 이후에도 정확히 두어야 합니다. 준비된 포지션은 유한하므로 퍼즐이 반복될 수 있습니다.

| 규칙 | 진행 방식 |
| --- | --- |
| 세 칸 잇기 | 가로, 세로 또는 대각선으로 세 개를 이으면 이깁니다. |
| 빈틈 주의 | 모서리 한 칸은 막혀 있고 나머지 여덟 칸에서 플레이합니다. |
| 셋이면 패배 | 자기 기호로 한 줄을 만든 쪽이 집니다. |
| 빙글빙글 | 줄이 완성되면 즉시 이깁니다. 그렇지 않으면 O의 수 뒤에 바깥 여덟 칸이 시계 방향으로 한 칸 이동합니다. 다시 줄을 확인하며, 양쪽 줄이 동시에 생기면 비깁니다. 가운데 칸은 움직이지 않습니다. |

컴퓨터는 무작위 수, 전술적 선택, 끝까지 탐색하는 세 단계가 있습니다. 내 기호로 X 또는 O를 고를 수 있습니다. 가장 강한 상대는 가능한 최선의 결과를 선택하지만, 이미 진 포지션을 계산만으로 이길 수는 없습니다.

방향키로 칸을 고르고 Enter나 Space로 두세요. 숫자 **1–9**는 칸 번호와 같습니다. 진행 중인 라운드에서는 마지막 내 수와 컴퓨터의 응수를 함께 무를 수 있습니다. 오늘의 퍼즐에서 힌트나 무르기를 쓰면 도움을 받은 시도로 기록됩니다.

## 게임과 기록 저장

현재 라운드, 설정, 점수와 최근 기록이 이 브라우저에 저장됩니다. 새로고침하면 합법적인 수의 순서를 다시 적용하여 게임판을 복원합니다. 끝난 라운드는 한 번만 집계합니다. 컴퓨터 대전, 둘이서 한 게임, 오늘의 퍼즐 기록은 따로 관리합니다.

**기록 저장**은 다른 브라우저나 주소로 옮길 수 있는 JSON 파일을 만듭니다. **기록 불러오기**는 더 좋은 결과를 유지하며 합칩니다. 백업에는 결과와 기록이 들어가며, 현재 게임판과 설정은 포함되지 않습니다.

브라우저 데이터를 지우면 저장된 진행 상황도 없어집니다. 저장이 차단된 경우 게임이 이를 알리고 메모리에서 계속 실행됩니다.

## 설치와 오프라인 플레이

게시된 HTTPS 사이트를 열고 **오프라인 플레이 준비 완료** 메시지를 기다리세요. 그런 다음 **게임 설치**나 브라우저 메뉴를 사용하세요. iPhone/iPad는 공유 → 홈 화면에 추가, Mac Safari는 Dock에 추가를 선택합니다.

모든 게임 파일을 다운로드하고 SHA-256을 확인한 후에만 새 오프라인 버전을 받아들입니다. 다운로드가 실패하면 이전의 완전한 버전을 유지합니다. 업데이트는 별도 버튼으로 적용하며, 수를 둔 미완료 라운드를 강제로 새로고침하지 않습니다. 기록은 리소스 캐시와 별도로 저장됩니다.

다운로드한 폴더에서는 service worker 없이 플레이할 수 있습니다. PWA 설치에는 HTTPS나 localhost가 필요합니다. 브라우저 저장소가 지워질 수 있으므로 중요한 기록은 JSON으로 보관하세요.

## 게시 및 개발

원본 제작자: [d9911](https://github.com/d9911). 이 포크의 저장소: [den9911/tic-tac-toe-random](https://github.com/den9911/tic-tac-toe-random).

프로젝트 파일을 저장소 루트에 놓고 **Settings → Pages**의 게시 소스를 **GitHub Actions**로 설정하세요. Actions에서 **Test and deploy Tic Tac Random**을 실행하면 됩니다. 이후 `main` 또는 `master`에 푸시하면 자동 실행됩니다.

Node.js 24와 Chromium으로 확인한 뒤 게시하는 workflow가 포함돼 있습니다. Pages가 꺼져 있거나 브랜치 게시 방식이면 검사는 수행하되 사용자 정의 게시 작업은 이유를 표시하고 건너뜁니다.

게임 파일을 수정한 뒤 프로젝트 루트에서 실행하세요.

```sh
node src/pwa/build.mjs
node src/pwa/build.mjs --check
node --test src/tests/*.test.mjs
```

브라우저 테스트는 별도 개발 의존성을 사용합니다.

```sh
npm ci --prefix src/tests/browser
npx --prefix src/tests/browser playwright install chromium
npm test --prefix src/tests/browser
```

Chromium 테스트는 게임 복원, 조작, 번역, 모바일 배치, 파일 실행, 네트워크가 꺼진 상태의 새 페이지 실행을 확인합니다. 실제 휴대전화에 설치하는 검증을 대신하지는 않습니다.

[구조](architecture.md) · [향후 작업](roadmap.md)

## 라이선스

[MIT](../../LICENSE) · Copyright © 2026 d9911.

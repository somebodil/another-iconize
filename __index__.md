---
type: meta
---

another-iconize에서 AI가 지킬 것과 목록. 사람이 읽는 설명: `README.md`.

- 고친 뒤 확인: `npm run check` (타입, lint, Node.js 테스트). 릴리스 빌드: `npm run build`.
    - Obsidian 안: `e2e/desktop.mjs`(데스크톱 앱, 시험용 vault를 만들어 디버깅 포트로), `e2e/mobile.mjs`(Android 에뮬레이터, `adb`). 쓰는 법: README의 「Development」.
- `src/data.ts`·`store.ts`·`kinds.ts`·`rules.ts`·`choose.ts`는 Obsidian을 모름 (테스트가 Node.js만으로 돎): Obsidian API를 넣지 않음.
- 설정 파일을 쓰지 않는 때: Obsidian 시작, 플러그인 켜기, 아이콘 없는 항목의 이름 변경과 삭제 (README 「State」에서 확인한 것).
- 동작을 바꾸면 README의 그 설명과 「State」(무엇을 어디서 확인했는지)를 맞춤.
- 릴리스: `manifest.json`의 버전을 이름으로 한 태그를 push → GitHub Actions가 빌드·attest, 태그 메시지가 릴리스 노트.

목록:

- `src/`: 플러그인 코드 (설정 파일과 그 변경, 종류, 규칙의 패턴, 아이콘 고르기, 파일 탐색기에 그리기, 아이콘 목록, 설정 탭).
- `e2e/`: Obsidian 데스크톱·모바일 앱 안의 시험.
- `README.md`, `LICENSE`.
- `manifest.json`, `versions.json`: Obsidian 플러그인의 정보와 버전별 최소 Obsidian 버전.
- `styles.css`: 플러그인의 모양.
- `package.json`, `package-lock.json`, `tsconfig.json`, `esbuild.config.mjs`, `eslint.config.mjs`: 빌드·검사 설정.

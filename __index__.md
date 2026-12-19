---
type: meta
---

another-iconize에서 AI가 지킬 것과 목록. 사람이 읽는 설명: `README.md`.

- 고친 뒤 확인: `npm run check`, Obsidian 안: `e2e/desktop.mjs`, `e2e/mobile.mjs` (README의 「Development」). 릴리스 빌드: `npm run build`.
- `src/data.ts`·`store.ts`·`kinds.ts`·`rules.ts`·`choose.ts`에 Obsidian API를 넣지 않음.
- 설정 파일을 쓰지 않는 때: Obsidian 시작, 플러그인 켜기, 아이콘 없는 항목의 이름 변경과 삭제.
- 동작을 바꾸면 README의 그 설명과 「State」(어디서 무엇을 확인했는지)를 맞춤.
- 릴리스: `manifest.json`의 버전을 이름으로 한 태그를 push → GitHub Actions, 태그 메시지가 릴리스 노트.

목록:

- `src/`: 플러그인 코드 (설정 파일과 그 변경, 종류, 규칙의 패턴, 아이콘 고르기, 파일 탐색기에 그리기, 아이콘 목록, 설정 탭).
- `e2e/`: Obsidian 데스크톱·모바일 앱 안의 시험.
- `README.md`, `LICENSE`.
- `manifest.json`, `versions.json`: Obsidian 플러그인의 정보와 버전별 최소 Obsidian 버전.
- `styles.css`: 플러그인의 모양.
- `package.json`, `package-lock.json`, `tsconfig.json`, `esbuild.config.mjs`, `eslint.config.mjs`: 빌드·검사 설정.

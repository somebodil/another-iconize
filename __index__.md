---
type: meta
---

## 규칙

- 고친 뒤 Obsidian 안에서도 확인: `e2e/desktop.mjs`, `e2e/mobile.mjs` (README의 「Development」).
- `src/data.ts`·`store.ts`·`kinds.ts`·`rules.ts`·`choose.ts`에 Obsidian API를 넣지 않음.
- 설정 파일을 쓰지 않는 때: Obsidian 시작, 플러그인 켜기, 아이콘 없는 항목의 이름 변경과 삭제.

## 목록

- `src/`: 플러그인 코드 (설정 파일과 그 변경, 종류, 규칙의 패턴, 아이콘 고르기, 파일 탐색기에 그리기, 아이콘 목록, 설정 탭).
- `e2e/`: Obsidian 데스크톱·모바일 앱 안의 시험.
- `README.md`, `LICENSE`.
- `manifest.json`, `versions.json`: Obsidian 플러그인의 정보와 버전별 최소 Obsidian 버전.
- `styles.css`: 플러그인의 모양.
- `package.json`, `package-lock.json`, `tsconfig.json`, `esbuild.config.mjs`, `eslint.config.mjs`: 빌드·검사 설정.

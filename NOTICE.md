# NOTICE

이 저장소의 스킬 네 개는 `zenstory-ai/oh-story-claudecode`(MIT)의 판단 틀과 검사기 구조를 한국어 비소설에 맞게 옮겨 고쳐 쓴 것이다. 코드와 문서는 한국어로 새로 썼고, 원본의 중국어 문장·문형 목록은 옮기지 않았다.

- 원본: https://github.com/zenstory-ai/oh-story-claudecode
- 거쳐 온 길: 원본 → 하드포크 `robfold/writing-kernel-ko`(비공개, 갈라선 지점 `3fde437b1af762f0b9c383c6e1a309f84d99ba83`, 2026-11-02) → 이 저장소는 그 하드포크의 커밋 `07cece6` 클론을 읽고 옮겼다.
- "Oh Story" 이름과 로고는 쓰지 않는다. MIT는 상표 사용을 허락하지 않는다.
- GPL·AGPL 도구의 코드와 문서는 가져오지 않았다.

## 무엇을 옮겼나

| 이 저장소 | 원본에서 옮긴 것 | 옮기지 않은 것 |
|---|---|---|
| `skills/nf-scan` | story-short-analyze의 분석 원칙(독자 체험에서 거꾸로 수법 찾기, 판단에 위치·증거 붙이기, 「원문에 없음」 적기), 훅 기능 유형과 강도 세 기준(`analysis-short-hooks.md`), 보고서 표현 규칙(`analysis-report-style.md`). story-long-analyze 첫 세 장 분석의 개장 훅·장 끝 훅 칸(`stage1-golden-chapters.md`). story-long-scan의 「단일 순위보다 반복 모양」 원칙과 「가설로 두고 검증 동작을 적는다」(`topic-decision.md`) | 웹소설 플랫폼 순위 수집기(`*-rank-scraper.js`, `aggregate-rank.js`, `cdp-utils.js`)와 플랫폼별 참고 문서, 소설의 인물·반전 분석 |
| `skills/nf-design-write` | 글쓰기 커널(robfold/writing-kernel-ko의 `writing-kernel-ko` 스킬: 단계별 필독 문서와 파일 인계, 설계 표, 표현 우선순위, 설계 복붙 검사 `check.mjs`)을 그대로 바탕으로 썼다. 커널은 story-short-write의 집필 기전과 `check-outline-copy.js` 기준(연속 15자 초과)을 옮긴 것이다. 여기에 story-short-write의 소절 대강 「结尾承接/钩子」·情绪设计(`workflow-design.md`), 절 끝 낙점과 훅 금기(`hooks-chapter.md`), story-short-analyze의 爆点 6차원·期待感(`stage2-3-structure-emotion.md`)을 「긴장 · 시원한 순간 · 갈고리」로 옮겼다 | 장르 공식(`genre-styles/`), 반전·악역 설계, 투고 플랫폼 규격, 작가 기억 스크립트 |
| `skills/nf-deslop` | story-deslop의 세 층 진단(表达·用笔·故事 → 표현·필치·인과)과 판단 순서(`expression.md`, `narrative-focus.md`, `story-logic.md`), 범위 지정(`deslop-gates.md`), 진단만 하는 경우와 고치는 경우의 구분, 고치기 전 원본 보존. 검사기 틀(`check-ai-patterns.js`의 blocking/advisory, mechanical/semantic, 따옴표 안·HTML 주석 제외, 화이트리스트, `--fail-on`)과 같은 문장 되풀이 검사 개념(`check-degeneration.js`) | 중국어 금지어 목록(`banned-words.md`)과 중국어 문형 정규식 전부, 문장부호 정규화 스크립트. 한국어 AI 문형 20개(`check-ko-ai.mjs`)는 새로 만들었다 |
| `skills/nf-review` | story-review의 「심사는 문제 찾기」 원칙, 다시점(구조·인물·문장·일관성 → 독자·구조·사실·기준 네 눈), 통용 루브릭의 핵심 차원과 黄金三问(`quality-rubric.md`), 근거 없는 지적은 내지 않는 규칙, 작가용 보고서(위치·원문·고칠 방향, `solo.md`·`agent-prompts.md`) | S1~S4 등급과 PASS/WARN/FAIL(점수 대신 위치와 순서로 쓴다), 플랫폼 루브릭(番茄·起点·知乎), 추적 파일 갱신 |

## 원본 저작권 표기와 허가 문구

```
MIT License

Copyright (c) 2025-2026 oh-story-claudecode

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

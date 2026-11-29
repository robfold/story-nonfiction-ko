# story-nonfiction-ko

한국어 비소설(책 장, 전자책, 긴 글)을 **팔리게** 쓰는 에이전트 스킬 네 개입니다. 잘 팔린 책을 공개본으로 해부하고, 절마다 독자가 시원해지는 순간을 설계해 쓰고, AI 티를 빼고, 산 독자의 눈으로 심사합니다.

`zenstory-ai/oh-story-claudecode`(MIT, 중국 웹소설 도구)의 판단 틀을 비소설로 옮겼습니다. 무엇을 옮겼는지와 원본 저작권 표기는 [NOTICE.md](NOTICE.md)에 있습니다.

## 성공 기준: 팔린다

검사기 통과는 형식이 맞다는 뜻일 뿐입니다. 이 도구로 쓴 글·책이 잘 되었는지는 실제 독자 반응(얼리 액세스 신청, 결제)으로 판정합니다.

## 네 단계

| 단계 | 스킬 | 하는 일 | 검사기 |
|---|---|---|---|
| 1. 훑기·해부 | `skills/nf-scan` | 판매처 공식 공개 페이지·미리보기로 후보를 모으고, 고른 책·글을 아홉 칸 카드(개장, 약속, 통념 깨기, 게임의 룰, 처방, 시원한 순간, 장 끝 훅, 판매 고리, 가격 사다리)로 쪼개고, 내 장과 나란히 놓습니다 | `check-card.mjs` |
| 2. 시원한 순간 설계·집필 | `skills/nf-design-write` | 설계 파일에 절마다 주장·근거와 「독자가 쥔 긴장 → 시원한 순간 → 다음 기대」를 적고, 그 설계만 보고 본문을 씁니다 | `check.mjs design / body` |
| 3. AI 티 빼기(한국어) | `skills/nf-deslop` | 표현·필치·인과 세 층으로 진단하고(진단 모드), 원하면 새 판 파일로 고칩니다(고치기 모드) | `check-ko-ai.mjs` |
| 4. 독자 심사 | `skills/nf-review` | 장 단위 심사표로 지루한 절, 안 갚은 훅, 같은 틀, 근거 없는 단정, 집필 기준 위반을 찾고 위치와 고칠 방향을 냅니다 | `scan-chapter.mjs`, `check-report.mjs` |

표지·발행 단계는 넣지 않았습니다.

## 쓰는 순서

1. **nf-scan**으로 같은 독자를 상대로 팔린 것 1~3개를 해부하고 내 장과 비교합니다.
2. **nf-design-write**로 설계 파일을 쓰고 `design` 검사를 통과시킨 뒤 본문을 쓰고 `body` 검사를 통과시킵니다.
3. **nf-deslop**을 진단 모드로 돌립니다. 문장 문제는 본문 판에서 고치고, 설계 문제는 2로 돌아갑니다.
4. **nf-review**로 장을 심사합니다. 「설계로」 항목은 2로, 「문장만」 항목은 3으로 돌아갑니다.
5. 얼리 액세스로 내고 신청·결제로 판정합니다. 그 결과를 다음 장 설계의 근거로 씁니다.

## 설치

```sh
git clone https://github.com/robfold/story-nonfiction-ko.git
cd story-nonfiction-ko
npm test
mkdir -p ~/.agents/skills
cp -R skills/nf-scan skills/nf-design-write skills/nf-deslop skills/nf-review ~/.agents/skills/
```

네 스킬은 서로의 references를 상대 경로(`../nf-design-write/references/payoff.md`)로 가리킵니다. 넷을 같은 skills 폴더에 함께 두세요. 스킬이 바로 보이지 않으면 에이전트를 다시 시작하세요.

## 폴더

```
skills/<스킬>/SKILL.md         에이전트가 읽는 단계와 규칙
skills/<스킬>/references/      단계별로 읽는 문서
skills/<스킬>/scripts/         검사기와 fixtures(일부러 틀린 예·맞는 예)
scripts/selftest.mjs           저장소 자기 시험
cases/<책>/                    책별 규칙 파일과 시험 결과(작업 폴더, 저장소에 올리지 않음)
```

과제가 작업 폴더를 정하지 않으면 스킬은 `cases/<책>/`에 결과를 둡니다. 책 원고와 진단 결과가 공개 저장소에 섞이지 않도록 `cases/`는 `.gitignore`에 넣었습니다.

## 검사기

- Node 표준 라이브러리만 씁니다(Node 20 이상). 외부 API를 부르지 않습니다.
- 결과 코드는 모두 `0` 통과, `1` 막힘, `2` 실행 오류입니다. `--json`을 붙이면 JSON으로 냅니다.
- 검사기는 원고를 고치지 않습니다.
- 자기 시험: `npm test`(또는 `node scripts/selftest.mjs`). 검사기마다 일부러 틀린 예에 심은 코드를 잡는지(잡은 수/심은 수), 맞는 예에서 헛잡음이 없는지, 검사기 목록과 references 문서가 같은지를 봅니다.

## 라이선스

MIT. 원본 `oh-story-claudecode`의 저작권 표기는 [LICENSE](LICENSE)와 [NOTICE.md](NOTICE.md)에 함께 둡니다. "Oh Story" 이름과 로고는 쓰지 않습니다.

# 책 규칙 파일

`scan-chapter.mjs --rules`가 읽는 JSON이다. 책의 집필 기준에서 **기계로 셀 수 있는 것만** 옮긴다. 읽어야 판단되는 기준(처방 방식, 독자를 대하는 태도)은 이 파일에 넣지 않고 심사표 「집필 기준 금지 위반」에서 사람이 본다.

규칙 파일은 원고 저장소가 아니라 이 도구 저장소의 `cases/<책>/rules.json`에 둔다. 항목마다 `source`에 집필 기준의 절 이름을 적어, 기준이 바뀌면 같이 고칠 수 있게 한다.

## 모양

```json
{
  "book": "<책 이름>",
  "bodyEndHeading": "<본문이 끝나는 제목. 예: 이 장의 근거>",
  "forbidden": [
    { "id": "<짧은 id>", "pattern": "<정규식>", "label": "<무엇을 막나>", "source": "<집필 기준 문서와 절>", "severity": "block | advice" }
  ],
  "limits": [
    { "id": "<짧은 id>", "pattern": "<정규식. 문장 단위로 센다>", "max": 2, "label": "<무엇을 세나>", "source": "<…>", "severity": "block | advice" }
  ],
  "chapterChars": { "min": 7000, "max": 8000, "countSpaces": true },
  "sectionChars": { "min": 1000, "max": 1500, "countSpaces": true, "skip": "<글자 수를 보지 않을 절 제목 정규식>" }
}
```

- `severity`를 빼면 `block`이다.
- `forbidden`은 본문 줄마다(따옴표 안 포함) 찾는다. 독자 입에 넣는 대사도 금지 대상이기 때문이다.
- `limits`는 문장 단위로 센다. 한 문장에 두 번 나와도 한 번이다.
- 글자 수는 본문(제목 다음부터 `bodyEndHeading` 앞까지, 제목·그림·표·인용 블록 제외) 기준이다. 세는 기준(공백 포함/제외)을 `countSpaces`로 밝힌다.
- 정규식이 넓으면 헛잡음이 많다. 처음 만들 때 그 책의 장 하나에 돌려 막힘이 실제 위반인지 하나씩 확인한다.

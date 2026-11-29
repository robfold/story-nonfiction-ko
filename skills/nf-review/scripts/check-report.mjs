#!/usr/bin/env node
// 독자 심사 보고서 형식 검사 (nf-review). Node 표준 라이브러리만 쓴다.
//
// 심사 결과는 점수가 아니라 원문 위치와 고칠 방향이다. 그 모양만 본다.
//   막힘  V-FIELD  찾은 것 하나에 「위치」「원문」「문제」「고칠 방향」 중 빠진 줄이 있다
//         V-LOC    「위치」에 행 번호(파일:행, N행)나 절 번호가 없다
//         V-QUOTE  「원문」에 낫표(「」)로 옮긴 원문이 없다
//         V-SCORE  보고서 어디에든 점수·등급·통과 판정(7/10, 3점, S2, PASS, ★ 등)이 있다
//         V-EMPTY  찾은 것이 하나도 없는데 「찾은 문제 없음」이라고도 쓰지 않았다
//   제안  A-ITEM   찾은 것에 「심사 항목」이 없다
//         A-SCOPE  머리에 「심사 범위」가 없다
// 결과 코드: 0 통과, 1 막힘, 2 실행 오류.
//
// 사용: node check-report.mjs <보고서 파일> [--json]
// 보고서 양식은 references/rubric.md 「보고서 양식」 절에 있다.

import fs from 'node:fs';

const FIELDS = ['위치', '원문', '문제', '고칠 방향'];
const SCORE = /\b\d+(\.\d+)?\s*\/\s*(5|10|100)\b|\d+\s*점(?![검수])|점수|등급\s*[A-F]\b|\bS[1-4]\b|\bPASS\b|\bFAIL\b|\bAPPROVE\b|\bREJECT\b|\bCONCERNS\b|[★☆]/;

function fail(msg) {
  process.stderr.write(`오류: ${msg}\n`);
  process.exit(2);
}

function read(p) {
  try {
    if (!fs.statSync(p).isFile()) fail(`파일이 아니다: ${p}`);
    return fs.readFileSync(p, 'utf8').replace(/^﻿/, '');
  } catch (e) {
    if (e && e.code) fail(`읽을 수 없다(${e.code}): ${p}`);
    throw e;
  }
}

export function checkReport(text) {
  const blocks = [];
  const advice = [];
  const lines = text.split('\n');
  if (!lines.some((l) => /^\s*-\s*심사 범위\s*:/.test(l))) advice.push({ code: 'A-SCOPE', where: '머리', detail: '「- 심사 범위:」 줄이 없다' });

  lines.forEach((l, i) => {
    if (/^\s*`/.test(l)) return;
    for (const m of l.matchAll(new RegExp(SCORE.source, 'g'))) {
      blocks.push({ code: 'V-SCORE', where: `${i + 1}행`, detail: `점수·판정 표기 「${m[0]}」. 위치와 고칠 방향으로만 쓴다` });
    }
  });

  // 「## 찾은 것」 절 안의 ### 묶음이 찾은 것 하나다
  const findings = [];
  let inFound = false;
  let cur = null;
  lines.forEach((l, i) => {
    const h2 = l.match(/^##\s+(.+?)\s*$/);
    if (h2) { inFound = /^찾은 것/.test(h2[1]); cur = null; return; }
    if (!inFound) return;
    const h3 = l.match(/^###\s+(.+?)\s*$/);
    if (h3) { cur = { title: h3[1], line: i + 1, fields: {} }; findings.push(cur); return; }
    if (!cur) return;
    const f = l.match(/^\s*-\s*([^:]+?)\s*:\s*(.*)$/);
    if (f) cur.fields[f[1].trim()] = f[2].trim();
  });

  if (!findings.length && !/찾은 문제 없음/.test(text)) blocks.push({ code: 'V-EMPTY', where: '「## 찾은 것」', detail: '찾은 것이 없다. 없으면 이유와 함께 「찾은 문제 없음」을 쓴다' });

  for (const f of findings) {
    const at = `${f.line}행 「${f.title}」`;
    for (const k of FIELDS) if (!f.fields[k]) blocks.push({ code: 'V-FIELD', where: at, detail: `「${k}」 줄이 없거나 비었다` });
    const loc = f.fields['위치'] || '';
    if (loc && !/(:\d+|\d+\s*행|\d+\s*절|\d+\s*장)/.test(loc)) blocks.push({ code: 'V-LOC', where: at, detail: `위치 「${loc.slice(0, 40)}」에 행·절 번호가 없다` });
    const quote = f.fields['원문'] || '';
    if (quote && !/「[^」]+」/.test(quote) && !/^없음\s*\(.+\)$/.test(quote)) blocks.push({ code: 'V-QUOTE', where: at, detail: '원문을 「」로 옮기지 않았다. 빠진 것을 짚는 항목이면 「없음(빠진 것: …)」로 쓴다' });
    if (!f.fields['심사 항목']) advice.push({ code: 'A-ITEM', where: at, detail: '「심사 항목」이 없다' });
  }
  return { blocks, advice, findings: findings.length };
}

function main(argv) {
  const json = argv.includes('--json');
  const files = argv.filter((a) => a !== '--json');
  if (files.length !== 1) fail('사용: node check-report.mjs <보고서 파일> [--json]');
  const r = checkReport(read(files[0]));
  const result = { ok: r.blocks.length === 0, ...r };
  if (json) process.stdout.write(JSON.stringify(result, null, 1) + '\n');
  else {
    const out = [`심사 보고서 검사: ${result.ok ? '통과' : `막힘 ${r.blocks.length}건`}${r.advice.length ? `, 제안 ${r.advice.length}건` : ''} (찾은 것 ${r.findings}개)`];
    for (const b of r.blocks) out.push(`  [막힘 ${b.code}] ${b.where}: ${b.detail}`);
    for (const a of r.advice) out.push(`  [제안 ${a.code}] ${a.where}: ${a.detail}`);
    process.stdout.write(out.join('\n') + '\n');
  }
  process.exit(result.ok ? 0 : 1);
}

if (process.argv[1] && import.meta.url === new URL(`file://${fs.realpathSync(process.argv[1])}`).href) main(process.argv.slice(2));

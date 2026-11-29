#!/usr/bin/env node
// 논픽션 설계·집필 검사기 (nf-design-write). Node 표준 라이브러리만 쓴다.
//
// 글쓰기 커널(robfold/writing-kernel-ko)의 check.mjs를 넓혔다. 막는 것은 넷이다.
//   K-EMPTY   설계 머리(독자, 읽고 나서)나 절 표에 빈 칸이 있다
//   K-SOURCE  근거·출처 칸에 열 수 있는 출처도 「미확인」도 없다
//   K-PAYOFF  「## 시원한 순간」 표가 없거나, 칸이 비었거나, 절 표의 절을 다 덮지 못한다
//   K-COPY    설계 칸의 말이 본문에 16자 이상 그대로 들어갔다 (「원문 인용」 절은 뺀다)
// 나머지는 제안(advice)이다. 결과 코드: 0 통과, 1 막힘, 2 실행 오류.
//
// 사용:
//   node check.mjs design <설계 파일> [--json]
//   node check.mjs body <설계 파일> <본문 파일> [--json]
//   node check.mjs kinds [--json]      시원한 순간 「종류」 목록(정본)
//
// 복붙 판정은 원본 oh-story-claudecode(MIT)의 check-outline-copy.js 기준(연속 15자 초과)을
// 한국어에 맞게 옮긴 커널 기준을 그대로 쓴다. 시원한 순간 표는 원본 story-short-write의
// 소절 대강 「结尾承接/钩子」·爽点 설계를 비소설 말로 옮긴 것이다.

import fs from 'node:fs';

const COLUMNS = ['절', '주장', '근거·출처', '독자가 새로 아는 것', '다음으로 넘기는 것'];
const PAYOFF_COLUMNS = ['절', '독자가 쥔 긴장', '시원한 순간', '종류', '다음 기대'];
// 시원한 순간 종류(정본). 뜻은 references/payoff.md 「종류」 표에 있다. 자기 시험이 둘을 대조한다.
export const KINDS = ['뒤집기', '정보 격차', '이름 붙이기', '대사 처방', '반론 격파', '증거 공개', '계산 공개', '장면 반전'];
const META_REQUIRED = ['독자', '읽고 나서'];
const MIN_RUN = 16;
const LONG_CELL = 120;
const SAME_KIND_RUN = 3;
const PLACEHOLDER = /^(\{\}|\{.*\}|tbd|todo|\.\.\.|…|-|<.*>)$/i;
const SOURCE_PATTERNS = [
  /https?:\/\/\S+/,
  /\b(?:REL|MBB|MBR|ZDL|KAS)-\d+\b/,
  /(?:^|[\s(`])(?:~\/|\/)[\w가-힣.-]+(?:\/[\w가-힣.-]+)*/,
  /[\w가-힣.-]+\.(?:md|txt|pdf|csv|json|docx|xlsx|hwp|mjs|js|py)\b/,
  /녹취\s*\d{4}-\d{2}-\d{2}/,
  /미확인/,
];

function fail(msg) {
  process.stderr.write(`오류: ${msg}\n`);
  process.exit(2);
}

function read(path) {
  try {
    if (!fs.statSync(path).isFile()) fail(`파일이 아니다: ${path}`);
    return fs.readFileSync(path, 'utf8').replace(/^﻿/, '');
  } catch (e) {
    if (e && e.code) fail(`읽을 수 없다(${e.code}): ${path}`);
    throw e;
  }
}

function sections(text) {
  const out = { head: [], parts: {} };
  let cur = null;
  for (const line of text.split('\n')) {
    const h = line.match(/^##\s+(.+?)\s*$/);
    if (h) { cur = h[1]; out.parts[cur] = []; continue; }
    (cur ? out.parts[cur] : out.head).push(line);
  }
  return out;
}

function splitRow(line) {
  const body = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return body.split(/(?<!\\)\|/).map((c) => c.replace(/\\\|/g, '|').trim());
}

function table(lines) {
  const t = (lines || []).filter((l) => l.trim().startsWith('|'));
  return { header: t.length ? splitRow(t[0]) : null, rows: t.slice(2).map(splitRow) };
}

export function parseDesign(text) {
  const s = sections(text);
  const meta = {};
  for (const line of s.head) {
    const m = line.match(/^\s*-\s*([^:]+?)\s*:\s*(.*)$/);
    if (m) meta[m[1]] = m[2].trim();
  }
  const main = table(s.parts['절 표']);
  const payoff = Object.prototype.hasOwnProperty.call(s.parts, '시원한 순간') ? table(s.parts['시원한 순간']) : null;
  const bullets = (name) => (s.parts[name] || [])
    .map((l) => l.match(/^\s*-\s+(.*)$/)?.[1]?.trim())
    .filter((v) => v && !PLACEHOLDER.test(v));
  return { meta, header: main.header, rows: main.rows, payoff, unknowns: bullets('미확인'), quotes: bullets('원문 인용') };
}

const isEmpty = (v) => !v || PLACEHOLDER.test(v.trim());
const hasSource = (v) => SOURCE_PATTERNS.some((re) => re.test(v));
const norm = (v) => (v || '').replace(/[\s.,·「」『』"'()]/g, '');

function checkPayoff(d, blocks, advice) {
  if (!d.payoff) {
    blocks.push({ code: 'K-PAYOFF', where: '「## 시원한 순간」', detail: '표가 없다. 절마다 독자가 쥔 긴장 → 시원한 순간 → 다음 기대를 적는다' });
    return;
  }
  const { header, rows } = d.payoff;
  if (!header || header.join('|') !== PAYOFF_COLUMNS.join('|')) {
    blocks.push({ code: 'K-PAYOFF', where: '시원한 순간 표 머리', detail: `열이 다르다. 기대: ${PAYOFF_COLUMNS.join(' | ')}` });
    return;
  }
  if (!rows.length) { blocks.push({ code: 'K-PAYOFF', where: '시원한 순간 표', detail: '행이 없다' }); return; }
  const want = d.rows.map((r) => (r[0] || '').trim()).filter(Boolean);
  const have = rows.map((r) => (r[0] || '').trim());
  const missing = want.filter((x) => !have.includes(x));
  const extra = have.filter((x) => x && !want.includes(x));
  if (missing.length) blocks.push({ code: 'K-PAYOFF', where: '시원한 순간 표', detail: `절 표의 절 ${missing.join(', ')}이(가) 없다` });
  if (extra.length) advice.push({ code: 'A-PAYOFF-EXTRA', where: '시원한 순간 표', detail: `절 표에 없는 절 ${extra.join(', ')}` });
  rows.forEach((row, i) => {
    const label = `시원한 순간 ${i + 1}행(절 ${row[0] || '?'})`;
    PAYOFF_COLUMNS.forEach((col, j) => {
      const v = row[j];
      if (isEmpty(v)) blocks.push({ code: 'K-PAYOFF', where: `${label} 「${col}」`, detail: '비어 있다' });
      else if (j > 0 && v.length > LONG_CELL) advice.push({ code: 'A-LONG', where: `${label} 「${col}」`, detail: `${v.length}자. 설계에는 기능만 쓴다` });
    });
    const kind = (row[3] || '').trim();
    if (!isEmpty(kind) && !KINDS.includes(kind)) advice.push({ code: 'A-KIND', where: `${label} 「종류」`, detail: `목록에 없는 종류 「${kind}」. 쓸 수 있는 것: ${KINDS.join(', ')}` });
    const claim = d.rows.find((r) => (r[0] || '').trim() === (row[0] || '').trim())?.[1];
    if (claim && !isEmpty(row[2]) && norm(claim) === norm(row[2])) advice.push({ code: 'A-PAYOFF-ECHO', where: label, detail: '「시원한 순간」이 절 표 「주장」과 같다. 주장이 독자에게 어떻게 터지는지(뒤집기·이름·대사·숫자)를 적는다' });
  });
  for (let i = 0; i + SAME_KIND_RUN <= rows.length; i++) {
    const k = (rows[i][3] || '').trim();
    if (k && rows.slice(i, i + SAME_KIND_RUN).every((r) => (r[3] || '').trim() === k)) {
      advice.push({ code: 'A-SAME-KIND', where: `시원한 순간 ${i + 1}~${i + SAME_KIND_RUN}행`, detail: `「${k}」가 ${SAME_KIND_RUN}번 잇달아 나온다. 독자가 다음 수를 미리 읽는다` });
      i += SAME_KIND_RUN - 1;
    }
  }
}

export function checkDesign(d) {
  const blocks = [];
  const advice = [];
  for (const key of META_REQUIRED) {
    if (isEmpty(d.meta[key])) blocks.push({ code: 'K-EMPTY', where: `머리 「${key}」`, detail: '비어 있다' });
  }
  if (!d.header) {
    blocks.push({ code: 'K-EMPTY', where: '「## 절 표」', detail: '절 표가 없다' });
    return { blocks, advice };
  }
  if (d.header.join('|') !== COLUMNS.join('|')) {
    blocks.push({ code: 'K-EMPTY', where: '절 표 머리', detail: `열이 다르다. 기대: ${COLUMNS.join(' | ')}` });
    return { blocks, advice };
  }
  if (!d.rows.length) blocks.push({ code: 'K-EMPTY', where: '절 표', detail: '행이 없다' });
  d.rows.forEach((row, i) => {
    const label = `절 표 ${i + 1}행`;
    COLUMNS.forEach((col, j) => {
      const v = row[j];
      if (isEmpty(v)) blocks.push({ code: 'K-EMPTY', where: `${label} 「${col}」`, detail: '비어 있다' });
      else if (j > 0 && v.length > LONG_CELL) advice.push({ code: 'A-LONG', where: `${label} 「${col}」`, detail: `${v.length}자. 설계에는 기능만 쓴다` });
    });
    const src = row[2];
    if (!isEmpty(src) && !hasSource(src)) blocks.push({ code: 'K-SOURCE', where: `${label} 「근거·출처」`, detail: `열 수 있는 출처도 「미확인」도 없다: ${src.slice(0, 60)}` });
    if (src && /미확인/.test(src) && !d.unknowns.length) advice.push({ code: 'A-UNKNOWN', where: label, detail: '「미확인」 출처가 있는데 「## 미확인」 절이 비어 있다' });
  });
  checkPayoff(d, blocks, advice);
  return { blocks, advice };
}

const SOURCE_TOKENS = [
  /https?:\/\/\S+/g,
  /\b(?:REL|MBB|MBR|ZDL|KAS)-\d+\b/g,
  /(?:~\/|\/)?[\w가-힣.-]+(?:\/[\w가-힣.-]+)+/g,
  /[\w가-힣.-]+\.(?:md|txt|pdf|csv|json|docx|xlsx|hwp|mjs|js|py)\b/g,
];
const stripSources = (text) => SOURCE_TOKENS.reduce((t, re) => t.replace(re, '\u0000'), text);

function normalize(text) {
  const chars = [];
  const pos = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (/[가-힣A-Za-z0-9]/.test(c)) { chars.push(c.toLowerCase()); pos.push(i); }
  }
  return { s: chars.join(''), pos };
}

export function checkBody(d, bodyText) {
  const blocks = [];
  const advice = [];
  const head = bodyText.split('\n').slice(0, 10).join('\n');
  if (!/(nf-design-write v0\.1|글쓰기 커널 v0\.1)/.test(head)) advice.push({ code: 'A-META', where: '본문 첫 10줄', detail: '메타 줄 「nf-design-write v0.1 · 설계: <설계 파일>」이 없다' });

  let body = bodyText;
  for (const q of d.quotes) {
    const core = q.replace(/^["“「『']+|["”」』']+$/g, '');
    if (core) body = body.split(core).join('\u0000');
  }
  const parts = stripSources(body).split('\u0000');
  const grams = new Map();
  const addCells = (rows, cols, tableName) => rows.forEach((row, i) => {
    row.slice(1).forEach((cell, j) => {
      if (tableName === '시원한 순간' && cols[j + 1] === '종류') return;
      for (const piece of stripSources(cell).split('\u0000')) {
        const { s } = normalize(piece);
        for (let k = 0; k + MIN_RUN <= s.length; k++) {
          const g = s.slice(k, k + MIN_RUN);
          if (!grams.has(g)) grams.set(g, `${tableName} ${i + 1}행 「${cols[j + 1]}」`);
        }
      }
    });
  });
  addCells(d.rows, COLUMNS, '절 표');
  if (d.payoff && d.payoff.rows) addCells(d.payoff.rows, PAYOFF_COLUMNS, '시원한 순간');
  for (const part of parts) {
    const { s, pos } = normalize(part);
    let k = 0;
    while (k + MIN_RUN <= s.length) {
      const src = grams.get(s.slice(k, k + MIN_RUN));
      if (!src) { k++; continue; }
      let end = k + MIN_RUN;
      while (end < s.length && grams.has(s.slice(end - MIN_RUN + 1, end + 1))) end++;
      const snippet = part.slice(pos[k], pos[end - 1] + 1).replace(/\s+/g, ' ');
      blocks.push({ code: 'K-COPY', where: src, detail: `${end - k}자 같다: ${snippet.slice(0, 80)}` });
      k = end;
    }
  }
  return { blocks, advice };
}

function main(argv) {
  const json = argv.includes('--json');
  const args = argv.filter((a) => a !== '--json');
  const [mode, designPath, bodyPath] = args;
  if (mode === 'kinds') {
    process.stdout.write(json ? JSON.stringify(KINDS) + '\n' : KINDS.join('\n') + '\n');
    process.exit(0);
  }
  if (!['design', 'body'].includes(mode) || !designPath || (mode === 'body' && !bodyPath)) {
    fail('사용: node check.mjs design <설계 파일> | body <설계 파일> <본문 파일> | kinds [--json]');
  }
  const d = parseDesign(read(designPath));
  const r = mode === 'design' ? checkDesign(d) : checkBody(d, read(bodyPath));
  const result = { mode, ok: r.blocks.length === 0, blocks: r.blocks, advice: r.advice };
  if (json) process.stdout.write(JSON.stringify(result, null, 1) + '\n');
  else {
    const lines = [`${mode} 검사: ${result.ok ? '통과' : `막힘 ${r.blocks.length}건`}${r.advice.length ? `, 제안 ${r.advice.length}건` : ''}`];
    for (const b of r.blocks) lines.push(`  [막힘 ${b.code}] ${b.where}: ${b.detail}`);
    for (const a of r.advice) lines.push(`  [제안 ${a.code}] ${a.where}: ${a.detail}`);
    process.stdout.write(lines.join('\n') + '\n');
  }
  process.exit(result.ok ? 0 : 1);
}

if (process.argv[1] && import.meta.url === new URL(`file://${fs.realpathSync(process.argv[1])}`).href) main(process.argv.slice(2));

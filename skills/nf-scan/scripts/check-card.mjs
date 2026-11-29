#!/usr/bin/env node
// 해부 카드 검사기 (nf-scan). Node 표준 라이브러리만 쓴다.
//
// 막는 것은 다섯이다.
//   C-EMPTY   카드 머리 필수 줄(대상, 판매처·주소, 본 범위, 확인 날짜, 팔린 근거)이나 아홉 칸 중 하나가 비었다
//   C-SOURCE  판매처·주소가 열 수 있는 공개 주소가 아니거나, 무단 업로드·공유 사이트다
//   C-LOC     「무엇을 했나」를 적은 칸에 「근거 위치」가 없다
//   C-QUOTE   원문 인용이 150자를 넘는다(해부 카드는 원문을 옮기는 곳이 아니다)
//   C-SOLD    「팔린 근거」에 숫자(판매 수·순위·후기 수·반응 수)도 「없음(이유)」도 없다
// 제안: A-NOT-MOVE(「옮기지 않는 것」 절이 비었다), A-LONG(칸이 160자를 넘는다)
// 결과 코드: 0 통과, 1 막힘, 2 실행 오류.
//
// 사용: node check-card.mjs <카드 파일...> [--json]
//
// 칸 이름과 순서는 references/anatomy-card.md가 뜻을 정한다. 자기 시험이 둘을 대조한다.

import fs from 'node:fs';

export const CELLS = ['개장', '약속', '통념 깨기', '게임의 룰', '처방', '시원한 순간', '장 끝 훅', '판매 고리', '가격 사다리'];
const COLUMNS = ['칸', '무엇을 했나', '근거 위치', '옮길 기전'];
const META_REQUIRED = ['대상', '판매처·주소', '본 범위', '확인 날짜', '팔린 근거'];
// 무단 업로드·공유로 알려진 곳. 공식 미리보기가 아닌 사본은 해부 근거로 쓰지 않는다.
const BANNED_HOSTS = ['scribd.com', 'slideshare.net', 'docdroid.net', 'pdfcoffee.com', 'dokumen.pub', 'vdoc.pub', 'ebin.pub', 'z-lib', 'zlibrary', 'libgen', 'annas-archive', '1lib', 'pdfdrive.com', 'studocu.com'];
const PLACEHOLDER = /^(\{\}|\{.*\}|tbd|todo|\.\.\.|…|-|<.*>)$/i;
const NONE = /^없음\s*\(.+\)$/;
const MAX_QUOTE = 150;
const LONG_CELL = 160;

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

const isEmpty = (v) => !v || PLACEHOLDER.test(v.trim());
const splitRow = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.replace(/\\\|/g, '|').trim());

export function parseCard(text) {
  const head = [];
  const parts = {};
  let cur = null;
  for (const line of text.split('\n')) {
    const h = line.match(/^##\s+(.+?)\s*$/);
    if (h) { cur = h[1]; parts[cur] = []; continue; }
    (cur ? parts[cur] : head).push(line);
  }
  const meta = {};
  for (const line of head) {
    const m = line.match(/^\s*-\s*([^:]+?)\s*:\s*(.*)$/);
    if (m) meta[m[1]] = m[2].trim();
  }
  const t = (parts['칸'] || []).filter((l) => l.trim().startsWith('|'));
  const header = t.length ? splitRow(t[0]) : null;
  const rows = t.slice(2).map(splitRow);
  const notMove = (parts['옮기지 않는 것'] || []).map((l) => l.match(/^\s*-\s+(.*)$/)?.[1]?.trim()).filter((v) => v && !PLACEHOLDER.test(v));
  return { meta, header, rows, notMove, text };
}

function quotes(text) {
  const out = [];
  const re = /「([^」]*)」|『([^』]*)』|“([^”]*)”|"([^"\n]*)"/g;
  let m;
  while ((m = re.exec(text))) out.push(m[1] ?? m[2] ?? m[3] ?? m[4] ?? '');
  return out;
}

export function checkCard(c) {
  const blocks = [];
  const advice = [];
  for (const key of META_REQUIRED) {
    if (isEmpty(c.meta[key])) blocks.push({ code: 'C-EMPTY', where: `머리 「${key}」`, detail: '비어 있다. 해당이 없으면 「없음(이유)」로 쓴다' });
  }
  const sold = c.meta['팔린 근거'] || '';
  if (!isEmpty(sold) && !NONE.test(sold) && !/\d/.test(sold)) blocks.push({ code: 'C-SOLD', where: '머리 「팔린 근거」', detail: '판매 수·순위·후기 수·반응 수 같은 숫자와 그 표시 위치가 없다. 없으면 「없음(이유)」로 쓴다' });
  const src = c.meta['판매처·주소'] || '';
  if (!isEmpty(src)) {
    if (!/https?:\/\/\S+/.test(src) && !/[\w가-힣.-]+\.(?:md|json|txt)\b/.test(src)) blocks.push({ code: 'C-SOURCE', where: '머리 「판매처·주소」', detail: '열 수 있는 공개 주소(https://…)나 수집 기록 파일 경로가 없다' });
    const host = BANNED_HOSTS.find((h) => src.toLowerCase().includes(h));
    if (host) blocks.push({ code: 'C-SOURCE', where: '머리 「판매처·주소」', detail: `「${host}」는 무단 업로드·공유 사이트다. 판매처 공식 페이지·미리보기만 쓴다` });
  }
  for (const [k, v] of Object.entries(c.meta)) {
    if (k === '판매처·주소') continue;
    const host = BANNED_HOSTS.find((h) => (v || '').toLowerCase().includes(h));
    if (host) blocks.push({ code: 'C-SOURCE', where: `머리 「${k}」`, detail: `「${host}」는 무단 업로드·공유 사이트다` });
  }
  if (!c.header || c.header.join('|') !== COLUMNS.join('|')) {
    blocks.push({ code: 'C-EMPTY', where: '「## 칸」 표 머리', detail: `표가 없거나 열이 다르다. 기대: ${COLUMNS.join(' | ')}` });
    return { blocks, advice };
  }
  const byName = new Map(c.rows.map((r) => [r[0], r]));
  for (const name of CELLS) {
    const row = byName.get(name);
    if (!row) { blocks.push({ code: 'C-EMPTY', where: `칸 「${name}」`, detail: '행이 없다' }); continue; }
    const [, did, loc, mech] = row;
    if (isEmpty(did)) { blocks.push({ code: 'C-EMPTY', where: `칸 「${name}」 「무엇을 했나」`, detail: '비어 있다. 본 범위에 없으면 「없음(이유)」로 쓴다' }); continue; }
    if (NONE.test(did)) continue;
    if (isEmpty(loc)) blocks.push({ code: 'C-LOC', where: `칸 「${name}」 「근거 위치」`, detail: '어디서 봤는지(주소·쪽·편·문단) 없다' });
    for (const host of BANNED_HOSTS) if ((loc || '').toLowerCase().includes(host)) blocks.push({ code: 'C-SOURCE', where: `칸 「${name}」 「근거 위치」`, detail: `「${host}」는 무단 업로드·공유 사이트다` });
    if (isEmpty(mech)) advice.push({ code: 'A-MECH', where: `칸 「${name}」 「옮길 기전」`, detail: '비어 있다. 옮길 게 없으면 「없음(이유)」로 쓴다' });
    for (const v of [did, mech]) if (v && v.length > LONG_CELL) advice.push({ code: 'A-LONG', where: `칸 「${name}」`, detail: `${v.length}자. 카드는 기능만 적는다` });
  }
  for (const q of quotes(c.text)) {
    if (q.length > MAX_QUOTE) blocks.push({ code: 'C-QUOTE', where: '카드 본문', detail: `인용이 ${q.length}자다. ${MAX_QUOTE}자 안으로 줄이고 나머지는 위치로만 적는다: ${q.slice(0, 30)}…` });
  }
  if (!c.notMove.length) advice.push({ code: 'A-NOT-MOVE', where: '「## 옮기지 않는 것」', detail: '비어 있다. 이 책·이 독자에게 맞지 않아 버리는 것을 적는다' });
  return { blocks, advice };
}

function main(argv) {
  const json = argv.includes('--json');
  const files = argv.filter((a) => a !== '--json');
  if (!files.length) fail('사용: node check-card.mjs <카드 파일...> [--json]');
  if (files[0] === 'cells') { process.stdout.write(json ? JSON.stringify(CELLS) + '\n' : CELLS.join('\n') + '\n'); process.exit(0); }
  const results = files.map((f) => ({ file: f, ...checkCard(parseCard(read(f))) }));
  const ok = results.every((r) => !r.blocks.length);
  if (json) {
    const one = results.length === 1 ? { ok, ...results[0] } : { ok, results };
    process.stdout.write(JSON.stringify(one, null, 1) + '\n');
  } else {
    const out = [];
    for (const r of results) {
      out.push(`해부 카드 검사: ${r.file} — ${r.blocks.length ? `막힘 ${r.blocks.length}건` : '통과'}${r.advice.length ? `, 제안 ${r.advice.length}건` : ''}`);
      for (const b of r.blocks) out.push(`  [막힘 ${b.code}] ${b.where}: ${b.detail}`);
      for (const a of r.advice) out.push(`  [제안 ${a.code}] ${a.where}: ${a.detail}`);
    }
    process.stdout.write(out.join('\n') + '\n');
  }
  process.exit(ok ? 0 : 1);
}

if (process.argv[1] && import.meta.url === new URL(`file://${fs.realpathSync(process.argv[1])}`).href) main(process.argv.slice(2));

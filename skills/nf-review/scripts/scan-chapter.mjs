#!/usr/bin/env node
// 장 훑기 (nf-review). Node 표준 라이브러리만 쓴다.
//
// 독자 심사 전에 기계로 셀 수 있는 것만 센다. 판정은 심사자가 한다.
//   막힘  R-FORBID   책 규칙 파일의 금지 표현이 본문에 있다
//         R-LIMIT    책 규칙 파일의 한도(예: 본문 연구 소개 두 번)를 넘었다
//   제안  R-LENGTH   장 글자 수가 규칙 범위 밖이다
//         R-SECTION  절 글자 수가 규칙 범위 밖이다
//         R-SAME-END 이웃한 두 장의 끝 모양(질문·대사·명령·선언)이 같다
//   목록  promises   뒤에서 갚겠다고 한 문장(「다음 장」「뒤에서」「N장에서」 등)
//         facts      숫자·연구·실험·조사가 들어간 문장(근거 절과 맞춰 볼 후보)
//         seams      앞 장 끝 줄과 다음 장 첫 문단(장 사이 잇기 확인용)
//
// 사용: node scan-chapter.mjs [--rules <규칙.json>] [--json] <장 파일...>   (책 순서대로)
// 결과 코드: 0 통과, 1 막힘, 2 실행 오류.
//
// 규칙 파일 모양은 references/rules-file.md에 있다. 규칙 파일이 없으면 목록과 끝 모양만 낸다.

import fs from 'node:fs';
import path from 'node:path';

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

function regex(src, where) {
  try { return new RegExp(src, 'g'); } catch (e) { fail(`정규식 오류(${where}): ${e.message}`); }
}

// 본문 줄만 고른다: 제목 아래부터 근거 절 앞까지. 그림·주석·인용 메타 줄은 뺀다.
export function bodyLines(text, endHeading) {
  const lines = text.split('\n');
  const out = [];
  let inComment = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (inComment) { if (line.includes('-->')) inComment = false; continue; }
    if (/^\s*<!--/.test(line)) { if (!line.includes('-->')) inComment = true; continue; }
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h && endHeading && h[2].trim().startsWith(endHeading)) break;
    out.push({ n: i + 1, text: line, heading: h ? { level: h[1].length, title: h[2].trim() } : null });
  }
  return out;
}

const isProse = (l) => l.text.trim() && !l.heading && !/^\s*(>|!\[|\||```|---\s*$)/.test(l.text);
const charsWith = (s) => s.replace(/\n/g, '').length;
const charsWithout = (s) => s.replace(/\s/g, '').length;

function splitSentences(text) {
  return text.split(/(?<=[.!?。？！](?:[」』”"')]*))\s+/).map((s) => s.trim()).filter(Boolean);
}

export function endShape(line) {
  const t = line.trim().replace(/\*+/g, '');
  if (/^[「『“"].*[」』”"]$/.test(t)) return '대사';
  if (/[?？]\s*$/.test(t) || /(나|까|는가|ㄴ가|냐|니|을까|ㄹ까)[.。]?$/.test(t)) return '질문';
  if (/(라|마라|해라|하라|봐라|둬라|펴라)[.。!]?$/.test(t)) return '명령';
  return '선언';
}

const PROMISE = /(다음 장|다음 절|뒤에서|뒤 장|나중에|곧이어|\d+\s*장(에서|은|이|부터)|[1-9]부(에서|는|가)|부록(에|에서))/;
const FACT = /(\d+(\.\d+)?\s*(%|퍼센트|명|배|년|개|쪽|시간|만\s*원|원)|연구|실험|조사|통계|논문|대회|보고서)/;

export function scanChapter(file, text, rules) {
  const endHeading = rules?.bodyEndHeading || null;
  const lines = bodyLines(text, endHeading);
  const prose = lines.filter(isProse);
  const body = prose.map((l) => l.text).join('\n');
  const blocks = [];
  const advice = [];
  const rel = path.basename(file);

  // 절
  const sections = [];
  let cur = null;
  for (const l of lines) {
    if (l.heading && l.heading.level === 2) { cur = { title: l.heading.title, line: l.n, text: [] }; sections.push(cur); continue; }
    if (cur && isProse(l)) cur.text.push(l.text);
  }
  const sectionInfo = sections.map((s) => {
    const t = s.text.join('\n');
    const ss = splitSentences(s.text.join(' '));
    return { title: s.title, line: s.line, chars: charsWith(t), charsNoSpace: charsWithout(t), first: ss[0] || '', last: ss[ss.length - 1] || '' };
  });

  // 끝과 처음
  const lastLines = prose.slice(-3).map((l) => ({ line: l.n, text: l.text.trim() }));
  const lastLine = lastLines[lastLines.length - 1];
  const firstPara = prose.slice(0, 2).map((l) => ({ line: l.n, text: l.text.trim() }));

  // 목록
  const promises = [];
  const facts = [];
  for (const l of prose) {
    for (const s of splitSentences(l.text)) {
      if (PROMISE.test(s)) promises.push({ line: l.n, text: s });
      if (FACT.test(s)) facts.push({ line: l.n, text: s });
    }
  }

  // 규칙
  if (rules) {
    for (const f of rules.forbidden || []) {
      const re = regex(f.pattern, f.id);
      for (const l of prose) {
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(l.text))) {
          (f.severity === 'advice' ? advice : blocks).push({ code: 'R-FORBID', rule: f.id, where: `${rel}:${l.n}`, detail: `${f.label}: 「${m[0]}」 (${f.source || '규칙 파일'})` });
          if (!m[0].length) re.lastIndex++;
        }
      }
    }
    for (const lim of rules.limits || []) {
      const re = regex(lim.pattern, lim.id);
      const hits = [];
      for (const l of prose) for (const s of splitSentences(l.text)) { re.lastIndex = 0; if (re.test(s)) hits.push(l.n); }
      if (hits.length > lim.max) (lim.severity === 'advice' ? advice : blocks).push({ code: 'R-LIMIT', rule: lim.id, where: `${rel}:${[...new Set(hits)].join('·')}`, detail: `${lim.label} ${hits.length}번(한도 ${lim.max}) (${lim.source || '규칙 파일'})` });
    }
    const cc = rules.chapterChars;
    if (cc) {
      const n = cc.countSpaces === false ? charsWithout(body) : charsWith(body);
      if ((cc.min && n < cc.min) || (cc.max && n > cc.max)) advice.push({ code: 'R-LENGTH', where: rel, detail: `본문 ${n}자(${cc.countSpaces === false ? '공백 제외' : '공백 포함'}), 범위 ${cc.min || '-'}~${cc.max || '-'}자` });
    }
    const sc = rules.sectionChars;
    if (sc) {
      for (const s of sectionInfo) {
        const n = sc.countSpaces === false ? s.charsNoSpace : s.chars;
        if (sc.skip && new RegExp(sc.skip).test(s.title)) continue;
        if ((sc.min && n < sc.min) || (sc.max && n > sc.max)) advice.push({ code: 'R-SECTION', where: `${rel}:${s.line}`, detail: `「${s.title}」 ${n}자, 범위 ${sc.min || '-'}~${sc.max || '-'}자` });
      }
    }
  }

  return {
    file,
    chars: charsWith(body),
    charsNoSpace: charsWithout(body),
    sections: sectionInfo,
    opening: firstPara,
    ending: lastLines,
    endShape: lastLine ? endShape(lastLine.text) : null,
    promises,
    facts,
    blocks,
    advice,
  };
}

function main(argv) {
  const json = argv.includes('--json');
  let rules = null;
  const files = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') continue;
    if (a === '--rules') {
      const p = argv[++i];
      if (!p) fail('--rules 뒤에 파일이 없다');
      try { rules = JSON.parse(read(p)); } catch (e) { if (e instanceof SyntaxError) fail(`규칙 파일 JSON 오류: ${e.message}`); throw e; }
      continue;
    }
    if (a.startsWith('--')) fail(`모르는 옵션: ${a}`);
    files.push(a);
  }
  if (!files.length) fail('사용: node scan-chapter.mjs [--rules <규칙.json>] [--json] <장 파일...>');

  const chapters = files.map((f) => scanChapter(f, read(f), rules));
  const seams = [];
  const cross = [];
  for (let i = 0; i + 1 < chapters.length; i++) {
    const a = chapters[i];
    const b = chapters[i + 1];
    seams.push({ from: path.basename(a.file), end: a.ending[a.ending.length - 1] || null, to: path.basename(b.file), opening: b.opening });
    if (a.endShape && a.endShape === b.endShape) cross.push({ code: 'R-SAME-END', where: `${path.basename(a.file)} → ${path.basename(b.file)}`, detail: `두 장이 모두 「${a.endShape}」 모양으로 끝난다` });
  }
  const blocks = chapters.flatMap((c) => c.blocks);
  const advice = [...chapters.flatMap((c) => c.advice), ...cross];
  const result = { ok: blocks.length === 0, blocks, advice, chapters, seams };

  if (json) process.stdout.write(JSON.stringify(result, null, 1) + '\n');
  else {
    const out = [`장 훑기: ${blocks.length ? `막힘 ${blocks.length}건` : '통과'}${advice.length ? `, 제안 ${advice.length}건` : ''}`];
    for (const b of blocks) out.push(`  [막힘 ${b.code}${b.rule ? ` ${b.rule}` : ''}] ${b.where}: ${b.detail}`);
    for (const a of advice) out.push(`  [제안 ${a.code}] ${a.where}: ${a.detail}`);
    for (const c of chapters) {
      out.push('', `■ ${c.file}`, `  본문 ${c.chars}자(공백 포함) / ${c.charsNoSpace}자(공백 제외), 절 ${c.sections.length}개, 끝 모양 「${c.endShape}」`);
      for (const s of c.sections) out.push(`  - ${s.line}행 「${s.title}」 ${s.chars}자 | 첫: ${s.first.slice(0, 40)} | 끝: ${s.last.slice(0, 40)}`);
      out.push(`  끝 세 줄: ${c.ending.map((e) => `${e.line}행 ${e.text.slice(0, 40)}`).join(' / ')}`);
      out.push(`  약속 문장 ${c.promises.length}개: ${c.promises.map((p) => `${p.line}행`).join('·') || '없음'}`);
      out.push(`  사실 문장 후보 ${c.facts.length}개: ${c.facts.map((p) => `${p.line}행`).join('·') || '없음'}`);
    }
    for (const s of seams) out.push('', `↔ ${s.from} 끝: ${s.end ? s.end.text : '없음'}`, `  ${s.to} 처음: ${s.opening.map((o) => o.text).join(' ').slice(0, 120)}`);
    process.stdout.write(out.join('\n') + '\n');
  }
  process.exit(result.ok ? 0 : 1);
}

if (process.argv[1] && import.meta.url === new URL(`file://${fs.realpathSync(process.argv[1])}`).href) main(process.argv.slice(2));

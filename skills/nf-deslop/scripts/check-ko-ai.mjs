#!/usr/bin/env node
// 한국어 AI 문형 검사기 (nf-deslop). Node 표준 라이브러리만 쓴다.
//
// 원고를 고치지 않는다. 위치와 고칠 방향만 낸다.
// 규칙 목록과 뜻은 `--list`가 정본이다. references/patterns.md는 판단법만 적는다.
//
// 사용:
//   node check-ko-ai.mjs [--json] [--fail-on=blocking|all] [--whitelist <파일>]
//                        [--exclude-heading <정규식>] <원고 파일...>
//   node check-ko-ai.mjs --list [--json]
//
// 결과 코드: 0 통과, 1 막힘(--fail-on 기준), 2 실행 오류.
//
// 원본 oh-story-claudecode(MIT) story-deslop의 check-ai-patterns.js에서
// 옮긴 것은 틀뿐이다: blocking/advisory 구분, mechanical/semantic 구분, 따옴표 안·주석 제외,
// 화이트리스트, --fail-on. 패턴은 한국어로 새로 만들었다. 중국어 패턴은 쓰지 않는다.

import fs from 'node:fs';

// ── 규칙 표 (정본) ────────────────────────────────────────────────
// severity: blocking(막힘) | advisory(제안)
// review: mechanical(모양이 확실, 그 자리에서 고친다) | semantic(문맥을 읽고 판단)
// layer: 표현 | 필치 | 인과 (검사기는 대부분 표현 층만 본다)
export const RULES = [
  { code: 'KO-CONCLUDE', severity: 'blocking', review: 'mechanical', layer: '표현',
    desc: '「결론적으로」「요약하자면」「종합하면」 같은 마무리 표지',
    hint: '표지를 지우고 결론 문장만 남긴다. 결론이 앞 문장의 반복이면 문장째 지운다' },
  { code: 'KO-SIMPLY-NOT', severity: 'blocking', review: 'mechanical', layer: '표현',
    desc: '「단순히/단지/그저 ~가 아니라」「~에 그치지 않고」 부풀리기',
    hint: '부정한 쪽이 아무도 주장하지 않은 허수아비면 지우고 뒤쪽을 바로 쓴다' },
  { code: 'KO-IMPORTANT', severity: 'blocking', review: 'mechanical', layer: '표현',
    desc: '「~하는 것이 중요하다/필요하다/핵심이다」「중요한 것은」',
    hint: '왜 중요한지(무엇을 잃는지)를 쓰거나, 해야 할 일을 명령·판정으로 바로 쓴다' },
  { code: 'KO-EMPTY-EMPHASIS', severity: 'blocking', review: 'mechanical', layer: '표현',
    desc: '「과언이 아니다」「두말할 나위 없이」「의심의 여지가 없다」 빈 강조',
    hint: '강조어를 지우고 근거나 숫자로 세기를 보인다' },
  { code: 'KO-MORAL-END', severity: 'blocking', review: 'mechanical', layer: '필치',
    desc: '본문 끝 세 문단의 교훈·응원·여정 맺음(「~하길 바란다」「함께 ~해 보자」「첫걸음」)',
    hint: '끝은 다음 질문을 열거나 판이 바뀐 장면으로 닫는다. 응원·교훈 문장은 지운다' },
  { code: 'KO-DUP-SENT', severity: 'blocking', review: 'mechanical', layer: '표현',
    desc: '같은 문장(15자 이상)이 두 번 나온다(복읽기·생성 붕괴)',
    hint: '뒤쪽을 지우거나 그 자리 역할에 맞게 새로 쓴다. 일부러 되풀이한 후렴이면 화이트리스트에 올린다' },
  { code: 'KO-NOT-BUT', severity: 'advisory', review: 'semantic', layer: '표현',
    desc: '「A가 아니라 B」「A가 아니다. B다」 뒤집기 문형 밀도(5회 이상이고 1천 자당 1회 이상)',
    hint: '장의 핵심 뒤집기 한두 곳만 이 문형으로 두고, 나머지는 B를 바로 단정하거나 장면으로 보인다' },
  { code: 'KO-TRIAD', severity: 'advisory', review: 'semantic', layer: '표현',
    desc: '판박이 셋 나열(「A, B, 그리고 C」「~하고, ~하며, ~한」)',
    hint: '셋 중 하는 일이 같은 항을 합친다. 셋이 다 필요하면 「그리고」를 빼고 우리말 나열로 쓴다' },
  { code: 'KO-ENDING-RUN', severity: 'advisory', review: 'semantic', layer: '표현',
    desc: '같은 끝맺음(「~것이다」「~수 있다」 등)이 세 문장 이상 잇달아 나온다',
    hint: '가운데 문장의 끝을 바꾸거나 두 문장을 하나로 묶는다. 일부러 만든 반복이면 그대로 둔다' },
  { code: 'KO-OPENER-RUN', severity: 'advisory', review: 'semantic', layer: '표현',
    desc: '같은 첫 어절로 시작하는 문장이 세 번 이상 잇달아 나온다',
    hint: '주어나 접속어를 한 번만 두고 뒤 문장은 생략하거나 순서를 바꾼다' },
  { code: 'KO-PARA-OPENER', severity: 'advisory', review: 'semantic', layer: '필치',
    desc: '문단 첫머리 반복(이웃한 네 문단 중 셋, 또는 같은 접속어로 여는 문단이 네 개 이상)',
    hint: '문단 첫 문장이 앞 문단 끝을 받게 다시 쓴다. 접속어는 논리가 꺾이는 자리에만 남긴다' },
  { code: 'KO-UNIFORM', severity: 'advisory', review: 'semantic', layer: '필치',
    desc: '문장 길이가 고르게 같은 문단(다섯 문장 이상, 길이 변동 0.2 미만) 또는 원고 전체 변동이 0.3 미만',
    hint: '힘을 줄 문장은 짧게 끊고, 이유·조건은 한 문장에 묶어 길이에 굴곡을 만든다' },
  { code: 'KO-HEDGE', severity: 'advisory', review: 'semantic', layer: '표현',
    desc: '흐림말 밀도(「~일 수 있다」「~인 것 같다」「~로 보인다」「다소」 3회 이상이고 1천 자당 1회 이상)',
    hint: '사실이면 출처와 함께 단정하고, 판단이면 「이 책의 판단」으로 밝힌 뒤 단정한다' },
  { code: 'KO-SIGNPOST', severity: 'advisory', review: 'semantic', layer: '필치',
    desc: '「살펴보자」「알아보자」「짚어 보자」 같은 길안내 말(2회 이상)',
    hint: '안내를 지우고 바로 그 내용을 쓴다' },
  { code: 'KO-RHETORICAL', severity: 'advisory', review: 'semantic', layer: '필치',
    desc: '자문자답(「그렇다면 ~일까?」「왜일까?」, 질문 뒤 「바로 ~다」) 3회 이상',
    hint: '질문은 장 끝 갈고리처럼 답을 미룰 자리에만 둔다. 곧장 답할 질문은 답만 쓴다' },
  { code: 'KO-AI-VOCAB', severity: 'advisory', review: 'semantic', layer: '표현',
    desc: '번역투 상투어(여정·다양한·진정한·핵심적인 역할·인사이트·극대화 등) 3회 이상이고 1천 자당 1회 이상',
    hint: '그 말이 가리키는 구체 대상(누가·무엇을·얼마나)으로 바꾼다' },
  { code: 'KO-TRANSLATIONESE', severity: 'advisory', review: 'semantic', layer: '표현',
    desc: '번역 문형(「~에 있어서」「~을 가지고 있다」「~에 의해」「~라는 점에서」「~로 인해」) 3회 이상',
    hint: '우리말 어순으로 풀어 쓴다(「~에 있어서」→「~에서」, 「~을 가지고 있다」→「~이 있다」)' },
  { code: 'KO-EM-DASH', severity: 'advisory', review: 'semantic', layer: '표현',
    desc: '본문 속 줄표(—)',
    hint: '줄표 앞뒤를 두 문장으로 나누거나 쉼표·괄호로 바꾼다' },
  { code: 'KO-NOT-ONLY', severity: 'advisory', review: 'semantic', layer: '표현',
    desc: '「~뿐만 아니라」 2회 이상',
    hint: '더하는 쪽만 쓰거나 두 문장으로 나눈다' },
  { code: 'KO-NEED-TO', severity: 'advisory', review: 'semantic', layer: '표현',
    desc: '「~할 필요가 있다」 2회 이상',
    hint: '「~해라」나 「~하지 않으면 ~를 잃는다」로 바꾼다' },
];

const RULE = Object.fromEntries(RULES.map((r) => [r.code, r]));

const DEFAULT_EXCLUDE_HEADING = '(이 장의 근거|근거|참고 문헌|참고|출처|주석|각주|부록)';

// ── 패턴 ─────────────────────────────────────────────────────────
const P = {
  conclude: /(결론적으로|요약하자면|요약하면|정리하자면|종합하자면|종합해\s*보면|종합하면|한마디로\s*정리하면)/g,
  simplyNot: /(단순히|단순한|단지|그저)\s*[^.!?。\n]{0,40}?\s*아니(라|다|며|고)|에\s*그치지\s*않(고|는다|습니다|아)/g,
  important: /(것|점)이\s*(무엇보다\s*|가장\s*)?(중요|핵심|필요|관건)(하다|이다|합니다|입니다|하다는|한\s*이유)|(중요한|핵심적인|핵심인)\s*(것|점)은|핵심은\s*[^.!?。\n]{1,40}에\s*있다/g,
  emptyEmphasis: /과언이\s*아니|두말할\s*(나위|것)\s*(도\s*)?없|말할\s*것도\s*없이|의심의\s*여지(가|도|는)\s*없|아무리\s*강조해도\s*지나치지/g,
  moralEnd: /(바란다|바랍니다|바래\s*본다|응원(한다|합니다|할게)|함께\s*[가-힣]+\s*(보자|봅시다|가자|갑시다|나가자)|잊지\s*말(자|아야\s*한다)|기억하자|여정|첫걸음|첫\s*걸음|새로운\s*시작|시작일\s*뿐|시작에\s*불과)/g,
  notBut: /(이|가)?\s*아니라\s/g,
  triadAnd: /[가-힣A-Za-z0-9]+[,，]\s*[가-힣A-Za-z0-9]+[,，]\s*그리고\s/g,
  triadSuffix: /[가-힣]+(하고|이고|롭고|답고)[,，]\s*[가-힣]+(하며|이며|로우며|다우며)[,，]?\s*[가-힣]+(한|인|운|로운|하다|이다)(?=[\s.。])/g,
  hedge: /(일|할|될|있을|했을|됐을|였을|있었을)\s*수도\s*있|(일|있을|될)\s*수\s*있다|(인|한|는|던)\s*것\s*같다|(것|듯)으로\s*보인다|(라고|다고)\s*(할|볼)\s*수\s*있다|어느\s*정도|다소|일정\s*부분|어떤\s*의미에서|경향이\s*있다/g,
  signpost: /(살펴|알아|짚어|생각해|들여다)\s*보(자|겠다|겠습니다|도록\s*하자|도록\s*하겠)|(이야기해|시작해|정리해)\s*보(자|겠)/g,
  rhetorical: /(그렇다면|그럼|과연)\s*[^?？\n]{0,60}[?？]|(왜일까|무엇일까|뭘까|어떨까|일까)\s*[?？]|[?？]\s*(바로|답은|정답은|이유는)\s/g,
  aiVocab: /(여정|다양한|다채로운|진정한\s*의미|진정한|혁신적|획기적|핵심적인\s*역할|중요한\s*역할|시너지|인사이트|패러다임|새로운\s*지평|한\s*걸음\s*더\s*나아가|깊이\s*있는|의미\s*있는|가치\s*있는|효과적으로|체계적으로|극대화|최적화|잠재력을\s*발휘|다각도로|면밀히)/g,
  translationese: /에\s*있어서?\s|[을를]\s*가지고\s*있|에\s*의해(서)?\s|하는\s*데\s*있어|라는\s*점에서|것은\s*사실이다|(으로|로)\s*인해/g,
  emDash: /[—―]/g,
  notOnly: /뿐(만)?\s*아니라/g,
  needTo: /필요가\s*있다/g,
};

const CONNECTIVES = new Set(['그래서', '그리고', '하지만', '그런데', '또한', '따라서', '결국', '즉', '물론', '이처럼', '이렇게', '그러나', '게다가', '더구나', '반면', '한편']);
const ENDING_FAMILIES = [
  ['것이다', /것이다$/], ['수 있다', /수\s*있다$/], ['수 없다', /수\s*없다$/],
  ['때문이다', /때문이다$/], ['셈이다', /셈이다$/], ['뿐이다', /뿐이다$/],
  ['필요가 있다', /필요가\s*있다$/], ['야 한다', /야\s*한다$/], ['것 같다', /것\s*같다$/],
  ['아니다', /아니다$/], ['지 않는다', /지\s*않는다$/], ['고 있다', /고\s*있다$/],
];

// ── 입력 처리 ────────────────────────────────────────────────────
function die(msg) {
  process.stderr.write(`오류: ${msg}\n`);
  process.exit(2);
}

function readFile(path) {
  try {
    if (!fs.statSync(path).isFile()) die(`파일이 아니다: ${path}`);
    return fs.readFileSync(path, 'utf8').replace(/^﻿/, '');
  } catch (e) {
    if (e && e.code) die(`읽을 수 없다(${e.code}): ${path}`);
    throw e;
  }
}

// 따옴표 안을 □로 가린다. 위치(글자 수)는 그대로 둔다.
const QUOTE_PAIRS = { '「': '」', '『': '』', '“': '”', '"': '"' };
function maskQuotes(s) {
  const out = s.split('');
  let close = null;
  for (let i = 0; i < out.length; i++) {
    const c = out[i];
    if (close) {
      if (c === close) { close = null; continue; }
      if (c !== '\n') out[i] = '□';
    } else if (QUOTE_PAIRS[c]) {
      close = QUOTE_PAIRS[c];
    }
  }
  return out.join('');
}

function maskWhitelist(s, spans) {
  let t = s;
  for (const span of spans) {
    if (!span) continue;
    t = t.split(span).join(' '.repeat(span.length));
  }
  return t;
}

// 문단 목록을 만든다. 제목·그림·인용 블록·표·코드·HTML 주석·제외 절은 뺀다.
export function paragraphs(text, excludeHeadingRe) {
  const lines = text.split('\n');
  const paras = [];
  let cur = null;
  let inCode = false;
  let inComment = false;
  let excludeLevel = 0; // 0이면 제외 절 밖
  const flush = () => { if (cur) { paras.push(cur); cur = null; } };
  lines.forEach((raw, i) => {
    const line = raw;
    const lineNo = i + 1;
    if (/^\s*```/.test(line)) { inCode = !inCode; flush(); return; }
    if (inCode) return;
    if (inComment) { if (line.includes('-->')) inComment = false; return; }
    if (/^\s*<!--/.test(line)) { if (!line.includes('-->')) inComment = true; flush(); return; }
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      flush();
      const level = h[1].length;
      if (excludeLevel && level <= excludeLevel) excludeLevel = 0;
      if (!excludeLevel && excludeHeadingRe.test(h[2])) excludeLevel = level;
      paras.push({ kind: 'heading', line: lineNo, text: h[2] });
      return;
    }
    if (excludeLevel) return;
    if (!line.trim()) { flush(); return; }
    if (/^\s*>/.test(line) || /^\s*!\[/.test(line) || /^\s*\|/.test(line) || /^\s*(---|\*\*\*)\s*$/.test(line)) { flush(); return; }
    const isList = /^\s*([-*+]|\d+[.)])\s+/.test(line);
    const isLabel = /^\s*\*\*[^*]+\*\*/.test(line);
    if (isList || isLabel || !cur) {
      flush();
      cur = { kind: isList ? 'list' : isLabel ? 'label' : 'prose', line: lineNo, text: line.replace(/^\s*([-*+]|\d+[.)])\s+/, '') };
      return;
    }
    cur.text += '\n' + line;
  });
  flush();
  return paras;
}

// 문장으로 나눈다. 가린 글(masked)에서 끝 부호를 찾고 원문 조각과 줄 번호를 같이 준다.
export function sentences(para, masked) {
  const out = [];
  let start = 0;
  const push = (end) => {
    const raw = para.text.slice(start, end);
    const m = masked.slice(start, end);
    if (raw.trim()) {
      const lead = raw.length - raw.trimStart().length;
      const line = para.line + (para.text.slice(0, start + lead).match(/\n/g) || []).length;
      out.push({ raw: raw.trim(), masked: m.trim(), line });
    }
    start = end;
  };
  for (let i = 0; i < masked.length; i++) {
    const c = masked[i];
    if (/[.!?。？！]/.test(c)) {
      let j = i + 1;
      while (j < masked.length && /[.!?。？！」』”'")\]]/.test(masked[j])) j++;
      if (j >= masked.length || /\s/.test(masked[j])) { push(j); i = j - 1; }
    }
  }
  push(masked.length);
  return out;
}

const visible = (s) => s.replace(/[\s□.,!?。？！、·:;'"「」『』“”()\[\]*_~-]/g, '').length;
const quoteRatio = (s) => { const n = s.replace(/\s/g, '').length; return n ? (s.match(/□/g) || []).length / n : 0; };
const firstWord = (s) => (s.replace(/^[\s*_「『“"(\[]+/, '').match(/^[^\s,，.!?。]+/) || [''])[0].replace(/[,，.]$/, '');
function endingKey(s) {
  const t = s.replace(/[\s.!?。？！」』”"')\]*]+$/g, '');
  for (const [name, re] of ENDING_FAMILIES) if (re.test(t)) return name;
  const words = t.split(/\s+/);
  return words[words.length - 1] || '';
}

function snippet(s, max = 60) {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max) + '…' : t;
}

function excerptAround(text, index, len) {
  const from = Math.max(0, index - 15);
  return snippet(text.slice(from, index + len + 15), 70);
}

// ── 검사 ─────────────────────────────────────────────────────────
export function analyze(text, opts = {}) {
  const excludeRe = new RegExp(opts.excludeHeading || DEFAULT_EXCLUDE_HEADING);
  const spans = opts.whitelist || [];
  const paras = paragraphs(text, excludeRe);
  const findings = [];
  const add = (code, extra) => findings.push({ code, severity: RULE[code].severity, review: RULE[code].review, layer: RULE[code].layer, hint: RULE[code].hint, ...extra });

  const prose = paras.filter((p) => p.kind !== 'heading');
  const sentAll = []; // 읽는 순서, 제목에서 끊긴다
  const runs = [[]];
  let totalVisible = 0;
  const perPara = [];
  for (const p of paras) {
    if (p.kind === 'heading') { runs.push([]); continue; }
    const masked = maskQuotes(maskWhitelist(p.text, spans));
    const ss = sentences(p, masked);
    perPara.push({ p, masked, ss });
    totalVisible += visible(masked);
    for (const s of ss) {
      sentAll.push(s);
      if (p.kind === 'prose') runs[runs.length - 1].push(s); else runs.push([]);
    }
  }

  // 위치 하나하나를 내는 패턴(막힘)
  const perHit = (code, re, scope) => {
    for (const { p, masked } of scope) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(masked))) {
        const line = p.line + (masked.slice(0, m.index).match(/\n/g) || []).length;
        add(code, { line, excerpt: excerptAround(p.text, m.index, m[0].length) });
        if (m[0].length === 0) re.lastIndex++;
      }
    }
  };
  perHit('KO-CONCLUDE', P.conclude, perPara);
  perHit('KO-SIMPLY-NOT', P.simplyNot, perPara);
  perHit('KO-IMPORTANT', P.important, perPara);
  perHit('KO-EMPTY-EMPHASIS', P.emptyEmphasis, perPara);
  const proseParas = perPara.filter((x) => x.p.kind === 'prose' || x.p.kind === 'list' || x.p.kind === 'label');
  perHit('KO-MORAL-END', P.moralEnd, proseParas.slice(-3));
  perHit('KO-TRIAD', P.triadAnd, perPara);
  perHit('KO-TRIAD', P.triadSuffix, perPara);

  // 같은 문장 두 번
  const seen = new Map();
  for (const s of sentAll) {
    if (quoteRatio(s.masked) > 0.5 || visible(s.masked) === 0) continue; // 따옴표 문장·화이트리스트 문장은 뺀다
    const key = s.raw.replace(/[\s.,!?。？！「」『』“”"'()*_~-]/g, '');
    if (key.length < 15) continue;
    if (seen.has(key)) add('KO-DUP-SENT', { line: s.line, excerpt: snippet(s.raw), first: seen.get(key) });
    else seen.set(key, s.line);
  }

  // 밀도 패턴(제안 한 건에 위치를 모은다)
  const kilo = Math.max(totalVisible, 1) / 1000;
  const density = (code, re, { min, perKilo = 0, filter }) => {
    const lines = [];
    for (const { p, masked } of perPara) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(masked))) {
        if (!filter || filter(masked, m)) lines.push(p.line + (masked.slice(0, m.index).match(/\n/g) || []).length);
        if (m[0].length === 0) re.lastIndex++;
      }
    }
    return lines.length >= min && lines.length / kilo >= perKilo ? lines : null;
  };
  const report = (code, lines, label) => {
    if (!lines) return;
    add(code, { line: lines[0], lines, count: lines.length, perKilo: +(lines.length / kilo).toFixed(2), excerpt: label || '' });
  };

  // 「A가 아니라 B」 + 「A가 아니다. B다」(같은 문단 안에서 다음 문장이 이어질 때)
  {
    const lines = [];
    for (const { p, masked } of perPara) {
      P.notBut.lastIndex = 0;
      let m;
      while ((m = P.notBut.exec(masked))) {
        const before = masked.slice(Math.max(0, m.index - 45), m.index);
        if (/(단순히|단순한|단지|그저)/.test(before)) continue; // KO-SIMPLY-NOT이 맡는다
        if (/뿐(만)?\s*$/.test(before)) continue; // KO-NOT-ONLY가 맡는다
        lines.push(p.line + (masked.slice(0, m.index).match(/\n/g) || []).length);
      }
    }
    for (let i = 0; i + 1 < sentAll.length; i++) {
      if (/아니다[.。]?$/.test(sentAll[i].masked.replace(/[」』”"')\]\s]+$/, '')) && quoteRatio(sentAll[i].masked) < 0.5) lines.push(sentAll[i].line);
    }
    lines.sort((a, b) => a - b);
    if (lines.length >= 5 && lines.length / kilo >= 1.0) report('KO-NOT-BUT', lines, `「~가 아니라」·「~가 아니다.」 ${lines.length}회`);
  }

  // 같은 끝맺음·같은 첫 어절이 잇달아
  for (const run of runs) {
    const usable = run.filter((s) => quoteRatio(s.masked) <= 0.5 && visible(s.masked) >= 4);
    const scan = (code, keyFn, minLen) => {
      let i = 0;
      while (i < usable.length) {
        const k = keyFn(usable[i].masked);
        let j = i + 1;
        while (j < usable.length && k && keyFn(usable[j].masked) === k) j++;
        if (k && j - i >= minLen) add(code, { line: usable[i].line, lines: usable.slice(i, j).map((s) => s.line), count: j - i, excerpt: `「${k}」 ${j - i}번` });
        i = Math.max(j, i + 1);
      }
    };
    scan('KO-ENDING-RUN', endingKey, 3);
    scan('KO-OPENER-RUN', firstWord, 3);
  }

  // 문단 첫머리
  {
    const seq = [];
    for (const p of paras) {
      if (p.kind === 'heading') { seq.push(null); continue; }
      if (p.kind !== 'prose') continue;
      const masked = maskQuotes(p.text);
      if (quoteRatio(masked) > 0.5) continue;
      seq.push({ line: p.line, w: firstWord(masked) });
    }
    // 제목에서 끊어 구간마다 이웃 네 문단 창을 민다. 같은 낱말로 잡힌 문단은 한 번만 보고한다.
    const segments = [[]];
    for (const x of seq) { if (x) segments[segments.length - 1].push(x); else segments.push([]); }
    for (const seg of segments) {
      const used = new Set();
      for (let i = 0; i < seg.length; i++) {
        const win = seg.slice(i, i + 4);
        const w = seg[i].w;
        if (!w || used.has(seg[i].line)) continue;
        const hits = win.filter((x) => x.w === w);
        if (hits.length >= 3) {
          const all = seg.slice(i).filter((x) => x.w === w);
          all.forEach((x) => used.add(x.line));
          add('KO-PARA-OPENER', { line: hits[0].line, lines: hits.map((x) => x.line), count: hits.length, excerpt: `「${w}」로 여는 문단 ${hits.length}개(이웃 네 문단 안)` });
        }
      }
    }
    const tally = {};
    for (const x of seq.filter(Boolean)) if (CONNECTIVES.has(x.w)) (tally[x.w] ||= []).push(x.line);
    for (const [w, lines] of Object.entries(tally)) {
      if (lines.length >= 4) add('KO-PARA-OPENER', { line: lines[0], lines, count: lines.length, excerpt: `「${w}」로 여는 문단 ${lines.length}개(원고 전체)` });
    }
  }

  // 문장 길이 굴곡
  const lens = sentAll.filter((s) => quoteRatio(s.masked) <= 0.5).map((s) => visible(s.masked)).filter((n) => n > 0);
  const cv = (xs) => { if (xs.length < 2) return 0; const mu = xs.reduce((a, b) => a + b, 0) / xs.length; const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mu) ** 2, 0) / xs.length); return mu ? sd / mu : 0; };
  for (const { p, ss } of perPara) {
    if (p.kind !== 'prose') continue;
    const xs = ss.filter((s) => quoteRatio(s.masked) <= 0.5).map((s) => visible(s.masked));
    if (xs.length >= 5 && cv(xs) < 0.2) add('KO-UNIFORM', { line: p.line, count: xs.length, excerpt: `문단 문장 ${xs.length}개, 길이 ${xs.join('·')}자, 변동 ${cv(xs).toFixed(2)}` });
  }
  const docCv = cv(lens);
  if (lens.length >= 30 && docCv < 0.3) add('KO-UNIFORM', { line: sentAll[0]?.line || 1, count: lens.length, excerpt: `원고 전체 문장 ${lens.length}개, 길이 변동 ${docCv.toFixed(2)}` });

  const dense = (code, re, cfg) => { const lines = density(code, re, cfg); if (lines) report(code, lines, `${lines.length}회`); };
  dense('KO-HEDGE', P.hedge, { min: 3, perKilo: 1.0 });
  dense('KO-SIGNPOST', P.signpost, { min: 2 });
  dense('KO-RHETORICAL', P.rhetorical, { min: 3 });
  dense('KO-AI-VOCAB', P.aiVocab, { min: 3, perKilo: 1.0 });
  dense('KO-TRANSLATIONESE', P.translationese, { min: 3 });
  dense('KO-EM-DASH', P.emDash, { min: 1 });
  dense('KO-NOT-ONLY', P.notOnly, { min: 2 });
  dense('KO-NEED-TO', P.needTo, { min: 2 });

  findings.sort((a, b) => (a.severity === b.severity ? a.line - b.line : a.severity === 'blocking' ? -1 : 1));
  const mean = lens.length ? lens.reduce((a, b) => a + b, 0) / lens.length : 0;
  return {
    stats: { visibleChars: totalVisible, sentences: lens.length, meanSentence: +mean.toFixed(1), sentenceCv: +docCv.toFixed(2), paragraphs: prose.length },
    findings,
  };
}

// ── 실행 ─────────────────────────────────────────────────────────
function printList(json) {
  if (json) { process.stdout.write(JSON.stringify(RULES, null, 1) + '\n'); return; }
  const out = ['코드 | 등급 | 판단 | 층 | 잡는 것'];
  for (const r of RULES) out.push(`${r.code} | ${r.severity === 'blocking' ? '막힘' : '제안'} | ${r.review === 'mechanical' ? '모양' : '문맥'} | ${r.layer} | ${r.desc}`);
  process.stdout.write(out.join('\n') + '\n');
}

function main(argv) {
  const opts = { json: false, failOn: 'blocking', whitelist: [], excludeHeading: null };
  const files = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') opts.json = true;
    else if (a === '--check') continue; // 원본과 같은 호출을 받아 준다. 이 검사기는 늘 보고만 한다
    else if (a === '--list') { printList(argv.includes('--json')); process.exit(0); }
    else if (a.startsWith('--fail-on=')) {
      opts.failOn = a.slice(10);
      if (!['blocking', 'all'].includes(opts.failOn)) die('--fail-on은 blocking 또는 all이다');
    } else if (a === '--whitelist') {
      const f = argv[++i];
      if (!f) die('--whitelist 뒤에 파일이 없다');
      opts.whitelist = readFile(f).split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
    } else if (a === '--exclude-heading') {
      opts.excludeHeading = argv[++i];
      if (!opts.excludeHeading) die('--exclude-heading 뒤에 정규식이 없다');
    } else if (a.startsWith('--')) die(`모르는 옵션: ${a}`);
    else files.push(a);
  }
  if (!files.length) die('사용: node check-ko-ai.mjs [--json] [--fail-on=blocking|all] [--whitelist <파일>] [--exclude-heading <정규식>] <원고 파일...> | --list');

  const results = files.map((f) => ({ file: f, ...analyze(readFile(f), opts) }));
  let failed = false;
  for (const r of results) {
    const blocks = r.findings.filter((x) => x.severity === 'blocking');
    if (opts.failOn === 'blocking' ? blocks.length : r.findings.length) failed = true;
  }
  if (opts.json) process.stdout.write(JSON.stringify(results.length === 1 ? results[0] : results, null, 1) + '\n');
  else {
    const out = [];
    for (const r of results) {
      const nb = r.findings.filter((x) => x.severity === 'blocking').length;
      const na = r.findings.length - nb;
      const s = r.stats;
      out.push(`AI 문형 검사: ${r.file}`);
      out.push(`  막힘 ${nb}건, 제안 ${na}건 (따옴표 밖 글자 ${s.visibleChars}자(공백·부호 제외), 문장 ${s.sentences}개, 평균 ${s.meanSentence}자, 길이 변동 ${s.sentenceCv})`);
      for (const f of r.findings) {
        const uniq = f.lines ? [...new Set(f.lines)] : [f.line];
        const where = `${uniq.join('·')}행`;
        const dens = f.perKilo != null ? ` (${f.count}회, 1천 자당 ${f.perKilo})` : '';
        out.push(`  [${f.severity === 'blocking' ? '막힘' : '제안'} ${f.code}] ${where} ${f.layer}${dens}: ${f.excerpt}`);
        out.push(`      고칠 방향: ${f.hint}`);
      }
    }
    process.stdout.write(out.join('\n') + '\n');
  }
  process.exit(failed ? 1 : 0);
}

if (process.argv[1] && import.meta.url === new URL(`file://${fs.realpathSync(process.argv[1])}`).href) main(process.argv.slice(2));

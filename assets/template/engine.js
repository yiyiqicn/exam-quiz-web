(function(){
'use strict';

/* ===================== 基础工具 ===================== */
const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
const STORE_KEY = (typeof META !== 'undefined' && META.storeKey) || 'quiz-state-v1';
const EXAM_MINUTES = (typeof META !== 'undefined' && META.examMinutes) || 120;
/* 题型名称（分节 id）与作答方式（kind）解耦：文档给什么题型，分节就叫什么 id，kind 决定作答与判分方式 */
const LEGACY_KIND = { single:'single', multi:'multi', fill:'fill', judge:'judge', short:'subjective', essay:'subjective' };
const VALID_KINDS = ['single', 'multi', 'judge', 'fill', 'subjective'];
SECTIONS.forEach(s => {
  if (!s.kind) s.kind = LEGACY_KIND[s.id] || s.id;
  /* 兜底：数据未经校验时，未知作答方式按主观题处理，避免整题无法作答 */
  if (!VALID_KINDS.includes(s.kind)) s.kind = 'subjective';
});
function sectionOf(q){
  for (const s of SECTIONS) if (q.id >= s.from && q.id <= s.to) return s;
  return SECTIONS[0];
}
const PAPER_IDS = PAPERS.map(p => p.id);
const PAPER_MAPS = {};
PAPERS.forEach(p => {
  p.questions.forEach(q => {
    const s = sectionOf(q);
    q.points = s.per; q.sec = s.id; q.secKind = s.kind;
    if (s.kind === 'judge') {
      q.judge = true;
      q.options = ['正确', '错误'];
      const ans = q.answer;
      q.answer = (ans === true || ans === 'T' || ans === 't' || ans === 'A' || ans === '√' || ans === '对' || ans === '正确') ? 'A' : 'B';
      q.type = 'single';
    } else if (s.kind === 'subjective') {
      q.type = 'short';
    } else {
      q.type = s.kind;
    }
  });
  PAPER_MAPS[p.id] = new Map(p.questions.map(q => [q.id, q]));
});
let ACTIVE_PAPER = PAPERS[0];
let CUR_QS = ACTIVE_PAPER.questions;
let QMAP = PAPER_MAPS[ACTIVE_PAPER.id];
let ALL_IDS = CUR_QS.map(q => q.id);
function setActivePaper(id){
  ACTIVE_PAPER = PAPERS.find(p => p.id === id) || PAPERS[0];
  CUR_QS = ACTIVE_PAPER.questions;
  QMAP = PAPER_MAPS[ACTIVE_PAPER.id];
  ALL_IDS = CUR_QS.map(q => q.id);
}
function totalPoints(){ return CUR_QS.reduce((a, q) => a + q.points, 0); }
function objPoints(){ return CUR_QS.filter(q => q.secKind !== 'subjective').reduce((a, q) => a + q.points, 0); }

function icon(name, cls){
  return `<svg class="ico${cls ? ' ' + cls : ''}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
}
function escapeHTML(s){
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function escapeAttr(s){
  return escapeHTML(s).replace(/"/g, '&quot;');
}
function fmt(n){
  n = Math.round((Number(n) || 0) * 10) / 10;
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}
function fmtTime(ts){
  if (!ts) return '—';
  const d = new Date(ts), p = n => String(n).padStart(2, '0');
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function norm(s){
  return String(s == null ? '' : s).normalize('NFKC').toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[，。；、,.;:：!?！？]/g, '')
    .replace(/[（]/g, '(').replace(/[）]/g, ')')
    .replace(/[／]/g, '/').replace(/[－−–—]/g, '-')
    .replace(/[＋]/g, '+');
}
function matchBlank(val, accepted){
  const v = norm(val);
  if (!v) return false;
  return (accepted || []).some(a => norm(a) === v);
}
function sameSet(a, b){
  const A = Array.from(new Set(a || [])).sort();
  const B = Array.from(new Set(b || [])).sort();
  return A.length === B.length && A.every((v, i) => v === B[i]);
}

/* ===================== 状态 ===================== */
function defaultExam(){
  return { answers: {}, current: 1, startedAt: null, deadline: null, submitted: false, submittedAt: null };
}
function defaultPaperState(){
  return { practice: { answers: {}, current: 1 }, exam: defaultExam() };
}
function defaultState(){
  const papers = {};
  PAPERS.forEach(p => { papers[p.id] = defaultPaperState(); });
  return { version: 2, currentPaper: PAPERS[0].id, mode: 'practice', filter: 'all', papers };
}
let state = defaultState();

function loadState(){
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return;
    const obj = JSON.parse(raw);
    if (!obj) return;
    if (obj.version === 1) {
      const d = defaultState();
      d.papers.p1 = { practice: Object.assign({ answers: {}, current: 1 }, obj.practice || {}), exam: Object.assign(defaultExam(), obj.exam || {}) };
      d.mode = obj.mode === 'exam' ? 'exam' : 'practice';
      d.filter = ['all', 'wrong', 'unanswered'].includes(obj.filter) ? obj.filter : 'all';
      state = d;
      save();
      return;
    }
    if (obj.version !== 2) return;
    state = Object.assign(defaultState(), obj);
    PAPERS.forEach(p => {
      const src = (obj.papers && obj.papers[p.id]) || {};
      const ps = { practice: Object.assign({ answers: {}, current: 1 }, src.practice || {}), exam: Object.assign(defaultExam(), src.exam || {}) };
      if (!ps.practice.answers || typeof ps.practice.answers !== 'object') ps.practice.answers = {};
      if (!ps.exam.answers || typeof ps.exam.answers !== 'object') ps.exam.answers = {};
      if (!PAPER_MAPS[p.id].has(ps.practice.current)) ps.practice.current = 1;
      if (!PAPER_MAPS[p.id].has(ps.exam.current)) ps.exam.current = 1;
      state.papers[p.id] = ps;
    });
    if (!PAPER_IDS.includes(state.currentPaper)) state.currentPaper = PAPERS[0].id;
    if (state.mode !== 'exam') state.mode = 'practice';
    if (!['all', 'wrong', 'unanswered'].includes(state.filter)) state.filter = 'all';
  } catch (e) { state = defaultState(); }
}
function save(){
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {}
}

/* ===================== 作答存取 ===================== */
function getPaperState(){ return state.papers[state.currentPaper]; }
function getStore(){ return getPaperState()[state.mode]; }
function isExamActive(){ return state.mode === 'exam' && !getPaperState().exam.submitted; }
function currentQ(){ const id = getStore().current; return id ? QMAP.get(id) : null; }
function getAnswer(id){ return getStore().answers[id] || null; }
function ensureAnswer(id){
  const store = getStore();
  if (!store.answers[id]) {
    store.answers[id] = { value: null, submitted: false, correct: null, score: 0, grade: null, blankOk: null };
  }
  return store.answers[id];
}
function hasValue(q, a){
  if (!a) return false;
  if (q.type === 'single') return typeof a.value === 'string' && a.value.length > 0;
  if (q.type === 'multi') return Array.isArray(a.value) && a.value.length > 0;
  if (q.type === 'fill') return Array.isArray(a.value) && a.value.some(v => String(v == null ? '' : v).trim() !== '');
  return typeof a.value === 'string' && a.value.trim() !== '';
}
function isDone(q, a){
  if (!a) return false;
  if (state.mode === 'exam' && !getPaperState().exam.submitted) return hasValue(q, a);
  return !!a.submitted;
}
function isWrong(q, a){
  if (!a || !a.submitted) return false;
  if (q.type === 'short' || q.type === 'essay') return a.grade === 'none';
  return a.correct === false;
}
function isPartial(q, a){
  if (!a || !a.submitted) return false;
  if (q.type === 'short' || q.type === 'essay') return a.grade === 'half';
  if (q.type === 'fill') return a.correct === false && (Number(a.score) || 0) > 0;
  return false;
}
function needsReview(q, a){ return isWrong(q, a) || isPartial(q, a); }
function allBlanksFilled(q, a){
  const vals = Array.isArray(a.value) ? a.value : [];
  return q.answer.every((_, i) => String(vals[i] == null ? '' : vals[i]).trim() !== '');
}

/* ===================== 判分 ===================== */
function evaluateObjective(q, a){
  if (q.type === 'single') {
    const ok = a.value === q.answer;
    a.correct = ok; a.score = ok ? q.points : 0;
  } else if (q.type === 'multi') {
    const ok = Array.isArray(a.value) && a.value.length > 0 && sameSet(a.value, q.answer);
    a.correct = ok; a.score = ok ? q.points : 0;
  } else if (q.type === 'fill') {
    const vals = Array.isArray(a.value) ? a.value : [];
    a.blankOk = q.answer.map((acc, i) => matchBlank(vals[i], acc));
    const n = a.blankOk.filter(Boolean).length;
    a.correct = n === q.answer.length;
    a.score = n * (q.points / q.answer.length);
  }
  a.submitted = true;
}

function computeStats(){
  const store = getStore();
  const res = { answered: 0, objAns: 0, objCor: 0, score: 0, wrong: 0, partial: 0, pending: 0, bySec: {}, examActive: isExamActive() };
  SECTIONS.forEach(s => { res.bySec[s.id] = { answered: 0, correct: 0, score: 0, total: s.to - s.from + 1, points: s.points }; });
  CUR_QS.forEach(q => {
    const a = store.answers[q.id];
    const b = res.bySec[q.sec];
    if (isDone(q, a)) { res.answered++; b.answered++; }
    if (a && a.submitted) {
      const sc = Number(a.score) || 0;
      res.score += sc; b.score += sc;
      if (q.type === 'single' || q.type === 'multi' || q.type === 'fill') {
        res.objAns++;
        if (a.correct) { res.objCor++; b.correct++; }
        else if (isPartial(q, a)) res.partial++;
        else res.wrong++;
      } else {
        if (a.grade === 'full') b.correct++;
        else if (a.grade === 'half') res.partial++;
        else if (a.grade === 'none') res.wrong++;
        if (!a.grade) res.pending++;
      }
    }
  });
  res.accuracy = res.objAns ? Math.round(res.objCor / res.objAns * 100) : null;
  return res;
}

function getVisibleIds(){
  const store = getStore();
  if (isExamActive() || state.filter === 'all') return ALL_IDS.slice();
  if (state.filter === 'wrong') {
    return ALL_IDS.filter(id => needsReview(QMAP.get(id), store.answers[id]));
  }
  return ALL_IDS.filter(id => !isDone(QMAP.get(id), store.answers[id]));
}

/* ===================== 渲染：顶部 ===================== */
function renderTop(){
  const s = computeStats();
  $$('.mode-switch button').forEach(b => {
    const on = b.dataset.mode === state.mode;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  let html = `<span class="chip"><i>已答</i><b>${s.answered}/${CUR_QS.length}</b></span>`;
  if (!s.examActive) {
    html += `<span class="chip"><i>得分</i><b>${fmt(s.score)}</b></span>`;
    html += `<span class="chip"><i>正确率</i><b>${s.accuracy == null ? '—' : s.accuracy + '%'}</b></span>`;
  }
  el.statChips.innerHTML = html;
}

/* ===================== 渲染：侧栏 ===================== */
function renderSidebar(){
  const s = computeStats();
  const store = getStore();
  const examActive = s.examActive;
  const examSubmitted = state.mode === 'exam' && getPaperState().exam.submitted;
  const C = 2 * Math.PI * 34;
  const ratio = examActive ? s.answered / CUR_QS.length : Math.min(1, s.score / totalPoints());
  el.ringBar.style.strokeDashoffset = String(C * (1 - Math.max(0, Math.min(1, ratio))));
  el.ringScore.textContent = examActive ? String(s.answered) : fmt(s.score);
  el.ringSub.textContent = examActive ? `已答 / ${CUR_QS.length}` : `得分 / ${totalPoints()}`;
  el.pKicker.textContent = `${ACTIVE_PAPER.name} · ${examActive ? '考试进度' : (examSubmitted ? '考试得分' : '答题进度')}`;
  el.pSub.textContent = `已答 ${s.answered} / ${CUR_QS.length}`;
  el.pBar.style.width = (s.answered / CUR_QS.length * 100) + '%';

  let meta;
  if (examActive) meta = '交卷前不显示正误与解析';
  else if (s.answered === 0) meta = '尚未开始作答';
  else {
    meta = `客观题正确率 ${s.accuracy == null ? '—' : s.accuracy + '%'}`;
    if (s.wrong) meta += ` · 错题 ${s.wrong}`;
    if (s.partial) meta += ` · 部分 ${s.partial}`;
    if (s.pending) meta += ` · 待自评 ${s.pending}`;
  }
  el.pMeta.textContent = meta;

  const cur = currentQ();
  el.sectionNav.innerHTML = SECTIONS.map(sec => {
    const b = s.bySec[sec.id];
    const active = cur && cur.sec === sec.id ? ' is-active' : '';
    const pct = b.total ? Math.round(b.answered / b.total * 100) : 0;
    return `<button type="button" class="sec-item${active}" data-sec="${sec.id}" style="--sec:${sec.color};--sec-soft:${sec.soft}">
      <span class="sec-dot"></span>
      <span class="sec-main">
        <span class="sec-name"><span>${sec.name}</span><em>${b.answered}/${b.total}</em></span>
        <span class="sec-prog"><i style="width:${pct}%"></i></span>
      </span>
    </button>`;
  }).join('');

  const visible = new Set(getVisibleIds());
  el.palette.innerHTML = SECTIONS.map(sec => {
    const btns = [];
    for (let id = sec.from; id <= sec.to; id++) {
      const q = QMAP.get(id);
      const a = store.answers[id];
      let cls = 'pal-btn';
      if (examActive) {
        if (a && hasValue(q, a)) cls += ' is-done';
      } else if (a && a.submitted) {
        if (q.type === 'short' || q.type === 'essay') {
          cls += a.grade === 'full' ? ' is-correct' : a.grade === 'half' ? ' is-partial' : a.grade === 'none' ? ' is-wrong' : ' is-pending';
        } else {
          cls += a.correct ? ' is-correct' : (isPartial(q, a) ? ' is-partial' : ' is-wrong');
        }
      }
      if (!examActive && state.filter !== 'all' && !visible.has(id)) cls += ' is-dim';
      if (store.current === id) cls += ' is-current';
      btns.push(`<button type="button" class="${cls}" data-goto="${id}" title="第 ${id} 题" aria-label="第 ${id} 题">${id}</button>`);
    }
    return `<div class="pal-group" style="--sec:${sec.color}">
      <div class="pal-label"><span><i></i>${sec.short} · ${sec.per} 分</span><span>${sec.from}–${sec.to}</span></div>
      <div class="pal-grid">${btns.join('')}</div>
    </div>`;
  }).join('');

  if (examActive) {
    el.legend.innerHTML = `<span><i class="lg-done"></i>已答</span><span><i></i>未答</span>`;
  } else {
    el.legend.innerHTML = `<span><i class="lg-ok"></i>答对</span><span><i class="lg-bad"></i>答错</span><span><i class="lg-part"></i>部分掌握</span><span><i class="lg-pend"></i>待自评</span><span><i></i>未答</span>`;
  }
  $$('#filterChips button').forEach(b => b.classList.toggle('is-active', b.dataset.filter === state.filter));
}

/* ===================== 渲染：题目 ===================== */
function fillStemHTML(q, a, submitted){
  const vals = Array.isArray(a.value) ? a.value : [];
  return q.stem.replace(/\{\{(\d+)\}\}/g, (m, n) => {
    const i = Number(n) - 1;
    const val = vals[i] == null ? '' : String(vals[i]);
    let cls = 'blank-input';
    if (submitted) cls += (a.blankOk && a.blankOk[i]) ? ' ok' : ' bad';
    const acc = q.answer[i] || [];
    const w = Math.min(12, Math.max(3.8, String(acc[0] || '').length + 1.3));
    return `<input class="${cls}" data-blank="${i}" type="text" autocomplete="off" spellcheck="false" value="${escapeAttr(val)}" style="width:${w}em" ${submitted ? 'disabled' : ''} aria-label="第 ${i + 1} 空" placeholder="填写答案">`;
  });
}

function optionsHTML(q, a, submitted){
  const keys = 'ABCDE';
  const multi = q.type === 'multi';
  return q.options.map((text, i) => {
    const key = keys[i];
    const selected = multi ? (Array.isArray(a.value) && a.value.includes(key)) : a.value === key;
    const correctOpt = multi ? q.answer.includes(key) : q.answer === key;
    let cls = 'option', mark = '';
    if (submitted) {
      cls += ' locked';
      if (correctOpt) { cls += ' correct'; mark = icon('check'); }
      else if (selected) { cls += ' wrong'; mark = icon('x'); }
      else cls += ' dim';
    } else if (selected) {
      cls += ' selected';
    }
    const keyLabel = q.judge ? (i === 0 ? '√' : '×') : key;
    return `<button type="button" class="${cls}" data-opt="${key}" ${submitted ? 'disabled' : ''} aria-pressed="${selected ? 'true' : 'false'}">
      <span class="key">${keyLabel}</span>
      <span class="opt-text">${text}</span>
      <span class="mark">${mark}</span>
    </button>`;
  }).join('');
}

function actionsHTML(q, a, submitted, examActive){
  if (submitted) return '';
  if (q.type === 'single') {
    return `<div class="q-actions"><span class="action-hint">${examActive ? '请选择一个选项；交卷前可随时修改。' : '点击选项即可作答，作答后立即显示答案与解析。'}</span></div>`;
  }
  if (q.type === 'multi') {
    if (examActive) return `<div class="q-actions"><span class="action-hint">可选择多个选项；交卷前可随时修改。</span></div>`;
    const has = Array.isArray(a.value) && a.value.length > 0;
    return `<div class="q-actions">
      <button type="button" class="btn primary" id="btnSubmit" ${has ? '' : 'disabled'}>提交答案</button>
      <span class="action-hint">每题有两个或两个以上正确选项；多选、少选、错选均不得分。</span>
    </div>`;
  }
  if (q.type === 'fill') {
    if (examActive) return `<div class="q-actions"><span class="action-hint">在空格中填写答案；交卷前可随时修改。</span></div>`;
    const filled = allBlanksFilled(q, a);
    return `<div class="q-actions">
      <button type="button" class="btn primary" id="btnSubmit" ${filled ? '' : 'disabled'}>提交答案</button>
      <span class="action-hint">每空 1 分，共 ${q.points} 分；全部填完后提交。</span>
    </div>`;
  }
  return '';
}

function subjectiveHTML(q, a, submitted, examActive){
  if (submitted) return '';
  const draft = typeof a.value === 'string' ? a.value : '';
  let html = `<div class="draft-wrap">
    <textarea class="draft" id="draftBox" placeholder="先自己梳理要点，在这里写下答题思路（可选）……">${escapeHTML(draft)}</textarea>
    <div class="draft-hint"><span>建议分点作答：先写概念，再写分类或要点，最后作简要比较或总结。</span><span>${draft.length} 字</span></div>
  </div>`;
  if (examActive) {
    html += `<div class="q-actions"><span class="action-hint">考试中可先写下要点；交卷后可对照参考答案自评得分。</span></div>`;
  } else {
    html += `<div class="q-actions">
      <button type="button" class="btn primary" id="btnReveal">对照参考答案</button>
      <span class="action-hint">先独立作答，再展开参考答案与评分要点，按掌握程度自评。</span>
    </div>`;
  }
  return html;
}

function resultHTML(kind, title, sub, score){
  const ic = kind === 'ok' ? 'check' : kind === 'bad' ? 'x' : 'minus';
  return `<div class="result ${kind}">
    <span class="r-ico">${icon(ic)}</span>
    <div><div class="r-main">${title}</div>${sub ? `<div class="r-sub">${sub}</div>` : ''}</div>
    <span class="r-score">${score}</span>
  </div>`;
}
function gradeBtn(g, label, pts, a){
  const on = a && a.grade === g ? ' is-on' : '';
  return `<button type="button" class="grade-btn g-${g}${on}" data-grade="${g}">${label} · ${fmt(pts)} 分</button>`;
}

function feedbackHTML(q, a){
  const isSubj = q.type === 'short' || q.type === 'essay';
  if (isSubj) {
    let html = `<div class="feedback">`;
    if (a.grade) {
      const kind = a.grade === 'full' ? 'ok' : a.grade === 'half' ? 'pending' : 'bad';
      const label = a.grade === 'full' ? '完全掌握' : a.grade === 'half' ? '基本掌握' : '尚未掌握';
      html += resultHTML(kind, `自评：${label}`, '', `${fmt(a.score)} / ${q.points} 分`);
    }
    const draft = typeof a.value === 'string' ? a.value.trim() : '';
    if (draft) html += `<div class="my-draft" style="margin-top:12px"><b>我的作答</b>${escapeHTML(draft)}</div>`;
    html += `<div class="analysis">
      <div class="analysis-head"><span class="a-tag">参考答案</span><span class="kp">${q.knowledge}</span></div>
      <div class="model-body">${q.model}</div>
      <div class="rubric"><h5>评分要点 · 满分 ${q.points} 分</h5><ul>${q.rubric.map(r => `<li><span class="pts">${r.s}</span><span>${r.p}</span></li>`).join('')}</ul></div>
    </div>
    <div class="grade-row">
      <span class="g-label">对照参考答案，给自己评分：</span>
      ${gradeBtn('full', '完全掌握', q.points, a)}
      ${gradeBtn('half', '基本掌握', q.points / 2, a)}
      ${gradeBtn('none', '尚未掌握', 0, a)}
    </div>
    </div>`;
    return html;
  }

  const optText = k => { const oi = 'ABCDE'.indexOf(k); return (q.judge && oi >= 0 && q.options) ? q.options[oi] : k; };
  const correctAns = q.type === 'single' ? optText(q.answer) : q.answer.join('、');
  let banner = '';
  if (q.type === 'fill') {
    const n = (a.blankOk || []).filter(Boolean).length;
    if (a.correct) banner = resultHTML('ok', '回答正确', `答对 ${n} 空，得 ${fmt(a.score)} 分`, `+${fmt(a.score)} 分`);
    else banner = resultHTML('bad', '回答错误', `答对 ${n} 空，得 ${fmt(a.score)} 分`, `${fmt(a.score)} / ${q.points} 分`);
  } else if (a.correct) {
    banner = resultHTML('ok', '回答正确', '', `+${q.points} 分`);
  } else {
    const your = q.type === 'single' ? (a.value ? optText(a.value) : '未作答') : (Array.isArray(a.value) && a.value.length ? a.value.slice().sort().join('、') : '未作答');
    banner = resultHTML('bad', '回答错误', `你的答案：${your}　·　正确答案：${correctAns}`, `0 / ${q.points} 分`);
  }
  let ansLine = '';
  if (q.type === 'fill') {
    ansLine = `<div class="ans-line"><span>正确答案：</span>${q.answer.map((acc, i) => {
      const ok = a.blankOk && a.blankOk[i];
      return `<span class="ans-chip ${ok ? 'ok' : 'bad'}"><em>${i + 1}</em>${acc[0]}</span>`;
    }).join('')}</div>`;
  }
  return `<div class="feedback">
    ${banner}
    ${ansLine}
    <div class="analysis">
      <div class="analysis-head"><span class="a-tag">解析</span><span class="kp">${q.knowledge}</span></div>
      <p>${q.analysis}</p>
      ${q.tip ? `<div class="tip"><b>易错提醒</b>${q.tip}</div>` : ''}
    </div>
  </div>`;
}

function questionHTML(q){
  const sec = sectionOf(q);
  const store = getStore();
  const examActive = isExamActive();
  const a = store.answers[q.id] || {};
  const submitted = !!a.submitted && !examActive;
  const idx = q.id - sec.from + 1;
  const total = sec.to - sec.from + 1;

  let html = `<div class="q-inner">
    <div class="q-top">
      <span class="q-sec"><i></i>${sec.name}</span>
      <span class="q-index">第 ${q.id} 题 · 本类 ${idx}/${total}</span>
      <span class="q-points"><b>${q.points}</b> 分</span>
    </div>`;
  if (q.type === 'fill') html += `<h2 class="q-stem">${fillStemHTML(q, a, submitted)}</h2>`;
  else html += `<h2 class="q-stem">${q.stem}</h2>`;

  if (q.type === 'single' || q.type === 'multi') {
    html += `<div class="options" role="group" aria-label="选项">${optionsHTML(q, a, submitted)}</div>`;
    html += actionsHTML(q, a, submitted, examActive);
  } else if (q.type === 'fill') {
    html += actionsHTML(q, a, submitted, examActive);
  } else {
    html += subjectiveHTML(q, a, submitted, examActive);
  }
  if (submitted) {
    html += feedbackHTML(q, a);
    if (state.mode === 'practice') {
      html += `<div class="redo-row"><span>想再练一次？</span><button type="button" class="btn ghost sm" data-act="redo">${icon('reset')}重做本题</button></div>`;
    }
  }
  html += `</div>`;
  return html;
}

function emptyHTML(){
  let title = '暂无题目', text = '';
  if (state.filter === 'wrong') { title = '暂无错题'; text = '当前还没有答错或自评未掌握的题目，继续保持。'; }
  else if (state.filter === 'unanswered') { title = '题目已全部作答'; text = '可以切换到“错题”回顾，或重置后重新练习。'; }
  return `<div class="empty-card">
    <div class="empty-mark">${(typeof META !== 'undefined' && META.seal) || '题'}</div>
    <h2>${title}</h2>
    <p>${text}</p>
    <button type="button" class="btn primary" data-act="show-all">查看全部题目</button>
  </div>`;
}

function renderBanner(){
  const b = el.banner;
  if (state.mode !== 'exam') { b.hidden = true; b.innerHTML = ''; return; }
  const ex = getPaperState().exam;
  b.hidden = false;
  if (!ex.submitted) {
    b.className = 'exam-banner live';
    b.innerHTML = `${icon('clock')}<span class="grow"><b>模拟考试进行中</b> · 限时 ${EXAM_MINUTES} 分钟，交卷前不显示答案与解析，可随时修改作答。</span><button type="button" class="btn danger sm" data-act="submit-exam">交卷</button>`;
  } else {
    b.className = 'exam-banner done';
    b.innerHTML = `${icon('flag')}<span class="grow"><b>考试已交卷</b> · 可逐题查看解析，并为主观题自评得分。</span><button type="button" class="btn ghost sm" data-act="open-report">查看成绩单</button>`;
  }
}

function renderNav(visible, q){
  const idx = q ? visible.indexOf(q.id) : -1;
  el.btnPrev.disabled = idx <= 0;
  let label = '下一题', cls = 'nav-btn primary', disabled = false;
  if (!q) { disabled = true; }
  else if (idx === visible.length - 1) {
    if (state.mode === 'exam' && !getPaperState().exam.submitted) { label = '交卷'; cls = 'nav-btn exam-finish'; }
    else if (state.mode === 'practice') { label = '完成练习'; }
    else { label = '已到末尾'; disabled = true; }
  }
  el.btnNext.className = cls;
  el.btnNext.disabled = disabled;
  el.btnNext.innerHTML = `${label} ${icon('right')}`;
}

function normalizeCurrent(){
  const store = getStore();
  const visible = getVisibleIds();
  if (visible.length) {
    if (!visible.includes(store.current)) { store.current = visible[0]; save(); }
  } else {
    store.current = null;
  }
  return visible;
}

function renderStage(){
  const store = getStore();
  const visible = normalizeCurrent();
  renderBanner();
  const q = store.current ? QMAP.get(store.current) : null;
  if (!q) {
    el.qCard.removeAttribute('style');
    el.qCard.innerHTML = emptyHTML();
  } else {
    const sec = sectionOf(q);
    el.qCard.style.setProperty('--sec', sec.color);
    el.qCard.style.setProperty('--sec-soft', sec.soft);
    el.qCard.innerHTML = questionHTML(q);
  }
  renderNav(visible, q);
}

function paperProgress(pid){
  const ps = state.papers[pid]; if (!ps) return 0;
  const map = PAPER_MAPS[pid];
  let n = 0;
  Object.keys(ps.practice.answers || {}).forEach(k => {
    const a = ps.practice.answers[k];
    const q = map.get(Number(k));
    if (q && a && a.submitted) n++;
  });
  return n;
}

function renderPaperBar(){
  const bar = el.paperBar;
  if (!bar) return;
  if (state.mode === 'exam') { bar.hidden = true; bar.innerHTML = ''; return; }
  bar.hidden = false;
  bar.classList.toggle('many', PAPERS.length > 3);
  const tabs = PAPERS.map(p => {
    const on = p.id === state.currentPaper;
    const n = paperProgress(p.id);
    return `<button type="button" class="paper-tab${on ? ' is-active' : ''}" data-paper="${p.id}" role="tab" aria-selected="${on}">
      <span class="pt-name">${p.name}</span><span class="pt-name pt-short">${p.shortName || p.name}</span><span class="pt-tag">${p.tag || ''}</span><span class="pt-count">${n}/${CUR_QS.length}</span>
    </button>`;
  }).join('');
  const note = (typeof META !== 'undefined' && META.paperNote) || `${PAPERS.length} 套模拟卷 · 共 ${PAPERS.reduce((a, p) => a + p.questions.length, 0)} 题`;
  bar.innerHTML = `<div class="paper-tabs" role="tablist" aria-label="试卷选择">${tabs}</div><div class="paper-note">${note}</div>`;
  const wrap = bar.querySelector('.paper-tabs'), act = bar.querySelector('.paper-tab.is-active');
  if (wrap && act && wrap.scrollWidth > wrap.clientWidth + 1) {
    const wr = wrap.getBoundingClientRect(), ar = act.getBoundingClientRect();
    wrap.scrollLeft += (ar.left - wr.left) - (wr.width - ar.width) / 2;
  }
}

function switchPaper(id){
  if (state.mode !== 'practice') return;
  if (!PAPER_IDS.includes(id) || id === state.currentPaper) return;
  state.currentPaper = id;
  state.filter = 'all';
  setActivePaper(id);
  save();
  renderAll();
  const p = PAPERS.find(x => x.id === id);
  toast(`已切换到${p.name}（${p.tag}）`);
}

function renderAll(){
  setActivePaper(state.currentPaper);
  document.body.classList.toggle('exam-live', isExamActive());
  normalizeCurrent();
  renderTop();
  renderPaperBar();
  renderSidebar();
  renderStage();
  updateTimerChip();
}

/* ===================== 倒计时 ===================== */
function updateTimerChip(){
  const chip = el.timerChip;
  if (state.mode !== 'exam') { chip.hidden = true; chip.innerHTML = ''; return; }
  const ex = getPaperState().exam;
  chip.hidden = false;
  if (ex.submitted) {
    chip.className = 'timer-chip';
    chip.innerHTML = `${icon('flag')} 已交卷`;
    return;
  }
  if (!ex.deadline) { chip.hidden = true; return; }
  const left = Math.max(0, Math.floor((ex.deadline - Date.now()) / 1000));
  const m = Math.floor(left / 60), s = left % 60;
  chip.className = 'timer-chip' + (left <= 120 ? ' danger' : left <= 600 ? ' warn' : '');
  chip.innerHTML = `${icon('clock')}<span class="timer-word">剩余 </span>${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/* ===================== 作答动作 ===================== */
function handleOption(key){
  const q = currentQ(); if (!q) return;
  if (q.type !== 'single' && q.type !== 'multi') return;
  const examActive = isExamActive();
  const a = ensureAnswer(q.id);
  if (!examActive && a.submitted) return;
  if (q.type === 'single') {
    a.value = key;
    if (examActive) { save(); renderAll(); }
    else { evaluateObjective(q, a); save(); renderAll(); }
  } else {
    const arr = Array.isArray(a.value) ? a.value.slice() : [];
    const i = arr.indexOf(key);
    if (i >= 0) arr.splice(i, 1); else arr.push(key);
    a.value = arr.sort();
    save(); renderAll();
  }
}

function submitCurrent(){
  const q = currentQ(); if (!q || isExamActive()) return;
  const a = ensureAnswer(q.id);
  if (a.submitted) return;
  if (q.type === 'multi') {
    if (!Array.isArray(a.value) || !a.value.length) { toast('请至少选择一个选项'); return; }
  } else if (q.type === 'fill') {
    if (!allBlanksFilled(q, a)) { toast('请先填写所有空格'); return; }
  } else if (q.type === 'single') {
    if (!a.value) return;
  } else {
    return;
  }
  evaluateObjective(q, a);
  save();
  renderAll();
}

function revealCurrent(){
  const q = currentQ(); if (!q) return;
  if (q.type !== 'short' && q.type !== 'essay') return;
  if (isExamActive()) return;
  const a = ensureAnswer(q.id);
  if (a.submitted) return;
  a.submitted = true; a.correct = null; a.score = 0; a.grade = null;
  save(); renderAll();
}

function redoCurrent(){
  const q = currentQ(); if (!q) return;
  if (state.mode !== 'practice') return;
  delete getStore().answers[q.id];
  state.filter = 'all';
  save();
  renderAll();
  toast('已清除本题作答，可以重新练习');
}

function gradeCurrent(g){
  const q = currentQ(); if (!q) return;
  if (q.type !== 'short' && q.type !== 'essay') return;
  const a = ensureAnswer(q.id);
  if (!a.submitted) return;
  a.grade = g;
  a.correct = g === 'full';
  a.score = g === 'full' ? q.points : g === 'half' ? q.points / 2 : 0;
  save(); renderAll();
}

/* ===================== 导航 ===================== */
function closeSidebar(){ document.body.classList.remove('sidebar-open'); }

function goTo(id){
  if (!QMAP.has(id)) return;
  getStore().current = id;
  save();
  closeSidebar();
  renderAll();
  window.scrollTo(0, 0);
}
function onPrev(){
  const visible = getVisibleIds();
  const i = visible.indexOf(getStore().current);
  if (i > 0) goTo(visible[i - 1]);
}
function onNext(){
  const visible = getVisibleIds();
  if (!visible.length) return;
  const i = visible.indexOf(getStore().current);
  if (i >= 0 && i < visible.length - 1) { goTo(visible[i + 1]); return; }
  if (state.mode === 'exam' && !getPaperState().exam.submitted) { confirmSubmitExam(); return; }
  if (state.mode === 'practice') { openPracticeSummary(); return; }
  toast('已经是最后一题');
}

/* ===================== 模式切换 ===================== */
function switchMode(mode){
  if (mode === state.mode) return;
  if (mode === 'practice') {
    state.mode = 'practice'; state.filter = 'all'; save(); closeSidebar(); renderAll();
    toast('已切换到练习模式');
    return;
  }
  const ex = getPaperState().exam;
  if (ex.submitted) {
    state.mode = 'exam'; state.filter = 'all'; save(); closeSidebar(); renderAll();
    toast('已进入考试回顾，可查看解析或重新考试');
    return;
  }
  if (ex.deadline) {
    state.mode = 'exam'; state.filter = 'all'; save(); closeSidebar(); renderAll();
    toast('继续模拟考试');
    return;
  }
  openModal(confirmStartExamHTML());
}

function startExam(){
  const ps = getPaperState();
  ps.exam = defaultExam();
  ps.exam.startedAt = Date.now();
  ps.exam.deadline = Date.now() + EXAM_MINUTES * 60000;
  state.mode = 'exam';
  state.filter = 'all';
  save(); closeModal(); closeSidebar(); renderAll();
  toast(`${ACTIVE_PAPER.name} · 模拟考试开始（${EXAM_MINUTES} 分钟）`);
}

function finalizeExam(auto){
  const ex = getPaperState().exam;
  if (state.mode !== 'exam' || ex.submitted) return;
  CUR_QS.forEach(q => {
    const a = ex.answers[q.id] || (ex.answers[q.id] = { value: null, submitted: false, correct: null, score: 0, grade: null, blankOk: null });
    if (q.type === 'single' || q.type === 'multi' || q.type === 'fill') {
      if (hasValue(q, a)) {
        if (q.type === 'fill' && !Array.isArray(a.value)) a.value = [];
        evaluateObjective(q, a);
      } else {
        a.submitted = true; a.correct = false; a.score = 0;
        if (q.type === 'fill') { a.blankOk = q.answer.map(() => false); if (!Array.isArray(a.value)) a.value = []; }
      }
    } else {
      a.submitted = true; a.correct = null; a.score = 0; a.grade = null;
    }
  });
  ex.submitted = true;
  ex.submittedAt = Date.now();
  save();
  renderAll();
  openReport(auto ? '考试时间到，已自动交卷' : '');
  if (auto) toast('考试时间到，已自动交卷');
}

function resetCurrent(){
  const ps = getPaperState();
  if (state.mode === 'exam') {
    ps.exam = defaultExam();
    state.mode = 'practice';
    state.filter = 'all';
    ps.practice.current = 1;
    save(); closeModal(); renderAll();
    toast(`已清空${ACTIVE_PAPER.name}考试记录，返回练习模式`);
  } else {
    ps.practice = { answers: {}, current: 1 };
    state.filter = 'all';
    save(); closeModal(); renderAll();
    toast(`已重置${ACTIVE_PAPER.name}练习记录`);
  }
}

function firstPending(){
  return ALL_IDS.find(id => {
    const a = getPaperState().exam.answers[id];
    const q = QMAP.get(id);
    return a && a.submitted && (q.type === 'short' || q.type === 'essay') && !a.grade;
  });
}

/* ===================== 弹窗 ===================== */
let modalLocked = false;
function openModal(html, opts){
  opts = opts || {};
  modalLocked = !!opts.locked;
  el.modalRoot.innerHTML = `<div class="modal${opts.wide ? ' wide' : ''}" role="dialog" aria-modal="true">${html}</div>`;
  el.modalRoot.hidden = false;
  document.body.classList.add('modal-open');
  el.modalRoot.scrollTop = 0;
}
function closeModal(){
  el.modalRoot.hidden = true;
  el.modalRoot.innerHTML = '';
  document.body.classList.remove('modal-open');
  modalLocked = false;
}
function modalHead(title, sub){
  return `<div class="modal-head">
    <div><h3 class="modal-title">${title}</h3>${sub ? `<div class="modal-sub">${sub}</div>` : ''}</div>
    <button type="button" class="modal-close" data-close aria-label="关闭">${icon('close')}</button>
  </div>`;
}

function confirmStartExamHTML(){
  return `${modalHead(`${ACTIVE_PAPER.name} · 开始模拟考试`, `限时 ${EXAM_MINUTES} 分钟 · 满分 ${totalPoints()} 分`)}
  <div class="modal-body">
    <p>${ACTIVE_PAPER.name}${ACTIVE_PAPER.tag ? `（${ACTIVE_PAPER.tag}）` : ''}按正式考试的题型与分值组卷：${SECTIONS.map(s => `${s.name} ${s.to - s.from + 1} 题（${s.points} 分）`).join('、')}，满分 ${totalPoints()} 分。</p>
    <p>考试过程中<b>不显示答案与解析</b>；交卷后客观题自动评分，主观题由你对照参考答案自评。练习模式下的作答记录不受影响。</p>
  </div>
  <div class="modal-foot">
    <button type="button" class="btn ghost" data-action="cancel">再想想</button>
    <button type="button" class="btn accent" data-action="start-exam">开始考试</button>
  </div>`;
}

function confirmSubmitExam(){
  const ex = getPaperState().exam;
  let unanswered = 0;
  CUR_QS.forEach(q => { if (!hasValue(q, ex.answers[q.id])) unanswered++; });
  const txt = unanswered ? `还有 <b>${unanswered}</b> 道题未作答，确定现在交卷吗？` : '全部题目均已作答，确定交卷吗？';
  openModal(`${modalHead('交卷确认', '交卷后将显示答案与解析，并自动评阅客观题')}
  <div class="modal-body"><p>${txt}交卷后不能再修改答案，主观题可在解析页对照参考答案自评得分。</p></div>
  <div class="modal-foot">
    <button type="button" class="btn ghost" data-close>继续答题</button>
    <button type="button" class="btn danger" data-action="submit-exam-confirm">确认交卷</button>
  </div>`);
}

function confirmResetHTML(){
  const isExam = state.mode === 'exam';
  return `${modalHead('重置作答记录', '')}
  <div class="modal-body"><p>${isExam ? `将清空${ACTIVE_PAPER.name}的本次模拟考试作答与成绩，并返回练习模式。` : `将清空${ACTIVE_PAPER.name}练习模式下的全部作答、得分与错题记录。`}此操作不可撤销。</p></div>
  <div class="modal-foot">
    <button type="button" class="btn ghost" data-close>取消</button>
    <button type="button" class="btn danger" data-action="reset-confirm">确认重置</button>
  </div>`;
}

function confirmResetPracticeHTML(){
  return `${modalHead('重置练习', '')}
  <div class="modal-body"><p>将清空${ACTIVE_PAPER.name}练习模式下的全部作答、得分与错题记录，此操作不可撤销。</p></div>
  <div class="modal-foot">
    <button type="button" class="btn ghost" data-close>取消</button>
    <button type="button" class="btn danger" data-action="reset-practice-confirm">确认重置</button>
  </div>`;
}

function confirmRetakeHTML(){
  return `${modalHead('重新考试', '')}
  <div class="modal-body"><p>重新考试将清空${ACTIVE_PAPER.name}的本次考试成绩与作答记录，并重新开始 ${EXAM_MINUTES} 分钟计时。确定吗？</p></div>
  <div class="modal-foot">
    <button type="button" class="btn ghost" data-close>取消</button>
    <button type="button" class="btn danger" data-action="retake-confirm">重新开始</button>
  </div>`;
}

function scoreComment(score){
  const pct = totalPoints() ? score / totalPoints() * 100 : 0;
  if (pct >= 90) return '表现优异，考点掌握扎实';
  if (pct >= 80) return '状态不错，再巩固错题';
  if (pct >= 70) return '基础较好，重点查漏补缺';
  if (pct >= 60) return '基本及格，建议回看提纲';
  return '还需加强，先过一遍考点速查';
}

function openReport(bannerText){
  const s = computeStats();
  const ex = getPaperState().exam;
  const usedSec = ex.submittedAt && ex.startedAt ? Math.max(0, Math.round((ex.submittedAt - ex.startedAt) / 1000)) : 0;
  const usedMin = Math.floor(usedSec / 60), usedRest = usedSec % 60;
  const C = 2 * Math.PI * 56;
  const ratio = Math.max(0, Math.min(1, s.score / totalPoints()));
  const rows = SECTIONS.map(sec => {
    const b = s.bySec[sec.id];
    const pct = sec.points ? Math.min(100, Math.round(b.score / sec.points * 100)) : 0;
    return `<div class="sec-row">
      <span class="sr-dot" style="background:${sec.color}"></span>
      <span class="sr-name">${sec.name}</span>
      <span class="sr-count">${b.correct}/${b.total} 题</span>
      <span class="sr-bar"><i style="width:${pct}%;background:${sec.color}"></i></span>
      <span class="sr-score">${fmt(b.score)}<em>/${sec.points}</em></span>
    </div>`;
  }).join('');
  const wrongIds = ALL_IDS.filter(id => needsReview(QMAP.get(id), ex.answers[id]));
  const objScore = SECTIONS.reduce((a, sec) => a + (sec.kind !== 'subjective' ? s.bySec[sec.id].score : 0), 0);
  const subjScore = SECTIONS.reduce((a, sec) => a + (sec.kind === 'subjective' ? s.bySec[sec.id].score : 0), 0);
  let html = `${modalHead(`${ACTIVE_PAPER.name} · 模拟考试成绩单`, (bannerText ? bannerText + ' · ' : '') + '提交时间 ' + fmtTime(ex.submittedAt))}
  <div class="report-top">
    <div class="score-ring">
      <svg viewBox="0 0 140 140" aria-hidden="true"><circle class="track" cx="70" cy="70" r="56"></circle><circle class="val" cx="70" cy="70" r="56" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - ratio)).toFixed(1)}"></circle></svg>
      <div class="score-ring-label"><b>${fmt(s.score)}</b><span>总分 ${totalPoints()}</span></div>
    </div>
    <div class="report-summary">
      <h3>${scoreComment(s.score)}</h3>
      <p>客观题 <b>${fmt(objScore)}</b> / ${objPoints()} 分　·　主观题自评 <b>${fmt(subjScore)}</b> / ${totalPoints() - objPoints()} 分</p>
      <p>用时 <b>${usedMin}</b> 分 <b>${usedRest}</b> 秒　·　答对客观题 <b>${s.objCor}</b> / ${s.objAns} 题</p>
    </div>
  </div>
  <div class="sec-rows">${rows}</div>`;
  if (s.pending > 0) {
    html += `<div class="notice"><span>还有 <b>${s.pending}</b> 道主观题尚未自评（暂按 0 分计），对照参考答案评分后总分会自动更新。</span><button type="button" class="btn accent sm" data-action="goto-pending">去自评</button></div>`;
  }
  if (wrongIds.length) {
    html += `<div class="wrong-block"><h4>错题与待巩固题目（点击查看解析）</h4><div class="w-chips">${wrongIds.map(id => `<button type="button" class="w-chip" data-goto="${id}">${id}</button>`).join('')}</div></div>`;
  }
  html += `<div class="modal-foot">
    <button type="button" class="btn ghost" data-action="retake-exam">重新考试</button>
    <button type="button" class="btn primary" data-action="review-exam">查看试卷解析</button>
  </div>`;
  openModal(html, { wide: true });
}

function openPracticeSummary(){
  const s = computeStats();
  const C = 2 * Math.PI * 56;
  const ratio = Math.max(0, Math.min(1, s.score / totalPoints()));
  const rows = SECTIONS.map(sec => {
    const b = s.bySec[sec.id];
    const pct = sec.points ? Math.min(100, Math.round(b.score / sec.points * 100)) : 0;
    return `<div class="sec-row"><span class="sr-dot" style="background:${sec.color}"></span><span class="sr-name">${sec.name}</span><span class="sr-count">${b.answered}/${b.total} 题</span><span class="sr-bar"><i style="width:${pct}%;background:${sec.color}"></i></span><span class="sr-score">${fmt(b.score)}<em>/${sec.points}</em></span></div>`;
  }).join('');
  const wrongCount = ALL_IDS.filter(id => needsReview(QMAP.get(id), getStore().answers[id])).length;
  const html = `${modalHead(`${ACTIVE_PAPER.name} · 练习小结`, `已答 ${s.answered} / ${CUR_QS.length} 题 · 客观题正确率 ${s.accuracy == null ? '—' : s.accuracy + '%'}`)}
  <div class="report-top">
    <div class="score-ring">
      <svg viewBox="0 0 140 140" aria-hidden="true"><circle class="track" cx="70" cy="70" r="56"></circle><circle class="val" cx="70" cy="70" r="56" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - ratio)).toFixed(1)}"></circle></svg>
      <div class="score-ring-label"><b>${fmt(s.score)}</b><span>当前得分</span></div>
    </div>
    <div class="report-summary">
      <h3>${s.answered >= CUR_QS.length ? '本套试卷已练完' : '还可以继续练习'}</h3>
      <p>待巩固 <b>${wrongCount}</b> 道（含部分掌握）　·　待自评主观题 <b>${s.pending}</b> 道</p>
      <p>${s.pending ? '主观题自评后，得分会更接近真实水平。' : '建议把错题再过一遍，并对照考点速查回顾薄弱环节。'}</p>
    </div>
  </div>
  <div class="sec-rows">${rows}</div>
  <div class="modal-foot">
    <button type="button" class="btn ghost" data-action="reset-practice">重置练习</button>
    ${wrongCount ? `<button type="button" class="btn ghost" data-action="wrong-filter">只练错题</button>` : ''}
    <button type="button" class="btn primary" data-close>继续查看</button>
  </div>`;
  openModal(html, { wide: true });
}

function openHelp(){
  const rows = SECTIONS.map(s => {
    const rule = s.desc.replace(/^.*?分。/, '');
    return `<tr><td>${s.name}</td><td><b>${s.to - s.from + 1}</b> 题</td><td><b>${s.per}</b> 分</td><td><b>${s.points}</b> 分</td><td>${rule}</td></tr>`;
  }).join('');
  openModal(`${modalHead('答题说明', '题型、分值与本页操作')}
  <div class="modal-body">
    <table class="help-table"><thead><tr><th>题型</th><th>题量</th><th>每题</th><th>合计</th><th>评分规则</th></tr></thead><tbody>${rows}</tbody></table>
    <ul class="help-list">
      <li><b>多套试卷：</b>题库共 ${PAPERS.length} 套模拟卷（每套 ${CUR_QS.length} 题、${totalPoints()} 分），在练习模式顶部切换；每套试卷的作答、考试与成绩独立保存。</li>
      <li><b>练习模式：</b>单选、判断点击选项即判分；多选、填空选好后点“提交答案”；主观题（名词解释、简答、论述等）先写要点，再对照参考答案自评（完全掌握 / 基本掌握 / 未掌握）。</li>
      <li><b>模拟考试：</b>限时 ${EXAM_MINUTES} 分钟，交卷前不显示答案；交卷后客观题自动评分，主观题自评，可查看成绩单与逐题解析。</li>
      <li><b>答题卡：</b>绿底为答对，红底为答错，黄底为部分掌握，虚线为待自评；可按“错题 / 未答”筛选（“错题”含部分掌握的题目），点击题号即可跳转。</li>
      <li><b>快捷键：</b><kbd>A</kbd>–<kbd>E</kbd> 或 <kbd>1</kbd>–<kbd>5</kbd> 选择选项，<kbd>Enter</kbd> 提交 / 下一题，<kbd>←</kbd> <kbd>→</kbd> 切换题目。</li>
      <li><b>记录保存：</b>各套试卷的作答进度自动保存在本机浏览器中，刷新或关闭页面后仍可继续。</li>
    </ul>
  </div>
  <div class="modal-foot"><button type="button" class="btn primary" data-close>知道了</button></div>`, { wide: true });
}

function openSyllabus(){
  const html = SYLLABUS.map((g, i) => `<div class="syl-group"><h4><span>${i + 1}</span>${g.title}</h4><ul>${g.items.map(t => `<li>${t}</li>`).join('')}</ul></div>`).join('');
  openModal(`${modalHead('考点速查', '依据复习提纲整理 · 考前快速过一遍')}<div class="modal-body">${html}</div><div class="modal-foot"><button type="button" class="btn primary" data-close>关闭</button></div>`, { wide: true });
}

/* ===================== 提示条 ===================== */
let toastTimer = null;
function toast(msg){
  el.toast.textContent = msg;
  el.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('show'), 2000);
}

/* ===================== 事件绑定 ===================== */
const el = {
  qCard: $('#qCard'), banner: $('#examBanner'), palette: $('#palette'), legend: $('#paletteLegend'), paperBar: $('#paperBar'),
  sectionNav: $('#sectionNav'), filterChips: $('#filterChips'), statChips: $('#statChips'),
  timerChip: $('#timerChip'), ringBar: $('#ringBar'), ringScore: $('#ringScore'), ringSub: $('#ringSub'),
  pKicker: $('#pKicker'), pSub: $('#pSub'), pBar: $('#pBar'), pMeta: $('#pMeta'),
  btnPrev: $('#btnPrev'), btnNext: $('#btnNext'), modalRoot: $('#modalRoot'), toast: $('#toast')
};

el.qCard.addEventListener('click', e => {
  const opt = e.target.closest('.option');
  if (opt && !opt.disabled) { handleOption(opt.dataset.opt); return; }
  if (e.target.closest('#btnSubmit')) { submitCurrent(); return; }
  if (e.target.closest('#btnReveal')) { revealCurrent(); return; }
  const g = e.target.closest('[data-grade]');
  if (g) { gradeCurrent(g.dataset.grade); return; }
  const actBtn = e.target.closest('[data-act]');
  if (!actBtn) return;
  if (actBtn.dataset.act === 'show-all') { state.filter = 'all'; save(); goTo(1); return; }
  if (actBtn.dataset.act === 'redo') { redoCurrent(); }
});

el.qCard.addEventListener('input', e => {
  const t = e.target;
  if (t.classList.contains('blank-input')) {
    const q = currentQ(); if (!q || q.type !== 'fill') return;
    const a = ensureAnswer(q.id);
    const i = Number(t.dataset.blank);
    if (!Array.isArray(a.value)) a.value = q.answer.map(() => '');
    a.value[i] = t.value;
    save();
    const btn = $('#btnSubmit');
    if (btn) btn.disabled = !allBlanksFilled(q, a);
    if (isExamActive()) { renderTop(); renderSidebar(); }
  } else if (t.classList.contains('draft')) {
    const q = currentQ(); if (!q) return;
    const a = ensureAnswer(q.id);
    a.value = t.value;
    save();
    const wrap = t.closest('.draft-wrap');
    const cnt = wrap && wrap.querySelector('.draft-hint span:last-child');
    if (cnt) cnt.textContent = t.value.length + ' 字';
    if (isExamActive()) { renderTop(); renderSidebar(); }
  }
});

el.btnPrev.addEventListener('click', onPrev);
el.btnNext.addEventListener('click', onNext);

el.paperBar.addEventListener('click', e => {
  const b = e.target.closest('[data-paper]');
  if (!b) return;
  switchPaper(b.dataset.paper);
});

el.palette.addEventListener('click', e => {
  const b = e.target.closest('[data-goto]');
  if (!b) return;
  state.filter = 'all';
  goTo(Number(b.dataset.goto));
});

el.sectionNav.addEventListener('click', e => {
  const b = e.target.closest('[data-sec]');
  if (!b) return;
  const sec = SECTIONS.find(s => s.id === b.dataset.sec);
  if (!sec) return;
  state.filter = 'all';
  goTo(sec.from);
});

el.filterChips.addEventListener('click', e => {
  const b = e.target.closest('[data-filter]');
  if (!b || isExamActive()) return;
  state.filter = b.dataset.filter;
  save();
  closeSidebar();
  renderAll();
});

el.banner.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  if (b.dataset.act === 'submit-exam') confirmSubmitExam();
  else if (b.dataset.act === 'open-report') openReport();
});

$$('.mode-switch button').forEach(b => b.addEventListener('click', () => switchMode(b.dataset.mode)));

$('#brandHome').addEventListener('click', e => { e.preventDefault(); state.filter = 'all'; goTo(1); });
$('#btnReset').addEventListener('click', () => openModal(confirmResetHTML()));
$('#btnSyllabus').addEventListener('click', openSyllabus);
$('#btnHelp').addEventListener('click', openHelp);
$('#btnCard').addEventListener('click', () => document.body.classList.add('sidebar-open'));
$('#btnCloseSide').addEventListener('click', closeSidebar);
$('#scrim').addEventListener('click', closeSidebar);

el.modalRoot.addEventListener('click', e => {
  if (e.target === el.modalRoot && !modalLocked) { closeModal(); return; }
  if (e.target.closest('[data-close]')) { closeModal(); return; }
  const gotoBtn = e.target.closest('[data-goto]');
  if (gotoBtn) { closeModal(); state.filter = 'all'; goTo(Number(gotoBtn.dataset.goto)); return; }
  const actBtn = e.target.closest('[data-action]');
  if (!actBtn) return;
  const act = actBtn.dataset.action;
  if (act === 'cancel') closeModal();
  else if (act === 'start-exam') startExam();
  else if (act === 'reset-confirm') resetCurrent();
  else if (act === 'submit-exam-confirm') { closeModal(); finalizeExam(false); }
  else if (act === 'retake-exam') openModal(confirmRetakeHTML());
  else if (act === 'retake-confirm') startExam();
  else if (act === 'review-exam') { closeModal(); goTo(1); }
  else if (act === 'goto-pending') {
    const id = firstPending();
    closeModal();
    if (id) goTo(id); else toast('主观题已全部自评');
  }
  else if (act === 'wrong-filter') {
    closeModal();
    state.filter = 'wrong';
    const w = getVisibleIds();
    if (w.length) goTo(w[0]); else { save(); renderAll(); toast('暂无错题'); }
  }
  else if (act === 'reset-practice') openModal(confirmResetPracticeHTML());
  else if (act === 'reset-practice-confirm') {
    getPaperState().practice = { answers: {}, current: 1 };
    state.filter = 'all';
    save(); closeModal(); renderAll();
    toast(`已重置${ACTIVE_PAPER.name}练习记录`);
  }
});

document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (!el.modalRoot.hidden) { if (e.key === 'Escape') closeModal(); return; }
  const t = e.target;
  const tag = (t.tagName || '').toLowerCase();
  const typing = tag === 'input' || tag === 'textarea' || t.isContentEditable;
  if (typing) {
    if (e.key === 'Enter' && tag === 'input') {
      e.preventDefault();
      if (isExamActive()) return;
      const q = currentQ(); if (!q || q.type !== 'fill') return;
      const a = getAnswer(q.id);
      if (a && !a.submitted) submitCurrent();
    }
    return;
  }
  if (e.key === 'ArrowLeft') { e.preventDefault(); onPrev(); return; }
  if (e.key === 'ArrowRight') { e.preventDefault(); onNext(); return; }
  const q = currentQ(); if (!q) return;
  const examActive = isExamActive();
  const a = getAnswer(q.id);
  if (e.key === 'Enter') {
    e.preventDefault();
    if (examActive) return;
    if (a && a.submitted) { onNext(); return; }
    if (q.type === 'multi' || q.type === 'fill') submitCurrent();
    else if (q.type === 'short' || q.type === 'essay') revealCurrent();
    return;
  }
  let key = null;
  if (/^[a-eA-E]$/.test(e.key)) key = e.key.toUpperCase();
  else if (/^[1-5]$/.test(e.key)) key = 'ABCDE'[Number(e.key) - 1];
  if (!key) return;
  if (q.type === 'single' || q.type === 'multi') {
    if (key.charCodeAt(0) - 65 >= q.options.length) return;
    e.preventDefault();
    handleOption(key);
  }
});

/* ===================== 启动 ===================== */
if (typeof META !== 'undefined') {
  if (META.title) document.title = META.title;
  const t = $('#brandTitle'), seal = $('#brandSeal'), sub = $('#brandSub');
  if (t && META.title) t.textContent = META.title;
  if (seal && META.seal) seal.textContent = META.seal;
  if (sub && META.subtitle) sub.textContent = META.subtitle;
}
loadState();
setActivePaper(state.currentPaper);
renderAll();
setInterval(() => {
  const ex = getPaperState().exam;
  if (state.mode === 'exam' && !ex.submitted && ex.deadline) {
    if (Date.now() >= ex.deadline) finalizeExam(true);
    else updateTimerChip();
  }
}, 1000);

})();

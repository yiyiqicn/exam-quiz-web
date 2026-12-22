(function(){
'use strict';

/* ===================== 基础工具 ===================== */
const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
const META_ = (typeof META !== 'undefined' && META) || {};
const STORE_KEY = META_.storeKey || 'quiz-state-v1';
const EXAM_MINUTES = Number(META_.examMinutes) > 0 ? Number(META_.examMinutes) : 120;
/* 题型名称（分节 id）与作答方式（kind）解耦：文档给什么题型，分节就叫什么 id，kind 决定作答与判分方式 */
const LEGACY_KIND = { single:'single', multi:'multi', fill:'fill', judge:'judge', short:'subjective', essay:'subjective' };
const VALID_KINDS = ['single', 'multi', 'judge', 'fill', 'subjective'];
SECTIONS.forEach(s => {
  if (!s.kind) s.kind = LEGACY_KIND[s.id] || s.id;
  /* 兜底：数据未经校验时，未知作答方式按主观题处理，避免整题无法作答 */
  if (!VALID_KINDS.includes(s.kind)) s.kind = 'subjective';
});
const SEC_BY_ID = {};
const SEC_ORDER = {};
SECTIONS.forEach((s, i) => { SEC_BY_ID[s.id] = s; SEC_ORDER[s.id] = i; });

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
function shuffle(arr){
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
  }
  return arr;
}

/* ===================== 题库 =====================
 * 题库来源：
 *   1) BANK（新格式）：所有题目平铺在一个数组里，每题带唯一 id 与 type（= 题型 id）；
 *   2) 旧格式 PAPERS：多套卷平铺合并成题库，题库 id = "<卷 id>-<题号>"（兼容已有数据与旧进度）。
 * 练习模式直接面向整个题库；模拟考试按 SECTIONS 的题型结构从题库抽题组卷。
 */
const BANK_QS = [];
const BANK_MAP = new Map();
const SEC_QS = {};
let BANK_IDS = [];
SECTIONS.forEach(s => { SEC_QS[s.id] = []; });

function legacySecOf(q){
  for (const s of SECTIONS) if (q.id >= s.from && q.id <= s.to) return s;
  return null;
}
function normalizeQuestion(raw, sec, qid, src){
  const q = Object.assign({}, raw);
  q.qid = String(qid);
  q.sec = sec.id;
  q.secKind = sec.kind;
  q.points = Number(sec.per);
  q.src = src || '';
  if (sec.kind === 'judge') {
    q.judge = true;
    q.options = ['正确', '错误'];
    const ans = raw.answer;
    q.answer = (ans === true || ans === 'T' || ans === 't' || ans === 'A' || ans === '√' || ans === '对' || ans === '正确') ? 'A' : 'B';
    q.type = 'single';
  } else if (sec.kind === 'subjective') {
    q.type = 'short';
  } else {
    q.type = sec.kind;
  }
  return q;
}
(function buildBank(){
  const raw = [];
  if (typeof BANK !== 'undefined' && Array.isArray(BANK) && BANK.length) {
    BANK.forEach((q, i) => {
      if (!q || typeof q !== 'object') return;
      const sec = SEC_BY_ID[q.type] || SEC_BY_ID[q.sec];
      if (!sec) return;
      const qid = q.id != null && String(q.id).trim() !== '' ? String(q.id) : 'b' + (i + 1);
      raw.push({ q, sec, qid, src: typeof q.source === 'string' ? q.source : '' });
    });
  } else {
    const papers = (typeof PAPERS !== 'undefined' && Array.isArray(PAPERS)) ? PAPERS : [];
    papers.forEach(p => {
      (p && Array.isArray(p.questions) ? p.questions : []).forEach(q => {
        if (!q || typeof q !== 'object') return;
        const sec = legacySecOf(q);
        if (!sec) return;
        raw.push({ q, sec, qid: String(p.id) + '-' + q.id, src: p.name || p.id, srcPaper: String(p.id), srcNo: Number(q.id) });
      });
    });
  }
  /* 按题型分组排列：同一题型的题目在题库中连续，练习模式按题型浏览更自然 */
  raw.sort((a, b) => SEC_ORDER[a.sec.id] - SEC_ORDER[b.sec.id]);
  raw.forEach(({ q, sec, qid, src, srcPaper, srcNo }) => {
    const nq = normalizeQuestion(q, sec, qid, src);
    if (srcPaper) { nq.srcPaper = srcPaper; nq.srcNo = srcNo; }
    if (BANK_MAP.has(nq.qid)) return; /* 重复 id 只保留先出现的（校验器会拦截） */
    BANK_QS.push(nq);
    BANK_MAP.set(nq.qid, nq);
    SEC_QS[sec.id].push(nq);
  });
  SECTIONS.forEach(sec => {
    const list = SEC_QS[sec.id];
    list.forEach((q, i) => { q.secIndex = i + 1; q.secCount = list.length; });
  });
  BANK_QS.forEach((q, i) => { q.bankIndex = i + 1; });
  BANK_IDS = BANK_QS.map(q => q.qid);
})();

/* 组卷蓝图：每种题型抽多少题、每题多少分，全部来自 SECTIONS */
function blueprint(){
  return SECTIONS.map(sec => {
    const count = sec.to - sec.from + 1;
    const available = (SEC_QS[sec.id] || []).length;
    return {
      sec: sec.id, name: sec.name, short: sec.short, kind: sec.kind,
      count, per: Number(sec.per), points: count * Number(sec.per),
      available, enough: available >= count, from: sec.from, to: sec.to
    };
  });
}
function blueprintTotals(){
  const bp = blueprint();
  return {
    bp,
    count: bp.reduce((a, x) => a + x.count, 0),
    points: bp.reduce((a, x) => a + x.points, 0),
    enough: bp.every(x => x.enough)
  };
}

/* ===================== 状态（练习与考试完全隔离） ===================== */
function defaultPractice(){
  return { answers: {}, current: BANK_IDS[0] || null, filter: 'all' };
}
function defaultExam(){
  return { paper: null, answers: {}, current: null, startedAt: null, deadline: null, submitted: false, submittedAt: null };
}
function defaultState(){
  return { version: 3, mode: 'practice', practice: defaultPractice(), exam: defaultExam() };
}
let state = defaultState();

function sanitizeAnswer(a){
  if (!a || typeof a !== 'object') return null;
  return {
    value: a.value === undefined ? null : a.value,
    submitted: !!a.submitted,
    correct: a.correct === undefined ? null : a.correct,
    score: Number(a.score) || 0,
    grade: a.grade || null,
    blankOk: Array.isArray(a.blankOk) ? a.blankOk : null
  };
}
function sanitizePaper(p){
  if (!p || typeof p !== 'object' || !Array.isArray(p.items) || !p.items.length) return null;
  const seen = new Set();
  const items = [];
  for (const it of p.items) {
    if (!it || typeof it !== 'object') return null;
    const q = BANK_MAP.get(String(it.qid));
    if (!q || seen.has(q.qid)) return null;
    seen.add(q.qid);
    items.push({ no: Number(it.no) || items.length + 1, qid: q.qid, sec: q.sec, points: Number(it.points) > 0 ? Number(it.points) : q.points });
  }
  items.sort((a, b) => a.no - b.no);
  items.forEach((it, i) => { it.no = i + 1; });
  return {
    id: String(p.id || ('e' + (Number(p.createdAt) || Date.now()))),
    createdAt: Number(p.createdAt) || Date.now(),
    minutes: Number(p.minutes) > 0 ? Number(p.minutes) : EXAM_MINUTES,
    items,
    totalPoints: items.reduce((a, it) => a + it.points, 0)
  };
}

function loadState(){
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return;
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== 'object') return;

    if (obj.version === 3) {
      const d = defaultState();
      d.mode = obj.mode === 'exam' ? 'exam' : 'practice';
      const pr = obj.practice && typeof obj.practice === 'object' ? obj.practice : {};
      d.practice.filter = ['all', 'wrong', 'unanswered'].includes(pr.filter) ? pr.filter : 'all';
      if (pr.answers && typeof pr.answers === 'object') {
        Object.keys(pr.answers).forEach(k => {
          const a = sanitizeAnswer(pr.answers[k]);
          if (a) d.practice.answers[String(k)] = a;
        });
      }
      d.practice.current = pr.current != null && BANK_MAP.has(String(pr.current)) ? String(pr.current) : (BANK_IDS[0] || null);
      const ex = obj.exam && typeof obj.exam === 'object' ? obj.exam : {};
      const paper = sanitizePaper(ex.paper);
      if (paper) {
        d.exam.paper = paper;
        d.exam.startedAt = Number(ex.startedAt) || null;
        d.exam.deadline = Number(ex.deadline) || null;
        d.exam.submitted = !!ex.submitted;
        d.exam.submittedAt = Number(ex.submittedAt) || null;
        if (ex.answers && typeof ex.answers === 'object') {
          Object.keys(ex.answers).forEach(k => {
            if (!paper.items.some(it => it.qid === String(k))) return;
            const a = sanitizeAnswer(ex.answers[k]);
            if (a) d.exam.answers[String(k)] = a;
          });
        }
        d.exam.current = ex.current != null && paper.items.some(it => it.qid === String(ex.current)) ? String(ex.current) : paper.items[0].qid;
      }
      state = d;
      return;
    }

    if (obj.version === 2 || obj.version === 1) {
      /* 旧版状态迁移：练习作答合并进题库；当前试卷的考试记录转为一份已生成的试卷快照 */
      const v2 = obj.version === 1
        ? { currentPaper: 'p1', mode: obj.mode, filter: obj.filter, papers: { p1: { practice: obj.practice || {}, exam: obj.exam || {} } } }
        : obj;
      const d = defaultState();
      d.mode = v2.mode === 'exam' ? 'exam' : 'practice';
      d.practice.filter = ['all', 'wrong', 'unanswered'].includes(v2.filter) ? v2.filter : 'all';
      const oldPapers = v2.papers && typeof v2.papers === 'object' ? v2.papers : {};
      Object.keys(oldPapers).forEach(pid => {
        const ps = oldPapers[pid];
        if (!ps || typeof ps !== 'object') return;
        const pAns = ps.practice && ps.practice.answers && typeof ps.practice.answers === 'object' ? ps.practice.answers : {};
        Object.keys(pAns).forEach(oid => {
          const qid = pid + '-' + oid;
          if (!BANK_MAP.has(qid)) return;
          const a = sanitizeAnswer(pAns[oid]);
          if (a) d.practice.answers[qid] = a;
        });
      });
      const cp = String(v2.currentPaper || '');
      const oldCp = oldPapers[cp] && typeof oldPapers[cp] === 'object' ? oldPapers[cp] : {};
      const oldCur = oldCp.practice && oldCp.practice.current != null ? cp + '-' + oldCp.practice.current : null;
      d.practice.current = oldCur && BANK_MAP.has(oldCur)
        ? oldCur
        : (BANK_IDS.find(id => d.practice.answers[id] && !d.practice.answers[id].submitted) || BANK_IDS[0] || null);
      const oldExam = oldCp.exam;
      if (oldExam && typeof oldExam === 'object' && oldExam.startedAt) {
        const paperQs = BANK_QS.filter(q => q.srcPaper === cp).sort((a, b) => a.srcNo - b.srcNo);
        if (paperQs.length) {
          const items = paperQs.map((q, i) => ({ no: i + 1, qid: q.qid, sec: q.sec, points: q.points }));
          const paper = { id: 'legacy-' + cp, createdAt: Number(oldExam.startedAt) || Date.now(), minutes: EXAM_MINUTES, items, totalPoints: items.reduce((a, it) => a + it.points, 0) };
          d.exam.paper = paper;
          d.exam.startedAt = Number(oldExam.startedAt) || null;
          d.exam.deadline = Number(oldExam.deadline) || null;
          d.exam.submitted = !!oldExam.submitted;
          d.exam.submittedAt = Number(oldExam.submittedAt) || null;
          if (oldExam.answers && typeof oldExam.answers === 'object') {
            Object.keys(oldExam.answers).forEach(oid => {
              const qid = cp + '-' + oid;
              if (!paper.items.some(it => it.qid === qid)) return;
              const a = sanitizeAnswer(oldExam.answers[oid]);
              if (a) d.exam.answers[qid] = a;
            });
          }
          const oc = oldExam.current != null ? cp + '-' + oldExam.current : null;
          d.exam.current = oc && paper.items.some(it => it.qid === oc) ? oc : paper.items[0].qid;
        }
      }
      state = d;
      save();
      return;
    }
  } catch (e) { state = defaultState(); }
}
function save(){
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {}
}

/* ===================== 作答存取 ===================== */
function getStore(){ return state.mode === 'exam' ? state.exam : state.practice; }
function isExamActive(){ return state.mode === 'exam' && !!state.exam.paper && !state.exam.submitted; }
function currentQ(){
  const store = getStore();
  const id = store.current;
  if (id == null) return null;
  if (state.mode === 'exam') {
    const p = state.exam.paper;
    if (!p || !p.items.some(it => it.qid === id)) return null;
  }
  return BANK_MAP.get(id) || null;
}
function getExamItem(qid){
  const p = state.exam.paper;
  if (!p) return null;
  for (const it of p.items) if (it.qid === qid) return it;
  return null;
}
function examItemsOfSec(secId){
  const p = state.exam.paper;
  if (!p) return [];
  return p.items.filter(it => it.sec === secId);
}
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
  if (isExamActive()) return hasValue(q, a);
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
  const examMode = state.mode === 'exam';
  const paper = state.exam.paper;
  const res = {
    answered: 0, objAns: 0, objCor: 0, score: 0, wrong: 0, partial: 0, pending: 0,
    total: 0, maxScore: 0, bySec: {}, accuracy: null,
    examActive: isExamActive(), examSubmitted: examMode && !!paper && state.exam.submitted,
    hasPaper: !!paper, mode: state.mode
  };
  SECTIONS.forEach(s => {
    res.bySec[s.id] = { answered: 0, correct: 0, score: 0, total: 0, points: 0, available: (SEC_QS[s.id] || []).length };
  });
  if (examMode && !paper) {
    /* 尚未组卷：按蓝图展示每种题型的计划题量与分值 */
    SECTIONS.forEach(s => {
      const need = s.to - s.from + 1, pts = need * Number(s.per);
      res.bySec[s.id].total = need;
      res.bySec[s.id].points = pts;
      res.total += need;
      res.maxScore += pts;
    });
    res.blueprintOnly = true;
    return res;
  }
  const list = [];
  if (examMode) {
    paper.items.forEach(it => {
      const q = BANK_MAP.get(it.qid);
      if (q) list.push({ q, points: it.points, sec: it.sec });
    });
  } else {
    BANK_QS.forEach(q => list.push({ q, points: q.points, sec: q.sec }));
  }
  list.forEach(({ q, points, sec }) => {
    const b = res.bySec[sec] || (res.bySec[sec] = { answered: 0, correct: 0, score: 0, total: 0, points: 0, available: 0 });
    b.total++; b.points += points; res.total++; res.maxScore += points;
    const a = store.answers[q.qid];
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
  if (state.mode === 'exam') {
    const p = state.exam.paper;
    return p ? p.items.map(it => it.qid) : [];
  }
  const store = state.practice;
  if (store.filter === 'wrong') return BANK_IDS.filter(id => needsReview(BANK_MAP.get(id), store.answers[id]));
  if (store.filter === 'unanswered') return BANK_IDS.filter(id => !isDone(BANK_MAP.get(id), store.answers[id]));
  return BANK_IDS.slice();
}

/* ===================== 渲染：顶部 ===================== */
function renderTop(){
  const s = computeStats();
  $$('.mode-switch button').forEach(b => {
    const on = b.dataset.mode === state.mode;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  let html = '';
  if (state.mode === 'practice') {
    html += `<span class="chip"><i>已练</i><b>${s.answered}/${s.total}</b></span>`;
    html += `<span class="chip"><i>正确率</i><b>${s.accuracy == null ? '—' : s.accuracy + '%'}</b></span>`;
    html += `<span class="chip"><i>待巩固</i><b>${s.wrong + s.partial}</b></span>`;
  } else if (!state.exam.paper) {
    const bt = blueprintTotals();
    html += `<span class="chip"><i>题库</i><b>${BANK_QS.length}</b></span>`;
    html += `<span class="chip"><i>本卷</i><b>${bt.count} 题 / ${fmt(bt.points)} 分</b></span>`;
  } else if (isExamActive()) {
    html += `<span class="chip"><i>已答</i><b>${s.answered}/${s.total}</b></span>`;
  } else {
    html += `<span class="chip"><i>得分</i><b>${fmt(s.score)}/${fmt(s.maxScore)}</b></span>`;
    html += `<span class="chip"><i>正确率</i><b>${s.accuracy == null ? '—' : s.accuracy + '%'}</b></span>`;
  }
  el.statChips.innerHTML = html;
}

/* ===================== 渲染：侧栏 ===================== */
function renderSidebar(){
  const s = computeStats();
  const store = getStore();
  const examMode = state.mode === 'exam';
  const paper = state.exam.paper;
  const examActive = s.examActive;
  const examSubmitted = examMode && !!paper && state.exam.submitted;
  const C = 2 * Math.PI * 34;

  let ratio = 0, ringMain = '0', ringSub = '', kicker = '', sub = '', barPct = 0, meta = '';
  if (examMode && !paper) {
    const bt = blueprintTotals();
    ratio = 0; ringMain = '—'; ringSub = '等待组卷';
    kicker = '模拟考试 · 等待组卷';
    sub = `本卷 ${bt.count} 题 · ${fmt(bt.points)} 分`;
    barPct = 0;
    meta = `题库共 ${BANK_QS.length} 题，点击“开始组卷并考试”抽题生成试卷`;
  } else if (examActive) {
    ratio = s.total ? s.answered / s.total : 0;
    ringMain = String(s.answered); ringSub = `已答 / ${s.total}`;
    kicker = '模拟考试 · 考试进度';
    sub = `已答 ${s.answered} / ${s.total} 题`;
    barPct = s.total ? s.answered / s.total * 100 : 0;
    meta = '交卷前不显示正误与解析';
  } else if (examSubmitted) {
    ratio = s.maxScore ? s.score / s.maxScore : 0;
    ringMain = fmt(s.score); ringSub = `得分 / ${fmt(s.maxScore)}`;
    kicker = '模拟考试 · 考试得分';
    sub = `已答 ${s.answered} / ${s.total} 题`;
    barPct = s.total ? s.answered / s.total * 100 : 0;
    meta = `客观题正确率 ${s.accuracy == null ? '—' : s.accuracy + '%'}`;
    if (s.wrong) meta += ` · 错题 ${s.wrong}`;
    if (s.partial) meta += ` · 部分 ${s.partial}`;
    if (s.pending) meta += ` · 待自评 ${s.pending}`;
  } else {
    ratio = s.total ? s.answered / s.total : 0;
    ringMain = String(s.answered); ringSub = `已练 / ${s.total}`;
    kicker = '练习模式 · 题库';
    sub = `已练 ${s.answered} / ${s.total} 题`;
    barPct = s.total ? s.answered / s.total * 100 : 0;
    if (s.answered === 0) meta = '题库自由浏览，尚未开始作答';
    else {
      meta = `客观题正确率 ${s.accuracy == null ? '—' : s.accuracy + '%'}`;
      if (s.wrong) meta += ` · 错题 ${s.wrong}`;
      if (s.partial) meta += ` · 部分 ${s.partial}`;
      if (s.pending) meta += ` · 待自评 ${s.pending}`;
    }
  }
  el.ringBar.style.strokeDashoffset = String(C * (1 - Math.max(0, Math.min(1, ratio))));
  el.ringScore.textContent = ringMain;
  el.ringSub.textContent = ringSub;
  el.pKicker.textContent = kicker;
  el.pSub.textContent = sub;
  el.pBar.style.width = barPct + '%';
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
  const filterActive = !examMode && state.practice.filter !== 'all';
  let palHtml;
  if (examMode && !paper) {
    palHtml = `<div class="pal-empty">开始组卷后生成本卷答题卡</div>`;
  } else if (examMode) {
    palHtml = SECTIONS.map(sec => {
      const items = examItemsOfSec(sec.id);
      const btns = [];
      items.forEach(it => {
        const q = BANK_MAP.get(it.qid);
        if (!q) return;
        const a = store.answers[it.qid];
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
        if (store.current === it.qid) cls += ' is-current';
        btns.push(`<button type="button" class="${cls}" data-goto="${escapeAttr(it.qid)}" title="第 ${it.no} 题" aria-label="第 ${it.no} 题">${it.no}</button>`);
      });
      const range = items.length ? `${items[0].no}–${items[items.length - 1].no}` : '—';
      return `<div class="pal-group" style="--sec:${sec.color}">
        <div class="pal-label"><span><i></i>${sec.short} · ${fmt(sec.per)} 分</span><span>${range}</span></div>
        <div class="pal-grid">${btns.join('')}</div>
      </div>`;
    }).join('');
  } else {
    palHtml = SECTIONS.map(sec => {
      const qs = SEC_QS[sec.id] || [];
      const btns = [];
      qs.forEach(q => {
        const a = store.answers[q.qid];
        let cls = 'pal-btn';
        if (a && a.submitted) {
          if (q.type === 'short' || q.type === 'essay') {
            cls += a.grade === 'full' ? ' is-correct' : a.grade === 'half' ? ' is-partial' : a.grade === 'none' ? ' is-wrong' : ' is-pending';
          } else {
            cls += a.correct ? ' is-correct' : (isPartial(q, a) ? ' is-partial' : ' is-wrong');
          }
        }
        if (filterActive && !visible.has(q.qid)) cls += ' is-dim';
        if (store.current === q.qid) cls += ' is-current';
        btns.push(`<button type="button" class="${cls}" data-goto="${escapeAttr(q.qid)}" title="${escapeAttr(sec.name)} 第 ${q.secIndex} 题" aria-label="${escapeAttr(sec.name)} 第 ${q.secIndex} 题">${q.secIndex}</button>`);
      });
      return `<div class="pal-group" style="--sec:${sec.color}">
        <div class="pal-label"><span><i></i>${sec.short} · ${fmt(sec.per)} 分</span><span>${qs.length} 题</span></div>
        <div class="pal-grid">${btns.join('')}</div>
      </div>`;
    }).join('');
  }
  el.palette.innerHTML = palHtml;

  if (examMode && !paper) {
    el.legend.innerHTML = '';
  } else if (examActive) {
    el.legend.innerHTML = `<span><i class="lg-done"></i>已答</span><span><i></i>未答</span>`;
  } else {
    el.legend.innerHTML = `<span><i class="lg-ok"></i>答对</span><span><i class="lg-bad"></i>答错</span><span><i class="lg-part"></i>部分掌握</span><span><i class="lg-pend"></i>待自评</span><span><i></i>未答</span>`;
  }
  $$('#filterChips button').forEach(b => b.classList.toggle('is-active', b.dataset.filter === state.practice.filter));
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
      <span class="action-hint">每空 1 分，共 ${fmt(q.points)} 分；全部填完后提交。</span>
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
      html += resultHTML(kind, `自评：${label}`, '', `${fmt(a.score)} / ${fmt(q.points)} 分`);
    }
    const draft = typeof a.value === 'string' ? a.value.trim() : '';
    if (draft) html += `<div class="my-draft" style="margin-top:12px"><b>我的作答</b>${escapeHTML(draft)}</div>`;
    html += `<div class="analysis">
      <div class="analysis-head"><span class="a-tag">参考答案</span><span class="kp">${q.knowledge || ''}</span></div>
      <div class="model-body">${q.model}</div>
      <div class="rubric"><h5>评分要点 · 满分 ${fmt(q.points)} 分</h5><ul>${q.rubric.map(r => `<li><span class="pts">${r.s}</span><span>${r.p}</span></li>`).join('')}</ul></div>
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
    else banner = resultHTML('bad', '回答错误', `答对 ${n} 空，得 ${fmt(a.score)} 分`, `${fmt(a.score)} / ${fmt(q.points)} 分`);
  } else if (a.correct) {
    banner = resultHTML('ok', '回答正确', '', `+${fmt(q.points)} 分`);
  } else {
    const your = q.type === 'single' ? (a.value ? optText(a.value) : '未作答') : (Array.isArray(a.value) && a.value.length ? a.value.slice().sort().join('、') : '未作答');
    banner = resultHTML('bad', '回答错误', `你的答案：${your}　·　正确答案：${correctAns}`, `0 / ${fmt(q.points)} 分`);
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
      <div class="analysis-head"><span class="a-tag">解析</span><span class="kp">${q.knowledge || ''}</span></div>
      <p>${q.analysis}</p>
      ${q.tip ? `<div class="tip"><b>易错提醒</b>${q.tip}</div>` : ''}
    </div>
  </div>`;
}

function questionHTML(q){
  const sec = SEC_BY_ID[q.sec] || SECTIONS[0];
  const store = getStore();
  const examMode = state.mode === 'exam';
  const examActive = isExamActive();
  const a = store.answers[q.qid] || {};
  const submitted = !!a.submitted && !examActive;

  let indexText;
  if (examMode) {
    const item = getExamItem(q.qid);
    const items = examItemsOfSec(sec.id);
    const idx = item ? items.findIndex(it => it.qid === q.qid) + 1 : 1;
    indexText = item ? `第 ${item.no} 题 · 本类 ${idx}/${items.length}` : `本类 ${idx}/${items.length}`;
  } else {
    indexText = `题库 · ${sec.short} 第 ${q.secIndex}/${q.secCount} 题`;
  }

  let html = `<div class="q-inner">
    <div class="q-top">
      <span class="q-sec"><i></i>${sec.name}</span>
      <span class="q-index">${indexText}</span>
      <span class="q-points"><b>${fmt(q.points)}</b> 分</span>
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
  let title = '题库暂无题目', text = '请检查题库数据是否完整。';
  if (state.mode === 'practice' && state.practice.filter === 'wrong') {
    title = '暂无错题';
    text = '当前还没有答错或自评未掌握的题目，继续保持。';
  } else if (state.mode === 'practice' && state.practice.filter === 'unanswered') {
    title = '题库已全部练完';
    text = '可以切换到“错题”回顾，或重置练习记录后重新练习。';
  }
  return `<div class="empty-card">
    <div class="empty-mark">${META_.seal || '题'}</div>
    <h2>${title}</h2>
    <p>${text}</p>
    <button type="button" class="btn primary" data-act="show-all">查看全部题目</button>
  </div>`;
}

/* ===================== 渲染：模拟考试组卷界面 ===================== */
function examSetupHTML(){
  const bt = blueprintTotals();
  const rows = bt.bp.map(x => `<tr>
      <td>${x.name}</td>
      <td><b>${x.available}</b> 题</td>
      <td><b>${x.count}</b> 题</td>
      <td><b>${fmt(x.per)}</b> 分</td>
      <td><b>${fmt(x.points)}</b> 分</td>
    </tr>`).join('');
  const lack = bt.bp.filter(x => !x.enough);
  const warn = lack.length
    ? `<div class="notice setup-warn"><span>题库题量不足，无法组卷：${lack.map(x => `${x.name}需要 ${x.count} 题，题库仅有 ${x.available} 题`).join('；')}。</span></div>`
    : '';
  return `<div class="q-inner exam-setup">
    <div class="q-top">
      <span class="q-sec"><i></i>模拟考试 · 组卷</span>
      <span class="q-index">从题库抽题生成试卷</span>
      <span class="q-points"><b>${bt.count}</b> 题 · <b>${fmt(bt.points)}</b> 分</span>
    </div>
    <h2 class="setup-title">从题库选题组卷，生成一套模拟试卷</h2>
    <p class="setup-lead">模拟考试是专门的出题环节：按题型结构从题库 <b>${BANK_QS.length}</b> 道题中随机抽题，现场生成一套 <b>${bt.count}</b> 题、满分 <b>${fmt(bt.points)}</b> 分的新试卷，限时 <b>${EXAM_MINUTES}</b> 分钟。练习模式下的作答与进度不受影响。</p>
    <table class="help-table setup-table"><thead><tr><th>题型</th><th>题库题量</th><th>本卷抽题</th><th>每题</th><th>合计</th></tr></thead><tbody>${rows}</tbody></table>
    ${warn}
    <div class="setup-rules">
      <span>交卷前不显示答案与解析，可随时修改作答</span>
      <span>交卷后客观题自动评分，主观题对照参考答案自评</span>
      <span>每次重新组卷都会重新抽题，生成不同的试卷</span>
    </div>
    <div class="setup-actions">
      <button type="button" class="btn accent" data-act="start-exam" ${bt.enough ? '' : 'disabled'}>开始组卷并考试</button>
      <span class="action-hint">${bt.enough ? '点击后立即从题库抽题生成试卷，并开始计时' : '请先补充题库题目后再组卷'}</span>
    </div>
  </div>`;
}

function renderBanner(){
  const b = el.banner;
  if (state.mode !== 'exam' || !state.exam.paper) { b.hidden = true; b.innerHTML = ''; return; }
  const ex = state.exam, p = ex.paper;
  b.hidden = false;
  if (!ex.submitted) {
    b.className = 'exam-banner live';
    b.innerHTML = `${icon('clock')}<span class="grow"><b>模拟考试进行中</b> · 本卷由题库随机抽取 ${p.items.length} 题组卷生成，限时 ${p.minutes} 分钟；交卷前不显示答案与解析，可随时修改作答。</span><button type="button" class="btn danger sm" data-act="submit-exam">交卷</button>`;
  } else {
    b.className = 'exam-banner done';
    b.innerHTML = `${icon('flag')}<span class="grow"><b>考试已交卷</b> · 可逐题查看解析，并为主观题自评得分。</span><button type="button" class="btn ghost sm" data-act="open-report">查看成绩单</button>`;
  }
}

function renderNav(visible, q){
  const idx = q ? visible.indexOf(q.qid) : -1;
  el.btnPrev.disabled = idx <= 0;
  let label = '下一题', cls = 'nav-btn primary', disabled = false;
  if (!q) { disabled = true; }
  else if (state.mode === 'exam') {
    if (isExamActive() && idx === visible.length - 1) { label = '交卷'; cls = 'nav-btn exam-finish'; }
    else if (idx === visible.length - 1) { label = '已到末尾'; disabled = true; }
  } else if (idx === visible.length - 1) {
    label = '已是最后一题'; disabled = true;
  }
  el.btnNext.className = cls;
  el.btnNext.disabled = disabled;
  el.btnNext.innerHTML = `${label} ${icon('right')}`;
}

function normalizeCurrent(){
  if (state.mode === 'exam') {
    const p = state.exam.paper;
    if (!p) { state.exam.current = null; return []; }
    const visible = p.items.map(it => it.qid);
    if (!visible.includes(state.exam.current)) { state.exam.current = visible[0]; save(); }
    return visible;
  }
  const visible = getVisibleIds();
  const store = state.practice;
  if (visible.length) {
    if (!visible.includes(store.current)) { store.current = visible[0]; save(); }
  } else if (store.current !== null) {
    store.current = null;
    save();
  }
  return visible;
}

function renderStage(){
  if (state.mode === 'exam' && !state.exam.paper) {
    el.qCard.style.setProperty('--sec', '#1F5C4F');
    el.qCard.style.setProperty('--sec-soft', '#E2EEE8');
    el.qCard.innerHTML = examSetupHTML();
    renderNav([], null);
    return;
  }
  const store = getStore();
  const visible = normalizeCurrent();
  renderBanner();
  const q = currentQ();
  if (!q) {
    el.qCard.removeAttribute('style');
    el.qCard.innerHTML = emptyHTML();
  } else {
    const sec = SEC_BY_ID[q.sec] || SECTIONS[0];
    el.qCard.style.setProperty('--sec', sec.color);
    el.qCard.style.setProperty('--sec-soft', sec.soft);
    el.qCard.innerHTML = questionHTML(q);
  }
  renderNav(visible, q);
}

function renderPaperBar(){
  const bar = el.paperBar;
  if (!bar) return;
  bar.hidden = false;
  if (state.mode === 'practice') {
    const s = computeStats();
    bar.className = 'ctx-bar bank';
    bar.innerHTML = `<span class="ctx-tag">题库</span><span class="ctx-main">共 <b>${BANK_QS.length}</b> 题 · ${SECTIONS.length} 种题型</span><span class="ctx-note">自由浏览与练习 · 已练 ${s.answered}/${s.total} 题</span>`;
    return;
  }
  const ex = state.exam, p = ex.paper;
  if (!p) {
    const bt = blueprintTotals();
    bar.className = 'ctx-bar exam';
    bar.innerHTML = `<span class="ctx-tag">模拟考试</span><span class="ctx-main">按题型结构从题库抽题组卷</span><span class="ctx-note">题库 ${BANK_QS.length} 题 · 本卷 ${bt.count} 题 / ${fmt(bt.points)} 分</span>`;
    return;
  }
  if (!ex.submitted) {
    bar.className = 'ctx-bar exam live';
    bar.innerHTML = `<span class="ctx-tag">模拟试卷</span><span class="ctx-main"><b>${p.items.length}</b> 题 · 满分 <b>${fmt(p.totalPoints)}</b> 分 · 限时 ${p.minutes} 分钟</span><span class="ctx-note">组卷于 ${fmtTime(p.createdAt)}</span>`;
  } else {
    bar.className = 'ctx-bar exam done';
    bar.innerHTML = `<span class="ctx-tag">模拟试卷</span><span class="ctx-main"><b>${p.items.length}</b> 题 · 满分 <b>${fmt(p.totalPoints)}</b> 分</span><span class="ctx-note">已交卷 · ${fmtTime(ex.submittedAt)}</span>`;
  }
}

function renderAll(){
  const setup = state.mode === 'exam' && !state.exam.paper;
  document.body.classList.toggle('exam-live', isExamActive());
  document.body.classList.toggle('exam-mode', state.mode === 'exam');
  document.body.classList.toggle('exam-setup-mode', setup);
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
  if (state.mode !== 'exam' || !state.exam.paper) { chip.hidden = true; chip.innerHTML = ''; return; }
  const ex = state.exam;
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
  const a = ensureAnswer(q.qid);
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
  const a = ensureAnswer(q.qid);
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
  if (state.mode !== 'practice') return;
  const a = ensureAnswer(q.qid);
  if (a.submitted) return;
  a.submitted = true; a.correct = null; a.score = 0; a.grade = null;
  save(); renderAll();
}

function redoCurrent(){
  const q = currentQ(); if (!q) return;
  if (state.mode !== 'practice') return;
  delete state.practice.answers[q.qid];
  state.practice.filter = 'all';
  save();
  renderAll();
  toast('已清除本题作答，可以重新练习');
}

function gradeCurrent(g){
  const q = currentQ(); if (!q) return;
  if (q.type !== 'short' && q.type !== 'essay') return;
  const a = ensureAnswer(q.qid);
  if (!a.submitted) return;
  a.grade = g;
  a.correct = g === 'full';
  a.score = g === 'full' ? q.points : g === 'half' ? q.points / 2 : 0;
  save(); renderAll();
}

/* ===================== 导航 ===================== */
function closeSidebar(){ document.body.classList.remove('sidebar-open'); }

function goTo(id){
  id = String(id);
  if (!BANK_MAP.has(id)) return;
  if (state.mode === 'exam') {
    const p = state.exam.paper;
    if (!p || !p.items.some(it => it.qid === id)) return;
    state.exam.current = id;
  } else {
    state.practice.current = id;
  }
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
  if (state.mode === 'exam' && state.exam.paper && !state.exam.submitted) { confirmSubmitExam(); return; }
  toast('已经是最后一题');
}

/* ===================== 模式切换与组卷 ===================== */
function switchMode(mode){
  if (mode !== 'practice' && mode !== 'exam') return;
  if (mode === state.mode) return;
  state.mode = mode;
  save(); closeSidebar(); renderAll();
  if (mode === 'exam') {
    if (!state.exam.paper) toast('模拟考试：按题型结构从题库抽题组卷');
    else if (!state.exam.submitted) toast('继续模拟考试');
    else toast('已进入考试回顾，可查看解析或重新组卷');
  } else {
    toast('已切换到练习模式（题库）');
  }
}

/* 组卷：按 SECTIONS 的题型结构，从题库各题型中随机抽题，生成一份独立试卷快照 */
function assembleExamPaper(){
  const items = [];
  const problems = [];
  let no = 0;
  for (const sec of SECTIONS) {
    const need = sec.to - sec.from + 1;
    const pool = (SEC_QS[sec.id] || []).slice();
    if (pool.length < need) { problems.push(`${sec.name}需要 ${need} 题，题库仅有 ${pool.length} 题`); continue; }
    shuffle(pool);
    const picked = pool.slice(0, need).sort((a, b) => a.secIndex - b.secIndex);
    picked.forEach(q => {
      no++;
      items.push({ no, qid: q.qid, sec: sec.id, points: Number(sec.per) });
    });
  }
  if (problems.length) return { error: problems };
  if (!items.length) return { error: ['题库为空，无法组卷'] };
  return {
    paper: {
      id: 'e' + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36),
      createdAt: Date.now(),
      minutes: EXAM_MINUTES,
      items,
      totalPoints: items.reduce((a, it) => a + it.points, 0)
    }
  };
}

function startExam(){
  const res = assembleExamPaper();
  if (res.error) { toast('无法组卷：' + res.error[0]); return; }
  const p = res.paper;
  state.exam = {
    paper: p,
    answers: {},
    current: p.items[0].qid,
    startedAt: Date.now(),
    deadline: Date.now() + p.minutes * 60000,
    submitted: false,
    submittedAt: null
  };
  state.mode = 'exam';
  save(); closeModal(); closeSidebar(); renderAll();
  toast(`已从题库抽取 ${p.items.length} 题组卷，模拟考试开始（${p.minutes} 分钟）`);
}

function finalizeExam(auto){
  const ex = state.exam;
  if (state.mode !== 'exam' || !ex.paper || ex.submitted) return;
  ex.paper.items.forEach(it => {
    const q = BANK_MAP.get(it.qid);
    if (!q) return;
    const a = ex.answers[q.qid] || (ex.answers[q.qid] = { value: null, submitted: false, correct: null, score: 0, grade: null, blankOk: null });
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
  if (state.mode === 'exam') {
    if (!state.exam.paper) { closeModal(); toast('尚未组卷，无需重置'); return; }
    state.exam = defaultExam();
    save(); closeModal(); renderAll();
    toast('已清空本次模拟考试记录，可重新组卷（练习记录不受影响）');
  } else {
    state.practice = defaultPractice();
    save(); closeModal(); renderAll();
    toast('已清空练习记录（考试记录不受影响）');
  }
}

function firstPending(){
  const ex = state.exam;
  if (!ex.paper) return null;
  for (const it of ex.paper.items) {
    const q = BANK_MAP.get(it.qid);
    const a = ex.answers[it.qid];
    if (q && a && a.submitted && (q.type === 'short' || q.type === 'essay') && !a.grade) return it.qid;
  }
  return null;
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

function confirmSubmitExam(){
  const ex = state.exam, paper = ex.paper;
  if (!paper) return;
  let unanswered = 0;
  paper.items.forEach(it => {
    const q = BANK_MAP.get(it.qid);
    if (q && !hasValue(q, ex.answers[it.qid])) unanswered++;
  });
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
  const body = isExam
    ? '将清空本次模拟考试的试卷、作答与成绩，并回到组卷界面；练习模式下的题库作答与错题记录<b>不受影响</b>。此操作不可撤销。'
    : '将清空练习模式下题库的全部作答、得分与错题记录；模拟考试的试卷与成绩<b>不受影响</b>。此操作不可撤销。';
  return `${modalHead('重置记录', '')}
  <div class="modal-body"><p>${body}</p></div>
  <div class="modal-foot">
    <button type="button" class="btn ghost" data-close>取消</button>
    <button type="button" class="btn danger" data-action="reset-confirm">确认重置</button>
  </div>`;
}

function confirmRetakeHTML(){
  const p = state.exam.paper;
  const mins = p ? p.minutes : EXAM_MINUTES;
  return `${modalHead('重新组卷', '')}
  <div class="modal-body"><p>重新组卷将清空本次模拟考试的试卷、作答与成绩，并从题库重新随机抽题生成一套新试卷，重新开始 ${mins} 分钟计时。练习记录不受影响。确定吗？</p></div>
  <div class="modal-foot">
    <button type="button" class="btn ghost" data-close>取消</button>
    <button type="button" class="btn danger" data-action="retake-confirm">重新组卷</button>
  </div>`;
}

function scoreComment(score, total){
  const pct = total ? score / total * 100 : 0;
  if (pct >= 90) return '表现优异，考点掌握扎实';
  if (pct >= 80) return '状态不错，再巩固错题';
  if (pct >= 70) return '基础较好，重点查漏补缺';
  if (pct >= 60) return '基本及格，建议回看提纲';
  return '还需加强，先过一遍考点速查';
}

function openReport(bannerText){
  const s = computeStats();
  const ex = state.exam, paper = ex.paper;
  if (!paper) return;
  const usedSec = ex.submittedAt && ex.startedAt ? Math.max(0, Math.round((ex.submittedAt - ex.startedAt) / 1000)) : 0;
  const usedMin = Math.floor(usedSec / 60), usedRest = usedSec % 60;
  const C = 2 * Math.PI * 56;
  const totalPts = paper.totalPoints;
  const ratio = Math.max(0, Math.min(1, totalPts ? s.score / totalPts : 0));
  const rows = SECTIONS.map(sec => {
    const b = s.bySec[sec.id];
    const pct = b.points ? Math.min(100, Math.round(b.score / b.points * 100)) : 0;
    return `<div class="sec-row">
      <span class="sr-dot" style="background:${sec.color}"></span>
      <span class="sr-name">${sec.name}</span>
      <span class="sr-count">${b.correct}/${b.total} 题</span>
      <span class="sr-bar"><i style="width:${pct}%;background:${sec.color}"></i></span>
      <span class="sr-score">${fmt(b.score)}<em>/${fmt(b.points)}</em></span>
    </div>`;
  }).join('');
  const wrongItems = paper.items.filter(it => {
    const q = BANK_MAP.get(it.qid);
    return q && needsReview(q, ex.answers[it.qid]);
  });
  let objPts = 0, objScore = 0;
  paper.items.forEach(it => {
    const q = BANK_MAP.get(it.qid);
    if (q && q.secKind !== 'subjective') {
      objPts += it.points;
      objScore += Number((ex.answers[it.qid] || {}).score) || 0;
    }
  });
  const subjPts = totalPts - objPts;
  const subjScore = s.score - objScore;
  let html = `${modalHead('模拟考试成绩单', (bannerText ? bannerText + ' · ' : '') + '组卷时间 ' + fmtTime(paper.createdAt) + ' · 提交时间 ' + fmtTime(ex.submittedAt))}
  <div class="report-top">
    <div class="score-ring">
      <svg viewBox="0 0 140 140" aria-hidden="true"><circle class="track" cx="70" cy="70" r="56"></circle><circle class="val" cx="70" cy="70" r="56" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - ratio)).toFixed(1)}"></circle></svg>
      <div class="score-ring-label"><b>${fmt(s.score)}</b><span>总分 ${fmt(totalPts)}</span></div>
    </div>
    <div class="report-summary">
      <h3>${scoreComment(s.score, totalPts)}</h3>
      <p>客观题 <b>${fmt(objScore)}</b> / ${fmt(objPts)} 分　·　主观题自评 <b>${fmt(subjScore)}</b> / ${fmt(subjPts)} 分</p>
      <p>用时 <b>${usedMin}</b> 分 <b>${usedRest}</b> 秒　·　答对客观题 <b>${s.objCor}</b> / ${s.objAns} 题</p>
    </div>
  </div>
  <div class="sec-rows">${rows}</div>`;
  if (s.pending > 0) {
    html += `<div class="notice"><span>还有 <b>${s.pending}</b> 道主观题尚未自评（暂按 0 分计），对照参考答案评分后总分会自动更新。</span><button type="button" class="btn accent sm" data-action="goto-pending">去自评</button></div>`;
  }
  if (wrongItems.length) {
    html += `<div class="wrong-block"><h4>错题与待巩固题目（点击查看解析）</h4><div class="w-chips">${wrongItems.map(it => `<button type="button" class="w-chip" data-goto="${escapeAttr(it.qid)}" title="第 ${it.no} 题">${it.no}</button>`).join('')}</div></div>`;
  }
  html += `<div class="modal-foot">
    <button type="button" class="btn ghost" data-action="retake-exam">重新组卷</button>
    <button type="button" class="btn primary" data-action="review-exam">查看试卷解析</button>
  </div>`;
  openModal(html, { wide: true });
}

function openHelp(){
  const bt = blueprintTotals();
  const bankLine = SECTIONS.map(s => `${s.name} ${(SEC_QS[s.id] || []).length} 题`).join('、');
  const rows = SECTIONS.map(s => {
    const rule = s.desc.replace(/^.*?分。/, '');
    const count = s.to - s.from + 1;
    return `<tr><td>${s.name}</td><td><b>${count}</b> 题</td><td><b>${fmt(s.per)}</b> 分</td><td><b>${fmt(s.points)}</b> 分</td><td>${rule}</td></tr>`;
  }).join('');
  openModal(`${modalHead('答题说明', '练习模式（题库）与模拟考试（组卷）的职责')}
  <div class="modal-body">
    <p><b>题库：</b>共 ${BANK_QS.length} 题（${bankLine}）。练习模式直接面向整个题库，可随时自由浏览、按题型跳转与筛选，不需要按试卷作答。</p>
    <table class="help-table"><thead><tr><th>题型</th><th>组卷题量</th><th>每题</th><th>合计</th><th>评分规则</th></tr></thead><tbody>${rows}</tbody></table>
    <ul class="help-list">
      <li><b>练习模式（大型题库）：</b>随时自由浏览全部题目，可按题型、错题、未答筛选，点击题号跳转；单选、判断点击选项即判分，多选、填空选好后点“提交答案”，主观题先写要点再对照参考答案三档自评；答完可“重做本题”。练习只记录每题作答，不组卷、不生成试卷。</li>
      <li><b>模拟考试（组卷出题）：</b>按上表题型结构，从题库随机抽取 ${bt.count} 题、生成满分 ${fmt(bt.points)} 分的模拟试卷，限时 ${EXAM_MINUTES} 分钟；交卷前不显示答案与解析，交卷后客观题自动评分、主观题对照参考答案自评，可查看成绩单与逐题解析；重新组卷会重新抽题生成新试卷。</li>
      <li><b>互不干扰：</b>练习作答与考试答卷分开保存，练习中重做或重置不会影响考试，重新组卷或清空考试也不会影响练习进度。</li>
      <li><b>答题卡：</b>绿底为答对，红底为答错，黄底为部分掌握，虚线为待自评，深色为考试中已答；练习模式可按“错题 / 未答”筛选（“错题”含部分掌握）。</li>
      <li><b>快捷键：</b><kbd>A</kbd>–<kbd>E</kbd> 或 <kbd>1</kbd>–<kbd>5</kbd> 选择选项，<kbd>Enter</kbd> 提交 / 下一题，<kbd>←</kbd> <kbd>→</kbd> 切换题目。</li>
      <li><b>记录保存：</b>练习进度与考试记录自动保存在本机浏览器中，刷新或关闭页面后仍可继续。</li>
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
  if (actBtn.dataset.act === 'show-all') {
    if (state.mode === 'practice') state.practice.filter = 'all';
    save();
    if (BANK_IDS.length) goTo(BANK_IDS[0]);
    return;
  }
  if (actBtn.dataset.act === 'redo') { redoCurrent(); return; }
  if (actBtn.dataset.act === 'start-exam') { startExam(); return; }
});

el.qCard.addEventListener('input', e => {
  const t = e.target;
  if (t.classList.contains('blank-input')) {
    const q = currentQ(); if (!q || q.type !== 'fill') return;
    const a = ensureAnswer(q.qid);
    const i = Number(t.dataset.blank);
    if (!Array.isArray(a.value)) a.value = q.answer.map(() => '');
    a.value[i] = t.value;
    save();
    const btn = $('#btnSubmit');
    if (btn) btn.disabled = !allBlanksFilled(q, a);
    if (isExamActive()) { renderTop(); renderSidebar(); }
  } else if (t.classList.contains('draft')) {
    const q = currentQ(); if (!q) return;
    const a = ensureAnswer(q.qid);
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

el.palette.addEventListener('click', e => {
  const b = e.target.closest('[data-goto]');
  if (!b) return;
  if (state.mode === 'practice') state.practice.filter = 'all';
  goTo(b.dataset.goto);
});

el.sectionNav.addEventListener('click', e => {
  const b = e.target.closest('[data-sec]');
  if (!b) return;
  const sec = SEC_BY_ID[b.dataset.sec];
  if (!sec) return;
  if (state.mode === 'exam') {
    if (!state.exam.paper) { toast('请先开始组卷考试'); return; }
    const items = examItemsOfSec(sec.id);
    if (items.length) goTo(items[0].qid);
    return;
  }
  const qs = SEC_QS[sec.id] || [];
  if (!qs.length) return;
  state.practice.filter = 'all';
  goTo(qs[0].qid);
});

el.filterChips.addEventListener('click', e => {
  const b = e.target.closest('[data-filter]');
  if (!b || state.mode !== 'practice') return;
  state.practice.filter = b.dataset.filter;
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

$('#brandHome').addEventListener('click', e => {
  e.preventDefault();
  if (state.mode === 'exam') {
    if (state.exam.paper) goTo(state.exam.paper.items[0].qid);
    else renderAll();
  } else {
    state.practice.filter = 'all';
    if (BANK_IDS.length) goTo(BANK_IDS[0]);
  }
});
$('#btnReset').addEventListener('click', () => {
  if (state.mode === 'exam' && !state.exam.paper) { toast('尚未组卷，无需重置'); return; }
  openModal(confirmResetHTML());
});
$('#btnSyllabus').addEventListener('click', openSyllabus);
$('#btnHelp').addEventListener('click', openHelp);
$('#btnCard').addEventListener('click', () => document.body.classList.add('sidebar-open'));
$('#btnCloseSide').addEventListener('click', closeSidebar);
$('#scrim').addEventListener('click', closeSidebar);

el.modalRoot.addEventListener('click', e => {
  if (e.target === el.modalRoot && !modalLocked) { closeModal(); return; }
  if (e.target.closest('[data-close]')) { closeModal(); return; }
  const gotoBtn = e.target.closest('[data-goto]');
  if (gotoBtn) {
    closeModal();
    if (state.mode === 'practice') state.practice.filter = 'all';
    goTo(gotoBtn.dataset.goto);
    return;
  }
  const actBtn = e.target.closest('[data-action]');
  if (!actBtn) return;
  const act = actBtn.dataset.action;
  if (act === 'cancel') closeModal();
  else if (act === 'reset-confirm') resetCurrent();
  else if (act === 'submit-exam-confirm') { closeModal(); finalizeExam(false); }
  else if (act === 'retake-exam') openModal(confirmRetakeHTML());
  else if (act === 'retake-confirm') startExam();
  else if (act === 'review-exam') {
    closeModal();
    const first = state.exam.paper && state.exam.paper.items[0];
    if (first) goTo(first.qid);
  } else if (act === 'goto-pending') {
    const id = firstPending();
    closeModal();
    if (id) goTo(id); else toast('主观题已全部自评');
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
      const a = getAnswer(q.qid);
      if (a && !a.submitted) submitCurrent();
    }
    return;
  }
  if (e.key === 'ArrowLeft') { e.preventDefault(); onPrev(); return; }
  if (e.key === 'ArrowRight') { e.preventDefault(); onNext(); return; }
  const q = currentQ(); if (!q) return;
  const examActive = isExamActive();
  const a = getAnswer(q.qid);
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
renderAll();
setInterval(() => {
  const ex = state.exam;
  if (state.mode === 'exam' && ex.paper && !ex.submitted && ex.deadline) {
    if (Date.now() >= ex.deadline) finalizeExam(true);
    else updateTimerChip();
  }
}, 1000);

})();

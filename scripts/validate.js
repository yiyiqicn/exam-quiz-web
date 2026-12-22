#!/usr/bin/env node
/**
 * 题库数据校验器
 * 用法: node validate.js <data.js|data.json>
 * 成功: 退出码 0，最后一行输出 JSON（含 meta 与统计）
 * 失败: 退出码 1，逐条打印错误
 */
'use strict';
const fs = require('fs');
const path = require('path');

const file = process.argv[2];
if (!file) { console.error('用法: node validate.js <data.js>'); process.exit(1); }

let raw;
try { raw = fs.readFileSync(path.resolve(file), 'utf8'); }
catch (e) { console.error('无法读取数据文件: ' + e.message); process.exit(1); }

if (/<\/script/i.test(raw)) {
  console.error('✗ 校验未通过：数据文件中包含 "</script"（会提前结束页面脚本、破坏页面）。请改写为 &lt;/script&gt; 或避免出现该字符串。');
  process.exit(1);
}

let DATA;
try {
  if (/\.json$/i.test(file)) {
    const j = JSON.parse(raw);
    DATA = j && typeof j === 'object' && ('meta' in j || 'sections' in j || 'papers' in j)
      ? { META: j.meta, SECTIONS: j.sections, PAPERS: j.papers, SYLLABUS: j.syllabus || [] }
      : j;
  } else {
    const fn = new Function(raw + '\nreturn { META: (typeof META !== "undefined" ? META : null), SECTIONS: (typeof SECTIONS !== "undefined" ? SECTIONS : null), PAPERS: (typeof PAPERS !== "undefined" ? PAPERS : null), SYLLABUS: (typeof SYLLABUS !== "undefined" ? SYLLABUS : []) };');
    DATA = fn();
  }
} catch (e) {
  console.error('数据文件语法错误: ' + e.message);
  process.exit(1);
}

const errors = [];
const warns = [];
const err = m => errors.push(m);
const warn = m => warns.push(m);
const isStr = v => typeof v === 'string' && v.trim().length > 0;
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const KEYS = 'ABCDE';
const KINDS = ['single', 'multi', 'fill', 'judge', 'subjective'];
const LEGACY_KIND = { single: 'single', multi: 'multi', fill: 'fill', judge: 'judge', short: 'subjective', essay: 'subjective' };
const kindOf = s => (isObj(s) ? (s.kind || LEGACY_KIND[s.id] || '') : '');

const { META, SECTIONS, PAPERS, SYLLABUS } = DATA || {};

/* ---------- META ---------- */
if (!isObj(META)) err('缺少 META 对象（至少包含 title / seal / subtitle）');
else {
  if (!isStr(META.title)) err('META.title 必须是非空字符串');
  if (!isStr(META.seal)) warn('META.seal 未设置，将使用默认印章字“题”');
  if (META.examMinutes != null && !(Number(META.examMinutes) > 0)) err('META.examMinutes 必须是正数（分钟）');
  if (META.storeKey != null && !/^[A-Za-z0-9_-]+$/.test(META.storeKey)) err('META.storeKey 只能包含字母、数字、-、_');
}

/* ---------- SECTIONS ---------- */
if (!Array.isArray(SECTIONS) || !SECTIONS.length) err('SECTIONS 必须是非空数组');
else {
  let expectFrom = 1;
  const seenIds = new Set();
  SECTIONS.forEach((s, i) => {
    const at = `SECTIONS[${i}]`;
    if (!isObj(s)) { err(`${at} 必须是对象`); return; }
    if (!isStr(s.id)) err(`${at}.id 必须是非空字符串`);
    else if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(s.id)) err(`${at}.id 只能由字母、数字、-、_ 组成，且以字母开头`);
    if (seenIds.has(s.id)) err(`${at}.id 重复: ${s.id}`);
    seenIds.add(s.id);
    const kind = s.kind || LEGACY_KIND[s.id];
    if (!kind) err(`${at} 自定义题型 "${s.id}" 必须提供 kind（${KINDS.join(' / ')}）`);
    else if (!KINDS.includes(kind)) err(`${at}.kind "${s.kind}" 不支持，只能是 ${KINDS.join(' / ')}`);
    ['name', 'short', 'desc'].forEach(k => { if (!isStr(s[k])) err(`${at}.${k} 必须是非空字符串`); });
    if (!Number.isInteger(s.from) || !Number.isInteger(s.to) || s.to < s.from) err(`${at} 的 from/to 必须是整数且 to >= from`);
    else {
      if (s.from !== expectFrom) err(`${at}.from 应为 ${expectFrom}（题号必须从 1 开始且连续），实际为 ${s.from}`);
      expectFrom = s.to + 1;
    }
    if (!(Number(s.per) > 0)) err(`${at}.per 必须是正数（每题分值）`);
    const count = (s.to - s.from + 1);
    if (Number(s.points) !== Number(s.per) * count) err(`${at}.points 应等于 per × 题数 = ${Number(s.per) * count}，实际为 ${s.points}`);
    ['color', 'soft'].forEach(k => { if (!/^#[0-9a-fA-F]{3,8}$/.test(String(s[k] || ''))) err(`${at}.${k} 必须是十六进制颜色，如 #1F5C4F`); });
  });
}
const TOTAL = Array.isArray(SECTIONS) && SECTIONS.length ? SECTIONS[SECTIONS.length - 1].to : 0;
const secOf = id => (SECTIONS || []).find(s => id >= s.from && id <= s.to);

/* ---------- PAPERS ---------- */
const stats = { papers: 0, questions: 0, byPaper: [], stems: new Map() };
if (!Array.isArray(PAPERS) || !PAPERS.length) err('PAPERS 必须是非空数组');
else {
  const paperIds = new Set();
  PAPERS.forEach((p, pi) => {
    const at = `PAPERS[${pi}]`;
    if (!isObj(p)) { err(`${at} 必须是对象`); return; }
    if (!isStr(p.id) || !/^[A-Za-z0-9_-]+$/.test(p.id)) err(`${at}.id 只能包含字母、数字、-、_`);
    else if (paperIds.has(p.id)) err(`${at}.id 重复: ${p.id}`);
    paperIds.add(p.id);
    if (!isStr(p.name)) err(`${at}.name 必须是非空字符串`);
    if (p.tag != null && typeof p.tag !== 'string') err(`${at}.tag 必须是字符串`);
    if (p.shortName != null && typeof p.shortName !== 'string') err(`${at}.shortName 必须是字符串`);
    if (p.desc != null && typeof p.desc !== 'string') err(`${at}.desc 必须是字符串`);
    const qs = p.questions;
    if (!Array.isArray(qs) || !qs.length) { err(`${at}.questions 必须是非空数组`); return; }
    if (qs.length !== TOTAL) err(`${at}.questions 共 ${qs.length} 题，但 SECTIONS 定义的总题数为 ${TOTAL}`);
    const seenStem = new Set();
    qs.forEach((q, qi) => {
      const qat = `${at}.questions[${qi}]（${p.name || p.id} 第 ${qi + 1} 题）`;
      if (!isObj(q)) { err(`${qat} 必须是对象`); return; }
      if (q.id !== qi + 1) err(`${qat}.id 应为 ${qi + 1}（题号必须从 1 起严格递增），实际为 ${q.id}`);
      const sec = secOf(q.id);
      if (!sec) { err(`${qat} 题号 ${q.id} 不在任何分节范围内`); return; }
      const kind = kindOf(sec);
      if (q.type !== sec.id) err(`${qat}.type 为 "${q.type}"，但题号 ${q.id} 属于分节 "${sec.id}"（${sec.name}，作答方式 ${kind || '未知'}）`);
      if (!isStr(q.stem)) err(`${qat}.stem 必须是非空字符串`);
      else {
        const normStem = q.stem.replace(/\s+/g, '');
        if (seenStem.has(normStem)) err(`${qat} 与同卷其他题目题干重复`);
        seenStem.add(normStem);
        if (stats.stems.has(normStem)) warn(`跨卷重复题干: ${q.stem.slice(0, 30)}…（${p.name} 与 ${stats.stems.get(normStem)}）`);
        else stats.stems.set(normStem, p.name || p.id);
      }
      if (q.knowledge != null && typeof q.knowledge !== 'string') err(`${qat}.knowledge 必须是字符串`);
      if (q.tip != null && typeof q.tip !== 'string') err(`${qat}.tip 必须是字符串`);

      if (kind === 'single') {
        if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 5) err(`${qat}.options 必须是 2–5 项的数组`);
        else if (q.options.some(o => !isStr(o))) err(`${qat}.options 每项都必须是非空字符串`);
        if (!isStr(q.answer) || q.answer.length !== 1 || KEYS.indexOf(q.answer) < 0) err(`${qat}.answer 必须是单个大写字母 A–E`);
        else if (Array.isArray(q.options) && KEYS.indexOf(q.answer) >= q.options.length) err(`${qat}.answer 超出选项范围`);
        if (!isStr(q.analysis)) err(`${qat}.analysis（解析）不能为空`);
      }
      if (kind === 'multi') {
        if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 5) err(`${qat}.options 必须是 2–5 项的数组`);
        else if (q.options.some(o => !isStr(o))) err(`${qat}.options 每项都必须是非空字符串`);
        if (!Array.isArray(q.answer) || q.answer.length < 1) err(`${qat}.answer 必须是非空的大写字母数组`);
        else {
          const set = new Set(q.answer);
          if (set.size !== q.answer.length) err(`${qat}.answer 含重复字母`);
          q.answer.forEach(k => {
            if (typeof k !== 'string' || KEYS.indexOf(k) < 0) err(`${qat}.answer 含非法选项 "${k}"`);
            else if (Array.isArray(q.options) && KEYS.indexOf(k) >= q.options.length) err(`${qat}.answer 中 "${k}" 超出选项范围`);
          });
          if (q.answer.length === 1) warn(`${qat} 多选题答案只有 1 个字母（${q.answer.join('')}），如为不定项选择题可忽略`);
          if (Array.isArray(q.options) && q.answer.length >= q.options.length) warn(`${qat} 多选题答案为全选（${q.answer.join('')}），请确认是否为设计意图`);
        }
        if (!isStr(q.analysis)) err(`${qat}.analysis（解析）不能为空`);
      }
      if (kind === 'judge') {
        if (typeof q.answer !== 'boolean') err(`${qat}.answer 必须是 true 或 false（判断题）`);
        if (q.options != null) warn(`${qat} 判断题无需 options 字段，已忽略`);
        if (!isStr(q.analysis)) err(`${qat}.analysis（解析）不能为空`);
      }
      if (kind === 'fill') {
        const blanks = (String(q.stem || '').match(/\{\{\d+\}\}/g) || []);
        if (!blanks.length) err(`${qat}.stem 中必须包含 {{1}}、{{2}}… 形式填空占位符`);
        blanks.forEach((b, i) => { if (b !== `{{${i + 1}}}`) err(`${qat}.stem 占位符必须从 {{1}} 起连续编号，发现 ${b}`); });
        if (!Array.isArray(q.answer) || !q.answer.length) err(`${qat}.answer 必须是二维数组，每个空给出可接受答案列表`);
        else {
          if (blanks.length && q.answer.length !== blanks.length) err(`${qat} 有 ${blanks.length} 个空，但 answer 给了 ${q.answer.length} 组答案`);
          q.answer.forEach((acc, i) => {
            if (!Array.isArray(acc) || !acc.length || acc.some(a => !isStr(a))) err(`${qat}.answer[${i}] 必须是非空字符串数组（列出该空可接受的所有写法）`);
          });
        }
        if (!isStr(q.analysis)) err(`${qat}.analysis（解析）不能为空`);
      }
      if (kind === 'subjective') {
        if (!isStr(q.model)) err(`${qat}.model（参考答案，可含 HTML）不能为空`);
        if (!Array.isArray(q.rubric) || !q.rubric.length) err(`${qat}.rubric（评分要点）必须是非空数组`);
        else {
          q.rubric.forEach((r, i) => {
            if (!isObj(r) || !isStr(r.s) || !isStr(r.p)) err(`${qat}.rubric[${i}] 必须是 { s: '得分点', p: '评分说明' } 对象`);
          });
          const nums = q.rubric.map(r => {
            const m = isObj(r) ? String(r.s == null ? '' : r.s).match(/\d+(?:\.\d+)?/) : null;
            return m ? parseFloat(m[0]) : NaN;
          });
          if (nums.every(n => !isNaN(n))) {
            const sum = Math.round(nums.reduce((a, b) => a + b, 0) * 100) / 100;
            if (Math.abs(sum - Number(sec.per)) > 0.01) warn(`${qat} 评分要点分值合计为 ${sum} 分，与每题分值 ${sec.per} 分不一致`);
          }
        }
      }
    });
    stats.papers++;
    stats.questions += qs.length;
    stats.byPaper.push({ id: p.id, name: p.name, questions: qs.length, points: qs.reduce((a, q) => a + ((secOf(q.id) || {}).per || 0), 0) });
  });
  if (new Set(stats.byPaper.map(x => x.points)).size > 1) warn('各套试卷满分不一致: ' + stats.byPaper.map(x => `${x.name} ${x.points} 分`).join('、'));
}

/* ---------- SYLLABUS ---------- */
if (SYLLABUS != null && !Array.isArray(SYLLABUS)) err('SYLLABUS 必须是数组（可为空数组）');
else if (Array.isArray(SYLLABUS)) {
  SYLLABUS.forEach((g, i) => {
    if (!isObj(g) || !isStr(g.title) || !Array.isArray(g.items) || !g.items.length || g.items.some(x => !isStr(x))) err(`SYLLABUS[${i}] 必须是 { title: '分组名', items: ['条目', ...] }`);
  });
}

if (errors.length) {
  console.error(`\n✗ 校验未通过，共 ${errors.length} 个错误：`);
  errors.forEach((e, i) => console.error(`  ${i + 1}. ${e}`));
  if (warns.length) { console.error(`\n提示（${warns.length}）：`); warns.forEach(w => console.error('  · ' + w)); }
  process.exit(1);
}
if (warns.length) warns.forEach(w => console.error('提示: ' + w));
console.log(JSON.stringify({ ok: true, meta: META || {}, stats }));

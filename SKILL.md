---
name: exam-quiz-web
description: 学科无关的刷题网页生成工作流：把任意学科的复习提纲、教材、课件、笔记或考试大纲变成单文件离线刷题网页（练习模式 + 模拟考试 + 自动判分 + 错题回顾 + 考点速查）。当用户要求“根据提纲/资料出题”“做刷题网页/题库/自测卷/模拟考试”“换一个学科出题”“扩充题库/多加几套卷子”时使用。产物是一个双击即可打开、无外部依赖的 HTML 文件；换学科只需换一份题库数据。
---

# exam-quiz-web：任意学科 · 资料 → 单文件刷题网页

把任何学科的材料做成**离线、单文件、可交互**的刷题网页。引擎（界面、判分、考试、答题卡、存储）已经写好并通用化，学科差异只体现在一份题库数据 `data.js` 里——**换学科 = 换数据，不改代码**。

## 何时使用

- 用户给出复习提纲 / 教材 / 课件 / 笔记 / 考试大纲，想要配套自测题、模拟卷或刷题页面
- 用户要求“换一个学科出一套”“把题库扩充到 N 套”“再加几套卷子”
- 已有本 skill 生成的项目，需要加题、改分值、改学科

## 快速开始（3 条命令）

```bash
# ① 为新学科生成题库脚手架（data.js 骨架 + 试卷结构 + 考点速查）
python <skill>/scripts/new_subject.py --title "高等数学 · 自测题库" --seal 数 \
  --store-key math-quiz --preset standard-100 --papers 3 --minutes 120 \
  --syllabus path/to/syllabus.md --out subjects/math/data.js

# ② 按规范填写题目（把【待编写】全部替换），然后校验
node <skill>/scripts/validate.js subjects/math/data.js

# ③ 打包成单文件 HTML
python <skill>/scripts/build.py --data subjects/math/data.js --out dist/math-quiz.html
```

- 预设：`standard-100`（35 题 100 分，默认）或 `compact-60`（18 题 60 分）；自定义见 `assets/presets/`
- 数据文件支持 `.js`（推荐）或 `.json`；`build.py` 构建时自动校验，校验不通过会中止
- 示例：`examples/computer-networks/`（计算机网络，12 题小卷）、`examples/cartography/`（地图学，5 套卷 175 题完整成品）

## 工作流

### 1. 读材料，提炼考点树

提取资料文本（docx/pdf/图片 OCR/网页），整理成“板块 → 考点 → 关键结论/公式/时间/人物”，写成 `syllabus.md`（`## ` 分组，`- ` 条目，供脚手架解析），同时记录原资料的题型、题量、分值与限时。

### 2. 确定试卷结构

照搬资料的真题结构；没有就选预设。`SECTIONS` 规则：`id` ∈ `single / multi / fill / short / essay`，题号 `from`–`to` 从 1 起首尾相接，`points = per × 题数`。多套卷共用同一套 `SECTIONS`。

### 3. 写题库数据 `data.js`

四个顶层常量：`META`、`SECTIONS`、`PAPERS`、`SYLLABUS`。字段全表见 `references/data-schema.md`，最小示例如下：

```js
const META = { title: '科目 · 自测题库', seal: '学', subtitle: '…', paperNote: '…', examMinutes: 120, storeKey: 'subject-quiz' };
const SECTIONS = [
  { id:'single', name:'单项选择题', short:'单选', from:1, to:10, per:2, points:20, color:'#1F5C4F', soft:'#E2EEE8', desc:'每题 2 分，共 20 分。' },
  // multi / fill / short / essay 依次接续题号
];
const PAPERS = [{ id:'p1', name:'模拟卷一', tag:'基础巩固', desc:'…', questions: PAPER1_QUESTIONS }];
const SYLLABUS = [{ title:'知识板块', items:['考点 1', '考点 2'] }];
```

各题型对象（`id` 与 `type` 必须与所在分节一致）：

```js
// 单选：2–5 个选项，答案为单个大写字母
{ id:1, type:'single', stem:'题干（　）。', options:['A 项','B 项','C 项','D 项'], answer:'A',
  knowledge:'知识点', analysis:'解析，必填', tip:'易错提醒（可选）' }

// 多选：答案为大写字母数组，至少 2 个
{ id:11, type:'multi', stem:'…', options:['…','…','…','…','…'], answer:['A','B','C','E'], knowledge:'…', analysis:'逐项说明正误' }

// 填空：题干用 {{1}} {{2}} 连续编号；answer 为二维数组，每个空列出所有可接受写法
{ id:21, type:'fill', stem:'…… {{1}} …… {{2}} ……', answer:[['答案一','同义写法'], ['答案二']], knowledge:'…', analysis:'…' }

// 简答 / 问答：参考答案允许 HTML，rubric 得分点之和 = 该题 per
{ id:31, type:'short', stem:'简述……', knowledge:'…',
  model:'<p><b>① 要点。</b>展开说明……</p><div class="flow"><span>节点 1</span><i>→</i><span>节点 2</span></div>',
  rubric:[{ s:'2 分', p:'评分说明' }, { s:'3 分', p:'评分说明' }] }
```

要点：

- `storeKey` **每个学科必须不同**，否则不同学科的作答进度会串
- 填空题判分已做全半角、空白、标点、`−`/`-` 归一化，大小写不敏感
- `model` 可用 `<p>`、`<b>`、`<br>`、`<ul>/<li>`、`<div class="flow">`；不要写 `<script>` 或外链资源
- 多套卷之间不要重复题干（校验器会提示）；多选题答案避免总是 ABCD

### 4. 校验与打包

```bash
node <skill>/scripts/validate.js path/to/data.js        # 单独校验
python <skill>/scripts/build.py --data path/to/data.js --out path/to/quiz.html
```

### 5. 验证与交付

- 校验器拦截：题号不连续、`type` 与分节不符、答案越界、占位符与答案数量不符、缺解析/评分要点、跨卷重复题干提示等
- 有浏览器自动化能力时，打开 HTML 走一遍：切卷、单选/多选/填空判分、考试交卷、成绩单、自评、移动端 390px 无横向溢出；没有就人工打开检查
- 用文件预览交付 HTML，并说明套数、题量、题型分值、覆盖板块

## 换学科 / 扩题

- **换学科**：重新运行 `new_subject.py`（改 `--title`、`--seal`、`--store-key`、`--preset`、`--syllabus`、`--out`）→ 填写新 `data.js` → 校验 → 打包。不要改 `assets/template/` 与引擎。
- **加卷**：在 `data.js` 新增 `PAPER6_QUESTIONS` 并在 `PAPERS` 追加一项，更新 `META.subtitle` / `paperNote` 的套数与题数 → 校验 → 重新打包。
- **加题量**：同步修改 `SECTIONS` 的 `from/to/per/points` 与每套卷题目，保持三处一致。

详细步骤、检查清单与常见问题见 `references/workflow.md`；出题规范（覆盖矩阵、干扰项设计、解析写法、各学科适配）见 `references/question-design.md`；字段全表见 `references/data-schema.md`。

## 目录结构

```
exam-quiz-web/
├── SKILL.md                     # 本文件（入口）
├── README.md / LICENSE
├── assets/
│   ├── template/                # head.html（骨架+样式）、engine.js（引擎）、tail.html
│   └── presets/                 # standard-100.json、compact-60.json
├── scripts/
│   ├── new_subject.py           # 换学科脚手架
│   ├── validate.js              # 数据校验
│   └── build.py                 # 校验 + 打包单文件 HTML
├── references/
│   ├── workflow.md              # 工作流详解
│   ├── data-schema.md           # 字段参考
│   └── question-design.md       # 出题规范
├── examples/
│   ├── computer-networks/       # 示例：计算机网络基础（12 题小卷）
│   └── cartography/             # 示例：地图学（5 套卷 175 题）
└── docs/                        # 截图
```

## 引擎已具备的功能（无需重复实现）

练习模式即时判分与解析、错题重做；模拟考试倒计时、超时自动交卷、成绩单与主观题三档自评；答题卡五态与错题/未答筛选；考点速查；键盘快捷键；多套试卷切换与独立进度；`localStorage` 持久化；桌面侧栏 + 移动端抽屉；打印友好。

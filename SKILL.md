---
name: exam-quiz-web
description: 学科无关的刷题网页生成工作流：把任意学科的复习提纲、教材、课件、笔记或考试大纲变成单文件离线刷题网页（练习模式 + 模拟考试 + 自动判分 + 错题回顾 + 考点速查）。题型按上传文档的实际题型结构来定（单选、多选、判断、填空、名词解释、简答、计算、案例分析、辨析、论述等均可自由组合与命名），不套固定模板。当用户要求“根据提纲/资料/真题出题”“做刷题网页/题库/自测卷/模拟考试”“换一个学科出题”“扩充题库/多加几套卷子”时使用。产物是一个双击即可打开、无外部依赖的 HTML 文件。
---

# exam-quiz-web：任意学科 · 按文档题型出题 → 单文件刷题网页

把任何学科的材料做成**离线、单文件、可交互**的刷题网页。引擎（界面、判分、考试、答题卡、存储）已经写好并通用化：

- **题型由文档决定**：文档里有哪些题型、各多少题、多少分，就按什么来建分节，不默认套“五题型 35 题”
- **学科由数据决定**：换学科 = 换一份 `data.js`，不改模板与引擎

## 何时使用

- 用户给出复习提纲 / 教材 / 课件 / 笔记 / 考试大纲 / 真题，想要配套自测题、模拟卷或刷题页面
- 用户要求“换一个学科出一套”“把题库扩充到 N 套”“再加几套卷子”“按这份卷子的题型出”
- 已有本 skill 生成的项目，需要加题、改分值、改学科、增删题型

## 第一步永远是：读文档，提取题型结构

打开资料先找**题型、题量、分值、限时**（真题卷、考试大纲、老师给的说明、课件里的“考试题型”页）。按文档原样建 `SECTIONS`：

| 文档里的题型（示例） | 分节 `id`（可自由命名） | 作答方式 `kind` | 作答与判分 |
|---|---|---|---|
| 单项选择题 / 单选 | `single` | `single` | 点击选项即判，2–5 个选项 |
| 多项选择题 / 不定项选择题 | `multi` | `multi` | 勾选后提交，答案全对才得分（不定项可只设 1 个正确项） |
| 判断题 / 正误判断 | `judge` | `judge` | 选“正确 / 错误”，点击即判 |
| 填空题 / 填空补缺 | `fill` | `fill` | 每空独立计分，支持多写法 |
| 名词解释 / 概念解释 | `term`（或任意 id） | `subjective` | 写要点 → 展开参考答案 → 三档自评 |
| 简答题 / 简述题 | `short` | `subjective` | 同上 |
| 计算题 / 证明题 / 应用题 | `calc` | `subjective` | 同上（参考答案写步骤，评分要点按步骤给分） |
| 辨析题 / 改错题 | `analysis` | `subjective` | 同上 |
| 案例分析题 / 材料分析题 | `case` | `subjective` | 同上 |
| 论述题 / 问答题 | `essay` / `qa` | `subjective` | 同上 |

- **分节 `id` 只是题型名称**，文档叫“名词解释”就叫 `term`，叫“材料分析”就叫 `case`；`kind` 才是引擎的作答方式（只有 `single / multi / judge / fill / subjective` 五种）。
- 文档没有明确题型结构（只有知识点提纲）时，才使用预设：`standard-100`（单选 10×2、多选 10×3、填空 10×2、简答 4×5、问答 1×10）、`compact-60`（18 题 60 分）或 `general-100`（含判断题、名词解释），并向用户说明“资料未给题型，按常见结构组卷”。
- 文档的题型顺序、题量、每题分值、总分、限时都要照搬；文档说“二选一”“必做/选做”的，本引擎暂不支持选做，按必做处理并在交付时说明。

## 快速开始（3 条命令）

```bash
# ① 按文档题型结构生成脚手架（--structure 优先；也可 --preset standard-100 / compact-60 / general-100）
python <skill>/scripts/new_subject.py --title "高等数学 · 自测题库" --seal 数 \
  --store-key math-quiz --papers 3 --minutes 120 \
  --structure "single:10:2,fill:10:2,calc:6:5,short:4:5,essay:2:10" \
  --syllabus path/to/syllabus.md --out subjects/math/data.js

# ② 按规范填写题目（把【待编写】全部替换），然后校验
node <skill>/scripts/validate.js subjects/math/data.js

# ③ 打包成单文件 HTML
python <skill>/scripts/build.py --data subjects/math/data.js --out dist/math-quiz.html
```

- `--structure "题型:题数:每题分值"`，逗号分隔，按文档顺序排列；常用别名：`single multi judge fill term short calc analysis case essay qa`。自定义题型写 `id:题数:分值:kind`，如 `material:2:10:subjective`（分节名再在生成的 data.js 里改成中文）。
- 数据文件支持 `.js`（推荐）或 `.json`；`build.py` 构建时自动校验，校验不通过会中止。
- 示例：`examples/computer-networks/`（计算机网络，**7 种题型** 18 题小卷）、`examples/cartography/`（地图学，5 套卷 175 题，五题型）。

## 工作流

### 1. 读材料，提炼题型结构与考点树

提取资料文本（docx/pdf/图片 OCR/网页）→ 找出题型结构（题型、题量、分值、限时）→ 整理“板块 → 考点 → 关键结论/公式/时间/人物”写成 `syllabus.md`（`## ` 分组，`- ` 条目）。

### 2. 按文档建试卷结构（SECTIONS）

`SECTIONS` 每个分节：`id`（题型名）、`name`（全称）、`short`（简称）、`kind`（作答方式）、`from`/`to`（从 1 起首尾相接的题号区间）、`per`（每题分值）、`points`（= `per × 题数`）、`color`/`soft`（配色）、`desc`（题型说明）。多套卷共用同一套 `SECTIONS`。

### 3. 写题库数据 `data.js`

四个顶层常量：`META`、`SECTIONS`、`PAPERS`、`SYLLABUS`。字段全表见 `references/data-schema.md`。

```js
const META = { title: '科目 · 自测题库', seal: '学', subtitle: '…', paperNote: '…', examMinutes: 120, storeKey: 'subject-quiz' };
const SECTIONS = [
  { id:'single', name:'单项选择题', short:'单选', kind:'single', from:1, to:10, per:2, points:20, color:'#1F5C4F', soft:'#E2EEE8', desc:'每题 2 分，共 20 分。' },
  { id:'judge',  name:'判断题',     short:'判断', kind:'judge',  from:11, to:20, per:1, points:10, color:'#8A5A2B', soft:'#F3E8D5', desc:'每题 1 分，共 10 分。' },
  { id:'term',   name:'名词解释',   short:'名解', kind:'subjective', from:21, to:25, per:4, points:20, color:'#2F5D7C', soft:'#E1EBF2', desc:'每题 4 分，共 20 分。' }
  // …按文档题型继续
];
const PAPERS = [{ id:'p1', name:'模拟卷一', shortName:'卷一', tag:'基础巩固', desc:'…', questions: PAPER1_QUESTIONS }];
const SYLLABUS = [{ title:'知识板块', items:['考点 1', '考点 2'] }];
```

题目对象的 `type` 必须等于所在分节的 `id`，字段由分节的 `kind` 决定：

```js
// kind: single —— 2–5 个选项，答案为单个大写字母
{ id:1, type:'single', stem:'题干（　）。', options:['A 项','B 项','C 项','D 项'], answer:'A',
  knowledge:'知识点', analysis:'解析，必填', tip:'易错提醒（可选）' }

// kind: multi —— 答案为字母数组；不定项选择题可只设 1 个正确项
{ id:11, type:'multi', stem:'…', options:['…','…','…','…','…'], answer:['A','B','C','E'], knowledge:'…', analysis:'逐项说明正误' }

// kind: judge —— 答案为布尔值 true / false，无需 options
{ id:21, type:'judge', stem:'……陈述句。', answer:true, knowledge:'…', analysis:'说明判断依据' }

// kind: fill —— 题干用 {{1}} {{2}} 连续编号；answer 为二维数组，每个空列出所有可接受写法
{ id:31, type:'fill', stem:'…… {{1}} …… {{2}} ……', answer:[['答案一','同义写法'], ['答案二']], knowledge:'…', analysis:'…' }

// kind: subjective —— 名词解释 / 简答 / 计算 / 辨析 / 案例 / 论述 都用这一种；rubric 得分点之和 = 该题 per
{ id:41, type:'term', stem:'名词解释：……', knowledge:'…',
  model:'<p><b>定义。</b>……</p><div class="flow"><span>节点 1</span><i>→</i><span>节点 2</span></div>',
  rubric:[{ s:'2 分', p:'评分说明' }, { s:'1 分', p:'评分说明' }] }
```

要点：

- `storeKey` **每个学科必须不同**，否则不同学科的作答进度会串
- 填空题判分已做全半角、空白、标点、`−`/`-` 归一化，大小写不敏感
- `model` 可用 `<p>`、`<b>`、`<br>`、`<ul>/<li>`、`<div class="flow">`；不要写 `<script>` 或外链资源，也不要出现 `</script>` 字样（会提前结束页面脚本；需要时写成 `&lt;/script&gt;`）
- 多套卷之间不要重复题干（校验器会提示）；多选题答案避免总是 ABCD

### 4. 校验与打包

```bash
node <skill>/scripts/validate.js path/to/data.js        # 单独校验
python <skill>/scripts/build.py --data path/to/data.js --out path/to/quiz.html
```

### 5. 验证与交付

- 校验器拦截：题号不连续、`type` 与分节不符、`kind` 非法、答案越界、占位符与答案数量不符、缺解析/评分要点、跨卷重复题干提示等
- 有浏览器自动化能力时，打开 HTML 走一遍：各题型作答与判分、考试交卷、成绩单、自评、移动端 390px 无横向溢出；没有就人工打开检查
- 交付时说明：试卷套数、每套题型与分值（按文档）、覆盖板块

## 换学科 / 扩题 / 改题型

- **换学科**：重新运行 `new_subject.py`（改 `--title`、`--seal`、`--store-key`、`--structure` 或 `--preset`、`--syllabus`、`--out`）→ 填写新 `data.js` → 校验 → 打包。不要改 `assets/template/` 与引擎。
- **换题型结构**：改 `SECTIONS`（增删分节、调整 `from/to/per/points`）并同步每套卷题目，保持题号连续、`type` 与分节 `id` 一致、`kind` 为五种之一。
- **加卷**：新增 `PAPER6_QUESTIONS` 并在 `PAPERS` 追加一项，更新 `META.subtitle` / `paperNote` 的套数与题数 → 校验 → 重新打包。

详细步骤与检查清单见 `references/workflow.md`；出题规范（覆盖矩阵、干扰项设计、判断题/名词解释/计算题/案例分析写法、各学科适配）见 `references/question-design.md`；字段全表见 `references/data-schema.md`。

## 目录结构

```
exam-quiz-web/
├── SKILL.md                     # 本文件（入口）
├── README.md / LICENSE
├── assets/
│   ├── template/                # head.html（骨架+样式）、engine.js（引擎）、tail.html
│   └── presets/                 # standard-100.json、compact-60.json、general-100.json
├── scripts/
│   ├── new_subject.py           # 换学科脚手架（支持 --structure 自定义题型结构）
│   ├── validate.js              # 数据校验
│   └── build.py                 # 校验 + 打包单文件 HTML
├── references/
│   ├── workflow.md              # 工作流详解
│   ├── data-schema.md           # 字段参考（含 kind 与各题型）
│   └── question-design.md       # 出题规范
├── examples/
│   ├── computer-networks/       # 示例：计算机网络基础（7 种题型 18 题 50 分）
│   └── cartography/             # 示例：地图学（5 套卷 175 题）
└── docs/                        # 截图
```

## 引擎已具备的功能（无需重复实现）

练习模式即时判分与解析、错题重做；模拟考试倒计时、超时自动交卷、成绩单与主观题三档自评；答题卡五态与错题/未答筛选；考点速查；键盘快捷键；多套试卷切换与独立进度；`localStorage` 持久化；桌面侧栏 + 移动端抽屉；打印友好。

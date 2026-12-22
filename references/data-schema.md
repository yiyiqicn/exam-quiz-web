# 数据格式参考（data.js / data.json）

题库数据是一个 `.js` 文件（推荐，支持模板字符串写 HTML 参考答案）或 `.json` 文件，定义四个顶层常量：`META`、`SECTIONS`、`BANK`、`SYLLABUS`。

JSON 写法顶层键为 `meta`、`sections`、`bank`、`syllabus`，`build.py` 会自动转换为 JS。旧格式 `PAPERS`（多套卷）仍然兼容，详见文末。

> **职责分离**：`BANK` 是大型题库，练习模式直接面向整个题库自由浏览与练习；`SECTIONS` 既是题型定义，也是模拟考试的**组卷蓝图**（每种题型抽几题、每题几分），模拟考试据此从 `BANK` 随机抽题组卷并生成试卷。

## META

| 字段 | 必填 | 说明 |
|---|---|---|
| `title` | 是 | 页面标题与品牌名，如 `高等数学 · 自测题库` |
| `seal` | 建议 | 印章字（单字），同时用于 favicon |
| `subtitle` | 否 | 品牌名下方的小字，如 `题库 105 题 · 模拟考试组卷 35 题 / 100 分` |
| `examMinutes` | 否 | 模拟考试限时（分钟），默认 120 |
| `storeKey` | 强烈建议 | `localStorage` 键名，只能含字母、数字、`-`、`_`；**不同学科必须不同**，否则进度会串 |
| `paperNote` | 否 | 旧字段，已不再显示（保留兼容，可省略） |

## SECTIONS（题型定义 + 组卷蓝图）

**题型按文档来定**：文档有什么题型就建什么分节。数组每个元素对应一种题型，`from`/`to` 从 1 开始且**首尾相接**——它们表示模拟考试该题型的**试卷题号区间与抽题数量**（抽 `to - from + 1` 题），不是题库中的题目编号：

| 字段 | 说明 |
|---|---|
| `id` | 分节/题型名称，字母开头，可含字母、数字、`-`、`_`（如 `single`、`judge`、`term`、`calc`、`case`） |
| `name` / `short` | 全称（单项选择题）与简称（单选），显示在答题卡、题型导航、成绩单中 |
| `kind` | **作答方式**，只能是 `single` / `multi` / `judge` / `fill` / `subjective`；省略时按旧约定推断（`single/multi/fill/judge` 同名，`short/essay` → `subjective`） |
| `from` / `to` | 组卷蓝图题号区间（含端点）；下一节的 `from` 必须等于上一节 `to + 1`；该题型每次组卷抽 `to - from + 1` 题 |
| `per` | 每题分值 |
| `points` | 本节总分，必须等于 `per × (to − from + 1)` |
| `color` / `soft` | 本节主色与浅底色，十六进制颜色 |
| `desc` | 题型说明，显示在答题说明中 |

**题量要求**：`BANK` 中每种题型的题目数量必须 **≥ 该节 `to - from + 1`**，否则校验器报错（模拟考试无法组卷）。题目越多，每次重新组卷抽到的组合越不同；恰好相等时每次组卷抽到该题型的全部题目。

五种作答方式：

| kind | 作答方式 | 对应题目字段 |
|---|---|---|
| `single` | 点击选项即判 | `options` + `answer`（单个字母） |
| `multi` | 勾选后提交，全对得分（不定项可只设 1 个正确项） | `options` + `answer`（字母数组） |
| `judge` | 点击“正确 / 错误”即判 | `answer`（布尔值 `true` / `false`） |
| `fill` | 每空输入，独立计分，支持多写法 | 题干 `{{n}}` + `answer`（二维数组） |
| `subjective` | 写要点 → 展开参考答案 → 三档自评 | `model` + `rubric` |

> 自定义题型（名词解释、计算题、案例分析题等）统一用 `kind: 'subjective'`，题型名称体现在分节的 `id` / `name` / `short` 上。

## BANK（题库）

```js
const BANK = [
  { id: 'single-01', type: 'single', stem: '……', options: ['…'], answer: 'A', analysis: '…' },
  { id: 'single-02', type: 'single', /* … */ },
  { id: 'judge-01',  type: 'judge',  stem: '……', answer: true, analysis: '…' },
  { id: 'term-01',   type: 'term',   stem: '名词解释：……', model: '<p>……</p>', rubric: [{ s: '2 分', p: '……' }] }
];
```

所有题目共有：

| 字段 | 说明 |
|---|---|
| `id` | **必填**，题库内唯一（字符串或数字；只能含字母、数字、`_`、`-`、`.`），建议按题型编号如 `single-01`、`fill-03`。练习进度与考试答案按此 id 保存，增删题目时不要改动已有题目的 id |
| `type` | **必填**，所属题型的 `id`（必须是 `SECTIONS` 中定义过的） |
| `stem` | 题干（必填，非空） |
| `knowledge` | 可选，知识点标签 |
| `tip` | 可选，易错提醒 |
| `source` | 可选，题目来源说明（仅作数据备注，不参与判分） |

同一 `BANK` 内题干不得重复（校验器报错）。各 `kind` 的差异字段如下。

### kind: single（单选）

```js
{
  id: 'single-01', type: 'single',
  stem: '题干（　）。',
  options: ['选项 A', '选项 B', '选项 C', '选项 D'],   // 2–5 项
  answer: 'A',                                        // 单个大写字母 A–E
  knowledge: '知识点标签',
  analysis: '解析，必填',
  tip: '易错提醒'
}
```

### kind: multi（多选 / 不定项）

```js
{
  id: 'multi-01', type: 'multi',
  stem: '题干（　）。',
  options: ['…', '…', '…', '…', '…'],
  answer: ['A', 'B', 'C', 'D'],   // 字母数组，不可重复、不可超出选项数；不定项可只设 1 个
  knowledge: '…', analysis: '逐项说明正误', tip: '…'
}
```

### kind: judge（判断）

```js
{
  id: 'judge-01', type: 'judge',
  stem: '……陈述句。',
  answer: true,                 // true 表示正确，false 表示错误
  knowledge: '…',
  analysis: '说明判断依据'
}
```

引擎会渲染“正确 / 错误”两个选项并即时判分，不需要 `options`。

### kind: fill（填空）

```js
{
  id: 'fill-01', type: 'fill',
  stem: '第一个空 {{1}}，第二个空 {{2}}。',          // 占位符必须从 {{1}} 起连续编号
  answer: [['答案一', '同义写法'], ['答案二', '答案二别名']],  // 每个空一组可接受答案
  knowledge: '…', analysis: '…'
}
```

判分规则：对输入做 NFKC 归一化（全角→半角）、去空白、去常见标点、统一 `／`→`/`、`−–—`→`-`、转小写后，与任一可接受答案比较。每空独立计分，填空题总分按答对空数比例折算。

### kind: subjective（名词解释 / 简答 / 计算 / 辨析 / 案例 / 论述 / 问答）

```js
{
  id: 'term-01', type: 'term',
  stem: '名词解释：……',
  knowledge: '…',
  model: `
    <p><b>① 要点一。</b>说明……</p>
    <p><b>② 要点二。</b>说明……</p>
    <div class="flow"><span>节点 1</span><i>→</i><span>节点 2</span><i>→</i><span>节点 3</span></div>
  `,
  rubric: [
    { s: '2 分', p: '评分说明 1' },
    { s: '1 分', p: '评分说明 2' }
  ]
}
```

- `model` 允许的 HTML：`<p>`、`<b>`、`<br>`、`<ul>`/`<li>`、`<div class="flow"><span>…</span><i>→</i>…</div>`；不要写 `<script>` 或外链资源
- `rubric` 各项分值之和应等于该题 `per`
- 自评三档：完全掌握 = 满分，基本掌握 = 满分 × 50%，未掌握 = 0

## SYLLABUS（考点速查）

```js
const SYLLABUS = [
  { title: '知识板块', items: ['考点 1', '考点 2'] }
];
```

允许为空数组 `[]`（此时“考点速查”为空）。

## 旧格式 PAPERS（多套卷，自动合并为题库）

旧数据仍可直接使用：`PAPERS` 每套卷的 `questions` 题号 `1..N` 严格递增、长度等于最后一节 `to`，每题的 `type` 等于题号所在分节的 `id`（此时 `from/to` 同时表示题号区间与组卷蓝图）。

```js
const PAPERS = [
  { id: 'p1', name: '模拟卷一', shortName: '卷一', tag: '基础巩固', desc: '…', questions: PAPER1_QUESTIONS }
];
```

引擎加载时会把所有卷的题目平铺合并为一个题库，题库 id 为 `<卷 id>-<题号>`（如 `p1-12`），并按题型分组排列：

- 练习模式面向合并后的整个题库，旧版各卷的练习作答会合并保留
- 模拟考试仍按 `SECTIONS` 蓝图从题库随机抽题组卷（不再固定使用某一套卷）
- 旧版 `localStorage` 状态（v1/v2）会自动迁移到新结构（v3）

同时提供 `BANK` 与 `PAPERS` 时以 `BANK` 为准，校验器会给出提示。

## 校验器会拦截的错误

- `META` 缺失或 `title` 为空、`storeKey` 含非法字符、`examMinutes` 非正数
- `SECTIONS` 题号不连续、`points ≠ per × 题数`、颜色非法、`id` 非法、自定义题型缺 `kind` 或 `kind` 不在五种之内
- `BANK`：题目缺 `id`、`id` 含非法字符或重复、`type` 不是已定义题型、同题库题干重复、某题型题库题数少于组卷需要的题数
- `PAPERS`（旧格式）：试卷题量与总题号不符、题号不递增、题目 `type` 与分节 `id` 不一致；跨卷重复题干给出提示
- 单选/多选答案非法或越界、判断题 `answer` 不是布尔值、解析为空
- 填空题占位符不连续、占位符数量与答案组数不一致、答案组为空
- 主观题缺 `model` 或 `rubric`、评分要点缺 `s`/`p`、评分要点分值合计与 `per` 不一致（提示）
- 多选全选、多选只有 1 个答案等给出提示

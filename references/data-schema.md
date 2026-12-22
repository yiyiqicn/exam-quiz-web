# 数据格式参考（data.js / data.json）

题库数据是一个 `.js` 文件（推荐，支持模板字符串写 HTML 参考答案）或 `.json` 文件，定义四个顶层常量：`META`、`SECTIONS`、`PAPERS`、`SYLLABUS`。

JSON 写法顶层键为 `meta`、`sections`、`papers`、`syllabus`，`build.py` 会自动转换为 JS。

## META

| 字段 | 必填 | 说明 |
|---|---|---|
| `title` | 是 | 页面标题与品牌名，如 `高等数学 · 自测题库` |
| `seal` | 建议 | 印章字（单字），同时用于 favicon |
| `subtitle` | 否 | 品牌名下方的小字，如 `复习提纲配套 · 3 套模拟卷 · 105 题` |
| `paperNote` | 否 | 试卷切换栏右侧说明（试卷多于 3 套时桌面端自动隐藏） |
| `examMinutes` | 否 | 模拟考试限时（分钟），默认 120 |
| `storeKey` | 强烈建议 | `localStorage` 键名，只能含字母、数字、`-`、`_`；**不同学科必须不同**，否则进度会串 |

## SECTIONS（题型分节）

**题型按文档来定**：文档有什么题型就建什么分节。数组每个元素对应一种题型，题号区间从 1 开始且**首尾相接**：

| 字段 | 说明 |
|---|---|
| `id` | 分节/题型名称，字母开头，可含字母、数字、`-`、`_`（如 `single`、`judge`、`term`、`calc`、`case`） |
| `name` / `short` | 全称（单项选择题）与简称（单选），显示在答题卡、题型导航、成绩单中 |
| `kind` | **作答方式**，只能是 `single` / `multi` / `judge` / `fill` / `subjective`；省略时按旧约定推断（`single/multi/fill/judge` 同名，`short/essay` → `subjective`） |
| `from` / `to` | 起始、结束题号（含端点）；下一节的 `from` 必须等于上一节 `to + 1` |
| `per` | 每题分值 |
| `points` | 本节总分，必须等于 `per × (to − from + 1)` |
| `color` / `soft` | 本节主色与浅底色，十六进制颜色 |
| `desc` | 题型说明，显示在答题说明中 |

五种作答方式：

| kind | 作答方式 | 对应题目字段 |
|---|---|---|
| `single` | 点击选项即判 | `options` + `answer`（单个字母） |
| `multi` | 勾选后提交，全对得分（不定项可只设 1 个正确项） | `options` + `answer`（字母数组） |
| `judge` | 点击“正确 / 错误”即判 | `answer`（布尔值 `true` / `false`） |
| `fill` | 每空输入，独立计分，支持多写法 | 题干 `{{n}}` + `answer`（二维数组） |
| `subjective` | 写要点 → 展开参考答案 → 三档自评 | `model` + `rubric` |

> 自定义题型（名词解释、计算题、案例分析题等）统一用 `kind: 'subjective'`，题型名称体现在分节的 `id` / `name` / `short` 上。

## PAPERS（试卷）

```js
{ id: 'p1', name: '模拟卷一', shortName: '卷一', tag: '基础巩固', desc: '一句话说明本卷侧重', questions: PAPER1_QUESTIONS }
```

- `shortName` 可选：窄屏（≤720px）试卷标签显示的短名，不填则用 `name`；套数较多时建议填写（如 卷一、卷二）
- `id` 只能含字母、数字、`-`、`_`，各卷唯一
- 每套 `questions` 的长度必须等于最后一节的 `to`，题号 `1..N` 严格递增
- 每题的 `type` 必须等于题号所在分节的 `id`

## 题目字段

所有题目共有：`id`、`type`（= 分节 id）、`stem`（题干）、`knowledge`（可选，知识点标签）、`tip`（可选，易错提醒）。各 `kind` 的差异如下。

### kind: single（单选）

```js
{
  id: 1, type: 'single',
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
  id: 11, type: 'multi',
  stem: '题干（　）。',
  options: ['…', '…', '…', '…', '…'],
  answer: ['A', 'B', 'C', 'D'],   // 字母数组，不可重复、不可超出选项数；不定项可只设 1 个
  knowledge: '…', analysis: '逐项说明正误', tip: '…'
}
```

### kind: judge（判断）

```js
{
  id: 21, type: 'judge',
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
  id: 31, type: 'fill',
  stem: '第一个空 {{1}}，第二个空 {{2}}。',          // 占位符必须从 {{1}} 起连续编号
  answer: [['答案一', '同义写法'], ['答案二', '答案二别名']],  // 每个空一组可接受答案
  knowledge: '…', analysis: '…'
}
```

判分规则：对输入做 NFKC 归一化（全角→半角）、去空白、去常见标点、统一 `／`→`/`、`−–—`→`-`、转小写后，与任一可接受答案比较。每空独立计分，填空题总分按答对空数比例折算。

### kind: subjective（名词解释 / 简答 / 计算 / 辨析 / 案例 / 论述 / 问答）

```js
{
  id: 41, type: 'term',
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

## 校验器会拦截的错误

- `META` 缺失或 `title` 为空、`storeKey` 含非法字符
- `SECTIONS` 题号不连续、`points ≠ per × 题数`、颜色非法、`id` 非法、自定义题型缺 `kind` 或 `kind` 不在五种之内
- 试卷题量与总题号不符、题号不递增、题目 `type` 与分节 `id` 不一致
- 单选/多选答案非法或越界、判断题 `answer` 不是布尔值、解析为空
- 填空题占位符不连续、占位符数量与答案组数不一致、答案组为空
- 主观题缺 `model` 或 `rubric`、评分要点缺 `s`/`p`
- 同卷题干重复；跨卷重复题干、多选全选、多选只有 1 个答案等给出提示

# 工作流详解：从一份资料到一门学科的刷题网页

本文件是 `SKILL.md` 的展开版。核心思想：**引擎与学科、题型都解耦**——`assets/template/` 负责界面与判分，`scripts/` 负责校验与打包；**题型结构来自上传文档**，学科内容来自资料，二者都只体现在一份 `data.js`（题库数据）里。

```
资料（docx/pdf/md/图片/网页）
        │ ① 先找题型结构（题型/题量/分值/限时），再提炼考点树
        ▼
题型结构（--structure "single:10:2,judge:10:1,term:5:4,..."）+ syllabus.md
        │ ② new_subject.py 生成脚手架
        ▼
data.js（META / SECTIONS / PAPERS / SYLLABUS）
        │ ③ 按考点矩阵编写题目、解析、参考答案、评分要点
        ▼
validate.js 校验 → build.py 打包 → 浏览器验收
        ▼
单文件 HTML（离线可用）
```

## 第 0 步：确认输入与交付

开工前从资料里确认（缺失就按默认值并说明）：

- **题型结构**（最重要）：有哪些题型、顺序、各多少题、每题多少分、总分、限时——照搬；资料没有给结构时，才用预设 `standard-100` / `compact-60` / `general-100`
- 资料范围：一份提纲 / 一本教材的若干章 / 多个文件 / 历年真题
- 套数：默认 3 套（基础巩固 / 强化提升 / 冲刺提分），材料少用 2 套，冲刺阶段可加“查漏补缺”卷
- 输出位置：建议 `subjects/<学科拼音>/data.js` 与 `dist/<学科>-quiz.html`

## 第 1 步：读文档，先定题型，再提炼考点树

1. **找题型结构**：真题卷的题头、考试大纲、老师说明、课件“考试题型”页。记录：题型名称 → 题数 → 每题分值 → 限时。
2. **映射到作答方式 `kind`**（只有五种）：

   | 文档题型 | 分节 id 建议 | kind |
   |---|---|---|
   | 单项选择 / 单选 | `single` | `single` |
   | 多项选择 / 多选 / 不定项选择 | `multi` | `multi`（不定项可只设 1 个正确项） |
   | 判断 / 正误判断 | `judge` | `judge` |
   | 填空 / 填空补缺 | `fill` | `fill` |
   | 名词解释、简答、计算、证明、辨析、改错、案例分析、材料分析、论述、问答 | `term` / `short` / `calc` / `analysis` / `case` / `essay` / `qa`（可自由命名） | `subjective` |

3. 提取文本：`.docx`/`.pdf` 用对应解析工具；扫描图片先 OCR；网页用抓取或复制正文。
4. 按“板块 → 考点 → 关键结论/公式/时间/人物”整理考点树，写成 `syllabus.md`（`## ` 分组，`- ` 条目）：

```markdown
## 函数与极限
- 函数的概念与性质
- 数列极限与函数极限
- 两个重要极限

## 导数与微分
- 导数定义与几何意义
- 求导法则
```

## 第 2 步：按文档题型结构生成脚手架

优先用 `--structure` 描述文档的题型结构：

```bash
python scripts/new_subject.py \
  --title "高等数学（上）· 自测题库" --seal 数 \
  --store-key math-quiz --papers 3 --minutes 120 \
  --structure "single:10:2,fill:10:2,calc:6:5,short:4:5,essay:2:10" \
  --syllabus subjects/math/syllabus.md \
  --out subjects/math/data.js
```

- 格式：`题型:题数:每题分值`，逗号分隔，按文档顺序；常用别名 `single multi judge fill term short calc analysis case essay qa`
- 自定义题型：`id:题数:分值:kind`，如 `material:2:10:subjective`，生成后把 `name` / `short` 改成中文题型名
- 文档未给题型结构时才用预设：`--preset standard-100`（35 题 100 分）、`compact-60`（18 题 60 分）、`general-100`（含判断题、名词解释，32 题 100 分），或传自定义预设 JSON 路径

`SECTIONS` 生成规则：题号从 1 起连续、`from/to` 首尾相接、`points = per × 题数`；`id` 是题型名、`kind` 是作答方式。多套卷共用同一套 `SECTIONS`。

## 第 3 步：编写题库数据

```bash
# 校验（每写完一套卷就跑一次，错误会精确到第几卷第几题）
node scripts/validate.js subjects/math/data.js

# 打包
python scripts/build.py --data subjects/math/data.js --out dist/math-quiz.html
```

要点：

- **先写覆盖矩阵**（考点 × 卷），再逐题落笔，避免偏题和重复（模板见 `references/question-design.md`）
- 题目对象的 `type` 必须等于所在分节的 `id`，字段由分节的 `kind` 决定（`single`/`multi`/`judge`/`fill`/`subjective`）
- 所有字段含义与各 `kind` 的题目示例见 `references/data-schema.md`
- 题干、解析、答案、`tip` 都要贴合用户资料；资料没有的内容宁可不写，也不要编造

## 第 4 步：验证与交付

**自动校验**（必做）：

```bash
node scripts/validate.js subjects/math/data.js      # 结构校验，退出码 0 才算通过
python scripts/build.py --data ... --out ...        # 构建时也会自动校验
```

**浏览器验收**（有浏览器自动化能力时做，否则人工打开检查）：

| 检查项 | 预期 |
|---|---|
| 页面标题、印章字 | 与 `META` 一致 |
| 试卷切换栏 | 套数、名称、题量统计正确 |
| 各题型渲染 | 单选 4 项、多选 5 项、判断题显示“正确/错误”、填空输入框数量 = 空数、主观题有作答区 |
| 判分 | 单选/判断点击即判；多选/填空提交后判分；主观题三档自评；解析与易错提醒显示 |
| 考试流程 | 切到考试模式 → 倒计时 → 交卷 → 成绩单（客观分 / 主观分）→ 自评后总分更新 |
| 移动端 | 390px 宽度无横向滚动，答题卡可打开 |
| 离线 | 断网可打开，页面无外部请求 |

**交付**：把 HTML 文件呈现给用户，说明套数、每套题型与分值（与文档一致）、覆盖板块与使用方法；需要时一并提供 `data.js` 便于后续扩题。

## 第 5 步：换学科 / 换题型 / 扩题

**换学科**（三步）：

1. 按新资料重新确认题型结构，运行 `new_subject.py --structure "..." --title "新学科 · 自测题库" --seal 新 --store-key new-subject-quiz --out subjects/new/data.js`
2. 按 `references/question-design.md` 写题目，替换全部 `【待编写】`
3. `validate.js` + `build.py` 输出新 HTML

不要修改 `assets/template/` 与引擎；只有需要新增作答方式、改配色或加功能时才动模板。

**换题型结构**：修改 `SECTIONS`（增删分节、改 `id/name/short/kind/from/to/per/points`）并同步每套卷题目。例如把“名词解释”改成“材料分析题”：把分节 `id: 'term'` 改为 `id: 'case'`、`name: '材料分析题'`、`short: '案例'`，该节题目的 `type` 全部由 `'term'` 改为 `'case'`，`kind` 仍为 `'subjective'`。

**扩题**（加卷）：

1. 在 `data.js` 里新增 `const PAPER6_QUESTIONS = [...]`（题号仍从 1 到 N，`type` 与分节 `id` 对应）
2. 在 `PAPERS` 末尾追加 `{ id:'p6', name:'模拟卷六', shortName:'卷六', tag:'…', desc:'…', questions: PAPER6_QUESTIONS }`
3. 更新 `META.subtitle` / `META.paperNote` 里的套数与总题数
4. 跑 `validate.js`（检查跨卷重复题干提示）→ `build.py` → 浏览器抽查新卷

**扩题量**（加题）：同步修改 `SECTIONS` 的 `from/to/per/points` 与每套卷的题目，保持三处一致，再校验。

## 常见问题

| 现象 | 处理 |
|---|---|
| 校验报“题号必须从 1 起严格递增” | 检查 `questions` 的 `id` 或 `SECTIONS` 的 `from/to` 是否接上 |
| 校验报“type 与分节不一致” | 题目 `type` 写错，或该题号落在别的题型区间 |
| 校验报“自定义题型必须提供 kind” | 非 `single/multi/fill/judge/short/essay` 的 id 要在分节里写 `kind` |
| 校验报“占位符必须从 {{1}} 起连续编号” | 填空题 `{{n}}` 漏号、跳号或用了全角括号 |
| 页面空白 | 数据文件有 JS 语法错误（多余逗号、引号未闭合），用 `node --check` 检查 |
| 换学科后进度串了 | `META.storeKey` 未改，设为学科专属值 |
| 模板占位符没替换 | 必须通过 `build.py` 构建，不要直接拼文件 |

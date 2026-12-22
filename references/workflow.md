# 工作流详解：从一份资料到一门学科的刷题网页

本文件是 `SKILL.md` 的展开版。核心思想：**引擎与学科完全解耦**——`assets/template/` 负责界面与判分，`scripts/` 负责校验与打包，学科差异只体现在一份 `data.js`（题库数据）里。换学科 = 换一份数据文件，不需要改任何模板或引擎代码。

```
资料（docx/pdf/md/图片/网页）
        │ ① 提炼考点、拆解结构
        ▼
考点清单 + 试卷结构（preset 或自定义 SECTIONS）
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

开工前确认（缺失就按默认值并说明）：

- 资料范围：一份提纲 / 一本教材的若干章 / 多个文件
- 题型与分值：资料里有真题结构就照搬；没有就用预设 `standard-100`（35 题 100 分）或 `compact-60`（18 题 60 分）
- 套数：默认 3 套（基础巩固 / 强化提升 / 冲刺提分），材料少用 2 套，冲刺阶段可加“查漏补缺”卷
- 输出位置：建议 `subjects/<学科拼音>/data.js` 与 `dist/<学科>-quiz.html`

## 第 1 步：读材料、提炼考点树

1. 提取文本：`.docx`/`.pdf` 用对应解析工具；扫描图片先 OCR；网页用抓取或复制正文。
2. 按“板块 → 考点 → 关键结论/公式/时间/人物”三级整理成考点树。
3. 把考点树写成 `syllabus.md`，供脚手架直接解析：

```markdown
## 函数与极限
- 函数的概念与性质
- 数列极限与函数极限
- 两个重要极限

## 导数与微分
- 导数定义与几何意义
- 求导法则
```

4. 记录资料里的**原始题型、题量、分值、限时**，作为设计试卷结构的依据。

## 第 2 步：设计试卷结构

- 直接选用预设：`standard-100`（单选 10×2 / 多选 10×3 / 填空 10×2 / 简答 4×5 / 问答 1×10）或 `compact-60`（单选 5×2 / 多选 4×3 / 填空 6×2 / 简答 2×8 / 问答 1×10）。
- 需要自定义时，复制 `assets/presets/standard-100.json` 修改 `sections`，保证：
  - `id` ∈ `single / multi / fill / short / essay`
  - `from` 从 1 开始、首尾相接
  - `points = per × (to − from + 1)`
- 多套卷共用同一套 `SECTIONS`，每套卷题量 = 最后一节的 `to`。

## 第 3 步：生成脚手架并编写题库

```bash
# 3.1 生成 data.js 骨架（题目为【待编写】占位）
python scripts/new_subject.py \
  --title "高等数学（上）· 自测题库" --seal 数 \
  --store-key math-quiz --preset standard-100 --papers 3 --minutes 120 \
  --syllabus subjects/math/syllabus.md \
  --out subjects/math/data.js

# 3.2 按 references/question-design.md 的规范填写题目
#     （可整体重写 data.js，也可在骨架上逐题替换）

# 3.3 校验
node scripts/validate.js subjects/math/data.js

# 3.4 打包
python scripts/build.py --data subjects/math/data.js --out dist/math-quiz.html
```

要点：

- **先写覆盖矩阵**（考点 × 卷），再逐题落笔，避免偏题和重复（模板见 `references/question-design.md`）
- 所有字段含义见 `references/data-schema.md`
- 每写完一套卷就跑一次 `validate.js`，错误会精确到“第几卷第几题”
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
| 五种题型渲染 | 单选 4 项、多选 5 项、填空输入框数量 = 空数、简答/问答有作答区 |
| 判分 | 单选点击即判；多选/填空提交后判分；解析与易错提醒显示 |
| 考试流程 | 切到考试模式 → 倒计时 → 交卷 → 成绩单（客观分 / 主观分）→ 自评后总分更新 |
| 移动端 | 390px 宽度无横向滚动，答题卡可打开 |
| 离线 | 断网可打开，页面无外部请求 |

**交付**：把 HTML 文件呈现给用户，说明套数、题量、题型分值、覆盖板块与使用方法；需要时一并提供 `data.js` 便于后续扩题。

## 第 5 步：换学科 / 扩题

**换学科**（三步）：

1. `new_subject.py --title "新学科 · 自测题库" --seal 新 --store-key new-subject-quiz --out subjects/new/data.js`（换 `title`、`seal`、`storeKey`、`preset`、`syllabus`）
2. 按 `references/question-design.md` 写题目，替换全部 `【待编写】`
3. `validate.js` + `build.py` 输出新 HTML

不要修改 `assets/template/` 与引擎；只有需要新增题型、改配色或加功能时才动模板。

**扩题**（加卷）：

1. 在 `data.js` 里新增 `const PAPER6_QUESTIONS = [...]`（题号仍从 1 到 N）
2. 在 `PAPERS` 末尾追加 `{ id:'p6', name:'模拟卷六', tag:'…', desc:'…', questions: PAPER6_QUESTIONS }`
3. 更新 `META.subtitle` / `META.paperNote` 里的套数与总题数
4. 跑 `validate.js`（检查跨卷重复题干提示）→ `build.py` → 浏览器抽查新卷

**扩题量**（加题）：同步修改 `SECTIONS` 的 `from/to/per/points` 与每套卷的题目，保持三处一致，再校验。

## 常见问题

| 现象 | 处理 |
|---|---|
| 校验报“题号必须从 1 起严格递增” | 检查 `questions` 的 `id` 或 `SECTIONS` 的 `from/to` 是否接上 |
| 校验报“type 与分节不一致” | 题目 `type` 写错，或该题号落在别的题型区间 |
| 校验报“占位符必须从 {{1}} 起连续编号” | 填空题 `{{n}}` 漏号、跳号或用了全角括号 |
| 页面空白 | 数据文件有 JS 语法错误（多余逗号、引号未闭合），用 `node --check` 检查 |
| 换学科后进度串了 | `META.storeKey` 未改，设为学科专属值 |
| 模板占位符没替换 | 必须通过 `build.py` 构建，不要直接拼文件 |

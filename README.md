# exam-quiz-web

**学科无关的刷题网页生成工作流（Agent Skill）**：把任意学科的复习提纲、教材、课件或笔记，变成**单文件、离线、可交互**的刷题网页——题库自由练习、模拟考试抽题组卷、自动判分、错题回顾、考点速查，一个 HTML 双击即用，无外部依赖。

换学科不需要改任何代码：界面与判分引擎固定在 `assets/template/`，学科差异只在 `data.js` 一份数据里。**题型也由上传的文档决定**——文档里有哪些题型（单选、判断、名词解释、计算题、案例分析、论述……），页面就按什么题型分节；题型名称与作答方式解耦，新题型只需声明它属于五种作答方式中的哪一种。

![桌面端预览](docs/screenshot-desktop.png)

<p align="center"><img src="docs/screenshot-mobile.png" width="300" alt="移动端预览"></p>

## 核心设计：练习是题库，考试才组卷

| 模式 | 职责 | 行为 |
|---|---|---|
| **练习模式** | 大型题库，自由浏览与练习 | 整个题库平铺展示，按题型导航、错题/未答筛选、答题卡跳转；即时判分、解析、主观题三档自评、重做本题；**不出题、不组卷** |
| **模拟考试** | 专门的出题环节 | 按文档题型结构（`SECTIONS` 蓝图）从题库**随机抽题组卷、生成一套独立试卷**；限时作答、交卷前隐藏答案、交卷后自动评分 + 主观题自评 + 成绩单 + 逐题解析；可重新组卷 |
| **状态隔离** | 互不干扰 | 练习作答与考试答卷分开存储；练习重做/重置不影响考试，重新组卷/清空考试不影响练习 |

## 工作流

```
资料（docx / pdf / md / 图片 / 网页）
  → ① 先看文档的题型结构，再提炼考点树（syllabus.md）
  → ② new_subject.py --structure 按文档题型生成脚手架（SECTIONS 组卷蓝图 + BANK 题库骨架）
  → ③ 按覆盖矩阵编写题目、解析、参考答案与评分要点（data.js）
  → ④ validate.js 校验 → build.py 打包
  → ⑤ 浏览器验收 → 交付单文件 HTML
```

完整说明见 [SKILL.md](SKILL.md)，展开版见 [references/workflow.md](references/workflow.md)，出题规范见 [references/question-design.md](references/question-design.md)，字段全表见 [references/data-schema.md](references/data-schema.md)。

## 特性

- **题型按文档来定**：分节名称与题量完全照搬文档题型，题型名称（`id`）与作答方式（`kind`）解耦
- **五种作答方式**：单选、多选（含不定项）、判断（√ / ×，点击即判）、填空（每空独立计分、多写法兼容）、主观（参考答案 + 评分要点 + 三档自评，适用于名词解释、计算、辨析、案例分析、论述等任意命名题型）
- **大型题库（BANK）**：所有题目平铺，每题唯一 `id`；练习模式自由浏览与筛选，不按试卷切分
- **考试组卷**：按 `SECTIONS` 的题型结构从题库随机抽题，现场生成试卷快照；每次重新组卷重新抽题
- **模拟考试**：限时倒计时、交卷前不显示答案、超时自动交卷、成绩单（总分 / 各题型得分 / 用时 / 错题号）
- **练习模式**：即时判分与详细解析、易错提醒、主观题自评、错题一键重做
- **答题卡**：按题型分组，答对 / 答错 / 部分掌握 / 待自评 / 未答五态，支持错题、未答筛选与跳转；考试中显示试卷题号
- **考点速查**：按知识板块整理的考前清单
- **离线单文件**：CSS / JS / 数据全部内联，无 CDN、无网络请求；进度存在本机 `localStorage`（兼容旧版状态自动迁移）
- **响应式**：桌面端侧栏 + 题卡，窄屏自动切换抽屉式答题卡

## 安装为 Skill

把 `exam-quiz-web/` 整个目录放到 Agent 的用户级 skills 目录（以 WorkBuddy 为例）：

```bash
# macOS / Linux
cp -r exam-quiz-web ~/.workbuddy-ai/skills/

# Windows (PowerShell)
Copy-Item -Recurse exam-quiz-web "$env:USERPROFILE\.workbuddy-ai\skills\"
```

之后在对话里说「根据这份提纲做一套刷题网页」「换成教育学再出一套」即可触发。

## 快速开始

需要 Python 3.8+；校验需要 Node.js（可选，未安装时 `build.py` 会提示并跳过校验）。

```bash
# 换学科：按文档题型结构生成脚手架（SECTIONS 组卷蓝图 + BANK 题库骨架）
# --structure "题型id:题数:每题分值[:作答方式]"；--papers 3 表示题库准备 3 组题（总题数 = 3 × 每卷题数）
python scripts/new_subject.py --title "高等数学 · 自测题库" --seal 数 \
  --store-key math-quiz --papers 3 --minutes 120 \
  --structure "single:10:2,fill:10:2,calc:6:5,short:4:5,essay:2:10" \
  --syllabus syllabus.md --out subjects/math/data.js

# 文档没有明确题型结构时，也可用预设（standard-100 / compact-60 / general-100）
python scripts/new_subject.py --title "教育学 · 自测题库" --seal 教 \
  --store-key edu-quiz --preset general-100 --papers 3 \
  --syllabus syllabus.md --out subjects/edu/data.js

# 校验
node scripts/validate.js subjects/math/data.js

# 打包
python scripts/build.py --data subjects/math/data.js --out dist/math-quiz.html

# 构建仓库自带的两个示例
python scripts/build.py --data examples/computer-networks/data.js --out dist/computer-networks.html
python scripts/build.py --data examples/cartography/data.js --out dist/cartography.html
```

仓库里已有构建好的示例，可直接打开体验：

- `examples/computer-networks/computer-networks-quiz.html` —— 计算机网络基础，**BANK 新格式，7 种题型 18 题 50 分**（演示题型按文档来定：单选、多选、判断、名词解释、填空、简答、问答）
- `examples/cartography/cartography-quiz.html` —— 地图学，**旧格式 5 套卷自动合并为 175 题题库**，模拟考试每次按蓝图抽 35 题 / 100 分组卷

## 示例：地图学 175 题题库

题库按文档题型结构覆盖 5 组题（共 175 题）：单选 50 题、多选 50 题、填空 50 题、简答 20 题、问答 5 题。练习模式自由浏览全部 175 题；模拟考试按蓝图（单选 10×2、多选 10×3、填空 10×2、简答 4×5、问答 1×10）随机抽 35 题、100 分、限时 120 分钟组卷。

## 目录结构

```
exam-quiz-web/
├── SKILL.md                 # Skill 入口：工作流与数据格式速览
├── README.md
├── LICENSE                  # MIT
├── assets/
│   ├── template/            # head.html（骨架+样式）、engine.js（引擎）、tail.html
│   └── presets/             # standard-100.json、compact-60.json、general-100.json（组卷蓝图预设）
├── scripts/
│   ├── new_subject.py       # 换学科脚手架（生成 BANK 题库骨架）
│   ├── validate.js          # 题库结构校验器（BANK + 旧格式 PAPERS）
│   └── build.py             # 校验 + 打包单文件 HTML
├── references/
│   ├── workflow.md          # 工作流详解与检查清单
│   ├── data-schema.md       # 数据字段全表
│   └── question-design.md   # 学科无关的出题规范
├── examples/
│   ├── computer-networks/   # 7 种题型 18 题小示例（BANK 新格式）
│   └── cartography/         # 175 题完整示例（旧格式 5 套卷）
└── docs/                    # 截图
```

## 校验器会检查什么

- `META` 必填字段、`storeKey` 字符集、`examMinutes` 为正数
- `SECTIONS` 题号从 1 连续（即组卷蓝图题号）、`points = per × 题数`、颜色格式、`id` 为字母开头的合法标识
- 每个分节都有有效作答方式 `kind`（`single` / `multi` / `judge` / `fill` / `subjective`）；自定义题型 `id` 必须显式给出 `kind`，旧数据缺省时按内置别名推断
- **`BANK` 新格式**：每题 `id` 必填且唯一、`type` 必须是已定义题型、题干不重复；每种题型的题库题数必须 ≥ 组卷需要的题数（`from–to` 区间长度）；同时提供 `BANK` 与 `PAPERS` 时提示以 `BANK` 为准
- **旧格式 `PAPERS`**：每套卷题量与总题号一致、题号 1..N 递增、`type` 与所属分节 `id` 一致；跨卷重复题干给出提示
- 单选答案合法且在选项范围内；多选答案合法且至少 1 个（只有 1 个时提示）；判断题 `answer` 为布尔值；解析非空
- 填空题 `{{n}}` 占位符连续、与 `answer` 组数一致、每组答案非空
- 主观题（`kind: 'subjective'`）`model` 与 `rubric` 完整、每条评分要点含 `s` 与 `p`
- `SYLLABUS` 结构；多选全选、评分要点分值与 `per` 不一致等给出提示

## 许可

[MIT](LICENSE)

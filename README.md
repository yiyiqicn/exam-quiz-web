# exam-quiz-web

**学科无关的刷题网页生成工作流（Agent Skill）**：把任意学科的复习提纲、教材、课件或笔记，变成**单文件、离线、可交互**的刷题网页——练习模式、模拟考试、自动判分、错题回顾、考点速查，一个 HTML 双击即用，无外部依赖。

换学科不需要改任何代码：界面与判分引擎固定在 `assets/template/`，学科差异只在 `data.js` 一份数据里。

![桌面端预览](docs/screenshot-desktop.png)

<p align="center"><img src="docs/screenshot-mobile.png" width="300" alt="移动端预览"></p>

## 工作流

```
资料（docx / pdf / md / 图片 / 网页）
  → ① 提炼考点树（syllabus.md）
  → ② new_subject.py 生成题库脚手架（选预设：35 题 100 分 / 18 题 60 分）
  → ③ 按覆盖矩阵编写题目、解析、参考答案与评分要点（data.js）
  → ④ validate.js 校验 → build.py 打包
  → ⑤ 浏览器验收 → 交付单文件 HTML
```

完整说明见 [SKILL.md](SKILL.md)，展开版见 [references/workflow.md](references/workflow.md)，出题规范见 [references/question-design.md](references/question-design.md)，字段全表见 [references/data-schema.md](references/data-schema.md)。

## 特性

- **五种题型**：单项选择、多项选择、填空（每空独立计分、多写法兼容）、简答、问答（参考答案 + 评分要点 + 三档自评）
- **多套模拟卷**：每套独立保存进度与成绩，切换即用
- **模拟考试**：限时倒计时、交卷前不显示答案、超时自动交卷、成绩单（总分 / 各题型得分 / 用时 / 错题号）
- **练习模式**：即时判分与详细解析、易错提醒、错题一键重做
- **答题卡**：按题型分组，答对 / 答错 / 部分掌握 / 待自评 / 未答五态，支持错题、未答筛选与跳转
- **考点速查**：按知识板块整理的考前清单
- **离线单文件**：CSS / JS / 数据全部内联，无 CDN、无网络请求；进度存在本机 `localStorage`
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
# 换学科：为新学科生成脚手架（data.js 骨架）
python scripts/new_subject.py --title "高等数学 · 自测题库" --seal 数 \
  --store-key math-quiz --preset standard-100 --papers 3 \
  --syllabus syllabus.md --out subjects/math/data.js

# 校验
node scripts/validate.js subjects/math/data.js

# 打包
python scripts/build.py --data subjects/math/data.js --out dist/math-quiz.html

# 构建仓库自带的两个示例
python scripts/build.py --data examples/computer-networks/data.js --out dist/computer-networks.html
python scripts/build.py --data examples/cartography/data.js --out dist/cartography.html
```

仓库里已有构建好的示例，可直接打开体验：

- `examples/computer-networks/computer-networks-quiz.html` —— 计算机网络基础，1 套卷 12 题 40 分（小示例）
- `examples/cartography/cartography-quiz.html` —— 地图学，**5 套模拟卷 175 题**（完整成品）

## 示例：地图学 5 套卷

| 试卷 | 定位 | 侧重 |
|---|---|---|
| 模拟卷一 | 基础巩固 | 覆盖提纲全部考点，难度贴近常规考试 |
| 模拟卷二 | 强化提升 | 投影分带计算、概念辨析与表示方法 |
| 模拟卷三 | 冲刺提分 | 综合性强，侧重知识串联与易错点 |
| 模拟卷四 | 综合应用 | 分带与比例尺计算、图表判读与综合应用 |
| 模拟卷五 | 查漏补缺 | 易混概念与分类体系，考前最后一遍查漏 |

每套 35 题 100 分：单选 10×2、多选 10×3、填空 10×2、简答 4×5、问答 1×10。

## 目录结构

```
exam-quiz-web/
├── SKILL.md                 # Skill 入口：工作流与数据格式速览
├── README.md
├── LICENSE                  # MIT
├── assets/
│   ├── template/            # head.html（骨架+样式）、engine.js（引擎）、tail.html
│   └── presets/             # standard-100.json、compact-60.json
├── scripts/
│   ├── new_subject.py       # 换学科脚手架
│   ├── validate.js          # 题库结构校验器
│   └── build.py             # 校验 + 打包单文件 HTML
├── references/
│   ├── workflow.md          # 工作流详解与检查清单
│   ├── data-schema.md       # 数据字段全表
│   └── question-design.md   # 学科无关的出题规范
├── examples/
│   ├── computer-networks/   # 12 题小示例（计算机网络基础）
│   └── cartography/         # 175 题完整示例（地图学 5 套卷）
└── docs/                    # 截图
```

## 校验器会检查什么

- `META` 必填字段、`storeKey` 字符集、`examMinutes` 为正数
- `SECTIONS` 题号从 1 连续、`points = per × 题数`、颜色格式
- 每套卷题量与总题号一致、题号 1..N 递增、`type` 与所属分节一致
- 单选 / 多选答案合法且在选项范围内、解析非空
- 填空题 `{{n}}` 占位符连续、与 `answer` 组数一致、每组答案非空
- 主观题 `model` 与 `rubric` 完整、每条评分要点含 `s` 与 `p`
- `SYLLABUS` 结构；跨卷重复题干、多选全选等给出提示

## 许可

[MIT](LICENSE)

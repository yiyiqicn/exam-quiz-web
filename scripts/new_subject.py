#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
换学科脚手架：为新学科生成一份可直接填写的题库数据文件（data.js）。

题型结构优先按文档来定，两种方式任选：
  1) --structure "single:10:2,judge:10:1,term:5:4,short:5:6,essay:2:10"
     直接按“题型:题数:每题分值”描述文档里的题型结构（可加第 4 段指定作答方式）
  2) --preset standard-100 | compact-60 | general-100 | 自定义预设 JSON 路径
     文档没有明确题型结构时使用预设

用法:
    python scripts/new_subject.py --title "高等数学 · 自测题库" --seal 数 \
        --store-key math-quiz --papers 3 --minutes 120 \
        --structure "single:10:2,fill:10:2,calc:6:5,short:4:5,essay:2:10" \
        --syllabus subjects/math/syllabus.md --out subjects/math/data.js

说明:
    - 题型 id 可自由命名（如 term/calc/case/analysis），kind 决定作答与判分方式：
      single 单选 | multi 多选（含不定项）| judge 判断 | fill 填空 | subjective 主观（参考答案+自评）
    - 常用题型别名：single multi judge fill term short calc analysis case essay qa
    - --syllabus 支持 Markdown/文本：以 "## " 开头的行作为分组标题，以 "- " 或 "* " 开头的行作为考点条目
    - 生成的题目为占位骨架（带【待编写】标记），填完内容后用 build.py 校验并打包
"""
import argparse
import io
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PRESET_DIR = os.path.join(ROOT, 'assets', 'presets')

KINDS = ['single', 'multi', 'fill', 'judge', 'subjective']
LEGACY_KIND = {'single': 'single', 'multi': 'multi', 'fill': 'fill', 'judge': 'judge', 'short': 'subjective', 'essay': 'subjective'}

TYPE_DEFS = {
    'single':   {'name': '单项选择题', 'short': '单选', 'kind': 'single',     'hint': '每题只有一个正确选项。'},
    'multi':    {'name': '多项选择题', 'short': '多选', 'kind': 'multi',      'hint': '每题有两个或两个以上正确选项，多选、少选、错选均不得分。'},
    'judge':    {'name': '判断题',     'short': '判断', 'kind': 'judge',      'hint': '判断每小题的正误。'},
    'fill':     {'name': '填空题',     'short': '填空', 'kind': 'fill',       'hint': '按标准答案评阅。'},
    'term':     {'name': '名词解释',   'short': '名解', 'kind': 'subjective', 'hint': '写出定义或要点即可，对照参考答案自评。'},
    'short':    {'name': '简答题',     'short': '简答', 'kind': 'subjective', 'hint': '写出要点即可，对照参考答案自评。'},
    'calc':     {'name': '计算题',     'short': '计算', 'kind': 'subjective', 'hint': '写出主要步骤与结果，对照参考答案自评。'},
    'analysis': {'name': '辨析题',     'short': '辨析', 'kind': 'subjective', 'hint': '先判断正误再说明理由，对照参考答案自评。'},
    'case':     {'name': '案例分析题', 'short': '案例', 'kind': 'subjective', 'hint': '结合材料分点作答，对照参考答案自评。'},
    'essay':    {'name': '论述题',     'short': '论述', 'kind': 'subjective', 'hint': '要求论述完整、条理清楚，对照参考答案自评。'},
    'qa':       {'name': '问答题',     'short': '问答', 'kind': 'subjective', 'hint': '要求条理清楚，对照参考答案与评分要点自评。'},
}

PALETTE = [
    ('#1F5C4F', '#E2EEE8'), ('#8A5A2B', '#F3E8D5'), ('#2F5D7C', '#E1EBF2'),
    ('#9C4A2F', '#F6E4DB'), ('#5B4A7A', '#ECE7F3'), ('#4A6B3A', '#E6EEDF'),
    ('#7A3E5B', '#F0E2EA'), ('#3E5A6E', '#E2EAF0'),
]


def fail(msg):
    sys.stderr.write('✗ ' + msg + '\n')
    sys.exit(1)


def num(v):
    v = float(v)
    return int(v) if v == int(v) else round(v, 2)


def load_preset(name):
    path = name if os.path.isfile(name) else os.path.join(PRESET_DIR, name + '.json')
    if not os.path.isfile(path):
        avail = ', '.join(sorted(f[:-5] for f in os.listdir(PRESET_DIR) if f.endswith('.json')))
        fail('找不到预设 %s（可用：%s，或传入自定义预设 JSON 路径）' % (name, avail))
    with io.open(path, encoding='utf-8') as f:
        preset = json.load(f)
    if not isinstance(preset, dict) or not isinstance(preset.get('sections'), list) or not preset['sections']:
        fail('预设 %s 格式不正确：需要包含非空的 sections 数组' % path)
    for s in preset.get('sections', []):
        if not s.get('kind'):
            s['kind'] = LEGACY_KIND.get(s.get('id'), s.get('id'))
    return preset


def parse_structure(spec):
    """把 "single:10:2,judge:10:1,term:5:4" 解析为 SECTIONS。"""
    sections = []
    seen = set()
    qid = 1
    parts = [p.strip() for p in spec.replace('，', ',').split(',') if p.strip()]
    if not parts:
        fail('--structure 不能为空')
    for idx, part in enumerate(parts):
        f = [x.strip() for x in part.split(':')]
        if len(f) not in (3, 4):
            fail('--structure 片段格式应为 题型:题数:每题分值[:作答方式]，实际为 "%s"' % part)
        tid = f[0]
        if not re.match(r'^[A-Za-z][A-Za-z0-9_-]*$', tid):
            fail('题型 id "%s" 不合法：只能由字母、数字、-、_ 组成，且必须以英文字母开头（如 single / judge / term / calc / case）' % tid)
        if tid in seen:
            fail('题型 id "%s" 重复，请为每种题型使用不同 id' % tid)
        seen.add(tid)
        try:
            cnt = int(f[1])
            per = num(f[2])
        except (TypeError, ValueError, OverflowError):
            fail('题型 "%s" 的题数与分值必须为数字（题数为正整数，分值可为小数），实际为 "%s:%s"' % (tid, f[1], f[2]))
        if cnt < 1 or per <= 0:
            fail('题型 "%s" 的题数与分值必须为正数' % tid)
        defn = TYPE_DEFS.get(tid, {})
        kind = f[3] if len(f) == 4 else defn.get('kind')
        if kind not in KINDS:
            fail('题型 "%s" 缺少有效作答方式（kind 只能是 %s；自定义题型请用 题型:题数:分值:kind）' % (tid, ' / '.join(KINDS)))
        name = defn.get('name', tid)
        short = defn.get('short', tid[:2])
        hint = defn.get('hint', '按参考答案自评。' if kind == 'subjective' else '')
        color, soft = PALETTE[idx % len(PALETTE)]
        points = num(per * cnt)
        desc = '共 %d 题，每题 %s 分，共 %s 分。%s' % (cnt, num(per), points, hint)
        sections.append({
            'id': tid, 'name': name, 'short': short, 'kind': kind,
            'from': qid, 'to': qid + cnt - 1, 'per': num(per), 'points': points,
            'color': color, 'soft': soft, 'desc': desc,
        })
        qid += cnt
    return sections


def parse_syllabus(path):
    groups = []
    with io.open(path, encoding='utf-8') as f:
        for raw in f:
            line = raw.strip()
            if not line:
                continue
            if line.startswith('##'):
                groups.append({'title': line.lstrip('#').strip() or '未命名板块', 'items': []})
            elif line[:2] in ('- ', '* ', '• '):
                item = line[2:].strip()
                if not item:
                    continue
                if not groups:
                    groups.append({'title': '知识板块一', 'items': []})
                groups[-1]['items'].append(item)
            elif line.startswith('#'):
                continue
            else:
                if not groups:
                    groups.append({'title': '知识板块一', 'items': []})
                groups[-1]['items'].append(line)
    return [g for g in groups if g['items']]


def q(obj):
    """把 dict 序列化成单行 JS 对象字面量。"""
    return json.dumps(obj, ensure_ascii=False)


def skeleton_questions(sec, paper_name):
    out = []
    kind = sec.get('kind') or LEGACY_KIND.get(sec['id'], sec['id'])
    per = sec['per']
    for qid in range(sec['from'], sec['to'] + 1):
        if kind == 'single':
            out.append({
                'id': qid, 'type': sec['id'],
                'stem': '【待编写】%s 第 %d 题（%s）题干（　）。' % (paper_name, qid, sec['short']),
                'options': ['选项 A', '选项 B', '选项 C', '选项 D'],
                'answer': 'A',
                'knowledge': '【待填写】知识点',
                'analysis': '【待编写】解析：说明正确项为什么对、干扰项错在哪。',
                'tip': '【可选】易错提醒'
            })
        elif kind == 'multi':
            out.append({
                'id': qid, 'type': sec['id'],
                'stem': '【待编写】%s 第 %d 题（%s）题干（　）。' % (paper_name, qid, sec['short']),
                'options': ['选项 A', '选项 B', '选项 C', '选项 D', '选项 E'],
                'answer': ['A', 'B'],
                'knowledge': '【待填写】知识点',
                'analysis': '【待编写】解析：逐项说明正误。',
                'tip': '【可选】易错提醒'
            })
        elif kind == 'judge':
            out.append({
                'id': qid, 'type': sec['id'],
                'stem': '【待编写】%s 第 %d 题（%s）陈述句。' % (paper_name, qid, sec['short']),
                'answer': True,
                'knowledge': '【待填写】知识点',
                'analysis': '【待编写】解析：说明判断依据。'
            })
        elif kind == 'fill':
            out.append({
                'id': qid, 'type': sec['id'],
                'stem': '【待编写】%s 第 %d 题（%s）题干，第一个空 {{1}}，第二个空 {{2}}。' % (paper_name, qid, sec['short']),
                'answer': [['答案一'], ['答案二']],
                'knowledge': '【待填写】知识点',
                'analysis': '【待编写】解析。'
            })
        else:
            half = num(per / 2)
            out.append({
                'id': qid, 'type': sec['id'],
                'stem': '【待编写】%s 第 %d 题（%s）题干' % (paper_name, qid, sec['short']),
                'knowledge': '【待填写】知识点',
                'model': '<p>【待编写】参考答案，分点分段，关键术语加粗。</p>',
                'rubric': [
                    {'s': '%s 分' % half, 'p': '【待编写】评分要点 1'},
                    {'s': '%s 分' % num(per - half), 'p': '【待编写】评分要点 2'}
                ]
            })
    return out


def main():
    ap = argparse.ArgumentParser(description='为新学科生成题库数据脚手架')
    ap.add_argument('--title', required=True, help='页面标题，如 "高等数学 · 自测题库"')
    ap.add_argument('--seal', default='题', help='印章字（单字）')
    ap.add_argument('--store-key', default='', help='localStorage 键名（建议每个学科唯一，如 math-quiz）')
    ap.add_argument('--preset', default='standard-100', help='试卷结构预设（standard-100 / compact-60 / general-100 / 自定义 JSON 路径）')
    ap.add_argument('--structure', default='', help='按文档题型结构生成，如 "single:10:2,judge:10:1,term:5:4,short:5:6,essay:2:10"（优先于 --preset）')
    ap.add_argument('--papers', type=int, default=3, help='模拟卷套数（默认 3）')
    ap.add_argument('--minutes', type=int, default=120, help='模拟考试限时（分钟）')
    ap.add_argument('--syllabus', default='', help='考点清单文件（Markdown/文本，## 分组，- 条目）')
    ap.add_argument('--subtitle', default='', help='页面副标题（默认自动生成）')
    ap.add_argument('--paper-prefix', default='模拟卷', help='试卷名前缀（默认“模拟卷”）')
    ap.add_argument('--out', required=True, help='输出 data.js 路径')
    ap.add_argument('--force', action='store_true', help='覆盖已存在的输出文件')
    args = ap.parse_args()

    if args.papers < 1:
        fail('--papers 至少为 1')
    if args.minutes < 1:
        fail('--minutes 必须为正整数（分钟）')

    if args.structure:
        sections = parse_structure(args.structure)
        preset_name = '自定义题型结构'
    else:
        preset = load_preset(args.preset)
        sections = preset['sections']
        preset_name = preset.get('name', args.preset)

    total_q = sections[-1]['to']
    total_pts = sum(s['points'] for s in sections)

    out_path = os.path.abspath(args.out)
    if os.path.exists(out_path) and not args.force:
        fail('目标文件已存在：%s（加 --force 覆盖）' % out_path)

    seal = args.seal[:1] or '题'
    if args.store_key:
        store_key = args.store_key
        if not re.match(r'^[A-Za-z0-9_-]+$', store_key):
            fail('--store-key 只能包含英文字母、数字、-、_，实际为 "%s"' % store_key)
    else:
        base = os.path.splitext(os.path.basename(out_path))[0]
        base = re.sub(r'[^A-Za-z0-9_-]+', '-', base).strip('-_')
        store_key = 'quiz-' + (base or 'subject')
    subtitle = args.subtitle or ('%d 套%s · 共 %d 题 · 满分 %d 分' % (args.papers, args.paper_prefix, args.papers * total_q, total_pts))
    paper_note = '%d 套%s · 共 %d 题' % (args.papers, args.paper_prefix, args.papers * total_q)

    syllabus = []
    if args.syllabus:
        if not os.path.isfile(args.syllabus):
            fail('找不到考点清单文件：' + args.syllabus)
        syllabus = parse_syllabus(args.syllabus)
    if not syllabus:
        syllabus = [{'title': '知识板块一', 'items': ['【待编写】考点 1', '【待编写】考点 2']}]

    cn = '一二三四五六七八九十'
    tags = ['基础巩固', '强化提升', '冲刺提分', '综合应用', '查漏补缺', '模拟实战']
    descs = ['覆盖主要考点，难度贴近常规考试。', '侧重重点与难点，强化知识运用。', '综合性较强，侧重知识串联与易错点。',
             '侧重计算、判读与综合应用。', '聚焦易混概念，适合考前查漏补缺。', '按正式考试节奏完整演练。']

    L = []
    L.append('/* ============================================================')
    L.append(' * %s' % args.title)
    L.append(' * 由 scripts/new_subject.py 生成（题型结构：%s）' % preset_name)
    L.append(' * 把所有【待编写】【待填写】【可选】占位内容替换为真实题目后，运行：')
    L.append(' *   python scripts/build.py --data %s --out dist/quiz.html' % args.out.replace('\\', '/'))
    L.append(' * ============================================================ */')
    L.append('')
    L.append('const META = {')
    L.append("  title: %s," % q(args.title))
    L.append("  seal: %s," % q(seal))
    L.append("  subtitle: %s," % q(subtitle))
    L.append("  paperNote: %s," % q(paper_note))
    L.append("  examMinutes: %d," % args.minutes)
    L.append("  storeKey: %s" % q(store_key))
    L.append('};')
    L.append('')
    L.append('const SECTIONS = [')
    for i, s in enumerate(sections):
        comma = ',' if i < len(sections) - 1 else ''
        L.append('  ' + q(s) + comma)
    L.append('];')
    L.append('')

    for pi in range(args.papers):
        name = '%s%s' % (args.paper_prefix, cn[pi] if pi < len(cn) else str(pi + 1))
        var = 'PAPER%d_QUESTIONS' % (pi + 1)
        L.append('/* ---------------- %s ---------------- */' % name)
        L.append('const %s = [' % var)
        for si, sec in enumerate(sections):
            L.append('  /* ---- %s ---- */' % sec['name'])
            qs = skeleton_questions(sec, name)
            for qi, item in enumerate(qs):
                last_q = (si == len(sections) - 1 and qi == len(qs) - 1)
                L.append('  ' + q(item) + ('' if last_q else ','))
        L.append('];')
        L.append('')

    L.append('const PAPERS = [')
    for pi in range(args.papers):
        name = '%s%s' % (args.paper_prefix, cn[pi] if pi < len(cn) else str(pi + 1))
        comma = ',' if pi < args.papers - 1 else ''
        short = '卷' + (cn[pi] if pi < len(cn) else str(pi + 1))
        L.append('  { id: \'p%d\', name: %s, shortName: %s, tag: %s, desc: %s, questions: PAPER%d_QUESTIONS }%s' % (
            pi + 1, q(name), q(short), q(tags[pi % len(tags)]), q(descs[pi % len(descs)]), pi + 1, comma))
    L.append('];')
    L.append('')
    L.append('/* 考点速查（依据资料整理） */')
    L.append('const SYLLABUS = [')
    for gi, g in enumerate(syllabus):
        comma = ',' if gi < len(syllabus) - 1 else ''
        L.append('  { title: %s, items: [' % q(g['title']))
        for ii, it in enumerate(g['items']):
            L.append('    %s%s' % (q(it), ',' if ii < len(g['items']) - 1 else ''))
        L.append('  ] }%s' % comma)
    L.append('];')
    L.append('')

    os.makedirs(os.path.dirname(out_path) or '.', exist_ok=True)
    with io.open(out_path, 'w', encoding='utf-8', newline='\n') as f:
        f.write('\n'.join(L))

    print('✓ 已生成脚手架: ' + out_path)
    print('  题型结构: %s | %d 套卷 × %d 题 = %d 题 | 每套满分 %d 分 | 限时 %d 分钟' % (
        preset_name, args.papers, total_q, args.papers * total_q, total_pts, args.minutes))
    print('  分节: ' + '；'.join('%s(%s) %d–%d 题 × %s 分' % (s['name'], s['kind'], s['from'], s['to'], s['per']) for s in sections))
    print('  存储键: ' + store_key)
    print('  下一步: 填写题目内容（搜索【待编写】）→ python scripts/build.py --data %s --out dist/quiz.html' % args.out.replace('\\', '/'))


if __name__ == '__main__':
    main()

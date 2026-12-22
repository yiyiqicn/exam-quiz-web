#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
换学科脚手架：为新学科生成一份可直接填写的题库数据文件（data.js）。

用法:
    python scripts/new_subject.py --title "高等数学 · 自测题库" --seal 数 \
        --store-key math-quiz --papers 3 --out subjects/math/data.js \
        --syllabus subjects/math/syllabus.md

    python scripts/new_subject.py --preset compact-60 --title "中国近代史纲要 · 自测题库" \
        --seal 史 --store-key history-quiz --papers 2 --out subjects/history/data.js

说明:
    - 预设来自 assets/presets/*.json（standard-100 默认，compact-60 可选），也可以传自定义预设路径
    - --syllabus 支持 Markdown/文本：以 "## " 开头的行作为分组标题，以 "- " 或 "* " 开头的行作为考点条目
    - 生成的题目为占位骨架（带【待编写】标记），填完内容后用 build.py 校验并打包
"""
import argparse
import io
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PRESET_DIR = os.path.join(ROOT, 'assets', 'presets')


def fail(msg):
    sys.stderr.write('✗ ' + msg + '\n')
    sys.exit(1)


def load_preset(name):
    path = name if os.path.isfile(name) else os.path.join(PRESET_DIR, name + '.json')
    if not os.path.isfile(path):
        avail = ', '.join(sorted(f[:-5] for f in os.listdir(PRESET_DIR) if f.endswith('.json')))
        fail('找不到预设 %s（可用：%s，或传入自定义预设 JSON 路径）' % (name, avail))
    with io.open(path, encoding='utf-8') as f:
        return json.load(f)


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
    groups = [g for g in groups if g['items']]
    return groups


def q(obj):
    """把 dict 序列化成紧凑的单行 JS 对象字面量。"""
    return json.dumps(obj, ensure_ascii=False)


def skeleton_questions(sec, paper_name):
    out = []
    for qid in range(sec['from'], sec['to'] + 1):
        t = sec['id']
        if t == 'single':
            out.append({
                'id': qid, 'type': 'single',
                'stem': '【待编写】%s 第 %d 题（单选）题干' % (paper_name, qid),
                'options': ['选项 A', '选项 B', '选项 C', '选项 D'],
                'answer': 'A',
                'knowledge': '【待填写】知识点',
                'analysis': '【待编写】解析：说明正确项为什么对、干扰项错在哪。',
                'tip': '【可选】易错提醒'
            })
        elif t == 'multi':
            out.append({
                'id': qid, 'type': 'multi',
                'stem': '【待编写】%s 第 %d 题（多选）题干' % (paper_name, qid),
                'options': ['选项 A', '选项 B', '选项 C', '选项 D', '选项 E'],
                'answer': ['A', 'B'],
                'knowledge': '【待填写】知识点',
                'analysis': '【待编写】解析：逐项说明正误。',
                'tip': '【可选】易错提醒'
            })
        elif t == 'fill':
            out.append({
                'id': qid, 'type': 'fill',
                'stem': '【待编写】%s 第 %d 题（填空）题干，第一个空 {{1}}，第二个空 {{2}}。' % (paper_name, qid),
                'answer': [['答案一'], ['答案二']],
                'knowledge': '【待填写】知识点',
                'analysis': '【待编写】解析。'
            })
        else:
            out.append({
                'id': qid, 'type': t,
                'stem': '【待编写】%s 第 %d 题（%s）题干' % (paper_name, qid, '简答' if t == 'short' else '问答'),
                'knowledge': '【待填写】知识点',
                'model': '<p>【待编写】参考答案，分点分段，关键术语加粗。</p>',
                'rubric': [
                    {'s': '%.1f 分' % (sec['per'] / 2), 'p': '【待编写】评分要点 1'},
                    {'s': '%.1f 分' % (sec['per'] / 2), 'p': '【待编写】评分要点 2'}
                ]
            })
    return out


def main():
    ap = argparse.ArgumentParser(description='为新学科生成题库数据脚手架')
    ap.add_argument('--title', required=True, help='页面标题，如 "高等数学 · 自测题库"')
    ap.add_argument('--seal', default='题', help='印章字（单字）')
    ap.add_argument('--store-key', default='', help='localStorage 键名（建议每个学科唯一，如 math-quiz）')
    ap.add_argument('--preset', default='standard-100', help='试卷结构预设（standard-100 / compact-60 / 自定义 JSON 路径）')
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
    preset = load_preset(args.preset)
    sections = preset['sections']
    total_q = sections[-1]['to']
    total_pts = sum(s['points'] for s in sections)

    out_path = os.path.abspath(args.out)
    if os.path.exists(out_path) and not args.force:
        fail('目标文件已存在：%s（加 --force 覆盖）' % out_path)

    seal = args.seal[:1] or '题'
    store_key = args.store_key or ('quiz-' + os.path.splitext(os.path.basename(out_path))[0])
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
    L.append(' * 由 scripts/new_subject.py 生成（预设：%s）' % preset.get('name', args.preset))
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
    print('  结构: %s | %d 套卷 × %d 题 = %d 题 | 每套满分 %d 分 | 限时 %d 分钟' % (
        preset.get('name', args.preset), args.papers, total_q, args.papers * total_q, total_pts, args.minutes))
    print('  存储键: ' + store_key)
    print('  下一步: 填写题目内容（搜索【待编写】）→ python scripts/build.py --data %s --out dist/quiz.html' % args.out.replace('\\', '/'))


if __name__ == '__main__':
    main()

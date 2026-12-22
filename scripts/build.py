#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
把题库数据与页面模板打包成单个离线 HTML。

用法:
    python scripts/build.py --data examples/computer-networks/data.js --out dist/computer-networks.html
    python scripts/build.py --data questions.json --out dist/quiz.html
    python scripts/build.py --data a.js --out dist/quiz.html --skip-validate

说明:
    - data 支持 .js（定义 META / SECTIONS / BANK / SYLLABUS，或旧格式 PAPERS）或 .json（同名键）
    - 打包前调用 scripts/validate.js 校验数据结构（需要 Node.js；--skip-validate 可跳过）
    - 输出为单文件 HTML，无任何外部依赖，双击即可在浏览器中使用
"""
import argparse
import html as html_lib
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)


def fail(msg):
    sys.stderr.write('✗ ' + msg + '\n')
    sys.exit(1)


def json_to_js(path):
    """把 JSON 题库转换为引擎约定的 JS 常量。"""
    with io.open(path, encoding='utf-8') as f:
        obj = json.load(f)
    if not isinstance(obj, dict):
        fail('JSON 数据顶层必须是对象，包含 meta / sections / bank（或 papers）/ syllabus')
    meta = obj.get('meta') or obj.get('META') or {}
    sections = obj.get('sections') or obj.get('SECTIONS') or []
    bank = obj.get('bank') if 'bank' in obj else obj.get('BANK')
    papers = obj.get('papers') or obj.get('PAPERS') or []
    syllabus = obj.get('syllabus') or obj.get('SYLLABUS') or []
    dump = lambda v: json.dumps(v, ensure_ascii=False, indent=2)
    out = (
        '/* 由 JSON 题库自动转换生成 */\n'
        'const META = ' + dump(meta) + ';\n\n'
        'const SECTIONS = ' + dump(sections) + ';\n\n'
    )
    if bank is not None:
        out += 'const BANK = ' + dump(bank) + ';\n\n'
    if papers or bank is None:
        out += 'const PAPERS = ' + dump(papers) + ';\n\n'
    out += 'const SYLLABUS = ' + dump(syllabus) + ';\n'
    return out


def run_validate(script, data_path):
    node = shutil.which('node')
    if not node:
        sys.stderr.write('! 未检测到 Node.js，跳过结构校验（建议安装 Node 后重跑以校验题目数据）\n')
        return None
    proc = subprocess.run([node, script, data_path], capture_output=True, text=True, encoding='utf-8', errors='replace')
    if proc.stderr.strip():
        sys.stderr.write(proc.stderr.rstrip() + '\n')
    if proc.returncode != 0:
        fail('题库数据校验未通过，已中止打包。')
    for line in reversed(proc.stdout.strip().splitlines()):
        line = line.strip()
        if line.startswith('{') and line.endswith('}'):
            try:
                return json.loads(line)
            except ValueError:
                pass
    return None


def main():
    ap = argparse.ArgumentParser(description='打包单文件刷题网页')
    ap.add_argument('--data', required=True, help='题库数据文件（.js 或 .json）')
    ap.add_argument('--out', required=True, help='输出 HTML 路径')
    ap.add_argument('--template-dir', default=os.path.join(ROOT, 'assets', 'template'), help='模板目录（默认 assets/template）')
    ap.add_argument('--skip-validate', action='store_true', help='跳过 Node 校验（不推荐）')
    args = ap.parse_args()

    data_path = os.path.abspath(args.data)
    if not os.path.isfile(data_path):
        fail('找不到数据文件: ' + data_path)
    tdir = os.path.abspath(args.template_dir)
    for name in ('head.html', 'engine.js', 'tail.html'):
        if not os.path.isfile(os.path.join(tdir, name)):
            fail('模板缺失: ' + os.path.join(tdir, name))

    if data_path.lower().endswith('.json'):
        data_js = json_to_js(data_path)
        fd, tmp = tempfile.mkstemp(suffix='.js', prefix='quiz-data-')
        with io.open(fd, 'w', encoding='utf-8') as f:
            f.write(data_js)
        check_path = tmp
    else:
        with io.open(data_path, encoding='utf-8') as f:
            data_js = f.read()
        check_path = data_path
        tmp = None

    report = None
    try:
        if not args.skip_validate:
            report = run_validate(os.path.join(HERE, 'validate.js'), check_path)
    finally:
        if tmp and os.path.exists(tmp):
            os.remove(tmp)

    if '</script' in data_js.lower():
        fail('数据中包含 "</script"（会提前结束页面脚本、破坏页面）。请改写为 &lt;/script&gt; 或避免出现该字符串。')
    if 'const SYLLABUS' not in data_js:
        data_js = data_js.rstrip() + '\n\nconst SYLLABUS = [];\n'
    if not data_js.endswith('\n'):
        data_js += '\n'

    meta = (report or {}).get('meta') or {}
    title = str(meta.get('title') or '自测题库')
    seal = str(meta.get('seal') or '题')[:1]

    head = io.open(os.path.join(tdir, 'head.html'), encoding='utf-8').read()
    head = head.replace('{{TITLE}}', html_lib.escape(title, quote=True)).replace('{{SEAL_URL}}', urllib.parse.quote(seal)).replace('{{SEAL}}', html_lib.escape(seal))
    engine = io.open(os.path.join(tdir, 'engine.js'), encoding='utf-8').read()
    tail = io.open(os.path.join(tdir, 'tail.html'), encoding='utf-8').read()
    if not engine.endswith('\n'):
        engine += '\n'

    html = head + data_js + engine + tail
    out_path = os.path.abspath(args.out)
    os.makedirs(os.path.dirname(out_path) or '.', exist_ok=True)
    with io.open(out_path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(html)

    stats = (report or {}).get('stats')
    size_kb = os.path.getsize(out_path) / 1024
    print('✓ 已生成: ' + out_path + '  (%.1f KB)' % size_kb)
    if stats:
        if stats.get('bank'):
            bp = stats.get('blueprint') or {}
            secs = '、'.join('%s %d 题' % (x['name'], x['count']) for x in stats.get('bySection', []))
            print('  题库 %d 题（%s）· 模拟考试组卷 %s 题 / %s 分' % (
                stats.get('questions', 0), secs, bp.get('questions', 0), bp.get('points', 0)))
        else:
            bp = stats.get('blueprint') or {}
            print('  旧格式多套卷 %d 套已合并为题库 · 题目 %d 道 · 模拟考试组卷 %s 题 / %s 分' % (
                stats.get('papers', 0), stats.get('questions', 0),
                bp.get('questions', 0), bp.get('points', 0)))
            print('  模拟考试按题型结构从题库随机抽题，每次生成 1 套新试卷')
    if not report and not args.skip_validate:
        print('  （未获得校验统计：可能未安装 Node.js）')


if __name__ == '__main__':
    main()

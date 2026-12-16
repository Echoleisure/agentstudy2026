#!/usr/bin/env python3
"""Validate the shared module kit and each learning sub-site."""
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
modules = ['docker', 'k8s', 'cloud-network', 'ai-coding', 'edge-llm']
secrets = ['prod-boson', 'boson-worker', 'sensecore', 'zhanglingfei', '毕设', '硕士', '私人仓库部署']
lesson_keys = ['id', 'title', 'one', 'principle', 'flow', 'pitfalls', 'testView']
question_keys = ['id', 'topic', 'question', 'answer', 'followups', 'testing']

def load_module(path):
    text = path.read_text(encoding='utf-8')
    prefix = 'window.MODULE_DATA = '
    assert text.startswith(prefix), path
    body = text[len(prefix):].strip()
    if body.endswith(';'):
        body = body[:-1]
    return text, json.loads(body)

def scan(name, text):
    lowered = text.lower()
    for secret in secrets:
        assert secret.lower() not in lowered, (name, secret)

for name in ['kit/module.js', 'kit/module.css']:
    path = root / name
    assert path.is_file(), name
    scan(name, path.read_text(encoding='utf-8'))

for module in modules:
    folder = root / module
    html_path = folder / 'index.html'
    data_path = folder / 'content.js'
    html = html_path.read_text(encoding='utf-8')
    for ref in ['../kit/module.css', '../kit/module.js', 'content.js', '../assets/favicon.svg']:
        assert ref in html, (module, ref)
    text, data = load_module(data_path)
    scan(str(data_path.relative_to(root)), text)
    meta = data['meta']
    assert meta['id'] == module, module
    for key in ['title', 'headline', 'summary', 'updated']:
        assert meta.get(key), (module, key)
    lessons = data['lessons']
    questions = data['questions']
    assert 8 <= len(lessons) <= 12, (module, len(lessons))
    assert 30 <= len(questions) <= 40, (module, len(questions))
    lesson_ids = [item['id'] for item in lessons]
    question_ids = [item['id'] for item in questions]
    assert len(lesson_ids) == len(set(lesson_ids)), module
    assert len(question_ids) == len(set(question_ids)), module
    for brief in data.get('briefings', []):
        assert brief['script'] and brief['paths'] and brief['label'], module
        assert brief['lesson'] in lesson_ids, (module, brief['lesson'])
        assert brief['question'] in question_ids, (module, brief['question'])
    for lesson in lessons:
        for key in lesson_keys:
            assert lesson.get(key), (module, lesson.get('id'), key)
        assert isinstance(lesson['flow'], list) and lesson['flow'], module
        assert isinstance(lesson['pitfalls'], list) and lesson['pitfalls'], module
    for question in questions:
        for key in question_keys:
            assert question.get(key), (module, question.get('id'), key)
        assert isinstance(question['followups'], list) and question['followups'], module
        assert isinstance(question['testing'], list) and question['testing'], module
    for lab in data.get('labs', []):
        assert lab.get('title') and lab.get('code'), (module, lab)
    for source in data.get('sources', []):
        assert source.get('title') and source['url'].startswith('https://'), (module, source)
    for href in [match for match in __import__('re').findall(r'href="([^"]+)"', html)]:
        if href.startswith('#') or href.startswith('http'):
            continue
        target = (folder / href.split('?', 1)[0]).resolve()
        assert target.is_file() or target.is_dir(), (module, href)

print('PASS: module kit, datasets, links, and public-content checks')

/* Shared static module shell. Personal progress stays in this browser. */
(() => {
  'use strict';
  const D = window.MODULE_DATA;
  const root = document.getElementById('app');
  if (!D || !D.meta || !root) {
    document.body.textContent = '模块数据未加载。请确认 content.js 与本页在同一目录。';
    return;
  }
  const lessons = Array.isArray(D.lessons) ? D.lessons : [];
  const questions = Array.isArray(D.questions) ? D.questions : [];
  const labs = Array.isArray(D.labs) ? D.labs : [];
  const sources = Array.isArray(D.sources) ? D.sources : [];
  const topics = [];
  questions.forEach(q => { if (q.topic && !topics.includes(q.topic)) topics.push(q.topic); });
  const STORE = 'agentstudy-' + D.meta.id + '-v1';
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const nl = v => esc(v).replace(/\n/g, '<br>');
  const safe = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  let state;
  try { state = {...{theme:'light', masteredLessons:[], questionStatus:{}, favorites:[]}, ...safe(JSON.parse(localStorage.getItem(STORE) || '{}'))}; }
  catch { state = {theme:'light', masteredLessons:[], questionStatus:{}, favorites:[]}; }
  state.masteredLessons = Array.isArray(state.masteredLessons) ? state.masteredLessons : [];
  state.questionStatus = safe(state.questionStatus);
  state.favorites = Array.isArray(state.favorites) ? state.favorites : [];
  const ui = {topic:'全部', q:'', status:'all', open:new Set(), flash:0, flipped:false, flashTopic:'全部'};
  const copyBank = {};
  let toastTimer;
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) {} };
  const applyTheme = () => { document.documentElement.dataset.theme = state.theme === 'dark' ? 'dark' : 'light'; };
  const toast = msg => {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 1800);
  };
  const route = () => (location.hash || '#/home').replace(/^#\/?/, '').split('/').filter(Boolean);
  const go = (...parts) => { location.hash = '#/' + parts.map(encodeURIComponent).join('/'); };
  const knownCount = () => questions.filter(q => state.questionStatus[q.id] === 'known').length;

  function codeBlock(code, lang, id) {
    copyBank[id] = code || '';
    return `<div class="code-wrap"><div class="code-top"><span>${esc(lang || 'TEXT')}</span><button type="button" data-action="copy" data-id="${esc(id)}">复制</button></div><pre>${esc(code || '')}</pre></div>`;
  }
  function lessonCard(lesson, index) {
    const done = state.masteredLessons.includes(lesson.id);
    return `<a class="card" href="#/lesson/${encodeURIComponent(lesson.id)}"><div class="card-top"><span class="num">${String(index + 1).padStart(2, '0')}</span>${done ? '<span class="tag green">已复习</span>' : '<span class="tag">课程</span>'}</div><h3>${esc(lesson.title)}</h3><p>${esc(lesson.one || '')}</p></a>`;
  }
  function bullets(items) {
    return `<ul class="list">${(items || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
  }
  function flow(items) {
    return `<div class="flow">${(items || []).map((x, i) => `${i ? '<i>→</i>' : ''}<span>${esc(x)}</span>`).join('')}</div>`;
  }
  function filteredQuestions() {
    const needle = ui.q.trim().toLowerCase();
    return questions.filter(q => {
      if (ui.topic !== '全部' && q.topic !== ui.topic) return false;
      if (ui.status === 'known' && state.questionStatus[q.id] !== 'known') return false;
      if (ui.status === 'pending' && state.questionStatus[q.id] === 'known') return false;
      if (ui.status === 'star' && !state.favorites.includes(q.id)) return false;
      if (!needle) return true;
      const blob = [q.question, q.answer, q.topic, ...(q.followups || []), ...(q.testing || [])].join('\n').toLowerCase();
      return blob.includes(needle);
    });
  }
  function questionCard(q) {
    const open = ui.open.has(q.id);
    const known = state.questionStatus[q.id] === 'known';
    const star = state.favorites.includes(q.id);
    return `<article class="q-card"><button class="q-head" type="button" data-action="toggle-q" data-id="${esc(q.id)}" aria-expanded="${open}"><span class="q-id">${esc(q.id)}</span><span><strong>${esc(q.question)}</strong><small>${esc(q.topic || '')}${known ? ' · 已掌握' : ''}${star ? ' · 已收藏' : ''}</small></span></button>${open ? `<div class="q-body"><p>${nl(q.answer)}</p>${(q.followups || []).length ? `<div class="notice"><b>追问</b>${bullets(q.followups)}</div>` : ''}${(q.testing || []).length ? `<div class="notice warn"><b>怎么测</b>${bullets(q.testing)}</div>` : ''}<div class="q-actions"><button type="button" class="${known ? 'on-ok' : ''}" data-action="know" data-id="${esc(q.id)}">${known ? '已掌握' : '标记掌握'}</button><button type="button" class="${star ? 'on-star' : ''}" data-action="star" data-id="${esc(q.id)}">${star ? '已收藏' : '收藏'}</button></div></div>` : ''}</article>`;
  }

  function renderBriefing() {
    const briefs = D.briefings || [];
    if (!briefs.length) return '';
    const current = briefs.find(item => item.id === route()[1]) || briefs[0];
    const lesson = lessons.find(item => item.id === current.lesson);
    const question = questions.find(item => item.id === current.question);
    const links = briefs.map(item =>
      `<a class="btn small" href="#/home/${encodeURIComponent(item.id)}" ${item === current ? 'aria-current="page"' : ''}>${esc(item.label)}</a>`
    ).join('');
    const paths = current.paths.map(path =>
      `<div class="brief-path"><strong>${esc(path.name)}</strong>${flow(path.steps)}</div>`
    ).join('');
    return `<section class="panel briefing">
      <nav aria-label="讲解视角">${links}</nav>
      <h2>${esc(current.title)}</h2>
      ${paths}
      <h3>${esc(current.duration)}讲稿</h3>
      <div class="brief-script">${nl(current.script)}</div>
      <details><summary>追问 · ${esc(question.question)}</summary><p>${nl(question.answer)}</p></details>
      <a class="btn small" href="#/lesson/${encodeURIComponent(lesson.id)}">深入学习 · ${esc(lesson.title)} →</a>
    </section>`;
  }
  function renderHome() {
    const lessonDone = state.masteredLessons.length;
    return `<section class="hero"><div><div class="eyebrow">${esc(D.meta.eyebrow || 'STUDY MODULE')}</div><h1>${esc(D.meta.headline || D.meta.title)}</h1><p>${esc(D.meta.summary || '')}</p><div class="top-actions"><a class="btn primary" href="#/lessons">从课程开始</a><a class="btn ghost" href="#/flash">随机抽题</a></div></div></section>
      ${renderBriefing()}
      <div class="stats"><div class="stat"><small>课程</small><strong>${lessons.length}</strong></div><div class="stat"><small>课程复习</small><strong>${lessonDone}<span> / ${lessons.length}</span></strong></div><div class="stat"><small>面试题</small><strong>${questions.length}</strong></div><div class="stat"><small>已掌握</small><strong>${knownCount()}<span> / ${questions.length}</span></strong></div></div>
      <div class="subhead"><h2>课程</h2><a class="btn small" href="#/lessons">全部课程</a></div><div class="grid">${lessons.slice(0, 6).map(lessonCard).join('')}</div>
      <div class="subhead"><h2>面试里先能讲清的三件事</h2></div><div class="grid">${(D.meta.highlights || []).map(h => `<div class="panel"><span class="tag">${esc(h.tag || '')}</span><h3>${esc(h.title)}</h3><p>${esc(h.text)}</p></div>`).join('')}</div>`;
  }
  function renderLessons() {
    return `<div class="page-head"><div class="eyebrow">LESSONS</div><h1>课程</h1><p>先讲机制，再讲测试时要核对的边界。进度只保存在本机浏览器。</p></div><div class="grid">${lessons.map(lessonCard).join('') || '<div class="empty">还没有课程。</div>'}</div>`;
  }
  function renderLesson(id) {
    const lesson = lessons.find(x => x.id === id);
    if (!lesson) return `<div class="empty"><h3>找不到这节课</h3><p><a href="#/lessons">返回课程列表</a></p></div>`;
    const done = state.masteredLessons.includes(lesson.id);
    const idx = lessons.findIndex(x => x.id === lesson.id);
    const prev = lessons[idx - 1];
    const next = lessons[idx + 1];
    return `<div class="page-head"><div class="eyebrow">LESSON ${String(idx + 1).padStart(2, '0')}</div><h1>${esc(lesson.title)}</h1><p>${esc(lesson.one || '')}</p></div>
      <div class="panel"><h3>机制</h3><p>${nl(lesson.principle || '')}</p>${flow(lesson.flow)}</div>
      <div class="panel"><h3>常见误区</h3>${bullets(lesson.pitfalls)}</div>
      <div class="panel"><h3>测试时看什么</h3><p>${nl(lesson.testView || '')}</p>${lesson.code ? codeBlock(lesson.code, lesson.lang, 'lesson-' + lesson.id) : ''}</div>
      ${lesson.topic ? `<div class="subhead"><h2>本节追问</h2></div>${questions.filter(q => q.topic === lesson.topic).map(questionCard).join('')}` : ''}
      <div class="top-actions" style="margin-top:16px"><button class="btn ${done ? 'on' : ''}" type="button" data-action="master-lesson" data-id="${esc(lesson.id)}">${done ? '已标记复习完成' : '标记本轮复习完成'}</button>${prev ? `<a class="btn" href="#/lesson/${encodeURIComponent(prev.id)}">上一节</a>` : ''}${next ? `<a class="btn" href="#/lesson/${encodeURIComponent(next.id)}">下一节</a>` : ''}</div>`;
  }
  function renderQuestions() {
    const rows = filteredQuestions();
    return `<div class="page-head"><div class="eyebrow">INTERVIEW</div><h1>面试题</h1><p>先自己讲 30 到 60 秒，再展开参考答案、追问和测试设计。</p></div>
      <div class="toolbar"><input class="field grow" id="q-search" placeholder="搜索题目、答案、测试点" value="${esc(ui.q)}" aria-label="搜索题目"><select class="field" id="q-topic" aria-label="按主题筛选">${['全部', ...topics].map(t => `<option ${t === ui.topic ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select><select class="field" id="q-status" aria-label="按掌握状态筛选"><option value="all" ${ui.status === 'all' ? 'selected' : ''}>全部状态</option><option value="pending" ${ui.status === 'pending' ? 'selected' : ''}>未掌握</option><option value="known" ${ui.status === 'known' ? 'selected' : ''}>已掌握</option><option value="star" ${ui.status === 'star' ? 'selected' : ''}>收藏</option></select><span class="count" id="q-count">${rows.length} 题</span></div>
      <div class="q-list" id="q-list">${rows.map(questionCard).join('') || '<div class="empty">没有符合条件的题目。</div>'}</div>`;
  }
  function renderFlash() {
    const pool = ui.flashTopic === '全部' ? questions : questions.filter(q => q.topic === ui.flashTopic);
    if (!pool.length) return `<div class="empty">这个主题还没有题目。</div>`;
    const q = pool[ui.flash % pool.length];
    return `<div class="page-head"><div class="eyebrow">DRILL</div><h1>随机抽题</h1><p>先讲，再翻开。掌握状态与题库共用。</p></div>
      <div class="toolbar"><select class="field" id="flash-topic" aria-label="抽题主题">${['全部', ...topics].map(t => `<option ${t === ui.flashTopic ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select><span class="count">${esc(q.topic || '')} · ${esc(q.id)}</span></div>
      <div class="flash"><div class="eyebrow">${ui.flipped ? '参考答案' : '先回答'}</div><h2>${esc(q.question)}</h2>${ui.flipped ? `<div class="answer"><p>${nl(q.answer)}</p>${(q.followups || []).length ? `<div class="notice"><b>继续追问</b>${bullets(q.followups)}</div>` : ''}</div>` : '<p class="muted">用自己的话讲清定义、一个例子和一个测试风险。</p>'}
        <div class="flash-actions"><button class="btn" type="button" data-action="flip">${ui.flipped ? '收起答案' : '翻开答案'}</button><button class="btn" type="button" data-action="next">换一题</button><button class="btn ${state.questionStatus[q.id] === 'known' ? 'on' : ''}" type="button" data-action="know" data-id="${esc(q.id)}">标记掌握</button></div></div>`;
  }
  function renderLabs() {
    return `<div class="page-head"><div class="eyebrow">LAB</div><h1>可以照着写的片段</h1><p>片段用来记住命令和断言位置，不是完整可运行工程。</p></div>${labs.map((lab, i) => `<div class="panel"><span class="tag">${esc(lab.tag || 'LAB')}</span><h3>${esc(lab.title)}</h3><p>${esc(lab.desc || '')}</p>${lab.cmd ? `<p><b>参考命令：</b><code>${esc(lab.cmd)}</code></p>` : ''}${codeBlock(lab.code, lab.lang, 'lab-' + i)}</div>`).join('') || '<div class="empty">本模块没有实操片段。</div>'}`;
  }
  function renderSources() {
    return `<div class="page-head"><div class="eyebrow">SOURCES</div><h1>资料与核对日期</h1><p>内容核对日期：${esc(D.meta.updated || '2026-12')}。产品行为以厂商当前文档为准，过时表述已在正文里标出时间。</p></div>${sources.map(s => `<a class="source" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer"><b>${esc(s.title)}</b><small>${esc(s.url)}</small></a>`).join('') || '<div class="empty">暂无外链。</div>'}`;
  }

  function crumbFor(parts) {
    const name = {home:'总览', lessons:'课程', lesson:'课程', questions:'面试题', flash:'随机抽题', labs:'实操', sources:'资料'}[parts[0]] || '总览';
    const current = document.getElementById('crumb-current');
    if (current) current.textContent = parts[0] === 'lesson' ? (lessons.find(x => x.id === parts[1])?.title || '课程') : name;
    document.querySelectorAll('[data-nav]').forEach(el => {
      const key = el.getAttribute('data-nav');
      const active = key === (parts[0] === 'lesson' ? 'lessons' : (parts[0] || 'home'));
      el.classList.toggle('active', active);
    });
    const bar = document.getElementById('progress-bar');
    const label = document.getElementById('progress-label');
    const percent = lessons.length ? Math.round(state.masteredLessons.length / lessons.length * 100) : 0;
    if (bar) bar.style.width = percent + '%';
    if (label) label.textContent = percent + '%';
    const known = document.getElementById('known-label');
    if (known) known.textContent = `${knownCount()} / ${questions.length} 题已掌握`;
  }
  function render() {
    const parts = route();
    const view = document.getElementById('view');
    if (!view) return;
    const page = parts[0] || 'home';
    let html = renderHome();
    if (page === 'lessons') html = renderLessons();
    else if (page === 'lesson') html = renderLesson(decodeURIComponent(parts[1] || ''));
    else if (page === 'questions') html = renderQuestions();
    else if (page === 'flash') html = renderFlash();
    else if (page === 'labs') html = renderLabs();
    else if (page === 'sources') html = renderSources();
    else if (page !== 'home') html = `<div class="empty"><h3>找不到该页</h3><p><a href="#/home">返回总览</a></p></div>`;
    view.innerHTML = html;
    crumbFor(parts);
    view.focus();
  }

  function shell() {
    const links = [['home', '总览'], ['lessons', '课程', lessons.length], ['questions', '面试题', questions.length], ['flash', '随机抽题']];
    if (labs.length) links.push(['labs', '实操', labs.length]);
    links.push(['sources', '资料', sources.length]);
    root.innerHTML = `<div class="app-shell"><aside class="sidebar" id="sidebar"><div><a class="brand" href="#/home"><span class="brand-mark">${esc((D.meta.mark || D.meta.title || 'M').slice(0, 2))}</span><span><strong>${esc(D.meta.title)}</strong><small>${esc(D.meta.kicker || 'LEARNING MODULE')}</small></span></a><div class="side-label">MODULE</div><nav class="side-nav">${links.map(([id, label, count]) => `<a class="nav-link" data-nav="${id}" href="#/${id}"><span>${esc(label)}</span>${count ? `<span class="nav-count">${count}</span>` : ''}</a>`).join('')}</nav></div><div class="sidebar-foot"><div class="progress-card"><div class="row"><span>课程复习</span><strong id="progress-label">0%</strong></div><div class="bar"><span id="progress-bar"></span></div><p id="known-label"></p></div><a class="home-link" href="../">← 返回 Agent QA 主站</a></div></aside><div class="backdrop" id="backdrop"></div><div class="main-wrap"><header class="topbar"><div class="top-actions"><button class="icon-button menu-button" id="menu" type="button" aria-label="打开导航">☰</button><div class="crumb">${esc(D.meta.title)} / <b id="crumb-current">总览</b></div></div><div class="top-actions"><button class="search-trigger" id="open-search" type="button">搜索 <span>课程与题目</span></button><button class="icon-button" id="theme" type="button" aria-label="切换明暗主题">◐</button></div></header><main class="content" id="view" tabindex="-1"></main></div></div>
      <div class="search-modal" id="search-modal" hidden><div class="shade" id="search-shade"></div><div class="dialog" role="dialog" aria-modal="true" aria-label="搜索"><div class="search-row"><input id="global-search" placeholder="搜索课程、题目、测试点" aria-label="全站搜索"><button class="btn small" id="close-search" type="button">关闭</button></div><div class="results" id="search-results"></div></div></div>`;
  }

  function search(term) {
    const box = document.getElementById('search-results');
    const needle = term.trim().toLowerCase();
    if (!needle) { box.innerHTML = '<p class="muted" style="padding:12px">输入关键词，例如镜像层、探针、AGENTS.md、TTFT。</p>'; return; }
    const hits = [];
    lessons.forEach(lesson => {
      const blob = [lesson.title, lesson.one, lesson.principle, lesson.testView, ...(lesson.pitfalls || [])].join('\n').toLowerCase();
      if (blob.includes(needle)) hits.push({href:'#/lesson/' + encodeURIComponent(lesson.id), title:lesson.title, kind:'课程'});
    });
    questions.forEach(q => {
      const blob = [q.question, q.answer, q.topic].join('\n').toLowerCase();
      if (blob.includes(needle)) hits.push({href:'#/questions', title:q.question, kind:q.topic || '题目', id:q.id});
    });
    box.innerHTML = hits.slice(0, 20).map(hit => `<button class="hit" type="button" data-action="open-hit" data-href="${esc(hit.href)}" data-qid="${esc(hit.id || '')}"><b>${esc(hit.title)}</b><span>${esc(hit.kind)}</span></button>`).join('') || '<p class="muted" style="padding:12px">没有匹配内容。</p>';
  }
  function closeSearch() { document.getElementById('search-modal').hidden = true; }

  document.addEventListener('click', event => {
    const t = event.target.closest('[data-action]');
    if (!t) return;
    const action = t.getAttribute('data-action');
    const id = t.getAttribute('data-id');
    if (action === 'toggle-q') { ui.open.has(id) ? ui.open.delete(id) : ui.open.add(id); render(); }
    if (action === 'know') {
      state.questionStatus[id] = state.questionStatus[id] === 'known' ? '' : 'known';
      save(); render();
    }
    if (action === 'star') {
      state.favorites = state.favorites.includes(id) ? state.favorites.filter(x => x !== id) : state.favorites.concat(id);
      save(); render();
    }
    if (action === 'master-lesson') {
      state.masteredLessons = state.masteredLessons.includes(id) ? state.masteredLessons.filter(x => x !== id) : state.masteredLessons.concat(id);
      save(); render();
    }
    if (action === 'flip') { ui.flipped = !ui.flipped; render(); }
    if (action === 'next') {
      const pool = ui.flashTopic === '全部' ? questions : questions.filter(q => q.topic === ui.flashTopic);
      ui.flash = pool.length ? (ui.flash + 1 + Math.floor(Math.random() * Math.max(pool.length - 1, 1))) % pool.length : 0;
      ui.flipped = false; render();
    }
    if (action === 'copy') {
      const text = copyBank[id] || '';
      const done = () => toast('已复制');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, done);
      else done();
    }
    if (action === 'open-hit') {
      const qid = t.getAttribute('data-qid');
      if (qid) { ui.open.add(qid); ui.q = ''; ui.topic = '全部'; ui.status = 'all'; }
      closeSearch();
      location.hash = t.getAttribute('data-href');
    }
  });
  document.addEventListener('change', event => {
    if (event.target.id === 'q-topic') { ui.topic = event.target.value; render(); }
    if (event.target.id === 'q-status') { ui.status = event.target.value; render(); }
    if (event.target.id === 'flash-topic') { ui.flashTopic = event.target.value; ui.flash = 0; ui.flipped = false; render(); }
  });
  document.addEventListener('input', event => {
    if (event.target.id === 'q-search') {
      ui.q = event.target.value;
      const list = document.getElementById('q-list');
      const count = document.getElementById('q-count');
      if (!list) return;
      const rows = filteredQuestions();
      list.innerHTML = rows.map(questionCard).join('') || '<div class="empty">没有符合条件的题目。</div>';
      if (count) count.textContent = rows.length + ' 题';
    }
    if (event.target.id === 'global-search') search(event.target.value);
  });
  document.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      document.getElementById('search-modal').hidden = false;
      document.getElementById('global-search').focus();
    }
    if (event.key === 'Escape') closeSearch();
  });

  applyTheme();
  shell();
  document.title = D.meta.title + ' · AgentStudy2026';
  document.getElementById('menu').addEventListener('click', () => document.getElementById('sidebar').classList.toggle('open'));
  document.getElementById('backdrop').addEventListener('click', () => document.getElementById('sidebar').classList.remove('open'));
  document.getElementById('theme').addEventListener('click', () => { state.theme = state.theme === 'dark' ? 'light' : 'dark'; save(); applyTheme(); });
  document.getElementById('open-search').addEventListener('click', () => { document.getElementById('search-modal').hidden = false; document.getElementById('global-search').focus(); });
  document.getElementById('close-search').addEventListener('click', closeSearch);
  document.getElementById('search-shade').addEventListener('click', closeSearch);
  window.addEventListener('hashchange', () => { document.getElementById('sidebar').classList.remove('open'); render(); });
  if (!location.hash) location.replace('#/home');
  else render();
})();

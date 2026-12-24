/* Question reviewer — Jarev Tools.
 * Questions: questions.json, review log: log.jsonl (one JSON object per line),
 * both in a private GitHub repo reached with a fine-grained token.
 * Scheduling state is never stored: it is recomputed from the log, so the log
 * is the single source of truth and can be moved to another backend later. */
'use strict';
(() => {
  const QFILE = 'questions.json';
  const LFILE = 'log.jsonl';
  const KEY = { cfg: 'review.cfg', cache: 'review.cache', pending: 'review.pending' };
  const DAY = 864e5;
  const LETTERS = 'abcdefghij';
  // Topic suggestions per deck (free text is always allowed).
  const DECK_TOPICS = {
    'EDAIC Part I': ['A · Physiology', 'A · Pharmacology', 'A · Physics & clinical measurement', 'A · Statistics',
      'B · General anaesthesia', 'B · Regional anaesthesia', 'B · Cardiothoracic', 'B · Neuroanaesthesia', 'B · Obstetric', 'B · Paediatric',
      'B · Intensive care', 'B · Emergency medicine', 'B · Internal medicine', 'B · Pain']
  };

  /* ---------- storage ---------- */
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } }
  };
  const cfg = Object.assign({ theme: 'auto', shuffle: true, owner: 'dokjarev', repo: 'dokjarev.tools', branch: 'main', token: '', newPerDay: 15, deck: '', topic: '' }, store.get(KEY.cfg, {}));
  const saveCfg = () => store.set(KEY.cfg, cfg);
  const applyTheme = () => { if (cfg.theme === 'light' || cfg.theme === 'dark') document.documentElement.dataset.theme = cfg.theme; else delete document.documentElement.dataset.theme; };
  applyTheme();

  const S = {
    questions: [], qSha: null,
    log: [], logText: '', lSha: null,
    pending: store.get(KEY.pending, []),
    view: 'review', cur: null, editId: null, extraNew: 0,
    sync: { state: 'idle', msg: '' }
  };
  const cache = store.get(KEY.cache, null);
  if (cache) {
    S.questions = cache.questions || []; S.qSha = cache.qSha || null;
    S.logText = cache.logText || ''; S.lSha = cache.lSha || null; S.log = parseLog(S.logText);
  }
  const saveCache = () => store.set(KEY.cache, { questions: S.questions, qSha: S.qSha, logText: S.logText, lSha: S.lSha, at: Date.now() });
  const savePending = () => store.set(KEY.pending, S.pending);

  /* ---------- helpers ---------- */
  function h(tag, props, ...kids) {
    const n = document.createElement(tag);
    if (props) for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (['value', 'checked', 'disabled', 'selected', 'hidden'].includes(k)) n[k] = v;
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(Infinity)) { if (c == null || c === false) continue; n.append(c.nodeType ? c : String(c)); }
    return n;
  }
  const pad = n => String(n).padStart(2, '0');
  function isoLocal(d = new Date()) {
    const off = -d.getTimezoneOffset(), s = off >= 0 ? '+' : '-', a = Math.abs(off);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${s}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
  }
  const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const startOfDay = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  function addDays(t, n) { const d = new Date(startOfDay(t)); d.setDate(d.getDate() + n); return d.getTime(); }
  const rand = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => (b % 36).toString(36)).join('');
  const newId = () => `q${dayKey(Date.now()).replace(/-/g, '')}-${rand(4)}`;
  function fmtIvl(ms) {
    if (ms < 3600e3) return `${Math.max(1, Math.round(ms / 60e3))} min`;
    if (ms < DAY) return `${Math.round(ms / 3600e3)} h`;
    const d = ms / DAY;
    if (d < 30) return `${Math.round(d)} d`;
    if (d < 365) return `${(d / 30).toFixed(1)} mo`;
    return `${(d / 365).toFixed(1)} y`;
  }
  function fmtDue(t) {
    const now = Date.now();
    if (t <= now) return 'due now';
    if (startOfDay(t) === startOfDay(now)) return `due in ${fmtIvl(t - now)}`;
    return `due ${dayKey(t)}`;
  }
  function b64enc(text) {
    const bytes = new TextEncoder().encode(text); let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  function b64dec(b64) {
    const bin = atob(String(b64).replace(/\s/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  function parseLog(text) {
    const out = [];
    for (const line of String(text || '').split('\n')) {
      if (!line.trim()) continue;
      try { out.push(JSON.parse(line)); } catch { /* keep going; a bad line must not break the log */ }
    }
    return out;
  }

  /* ---------- GitHub ---------- */
  const connected = () => !!(cfg.token && cfg.owner && cfg.repo);
  async function gh(path, opts = {}) {
    const headers = { Accept: 'application/vnd.github+json', Authorization: `Bearer ${cfg.token}`, 'X-GitHub-Api-Version': '2022-11-28' };
    if (opts.body) headers['Content-Type'] = 'application/json';
    return fetch(`https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}${path}`, { ...opts, headers, cache: 'no-store' });
  }
  async function ghError(r) {
    let msg = ''; try { msg = (await r.json()).message || ''; } catch { /* no body */ }
    const map = { 401: 'Token invalid or expired', 403: 'Token lacks permission (needs Contents: read and write on this repo)', 404: 'Repo or file not found, or the token has no access to it' };
    const e = new Error(map[r.status] ? `${map[r.status]}${msg ? ` (${msg})` : ''}` : `GitHub error ${r.status}${msg ? `: ${msg}` : ''}`);
    e.status = r.status; return e;
  }
  async function getFile(path) {
    const r = await gh(`/contents/${path}?ref=${encodeURIComponent(cfg.branch)}`);
    if (r.status === 404) return { text: null, sha: null };
    if (!r.ok) throw await ghError(r);
    const j = await r.json();
    let b64 = j.content;
    if (!b64 && j.sha) { // files over 1 MB come without content
      const rb = await gh(`/git/blobs/${j.sha}`);
      if (!rb.ok) throw await ghError(rb);
      b64 = (await rb.json()).content;
    }
    return { text: b64 ? b64dec(b64) : '', sha: j.sha };
  }
  async function putFile(path, text, sha, message) {
    const body = { message, content: b64enc(text), branch: cfg.branch };
    if (sha) body.sha = sha;
    const r = await gh(`/contents/${path}`, { method: 'PUT', body: JSON.stringify(body) });
    if (!r.ok) throw await ghError(r);
    return (await r.json()).content.sha;
  }
  async function checkRepo() {
    const r = await gh('');
    if (!r.ok) throw await ghError(r);
    const j = await r.json();
    return { private: j.private, push: j.permissions ? j.permissions.push : undefined };
  }
  async function reloadQuestions() {
    const f = await getFile(QFILE);
    let list = [];
    if (f.text) { const j = JSON.parse(f.text); list = Array.isArray(j) ? j : (j.questions || []); }
    S.questions = list; S.qSha = f.sha;
  }
  async function reloadLog() {
    const f = await getFile(LFILE);
    S.logText = f.text || ''; S.lSha = f.sha; S.log = parseLog(S.logText);
    const seen = new Set(S.log.map(e => e.rid));
    const before = S.pending.length;
    S.pending = S.pending.filter(e => !seen.has(e.rid)); // already written by an earlier, unconfirmed save
    if (S.pending.length !== before) savePending();
  }
  async function loadAll() {
    if (!connected()) { setSync('off', 'Not connected'); render(); return; }
    setSync('busy', 'Loading…');
    try {
      await Promise.all([reloadQuestions(), reloadLog()]);
      saveCache(); setSync('ok', 'Synced');
    } catch (e) { setSync('err', e.message); }
    render();
    if (S.pending.length) flush();
  }

  let flushing = null;
  function flush() {
    if (flushing || !connected()) { renderBadge(); return flushing; }
    flushing = (async () => {
      try {
        setSync('busy', 'Saving…');
        while (S.pending.length) {
          const batch = S.pending.slice();
          const lines = batch.map(e => JSON.stringify(e)).join('\n') + '\n';
          for (let attempt = 0; ; attempt++) {
            try {
              const base = S.logText && !S.logText.endsWith('\n') ? `${S.logText}\n` : S.logText;
              const sha = await putFile(LFILE, base + lines, S.lSha, `Review: ${batch.length} answer${batch.length > 1 ? 's' : ''}`);
              S.logText = base + lines; S.lSha = sha; S.log.push(...batch);
              break;
            } catch (e) {
              if ((e.status === 409 || e.status === 422) && attempt < 2) { await reloadLog(); if (!S.pending.length) break; continue; }
              throw e;
            }
          }
          const done = new Set(batch.map(e => e.rid));
          S.pending = S.pending.filter(e => !done.has(e.rid));
          savePending(); saveCache();
        }
        setSync('ok', 'Synced');
      } catch (e) { setSync('err', `Not saved: ${e.message}`); }
      finally { flushing = null; }
    })();
    return flushing;
  }
  async function mutateQuestions(fn, message) {
    for (let attempt = 0; ; attempt++) {
      const list = S.questions.map(q => ({ ...q }));
      fn(list);
      const text = JSON.stringify({ schema: 1, questions: list }, null, 2) + '\n';
      try {
        const sha = await putFile(QFILE, text, S.qSha, message);
        S.questions = list; S.qSha = sha; saveCache(); return;
      } catch (e) {
        if ((e.status === 409 || e.status === 422) && attempt < 2) { await reloadQuestions(); continue; }
        throw e;
      }
    }
  }

  /* ---------- scheduling (SM-2 variant, recomputed from the log) ---------- */
  function schedule(entries) {
    const st = { ease: 2.5, ivl: 0, reps: 0, lapses: 0, due: null, last: null, n: 0 };
    for (const e of entries) {
      const t = Date.parse(e.ts); if (Number.isNaN(t)) continue;
      st.n++; st.last = t;
      switch (e.grade) {
        case 'again': st.reps = 0; st.lapses++; st.ease = Math.max(1.3, st.ease - 0.2); st.ivl = 0; st.due = t + 10 * 60e3; break;
        case 'hard': st.ease = Math.max(1.3, st.ease - 0.15); st.ivl = Math.max(1, st.ivl * 1.2); st.due = addDays(t, Math.round(st.ivl)); break;
        case 'easy': st.ivl = st.reps === 0 ? 4 : Math.max(st.ivl + 1, st.ivl * st.ease * 1.3); st.ease += 0.15; st.reps++; st.due = addDays(t, Math.round(st.ivl)); break;
        default: st.ivl = st.reps === 0 ? 1 : st.reps === 1 ? 3 : Math.max(st.ivl + 1, st.ivl * st.ease); st.reps++; st.due = addDays(t, Math.round(st.ivl)); // good
      }
    }
    return st;
  }
  const allLog = () => S.log.concat(S.pending);
  function byQuestion() {
    const m = new Map();
    for (const e of allLog()) { if (!m.has(e.qid)) m.set(e.qid, []); m.get(e.qid).push(e); }
    for (const arr of m.values()) arr.sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
    return m;
  }
  const needsAnswers = q => q.type !== 'sba' && q.items.some(it => it.answer !== true && it.answer !== false);
  const matchesFilter = q => !q.suspended && !needsAnswers(q) && (!cfg.deck || q.deck === cfg.deck) && (!cfg.topic || q.topic === cfg.topic);
  function buildQueue() {
    const now = Date.now(), m = byQuestion(), today = startOfDay(now);
    const due = [], fresh = []; let later = null;
    for (const q of S.questions) {
      if (!matchesFilter(q)) continue;
      const ent = m.get(q.id) || [];
      if (!ent.length) { fresh.push(q); continue; }
      const st = schedule(ent);
      if (st.due <= now) due.push({ q, due: st.due });
      else if (st.due < addDays(now, 1) && (later == null || st.due < later)) later = st.due;
    }
    due.sort((a, b) => a.due - b.due);
    let newToday = 0;
    for (const [, ent] of m) if (Date.parse(ent[0].ts) >= today) newToday++;
    const newLeft = Math.max(0, cfg.newPerDay + S.extraNew - newToday);
    const reviewsToday = allLog().filter(e => Date.parse(e.ts) >= today).length;
    return { due: due.map(d => d.q), fresh: fresh.slice(0, newLeft), freshTotal: fresh.length, later, reviewsToday };
  }

  /* ---------- scoring ---------- */
  function score(q, given) {
    if (q.type === 'sba') {
      const ci = q.items.findIndex(i => i.answer === true);
      const ok = given === ci;
      return { correct: [ok], score: ok ? 1 : 0, max: 1, ci };
    }
    const correct = q.items.map((it, i) => given[i] == null ? null : (given[i] === 'T') === (it.answer === true));
    return { correct, score: correct.filter(c => c === true).length, max: q.items.length };
  }
  function suggestGrade(r) {
    if (r.max === 1) return r.score ? 'good' : 'again';
    const f = r.score / r.max;
    return f === 1 ? 'good' : f >= 0.8 ? 'hard' : 'again';
  }

  /* ---------- sync badge ---------- */
  function setSync(state, msg) { S.sync = { state, msg }; renderBadge(); }
  function renderBadge() {
    const b = document.getElementById('syncBadge'); if (!b) return;
    const p = S.pending.length;
    let cls = '', txt = S.sync.msg || '';
    if (!connected()) { cls = 'warn'; txt = 'Not connected'; }
    else if (S.sync.state === 'err') { cls = 'err'; txt = p ? `${p} unsaved` : 'Sync error'; }
    else if (S.sync.state === 'busy') { cls = 'warn'; }
    else if (p) { cls = 'warn'; txt = `${p} unsaved`; }
    else { cls = 'ok'; txt = 'Synced'; }
    b.className = `sync ${cls}`; b.textContent = txt; b.title = S.sync.msg || txt;
  }

  /* ---------- views ---------- */
  const view = () => document.getElementById('view');
  function go(v, opts = {}) {
    S.view = v;
    if (v === 'edit') S.editId = opts.id || null;
    if (v === 'review' && opts.reset) S.cur = null;
    render(); window.scrollTo(0, 0);
  }
  function render() {
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('selected', b.dataset.view === S.view));
    const v = view(); v.replaceChildren();
    ({ review: renderReview, edit: renderEdit, bank: renderBank, stats: renderStats, settings: renderSettings })[S.view](v);
    renderBadge();
  }
  const topicsInUse = deck => [...new Set(S.questions.filter(q => q.deck === deck).map(q => q.topic).filter(Boolean))].sort();
  const decksInUse = () => [...new Set(S.questions.map(q => q.deck).filter(Boolean))].sort();
  function filterBar(onChange) {
    const decks = decksInUse();
    if (cfg.deck && !decks.includes(cfg.deck)) decks.push(cfg.deck);
    const deckSel = h('select', { 'aria-label': 'Deck', onchange: e => { cfg.deck = e.target.value; cfg.topic = ''; saveCfg(); onChange(); } },
      h('option', { value: '', text: 'All decks', selected: !cfg.deck }),
      decks.map(t => h('option', { value: t, text: t, selected: cfg.deck === t })));
    const topics = [...new Set(S.questions.filter(q => !cfg.deck || q.deck === cfg.deck).map(q => q.topic).filter(Boolean))].sort();
    const topicSel = h('select', { 'aria-label': 'Topic', onchange: e => { cfg.topic = e.target.value; saveCfg(); onChange(); } },
      h('option', { value: '', text: 'All topics', selected: !cfg.topic }),
      topics.map(t => h('option', { value: t, text: t, selected: cfg.topic === t })));
    return h('div', { class: 'grid2' }, deckSel, topicSel);
  }

  /* Review */
  function renderReview(v) {
    if (!connected() && !S.questions.length) {
      v.append(h('div', { class: 'panel' }, h('h1', { text: 'Question reviewer' }),
        h('p', { text: 'Connect your private question repo first.' }),
        h('div', { class: 'actions' }, h('button', { class: 'primary', text: 'Open settings', onclick: () => go('settings') }))));
      return;
    }
    const qu = buildQueue();
    if (S.cur && !S.questions.some(q => q.id === S.cur.q.id)) S.cur = null;
    if (!S.cur) {
      const next = qu.due[0] || qu.fresh[0];
      if (next) S.cur = newCur(next, !qu.due.length);
    }
    v.append(filterBar(() => { S.cur = null; render(); }));
    v.append(h('p', { class: 'small muted' }, `Due ${qu.due.length} · New ${qu.fresh.length}${qu.freshTotal > qu.fresh.length ? ` (of ${qu.freshTotal})` : ''} · Done today ${qu.reviewsToday}`));
    if (!S.cur) {
      const p = h('div', { class: 'panel' });
      if (!S.questions.length) p.append(h('h1', { text: 'No questions yet' }), h('p', { text: 'Add your first question.' }), h('div', { class: 'actions' }, h('button', { class: 'primary', text: 'Add question', onclick: () => go('edit') })));
      else {
        p.append(h('h1', { text: 'Nothing due right now' }));
        if (qu.later) p.append(h('p', { text: `Next one is ${fmtDue(qu.later)}.` }));
        const acts = h('div', { class: 'actions' });
        if (qu.freshTotal > qu.fresh.length) acts.append(h('button', { class: 'primary', text: '+10 new questions today', onclick: () => { S.extraNew += 10; render(); } }));
        acts.append(h('button', { text: 'Add question', onclick: () => go('edit') }));
        p.append(acts);
      }
      v.append(p); return;
    }
    v.append(renderCard(S.cur));
  }

  function renderCard(cur) {
    const q = cur.q, r = cur.result, card = h('div', { class: 'panel' });
    card.append(h('div', { class: 'row spread' },
      h('div', { class: 'row' }, h('span', { class: 'pill', text: q.deck || 'No deck' }), q.topic && h('span', { class: 'pill grey', text: q.topic }),
        h('span', { class: `pill ${cur.isNew ? 'new' : 'grey'}`, text: cur.isNew ? 'New' : 'Review' }), q.type === 'sba' && h('span', { class: 'pill grey', text: 'Single best answer' }), q.copyright && h('span', { class: 'pill copy', text: `© ${q.copyright}` })),
      h('button', { class: 'link', text: 'Edit', onclick: () => go('edit', { id: q.id }) })));
    card.append(h('div', { class: 'stem', text: q.stem }));

    const order = (cur.order && cur.order.length === q.items.length) ? cur.order : q.items.map((_, i) => i);
    order.forEach((i, pos) => {
      const it = q.items[i];
      const L = LETTERS[pos];
      if (q.type === 'sba') {
        let cls = 'item';
        if (r) cls += i === r.ci ? ' ok' : i === cur.given ? ' bad' : '';
        const box = h('div', { class: cls });
        const btn = h('button', { class: `opt bare${cur.given === i ? ' on' : ''}`, disabled: !!r, onclick: () => { cur.given = i; render(); } },
          h('span', { class: 'top' }, h('span', { class: 'letter', text: L }), h('span', { class: 'txt', text: it.text })));
                box.append(btn);
        if (r && it.explanation) box.append(h('div', { class: 'expl', text: it.explanation }));
        card.append(box); return;
      }
      let cls = 'item';
      if (r) cls += r.correct[i] === true ? ' ok' : r.correct[i] === false ? ' bad' : ' skip';
      const seg = h('span', { class: 'seg', role: 'group', 'aria-label': `Statement ${L}` },
        ['T', 'F'].map(val => h('button', { type: 'button', class: cur.given[i] === val ? 'on' : '', disabled: !!r, 'aria-pressed': String(cur.given[i] === val),
          text: val, onclick: () => { cur.given[i] = cur.given[i] === val ? null : val; render(); } })));
      const box = h('div', { class: cls }, h('div', { class: 'top' }, h('span', { class: 'letter', text: L }), h('span', { class: 'txt', text: it.text }), seg));
      if (r) {
        box.append(h('div', { class: 'key', text: `${it.answer ? 'True' : 'False'}${r.correct[i] == null ? ' · not answered' : r.correct[i] ? ' · correct' : ' · wrong'}` }));
        if (it.explanation) box.append(h('div', { class: 'expl', text: it.explanation }));
      }
      card.append(box);
    });

    if (!r) {
      const any = q.type === 'sba' ? cur.given != null : cur.given.some(g => g != null);
      card.append(h('div', { class: 'actions' },
        h('button', { class: 'primary', text: 'Check answers', disabled: !any, onclick: () => { cur.result = score(q, cur.given); cur.ms = Date.now() - cur.start; render(); } }),
        h('button', { text: 'Skip for now', onclick: () => skip(cur) })));
      if (q.type !== 'sba') card.append(h('p', { class: 'small muted', text: 'Leave a statement blank if you would not answer it in the exam.' }));
      return card;
    }
    card.append(h('p', { class: 'score', text: `${r.score} / ${r.max}` }));
    if (q.explanation) card.append(h('div', { class: 'note', text: q.explanation }));
    if (q.source) card.append(h('p', { class: 'small muted', text: `Source: ${q.source}` }));
    const sug = suggestGrade(r), ent = (byQuestion().get(q.id) || []);
    const now = Date.now();
    const grades = [['again', 'Again'], ['hard', 'Hard'], ['good', 'Good'], ['easy', 'Easy']];
    card.append(h('div', { class: 'grades' }, grades.map(([g, label]) => {
      const st = schedule(ent.concat([{ ts: isoLocal(new Date(now)), grade: g }]));
      return h('button', { class: `g-${g}${g === sug ? ' suggest' : ''}`, onclick: () => commit(cur, g) }, label, h('small', { text: fmtIvl(st.due - now) }));
    })));
    card.append(h('p', { class: 'small muted', text: 'The highlighted button is the suggestion from your score; choose another if it felt different.' }));
    return card;
  }
  function shuffledOrder(q) {
    const idx = q.items.map((_, i) => i);
    if (q.fixedOrder || cfg.shuffle === false) return idx;
    for (let i = idx.length - 1; i > 0; i--) { const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1); [idx[i], idx[j]] = [idx[j], idx[i]]; }
    return idx;
  }
  function newCur(q, isNew) {
    return { q, isNew, order: shuffledOrder(q), given: q.type === 'sba' ? null : q.items.map(() => null), start: Date.now(), result: null };
  }
  const skipped = new Set();
  function skip(cur) {
    skipped.add(cur.q.id);
    const qu = buildQueue();
    const next = qu.due.find(q => !skipped.has(q.id)) || qu.fresh.find(q => !skipped.has(q.id));
    if (!next) { skipped.clear(); S.cur = null; render(); return; }
    S.cur = newCur(next, !qu.due.includes(next));
    render();
  }
  function commit(cur, grade) {
    const q = cur.q, r = cur.result;
    const entry = { v: 1, rid: `${Date.now().toString(36)}-${rand(5)}`, qid: q.id, ts: isoLocal(), type: q.type || 'mtf', deck: q.deck || '', topic: q.topic || '',
      given: q.type === 'sba' ? cur.given : cur.given.map(g => g || '-'), correct: r.correct, score: r.score, max: r.max, grade, ms: cur.ms || 0, order: cur.order };
    S.pending.push(entry); savePending();
    skipped.delete(q.id);
    S.cur = null; render(); flush();
  }

  /* Add / edit */
  function blankQuestion() { return { id: '', type: 'mtf', deck: cfg.deck || '', topic: cfg.topic || '', stem: '', items: Array.from({ length: 5 }, () => ({ text: '', answer: null, explanation: '' })), explanation: '', source: '' }; }
  let draft = null;
  function parsePaste(text, d) {
    const lines = String(text).replace(/\r/g, '').split('\n');
    const stem = [], items = [];
    const itemRe = /^\s*(?:\(?([a-jA-J])[).:]|([a-jA-J])\s*[-–])\s*(.+)$/;
    const ansRe = /\s*[([]?\s*(T|F|True|False|Waar|Onwaar|Verdadero|Falso|V)\s*[)\]]?\s*$/i;
    for (const line of lines) {
      const m = line.match(itemRe);
      if (m) {
        let t = m[3].trim(), ans = null;
        const a = t.match(ansRe);
        if (a && t.length > a[0].length) { const w = a[1].toLowerCase(); ans = ['t', 'true', 'waar', 'verdadero', 'v'].includes(w); t = t.slice(0, a.index).replace(/[\s\-–—:]+$/, ''); }
        items.push({ text: t, answer: ans, explanation: '' });
      } else if (items.length && line.trim()) items[items.length - 1].text += ` ${line.trim()}`;
      else if (!items.length) stem.push(line);
    }
    if (stem.join('').trim()) d.stem = stem.join('\n').trim();
    if (items.length) { d.items = items; while (d.items.length < 5 && d.type === 'mtf') d.items.push({ text: '', answer: null, explanation: '' }); }
  }
  function renderEdit(v) {
    const editing = S.editId ? S.questions.find(q => q.id === S.editId) : null;
    if (!draft || draft._for !== (S.editId || 'new')) {
      draft = editing ? JSON.parse(JSON.stringify(editing)) : blankQuestion();
      draft._for = S.editId || 'new';
    }
    const d = draft;
    const status = h('p', { class: 'status mainstatus' });
    const p = h('div', { class: 'panel' });
    p.append(h('h1', { text: editing ? 'Edit question' : 'Add question' }));
    if (!connected()) p.append(h('div', { class: 'note warn', text: 'Not connected: questions can only be saved once the repo is set up in Settings.' }));

    if (!editing) {
      const paste = h('textarea', { rows: 4, placeholder: 'Optional: paste a question here (stem, then lines a) … e) …; add T or F at the end of a line to set the answer), then press Fill.' });
      p.append(h('details', null, h('summary', { text: 'Paste a question' }), paste,
        h('div', { class: 'actions' }, h('button', { text: 'Fill fields', onclick: () => { parsePaste(paste.value, d); render(); } }))));
      p.append(renderBulk());
    }
    const typeSel = h('select', { onchange: e => { d.type = e.target.value; if (d.type === 'sba') { let seen = false; d.items.forEach(it => { if (it.answer && !seen) seen = true; else it.answer = false; }); } render(); } },
      h('option', { value: 'mtf', text: 'Multiple true/false', selected: d.type !== 'sba' }), h('option', { value: 'sba', text: 'Single best answer', selected: d.type === 'sba' }));
    const deckDl = h('datalist', { id: 'deckList' }, [...new Set(['EDAIC Part I', ...decksInUse()])].map(t => h('option', { value: t })));
    const topicDl = h('datalist', { id: 'topicList' });
    const fillTopics = () => topicDl.replaceChildren(...[...new Set([...topicsInUse(d.deck.trim()), ...(DECK_TOPICS[d.deck.trim()] || [])])].map(t => h('option', { value: t })));
    fillTopics();
    p.append(h('div', { class: 'grid2' }, h('div', null, h('label', { text: 'Type' }), typeSel),
      h('div', null, h('label', { text: 'Deck' }), h('input', { type: 'text', list: 'deckList', value: d.deck || '', placeholder: 'e.g. EDAIC Part I, TEE, ECG', oninput: e => { d.deck = e.target.value; fillTopics(); } }), deckDl)));
    const dl = topicDl;
    p.append(h('label', { text: 'Topic' }), h('input', { type: 'text', list: 'topicList', value: d.topic, oninput: e => { d.topic = e.target.value; } }), dl);
    p.append(h('label', { text: 'Stem' }), h('textarea', { rows: 3, value: d.stem, oninput: e => { d.stem = e.target.value; } }));

    d.items.forEach((it, i) => {
      const L = LETTERS[i];
      let ctl;
      if (d.type === 'sba') ctl = h('label', { class: 'small radio' }, h('input', { type: 'radio', name: 'sbaCorrect', checked: it.answer === true, onchange: () => { d.items.forEach((x, j) => { x.answer = j === i; }); } }), ' Correct');
      else ctl = h('span', { class: 'seg' }, [['T', true], ['F', false]].map(([lab, val]) => h('button', { type: 'button', class: it.answer === val ? 'on' : '', text: lab, onclick: () => { it.answer = val; render(); } })));
      p.append(h('div', { class: 'edit-item' },
        h('div', { class: 'head' }, h('strong', { text: L }), ctl, d.items.length > 2 ? h('button', { class: 'link', text: 'Remove', onclick: () => { d.items.splice(i, 1); render(); } }) : null),
        h('textarea', { rows: 2, placeholder: `Statement ${L}`, value: it.text, oninput: e => { it.text = e.target.value; } }),
        h('textarea', { rows: 1, placeholder: 'Why (optional)', value: it.explanation || '', oninput: e => { it.explanation = e.target.value; } })));
    });
    if (d.items.length < 10) p.append(h('button', { class: 'link', text: '+ Add statement', onclick: () => { d.items.push({ text: '', answer: d.type === 'sba' ? false : null, explanation: '' }); render(); } }));
    p.append(h('label', { text: 'General explanation (optional)' }), h('textarea', { rows: 3, value: d.explanation || '', oninput: e => { d.explanation = e.target.value; } }));
    p.append(h('label', { class: 'small radio check' }, h('input', { type: 'checkbox', checked: !!d.fixedOrder, onchange: e => { d.fixedOrder = e.target.checked; } }), ' Keep statement order (e.g. “all of the above”, or statements that build on each other)'));
    p.append(h('label', { text: 'Copyright holder (only if this is not your own question)' }), h('input', { type: 'text', value: d.copyright || '', placeholder: 'e.g. ESAIC', oninput: e => { d.copyright = e.target.value; } }));
    p.append(h('label', { text: 'Source / reference (optional)' }), h('input', { type: 'text', value: d.source || '', placeholder: 'e.g. Miller 9th ed. ch. 27; own question', oninput: e => { d.source = e.target.value; } }));

    const save = async (another) => {
      const err = validate(d);
      if (err) { status.className = 'status error'; status.textContent = err; return; }
      const now = isoLocal();
      const q = { id: d.id || newId(), type: d.type, deck: (d.deck || '').trim(), topic: d.topic.trim(), stem: d.stem.trim(),
        items: d.items.filter(it => it.text.trim()).map(it => ({ text: it.text.trim(), answer: it.answer === true ? true : it.answer === false || d.type === 'sba' ? false : null, explanation: (it.explanation || '').trim() })),
        explanation: (d.explanation || '').trim(), source: (d.source || '').trim(), created: d.created || now, updated: now };
      if (d.suspended) q.suspended = true;
      if (d.fixedOrder) q.fixedOrder = true;
      if ((d.copyright || '').trim()) q.copyright = d.copyright.trim();
      status.className = 'status'; status.textContent = 'Saving…';
      try {
        await mutateQuestions(list => { const i = list.findIndex(x => x.id === q.id); if (i >= 0) list[i] = q; else list.push(q); }, `${editing ? 'Edit' : 'Add'} question ${q.id}`);
        setSync('ok', 'Synced');
        if (S.cur && S.cur.q.id === q.id) S.cur.q = q;
        draft = null;
        if (another) { S.editId = null; render(); const st = view().querySelector('.mainstatus'); if (st) { st.className = 'status success'; st.textContent = 'Saved. Add the next one.'; } }
        else go(editing ? (S.cur && S.cur.q.id === q.id ? 'review' : 'bank') : 'edit');
        if (!editing && !another) { const st = view().querySelector('.mainstatus'); if (st) { st.className = 'status success'; st.textContent = needsAnswers(q) ? 'Saved. It stays out of review until every statement has T or F.' : 'Saved.'; } }
      } catch (e) { status.className = 'status error'; status.textContent = `Not saved: ${e.message}`; }
    };
    const acts = h('div', { class: 'actions' }, h('button', { class: 'primary', text: 'Save', disabled: !connected(), onclick: () => save(false) }));
    if (!editing) acts.append(h('button', { text: 'Save & add another', disabled: !connected(), onclick: () => save(true) }));
    if (editing) {
      acts.append(h('button', { text: 'Cancel', onclick: () => { draft = null; go(S.cur && S.cur.q.id === editing.id ? 'review' : 'bank'); } }));
      acts.append(h('button', { text: d.suspended ? 'Unsuspend' : 'Suspend', onclick: () => { d.suspended = !d.suspended; save(false); } }));
      acts.append(h('button', { class: 'danger', text: 'Delete', onclick: async () => {
        if (!window.confirm('Delete this question? Its review history stays in the log.')) return;
        try { await mutateQuestions(list => { const i = list.findIndex(x => x.id === editing.id); if (i >= 0) list.splice(i, 1); }, `Delete question ${editing.id}`); draft = null; if (S.cur && S.cur.q.id === editing.id) S.cur = null; go('bank'); }
        catch (e) { status.className = 'status error'; status.textContent = `Not deleted: ${e.message}`; }
      } }));
    }
    p.append(acts, status);
    v.append(p);
  }
  /* Bulk import: numbered questions ("12. stem" then "A. … E."), e.g. text copied from a PDF of sample questions.
     Answers are left unset; such questions stay out of review until each statement has T or F. */
  function parseBulk(text, o) {
    // Structure-based: a question is stem lines followed by lettered statements. Question numbers are
    // not trusted (PDF copies can bunch them, e.g. "25. 26. 27."); questions are numbered in order per paper.
    const out = []; let paper = o.paper || '', q = null; const count = {};
    const flush = () => { if (q && q.items.length >= 2) out.push(q); q = null; };
    const start = stem => { flush(); count[paper] = (count[paper] || 0) + 1; q = { n: count[paper], paper, stem, items: [] }; };
    for (const raw of String(text).replace(/[\r\f]/g, '\n').split('\n')) {
      let line = raw.replace(/\s+/g, ' ').trim();
      if (!line || /^page \d+ of \d+$/i.test(line) || /^sample questions/i.test(line)) continue;
      const pm = line.match(/^paper ([ab])$/i); if (pm) { flush(); paper = pm[1].toUpperCase(); continue; }
      const numbered = /^\d{1,3}[.)](\s|$)/.test(line);
      line = line.replace(/^(\d{1,3}[.)]\s*)+/, '').trim();
      if (!line) continue;
      const im = line.match(/^([A-Ea-e])[.)]\s*(.*)$/);
      if (im && q && q.stem) { q.items.push(im[2]); continue; }
      if (!q) { start(line); continue; }
      if (!q.items.length) { q.stem += ` ${line}`; continue; }
      const full = q.items.length >= 5;
      if (numbered && q.items.length >= 2) { start(line); continue; }
      if (full && !/^[a-z0-9(]/.test(line)) { start(line); continue; }
      q.items[q.items.length - 1] += ` ${line}`;
    }
    flush();
    const now = isoLocal();
    return out.map(x => ({ id: newId(), type: 'mtf', deck: o.deck, topic: x.paper ? `${x.paper} · ${o.topic}` : o.topic,
      stem: x.stem.trim(), items: x.items.map(t => ({ text: t.trim(), answer: null, explanation: '' })), explanation: '',
      source: `${o.source}${x.paper ? ` Paper ${x.paper}` : ''}, Q${x.n}`, copyright: o.copyright || undefined, created: now, updated: now }));
  }
  function renderBulk() {
    const f = {
      text: h('textarea', { rows: 6, placeholder: 'Paste the text of many numbered questions (e.g. everything copied from a PDF of sample questions).' }),
      deck: h('input', { type: 'text', value: 'EDAIC Part I' }),
      topic: h('input', { type: 'text', value: 'Sample (to sort)' }),
      source: h('input', { type: 'text', value: 'ESAIC sample questions, Part I' }),
      copyright: h('input', { type: 'text', value: 'ESAIC' })
    };
    const out = h('p', { class: 'status' });
    let parsed = [];
    const preview = () => {
      const key = q => `${q.stem}|${(q.items[0] || {}).text || ''}`.toLowerCase().replace(/[^a-z0-9]+/g, '');
      const have = new Set(S.questions.map(key)), haveSrc = new Set(S.questions.map(q => (q.source || '').trim()));
      const all = parseBulk(f.text.value, { deck: f.deck.value.trim(), topic: f.topic.value.trim(), source: f.source.value.trim(), copyright: f.copyright.value.trim() });
      parsed = all.filter(q => !have.has(key(q)) && !haveSrc.has(q.source));
      const odd = all.filter(q => q.items.length !== 5).map(q => `${q.source.split('Paper ').pop()} (${q.items.length})`);
      out.className = 'status';
      out.textContent = all.length ? `Found ${all.length} questions; ${all.length - parsed.length} already in your bank (same source), ${parsed.length} new.${odd.length ? ` Check these, they don't have 5 statements: ${odd.join(', ')}.` : ''}` : 'No questions found.';
      imp.disabled = !parsed.length || !connected();
      imp.textContent = `Import ${parsed.length} questions`;
    };
    const imp = h('button', { class: 'primary', text: 'Import', disabled: true, onclick: async () => {
      imp.disabled = true; out.textContent = 'Saving…';
      try {
        await mutateQuestions(list => { list.push(...parsed); }, `Import ${parsed.length} questions (${f.source.value.trim()})`);
        setSync('ok', 'Synced'); out.className = 'status success';
        out.textContent = `Imported ${parsed.length}. They are in the Bank marked “Needs answers” and join review once you set T/F for each statement.`;
        parsed = []; f.text.value = '';
      } catch (e) { out.className = 'status error'; out.textContent = `Not imported: ${e.message}`; imp.disabled = false; }
    } });
    return h('details', null, h('summary', { text: 'Import many questions' }),
      h('p', { class: 'small muted', text: 'A question is its stem followed by statements “A. …” to “E. …”; questions are numbered in order within each “Paper A/B” heading. Answers stay empty for you to fill in.' }),
      f.text, h('div', { class: 'grid2' }, h('div', null, h('label', { text: 'Deck' }), f.deck), h('div', null, h('label', { text: 'Topic (paper is added in front)' }), f.topic)),
      h('div', { class: 'grid2' }, h('div', null, h('label', { text: 'Source' }), f.source), h('div', null, h('label', { text: 'Copyright holder' }), f.copyright)),
      h('div', { class: 'actions' }, h('button', { text: 'Check', onclick: preview }), imp), out);
  }
  function validate(d) {
    if (!(d.deck || '').trim()) return 'Add a deck (e.g. EDAIC Part I).';
    if (!d.stem.trim()) return 'Add a stem.';
    const items = d.items.filter(it => it.text.trim());
    if (items.length < 2) return 'Add at least two statements.';
    if (d.type === 'sba') { if (items.filter(it => it.answer === true).length !== 1) return 'Mark exactly one option as correct.'; }
    return '';
  }

  /* Bank */
  let bankSearch = '';
  function renderBank(v) {
    const m = byQuestion();
    v.append(filterBar(() => render()));
    const search = h('input', { type: 'search', placeholder: 'Search stems and statements', value: bankSearch, class: 'search', oninput: e => { bankSearch = e.target.value; drawList(); } });
    const list = h('div', { class: 'list' }), count = h('p', { class: 'small muted' });
    v.append(search, count, list);
    function drawList() {
      const s = bankSearch.trim().toLowerCase();
      const qs = S.questions.filter(q => (!cfg.deck || q.deck === cfg.deck) && (!cfg.topic || q.topic === cfg.topic) &&
        (!s || `${q.stem} ${q.items.map(i => i.text).join(' ')} ${q.topic}`.toLowerCase().includes(s)));
      count.textContent = `${qs.length} question${qs.length === 1 ? '' : 's'}`;
      list.replaceChildren(...qs.slice().reverse().map(q => {
        const ent = m.get(q.id) || [], st = ent.length ? schedule(ent) : null;
        const items = ent.reduce((a, e) => { (e.correct || []).forEach(c => { if (c !== null) { a.n++; if (c) a.ok++; } }); return a; }, { n: 0, ok: 0 });
        return h('button', { class: 'entry', onclick: () => go('edit', { id: q.id }) },
          h('span', { class: 's', text: q.stem.length > 140 ? `${q.stem.slice(0, 140)}…` : q.stem }),
          h('span', { class: 'row' }, h('span', { class: 'pill', text: q.deck || 'No deck' }), q.topic && h('span', { class: 'pill grey', text: q.topic }),
            q.copyright && h('span', { class: 'pill copy', text: `© ${q.copyright}` }), q.suspended ? h('span', { class: 'pill grey', text: 'Suspended' }) : needsAnswers(q) ? h('span', { class: 'pill need', text: 'Needs answers' }) : !st ? h('span', { class: 'pill new', text: 'New' }) : h('span', { class: 'small muted', text: `${ent.length}× · ${items.n ? Math.round(100 * items.ok / items.n) : 0}% · ${fmtDue(st.due)}` })));
      }));
      if (!qs.length) list.append(h('p', { class: 'muted', text: S.questions.length ? 'No matches.' : 'No questions yet.' }));
    }
    drawList();
  }

  /* Stats */
  function renderStats(v) {
    const log = allLog(), m = byQuestion(), now = Date.now(), today = startOfDay(now);
    const itemStats = arr => arr.reduce((a, e) => { (e.correct || []).forEach(c => { if (c === true) a.ok++; if (c === false) a.bad++; if (c === null) a.skip++; }); return a; }, { ok: 0, bad: 0, skip: 0 });
    const all = itemStats(log), pct = s => (s.ok + s.bad + s.skip) ? `${Math.round(100 * s.ok / (s.ok + s.bad + s.skip))}%` : '–';
    const qu = buildQueue();
    v.append(h('h1', { text: 'Progress' }));
    v.append(h('div', { class: 'kpis' },
      [['Questions', S.questions.length], ['Seen', [...m.keys()].filter(id => S.questions.some(q => q.id === id)).length], ['Due now', qu.due.length],
        ['Reviews today', log.filter(e => Date.parse(e.ts) >= today).length], ['All reviews', log.length], ['Statements right', pct(all)]]
        .map(([k, val]) => h('div', { class: 'kpi' }, h('b', { text: String(val) }), h('span', { text: k })))));

    const days = Array.from({ length: 14 }, (_, i) => addDays(now, i - 13));
    const counts = days.map(d => log.filter(e => { const t = Date.parse(e.ts); return t >= d && t < addDays(d, 1); }).length);
    const max = Math.max(1, ...counts);
    v.append(h('h2', { text: 'Reviews, last 14 days' }),
      h('div', { class: 'bars' }, counts.map((c, i) => { const b = h('div', { class: i === 13 ? 'today' : '', title: `${dayKey(days[i])}: ${c}` }); b.style.height = `${(100 * c / max).toFixed(0)}%`; return b; })),
      h('div', { class: 'barlabels' }, days.map((d, i) => h('span', { text: i % 2 ? '' : String(new Date(d).getDate()) }))));

    const groups = new Map();
    for (const e of log) { const k = `${e.deck || '(no deck)'}|${e.topic || '(no topic)'}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); }
    const rows = [...groups.entries()].map(([k, arr]) => { const [deck, topic] = k.split('|'); const s = itemStats(arr); return { deck, topic, n: arr.length, s, f: (s.ok + s.bad + s.skip) ? s.ok / (s.ok + s.bad + s.skip) : 0 }; })
      .sort((a, b) => a.f - b.f);
    v.append(h('h2', { text: 'By topic (weakest first)' }));
    if (!rows.length) v.append(h('p', { class: 'muted', text: 'No reviews yet.' }));
    else v.append(h('div', { class: 'scroll' }, h('table', null,
      h('thead', null, h('tr', null, h('th', { text: 'Deck' }), h('th', { text: 'Topic' }), h('th', { text: 'Reviews' }), h('th', { text: 'Right' }), h('th', { text: 'Blank' }))),
      h('tbody', null, rows.map(r => h('tr', null, h('td', { text: r.deck }), h('td', { text: r.topic }), h('td', { class: 'n', text: String(r.n) }), h('td', { class: 'n', text: pct(r.s) }),
        h('td', { class: 'n', text: String(r.s.skip) })))))));
    v.append(h('p', { class: 'small muted', text: '“Right” counts statements answered correctly, out of all statements seen (blanks count as not right).' }));

    v.append(h('h2', { text: 'Backup' }), h('div', { class: 'actions' },
      h('button', { text: 'Download questions.json', onclick: () => download(QFILE, JSON.stringify({ schema: 1, questions: S.questions }, null, 2) + '\n', 'application/json') }),
      h('button', { text: 'Download log.jsonl', onclick: () => download(LFILE, log.map(e => JSON.stringify(e)).join('\n') + (log.length ? '\n' : ''), 'application/x-ndjson') })));
  }
  function download(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  /* Settings */
  function renderSettings(v) {
    const status = h('p', { class: 'status' });
    const f = {};
    const inp = (k, label, type = 'text', extra = {}) => { f[k] = h('input', { type, value: String(cfg[k] ?? ''), autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', ...extra }); return [h('label', { text: label }), f[k]]; };
    const p = h('div', { class: 'panel' }, h('h1', { text: 'Settings' }),
      h('div', { class: 'grid2' }, h('div', null, inp('owner', 'GitHub owner')), h('div', null, inp('repo', 'Private repo'))),
      h('div', { class: 'grid2' }, h('div', null, inp('branch', 'Branch')), h('div', null, inp('newPerDay', 'New questions per day', 'number', { min: 0, max: 200 }))),
      h('label', { text: 'Appearance' }),
      h('select', { onchange: e => { cfg.theme = e.target.value; saveCfg(); applyTheme(); } },
        [['auto', 'Follow phone (light/dark)'], ['light', 'Light'], ['dark', 'Dark']].map(([v, t]) => h('option', { value: v, text: t, selected: (cfg.theme || 'auto') === v }))),
      h('label', { class: 'small radio check' }, (f.shuffle = h('input', { type: 'checkbox', checked: cfg.shuffle !== false })), ' Shuffle statement order on each review'),
      inp('token', 'Fine-grained token', 'password', { placeholder: cfg.token ? 'saved on this device' : 'github_pat_…' }));
    f.token.value = '';
    p.append(h('p', { class: 'small muted', text: cfg.token ? 'A token is saved on this device. Leave the field empty to keep it.' : 'The token is stored only in this browser and sent only to api.github.com.' }));
    p.append(h('div', { class: 'actions' },
      h('button', { class: 'primary', text: 'Save & connect', onclick: async () => {
        cfg.owner = f.owner.value.trim(); cfg.repo = f.repo.value.trim(); cfg.branch = f.branch.value.trim() || 'main';
        cfg.newPerDay = Math.max(0, Math.min(200, parseInt(f.newPerDay.value, 10) || 0));
        cfg.shuffle = f.shuffle.checked;
        if (f.token.value.trim()) cfg.token = f.token.value.trim();
        saveCfg();
        if (!connected()) { status.className = 'status error'; status.textContent = 'Owner, repo and token are all needed.'; return; }
        status.className = 'status'; status.textContent = 'Checking…';
        try {
          const info = await checkRepo();
          await Promise.all([reloadQuestions(), reloadLog()]); saveCache(); setSync('ok', 'Synced');
          status.className = 'status success';
          status.textContent = `Connected. ${S.questions.length} questions, ${S.log.length} reviews.${info.private === false ? ' Warning: this repo is PUBLIC.' : ''}${info.push === false ? ' Warning: no write access.' : ''}`;
          if (S.pending.length) flush();
        } catch (e) { status.className = 'status error'; status.textContent = e.message; setSync('err', e.message); }
      } }),
      cfg.token ? h('button', { class: 'danger', text: 'Forget token on this device', onclick: () => { cfg.token = ''; saveCfg(); setSync('off', 'Not connected'); render(); } }) : null),
    status);
    p.append(h('details', null, h('summary', { text: 'How to set this up (once)' }),
      h('ol', null,
        h('li', null, 'On GitHub, create a new ', h('b', { text: 'private' }), ' repository, e.g. ', h('code', { text: 'question-bank' }), ', and tick “Add a README”.'),
        h('li', null, 'Settings → Developer settings → Personal access tokens → ', h('b', { text: 'Fine-grained tokens' }), ' → Generate new token.'),
        h('li', null, 'Repository access: “Only select repositories” → choose that repo. Permissions → Repository → ', h('b', { text: 'Contents: Read and write' }), '. Pick an expiry (max. 1 year).'),
        h('li', null, 'Copy the token, paste it here and press Save & connect. Repeat the paste on each device you use.')),
      h('p', { class: 'small muted', text: 'The reviewer creates questions.json and log.jsonl in the repo on first save. Each answer is one line in log.jsonl with the time, your answer per statement, the score and your grade.' })));
    v.append(p);
    if (S.pending.length) v.append(h('div', { class: 'panel' }, h('p', { text: `${S.pending.length} review(s) not yet saved to GitHub. They are kept on this device until saving works.` }),
      h('div', { class: 'actions' }, h('button', { text: 'Retry saving now', onclick: () => flush() }))));
  }

  /* ---------- boot ---------- */
  document.getElementById('tabs').addEventListener('click', e => { const b = e.target.closest('button[data-view]'); if (b) go(b.dataset.view); });
  document.getElementById('syncBadge').addEventListener('click', () => { if (!connected()) go('settings'); else if (S.pending.length) flush(); else loadAll(); });
  window.addEventListener('online', () => flush());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.pending.length) flush(); });
  if (!connected()) S.view = 'settings';
  render();
  loadAll();

  // exposed for tests only
  window.__review = { schedule, score, parsePaste, parseBulk, b64enc, b64dec, isoLocal };
})();

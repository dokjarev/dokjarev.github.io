/* Thorax-leidraad — shell.
 * Deze openbare pagina bevat geen inhoud. Met een fine-grained token (alleen in deze browser bewaard,
 * alleen naar api.github.com gestuurd) haalt hij <dir>/leidraad.html uit een privé-repo en toont die.
 * De leidraad schrijft afgeronde logboekregels naar <dir>/logboek.jsonl in dezelfde repo. */
(() => {
  'use strict';
  const KEY = 'thx-gh', PAGE = 'thx-page';
  const get = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
  const cfg = Object.assign({ owner: 'dokjarev', repo: 'dokjarev.tools', branch: 'main', dir: 'thorax', token: '' }, get(KEY, {}));
  const m = document.getElementById('m');

  function b64dec(b64) {
    const bin = atob(String(b64).replace(/\s/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  async function gh(path) {
    return fetch(`https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}${path}`, {
      cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${cfg.token}`, 'X-GitHub-Api-Version': '2022-11-28' }
    });
  }
  async function fetchPage() {
    const r = await gh(`/contents/${cfg.dir}/leidraad.html?ref=${encodeURIComponent(cfg.branch)}`);
    const why = { 401: 'Token ongeldig of verlopen', 403: 'Token mist rechten (Contents: read and write op deze repo)', 404: 'Repo of bestand niet gevonden, of het token heeft er geen toegang toe' };
    if (!r.ok) throw new Error(why[r.status] || `GitHub-fout ${r.status}`);
    const j = await r.json();
    let b64 = j.content;
    if (!b64 && j.sha) { // bestanden > 1 MB komen zonder inhoud
      const rb = await gh(`/git/blobs/${j.sha}`);
      if (!rb.ok) throw new Error(`GitHub-fout ${rb.status}`);
      b64 = (await rb.json()).content;
    }
    return b64dec(b64);
  }
  function show(html) { document.open(); document.write(html); document.close(); }

  function form(msg) {
    m.innerHTML = '';
    const h = (t, a = {}, txt) => { const e = document.createElement(t); Object.assign(e, a); if (txt) e.textContent = txt; return e; };
    m.append(h('h1', {}, 'Thorax-leidraad'),
      h('p', { className: 'muted' }, 'De inhoud en het logboek staan in je privé GitHub-repo. Het token wordt alleen in deze browser bewaard en alleen naar api.github.com gestuurd.'));
    if (msg) m.append(h('p', { className: 'err' }, msg));
    const fields = [['token', 'Fine-grained token', 'password'], ['owner', 'Eigenaar', 'text'], ['repo', 'Privé-repo', 'text'], ['branch', 'Branch', 'text'], ['dir', 'Map in de repo', 'text']];
    const inputs = {};
    for (const [k, lab, type] of fields) {
      const i = h('input', { type, id: 'f-' + k, autocomplete: 'off', value: k === 'token' ? '' : cfg[k] });
      if (k === 'token') i.placeholder = cfg.token ? 'bewaard op dit toestel' : 'github_pat_…';
      inputs[k] = i; m.append(h('label', { htmlFor: 'f-' + k }, lab), i);
    }
    const b = h('button', { type: 'button' }, 'Opslaan en openen');
    b.onclick = () => {
      for (const [k] of fields) { const v = inputs[k].value.trim(); if (k !== 'token' || v) cfg[k] = v; }
      if (!cfg.token) { form('Een token is nodig.'); return; }
      set(KEY, cfg); open();
    };
    m.append(b);
    const d = h('details'); d.append(h('summary', {}, 'Token aanmaken'),
      h('p', { className: 'muted' }, 'GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token. Kies alleen de privé-repo, rechten Contents: Read and write, looptijd hoogstens een jaar.'));
    m.append(d);
  }

  async function open() {
    m.innerHTML = '<p class="muted">Leidraad laden…</p>';
    try {
      const html = await fetchPage();
      set(PAGE, html);
      show(html);
    } catch (e) {
      const cached = get(PAGE, null);
      if (cached && e instanceof TypeError) { show(cached); return; } // offline: laatste versie
      form(e.message);
    }
  }

  if (cfg.token) open(); else form();
})();

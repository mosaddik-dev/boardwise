'use strict';
/* Boardwise extras: frames, comments, shortcuts, coin, tracker, tic-tac-toe, templates,
   Today view, reminders, calendar export, dictation, slash menu, exports, web clipper inbox. */
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const todayStr = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const safeUrl = u => { try { const x = new URL(/^[a-z]+:/i.test(u) ? u : 'https://' + u); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; } };
const fmt = ms => { const s = Math.floor(ms / 1000); return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(n => String(n).padStart(2, '0')).join(':'); };

window.BWX = {
  build: {}, title: { comment: 'Comment', links: 'Shortcuts', coin: 'Flip a coin', tracker: 'Time tracker', tictac: 'Tic-tac-toe' },
};
const X = window.BWX;
const place = (el, it) => { Object.assign(el.style, { left: it.x + 'px', top: it.y + 'px' }); };
const wrap = (bd, html) => { const d = mk('div'); d.style.cssText = 'padding:12px;display:flex;flex-direction:column;gap:8px;flex:1;min-height:0;overflow:auto'; d.innerHTML = html || ''; bd.append(d); return d; };

/* ---- frame ---- */
X.build.frame = (it, bd, hd, el) => {
  el.classList.add('frame-w'); const tabs = hd.querySelector('.tabs'); tabs.replaceChildren();
  const inp = mk('input', 'frame-title', { value: it.title || 'Frame', placeholder: 'Frame title' }); inp.setAttribute('aria-label', 'Frame title');
  inp.oninput = () => { it.title = inp.value; changed(); }; tabs.append(inp); bd.style.pointerEvents = 'none';
};
/* ---- comment ---- */
X.build.comment = (it, bd, hd, el) => {
  el.classList.add('comment-w'); const ta = mk('textarea', 'comment-ta', { value: it.text || '', placeholder: 'Add a comment…' }); ta.setAttribute('aria-label', 'Comment');
  ta.oninput = () => { it.text = ta.value; changed(); }; bd.append(ta);
};
/* ---- shortcuts ---- */
X.build.links = (it, bd) => {
  it.links ||= []; const d = wrap(bd); const list = mk('div'); list.style.cssText = 'display:flex;flex-direction:column;gap:4px';
  it.links.forEach((l, i) => { const r = mk('div', 'link-row'); const a = mk('a', '', { href: l.url, target: '_blank', rel: 'noopener noreferrer', textContent: l.title || l.url });
    const x = hbtn(ICON.x, 'Remove', () => { it.links.splice(i, 1); changed(); renderWidgets(); }); r.append(a, x); list.append(r); });
  const f = mk('form', 'todo-add'); f.style.cssText = 'padding:0;border:0'; const u = mk('input', '', { placeholder: 'Add a website (https://…)' }); u.setAttribute('aria-label', 'Website URL');
  const b = mk('button', 'btn', { type: 'submit' }, ICON.plus); b.setAttribute('aria-label', 'Add link');
  f.onsubmit = e => { e.preventDefault(); const url = safeUrl(u.value.trim()); if (!url) return toast('Enter a valid http(s) address'); it.links.push({ url, title: new URL(url).hostname.replace(/^www\./, '') }); changed(); renderWidgets(); };
  f.append(u, b); d.append(list, f);
};
/* ---- coin ---- */
X.build.coin = (it, bd) => {
  const d = wrap(bd); d.style.alignItems = 'center'; d.style.justifyContent = 'center';
  const c = mk('div', 'coin', { textContent: it.res || '?' }); const b = mk('button', 'btn', { type: 'button', textContent: 'Flip' });
  b.onclick = () => { c.classList.remove('flip'); void c.offsetWidth; c.classList.add('flip'); it.res = Math.random() < .5 ? 'Heads' : 'Tails'; setTimeout(() => (c.textContent = it.res), 300); changed(); };
  d.append(c, b);
};
/* ---- time tracker ---- */
X.build.tracker = (it, bd) => {
  it.entries ||= []; const d = wrap(bd); const total = () => it.entries.reduce((a, e) => a + e.ms, 0) + (it.run ? Date.now() - it.run.start : 0);
  const big = mk('div', 'timer-time', { textContent: fmt(total()) }); big.style.fontSize = '34px'; big.style.padding = '4px 0';
  const f = mk('form', 'todo-add'); f.style.cssText = 'padding:0;border:0'; const n = mk('input', '', { placeholder: 'What are you working on?', value: it.run?.name || '' }); n.setAttribute('aria-label', 'Activity');
  const go = mk('button', 'btn', { type: 'submit', textContent: it.run ? 'Stop' : 'Start' });
  f.onsubmit = e => { e.preventDefault(); if (it.run) { it.entries.push({ name: it.run.name, ms: Date.now() - it.run.start }); it.run = null; } else it.run = { name: n.value.trim() || 'Untitled', start: Date.now() }; changed(); renderWidgets(); };
  f.append(n, go); const list = mk('div'); list.style.cssText = 'display:flex;flex-direction:column;gap:4px;font-size:13px';
  it.entries.slice(-8).reverse().forEach(e => list.append(mk('div', 'link-row', { innerHTML: `<span>${esc(e.name)}</span><b>${fmt(e.ms)}</b>` })));
  d.append(big, f, list); if (it.run) { clearInterval(it._t); it._t = setInterval(() => { if (!big.isConnected) return clearInterval(it._t); big.textContent = fmt(total()); }, 1000); }
};
/* ---- tic-tac-toe ---- */
X.build.tictac = (it, bd) => {
  const d = wrap(bd); d.style.alignItems = 'center'; let b = Array(9).fill(''), turn = 'X', over = false;
  const status = mk('div', '', { textContent: 'X to play' }); const g = mk('div', 'ttt');
  const win = () => [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]].some(l => b[l[0]] && b[l[0]] === b[l[1]] && b[l[0]] === b[l[2]]);
  const draw = () => { g.replaceChildren(); b.forEach((v, i) => { const c = mk('button', '', { type: 'button', textContent: v }); c.setAttribute('aria-label', `Cell ${i + 1} ${v}`);
    c.onclick = () => { if (b[i] || over) return; b[i] = turn; if (win()) { over = true; status.textContent = turn + ' wins!'; } else if (b.every(Boolean)) { over = true; status.textContent = 'Draw'; } else { turn = turn === 'X' ? 'O' : 'X'; status.textContent = turn + ' to play'; } draw(); }; g.append(c); }); };
  const re = mk('button', 'btn ghost', { type: 'button', textContent: 'New game' }); re.onclick = () => { b = Array(9).fill(''); turn = 'X'; over = false; status.textContent = 'X to play'; draw(); };
  draw(); d.append(status, g, re);
};

/* ---- add-widget menu, templates, today, apps, exports (injected UI) ---- */
const iconBtn = (id, title, svg, parent, before) => { const b = mk('button', '', { id, type: 'button', title, innerHTML: `<svg viewBox="0 0 24 24" class="ic">${svg}</svg>` }); b.setAttribute('aria-label', title); parent.insertBefore(b, before || null); return b; };

function menuAt(btn, build) {
  const m = $('#menu'); if (!m.hidden && m.dataset.owner === btn.id) return hideMenus();
  hideMenus(); m.replaceChildren(); m.dataset.owner = btn.id; m.hidden = false;
  const r = btn.getBoundingClientRect(); m.style.left = Math.max(8, Math.min(innerWidth - 240, r.left - 90)) + 'px';
  if (r.top > innerHeight / 2) { m.style.top = 'auto'; m.style.bottom = (innerHeight - r.top + 10) + 'px'; } else { m.style.bottom = 'auto'; m.style.top = r.bottom + 10 + 'px'; }
  build(m);
}
const item = (m, label, fn) => { const b = mk('button', '', { type: 'button', textContent: label }); b.onclick = () => { hideMenus(); fn(); }; m.append(b); };

/* templates: cells of frame + note/todo */
const NOTE = (title, html = '') => ({ type: 'note', w: 250, h: 190, tabs: [{ name: title, html }], tab: 0 });
function layout(cols, cells, cw = 290, ch = 250) {
  const out = []; const rows = Math.ceil(cells.length / cols), ox = -cols * cw / 2, oy = -rows * ch / 2;
  cells.forEach((c, i) => { const x = ox + (i % cols) * cw, y = oy + Math.floor(i / cols) * ch;
    out.push({ type: 'frame', title: c.t, x, y, w: cw - 14, h: ch - 14 });
    out.push({ ...(c.kind === 'todo' ? { type: 'todo', w: 250, h: 190, tabs: [{ name: 'Tasks', tasks: [] }], tab: 0 } : NOTE('Notes')), x: x + 14, y: y + 44 }); });
  return out;
}
const TEMPLATES = {
  'Mind map': () => { const T = (x, y, t, s = 20) => ({ type: 'text', x, y, w: 180, h: 44, html: `<b style="font-size:${s}px">${esc(t)}</b>` });
    const arrows = [[-60, -20, -220, -150], [60, -20, 220, -150], [-60, 20, -220, 150], [60, 20, 220, 150]].map(([x, y, w, h]) => ({ type: 'shape', kind: 'arrow', color: '#6bd0ff', size: 3, x, y, w: w - x, h: h - y }));
    return [T(-70, -22, 'Main idea', 26), T(-330, -190, 'Branch 1'), T(180, -190, 'Branch 2'), T(-330, 150, 'Branch 3'), T(180, 150, 'Branch 4'), ...arrows]; },
  'Kanban': () => layout(3, [{ t: 'To do', kind: 'todo' }, { t: 'Doing', kind: 'todo' }, { t: 'Done', kind: 'todo' }], 290, 300),
  'SWOT': () => layout(2, [{ t: 'Strengths' }, { t: 'Weaknesses' }, { t: 'Opportunities' }, { t: 'Threats' }]),
  'Eisenhower Matrix': () => layout(2, [{ t: 'Urgent & Important — Do', kind: 'todo' }, { t: 'Important, not urgent — Schedule', kind: 'todo' }, { t: 'Urgent, not important — Delegate', kind: 'todo' }, { t: 'Neither — Eliminate', kind: 'todo' }]),
  'Lean Canvas': () => layout(3, ['Problem', 'Solution', 'Unique value proposition', 'Unfair advantage', 'Customer segments', 'Key metrics', 'Channels', 'Cost structure', 'Revenue streams'].map(t => ({ t }))),
  'PESTEL': () => layout(3, ['Political', 'Economic', 'Social', 'Technological', 'Environmental', 'Legal'].map(t => ({ t }))),
  'Retrospective': () => layout(3, [{ t: 'Went well' }, { t: 'To improve' }, { t: 'Action items', kind: 'todo' }], 290, 280),
  'Decision tree': () => { const T = (x, y, t) => ({ type: 'text', x, y, w: 170, h: 44, html: `<b>${esc(t)}</b>` });
    const A = (x1, y1, x2, y2) => ({ type: 'shape', kind: 'arrow', color: '#ffd166', size: 3, x: x1, y: y1, w: x2 - x1, h: y2 - y1 });
    return [T(-60, -200, 'Decision'), T(-300, -30, 'Option A'), T(180, -30, 'Option B'), T(-380, 150, 'Outcome A1'), T(-180, 150, 'Outcome A2'), T(100, 150, 'Outcome B1'), T(300, 150, 'Outcome B2'),
      A(-10, -150, -220, -40), A(10, -150, 230, -40), A(-250, 10, -320, 140), A(-230, 10, -130, 140), A(230, 10, 160, 140), A(250, 10, 340, 140)]; },
  'AARRR (Pirate metrics)': () => layout(5, ['Acquisition', 'Activation', 'Retention', 'Referral', 'Revenue'].map(t => ({ t })), 280, 260),
};
function applyTemplate(items0) {
  commit(); const c = toWorld(innerWidth / 2, innerHeight / 2);
  items0.forEach(i => { const o = { id: uid(), ...JSON.parse(JSON.stringify(i)) }; if (o.type === 'stroke') o.pts = o.pts.map(([x, y]) => [x + c.x, y + c.y]); else { o.x = Math.round(c.x + i.x); o.y = Math.round(c.y + i.y); } items().push(o); });
  renderAll(); changed();
}
function openTemplates(btn) {
  menuAt(btn, m => {
    Object.keys(TEMPLATES).forEach(k => item(m, k, () => applyTemplate(TEMPLATES[k]())));
    const ct = S.templates || {}; if (Object.keys(ct).length) { m.append(mk('hr')); Object.keys(ct).forEach(k => item(m, '★ ' + k, () => applyTemplate(ct[k]))); }
    m.append(mk('hr')); item(m, '＋ Save board as my template…', () => {
      const n = prompt('Template name'); if (!n?.trim()) return; const c = toWorld(innerWidth / 2, innerHeight / 2);
      (S.templates ||= {})[n.trim().slice(0, 40)] = items().filter(i => i.type !== 'image').map(i => { const o = JSON.parse(JSON.stringify(i)); delete o.id; delete o.run; delete o.running;
        if (o.type === 'stroke') o.pts = o.pts.map(([x, y]) => [x - c.x, y - c.y]); else { o.x -= c.x; o.y -= c.y; } return o; });
      save(); toast('Template saved'); });
  });
}

/* ---- Today view, calendar, reminders ---- */
function tasks() { const r = []; for (const it of items()) if (it.type === 'todo') for (const t of it.tabs) for (const k of t.tasks) r.push({ it, t, k }); return r; }
function openToday() {
  hideMenus(); const p = $('#panel'); p.hidden = false; p.replaceChildren(mk('h2', '', { textContent: 'Today — due today and overdue' }));
  const td = todayStr(), rows = tasks().filter(r => r.k.due && r.k.due <= td && !r.k.done).sort((a, b) => a.k.due.localeCompare(b.k.due));
  if (!rows.length) p.append(mk('div', 'empty', { textContent: 'Nothing due. Enjoy the day!' }));
  rows.forEach(({ it, k, t }) => { const b = mk('button', 'hit'); b.textContent = k.text; const sm = mk('small', '', { textContent: `${k.due === td ? 'Today' : 'Overdue · ' + k.due} · ${t.name}${k.pri ? ' · ' + k.pri : ''}` }); if (k.due < td) sm.style.color = 'var(--danger)'; b.append(sm); b.onclick = () => { focusItem(it); hideMenus(); }; p.append(b); });
}
X.calendar = k => {
  if (!k.due) return toast('Set a due date first');
  const d = k.due.replace(/-/g, ''), nd = new Date(k.due + 'T00:00'); nd.setDate(nd.getDate() + 1); const e = nd.toISOString().slice(0, 10).replace(/-/g, '');
  hideMenus(); const p = $('#panel'); p.hidden = false; p.replaceChildren(mk('h2', '', { textContent: 'Add to calendar: ' + k.text }));
  const g = mk('a', 'btn', { textContent: 'Google Calendar', target: '_blank', rel: 'noopener noreferrer', href: `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(k.text)}&dates=${d}/${e}` });
  const ics = mk('button', 'btn ghost', { type: 'button', textContent: 'Download .ics (any calendar)' });
  ics.onclick = () => download('task.ics', new Blob([`BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Boardwise//EN\r\nBEGIN:VEVENT\r\nUID:${uid()}@boardwise\r\nDTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}\r\nDTSTART;VALUE=DATE:${d}\r\nDTEND;VALUE=DATE:${e}\r\nSUMMARY:${k.text.replace(/[\r\n;,]/g, ' ')}\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`], { type: 'text/calendar' }));
  const w = mk('div'); w.style.cssText = 'display:flex;gap:8px;margin-top:8px;flex-wrap:wrap'; w.append(g, ics); g.style.textDecoration = 'none'; p.append(w);
};
function reminders() {
  const td = todayStr(), due = tasks().filter(r => r.k.remind && r.k.due && r.k.due <= td && !r.k.done);
  if (due.length) setTimeout(() => toast(`${due.length} reminder${due.length > 1 ? 's' : ''}: ${due[0].k.text}${due.length > 1 ? ' …' : ''}`), 800);
}

/* ---- dictation ---- */
X.dictate = (target, btn) => {
  const R = window.SpeechRecognition || window.webkitSpeechRecognition; if (!R) return toast('Dictation is not supported in this browser');
  if (btn._rec) { btn._rec.stop(); return; } const r = new R(); r.interimResults = false; r.continuous = true; btn._rec = r; btn.style.color = 'var(--danger)';
  r.onresult = e => { target.focus(); document.execCommand('insertText', false, e.results[e.results.length - 1][0].transcript + ' '); };
  r.onend = r.onerror = () => { btn._rec = null; btn.style.color = ''; }; try { r.start(); toast('Listening… click the mic to stop'); } catch { btn._rec = null; }
};

/* ---- slash menu ---- */
X.slash = ed => {
  const sel = getSelection(); if (!sel.rangeCount) return; const rg = sel.getRangeAt(0); const rect = rg.getBoundingClientRect();
  document.querySelector('.slash')?.remove(); const m = mk('div', 'menu slash'); m.style.cssText = `left:${Math.min(rect.left, innerWidth - 220)}px;top:${rect.bottom + 6}px;min-width:200px`;
  const cmds = [['Heading', () => document.execCommand('formatBlock', false, 'h2')], ['Bulleted list', () => document.execCommand('insertUnorderedList')], ['Numbered list', () => document.execCommand('insertOrderedList')],
    ['Checkbox', () => document.execCommand('insertHTML', false, '☐&nbsp;')], ['Divider', () => document.execCommand('insertHorizontalRule')], ['Quote', () => document.execCommand('formatBlock', false, 'blockquote')]];
  const close = () => { m.remove(); document.removeEventListener('pointerdown', away, true); };
  const away = e => { if (!m.contains(e.target)) close(); };
  cmds.forEach(([l, f]) => { const b = mk('button', '', { type: 'button', textContent: l }); b.onmousedown = e => e.preventDefault(); b.onclick = () => { ed.focus(); document.execCommand('delete'); f(); ed.dispatchEvent(new Event('input')); close(); }; m.append(b); });
  document.body.append(m); setTimeout(() => document.addEventListener('pointerdown', away, true)); ed.addEventListener('keydown', e => { if (e.key === 'Escape' || e.key === ' ') close(); }, { once: true });
};

/* ---- exports: SVG & PDF ---- */
function drawingSvg() {
  const ds = items().filter(i => i.type === 'stroke' || i.type === 'shape'); if (!ds.length) { toast('Nothing drawn to export'); return null; }
  const b = draw.getBBox(), pad = 24, w = Math.ceil(b.width + pad * 2), h = Math.ceil(b.height + pad * 2), dark = document.documentElement.dataset.theme === 'dark';
  return `<svg xmlns="${NS}" width="${w}" height="${h}" viewBox="${b.x - pad} ${b.y - pad} ${w} ${h}"><rect x="${b.x - pad}" y="${b.y - pad}" width="${w}" height="${h}" fill="${dark ? '#1f1f21' : '#fff'}"/>${draw.innerHTML.replace(/ class="sel"/g, '')}</svg>`;
}
function exportSvg() { const s = drawingSvg(); if (s) download(board().name.replace(/\W+/g, '-') + '.svg', new Blob([s], { type: 'image/svg+xml' })); }
function exportPdf() {
  const w = window.open('', '_blank'); if (!w) return toast('Allow pop-ups to export PDF');
  const text = items().flatMap(it => it.type === 'note' ? it.tabs.map(t => `<h2>${esc(t.name)}</h2><div>${clean(t.html || '')}</div>`) : it.type === 'todo' ? it.tabs.map(t => `<h2>${esc(t.name)}</h2><ul>${t.tasks.map(k => `<li>${k.done ? '☑' : '☐'} ${esc(k.text)}${k.due ? ' <small>(' + k.due + ')</small>' : ''}</li>`).join('')}</ul>`) : []).join('');
  w.document.write(`<!doctype html><title>${esc(board().name)}</title><body style="font:14px system-ui;margin:24px"><h1>${esc(board().name)}</h1>${drawingSvg() || ''}${text}`); w.document.close(); setTimeout(() => w.print(), 400);
}

/* ---- web clipper inbox (context menu → board) ---- */
async function pullInbox() {
  if (!globalThis.chrome?.storage?.local) return; const { bwInbox } = await chrome.storage.local.get('bwInbox'); if (!bwInbox?.length) return;
  await chrome.storage.local.remove('bwInbox'); let n = items().find(i => i.type === 'note' && i.tabs.some(t => t.name === 'Saved'));
  if (!n) { n = newItem('note'); n.tabs = [{ name: 'Saved', html: '' }]; n.tab = 0; items().push(n); } const t = n.tabs.find(t => t.name === 'Saved');
  bwInbox.forEach(e => { t.html += `<p>${esc(e.text || '')}${e.url ? ` <a href="${esc(safeUrl(e.url) || '#')}">${esc(e.title || e.url)}</a>` : ''}</p>`; });
  renderAll(); changed(); toast(`Saved ${bwInbox.length} item${bwInbox.length > 1 ? 's' : ''} from the web`);
}

/* ---- init: inject UI ---- */
X.init = () => {
  // widgets menu (more)
  const tb = $('#toolbar'), shapeBtn = tb.querySelector('[data-tool=shape]');
  const more = iconBtn('moreBtn', 'More widgets', '<path d="M12 5v14M5 12h14"/><rect x="3" y="3" width="18" height="18" rx="4"/>', tb, shapeBtn.nextElementSibling.nextElementSibling);
  more.onclick = e => { e.stopPropagation(); menuAt(more, m => { [['Frame (group ideas)', 'frame'], ['Comment', 'comment'], ['Shortcuts card', 'links'], ['Time tracker', 'tracker'], ['Flip a coin', 'coin'], ['Tic-tac-toe', 'tictac']].forEach(([l, t]) => item(m, l, () => addWidget(t))); }); };
  const tpl = iconBtn('tplBtn', 'Templates', '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/>', $('#sidebar'), $('#exportBtn'));
  tpl.onclick = e => { e.stopPropagation(); openTemplates(tpl); };
  const svgB = iconBtn('svgBtn', 'Export drawing as SVG', '<path d="M8 8 4 12l4 4M16 8l4 4-4 4M14 5l-4 14"/>', $('#sidebar')); svgB.onclick = exportSvg;
  const pdfB = iconBtn('pdfBtn', 'Export board as PDF', '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 13h6M9 17h6"/>', $('#sidebar')); pdfB.onclick = exportPdf;
  const todayB = iconBtn('todayBtn', 'Today view (due & overdue)', '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>', $('#quickbar'), $('#doneBtn')); todayB.onclick = e => { e.stopPropagation(); openToday(); };
  // Google apps menu
  const apps = iconBtn('appsBtn', 'Apps', '<circle cx="6" cy="6" r="1.5"/><circle cx="12" cy="6" r="1.5"/><circle cx="18" cy="6" r="1.5"/><circle cx="6" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="18" cy="12" r="1.5"/><circle cx="6" cy="18" r="1.5"/><circle cx="12" cy="18" r="1.5"/><circle cx="18" cy="18" r="1.5"/>', $('#topright'));
  apps.onclick = e => { e.stopPropagation(); menuAt(apps, m => { m.style.left = 'auto'; m.style.right = '16px';
    [['Gmail', 'https://mail.google.com'], ['Drive', 'https://drive.google.com'], ['Calendar', 'https://calendar.google.com'], ['Docs', 'https://docs.google.com'], ['Sheets', 'https://sheets.google.com'], ['Meet', 'https://meet.google.com'], ['YouTube', 'https://www.youtube.com']].forEach(([l, u]) => item(m, l, () => window.open(u, '_blank', 'noopener'))); }); };
  const gm = mk('a', 'quicklink', { textContent: 'Gmail', href: 'https://mail.google.com', rel: 'noopener noreferrer' }), im = mk('a', 'quicklink', { textContent: 'Images', href: 'https://www.google.com/imghp', rel: 'noopener noreferrer' });
  $('#topright').prepend(gm, im);
  reminders(); pullInbox();
  chrome?.storage?.onChanged?.addListener?.((c, a) => { if (a === 'local' && c.bwInbox?.newValue?.length) pullInbox(); });
};

/* ---------- command palette (Ctrl+K / search button) ---------- */
function showEverything() {
  const b = items().map(i => i.type === 'stroke' ? { x: Math.min(...i.pts.map(p => p[0])), y: Math.min(...i.pts.map(p => p[1])), r: Math.max(...i.pts.map(p => p[0])), b: Math.max(...i.pts.map(p => p[1])) }
    : { x: i.x, y: i.y, r: i.x + Math.max(i.w || 0, 0), b: i.y + Math.max(i.h || 0, 0) });
  if (!b.length) return toast('The board is empty');
  const x0 = Math.min(...b.map(i => i.x)), y0 = Math.min(...b.map(i => i.y)), x1 = Math.max(...b.map(i => i.r)), y1 = Math.max(...b.map(i => i.b));
  const z = Math.min(2, Math.max(0.15, Math.min((innerWidth - 160) / Math.max(1, x1 - x0), (innerHeight - 220) / Math.max(1, y1 - y0)))), v = view();
  v.z = z; v.x = innerWidth / 2 - ((x0 + x1) / 2) * z; v.y = innerHeight / 2 - ((y0 + y1) / 2) * z; applyView(); save();
}
const ACTIONS = [
  ['Boards', '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/>', () => setTimeout(() => $('#boardBtn').click())],
  ['New board', '<path d="M12 5v14M5 12h14"/>', () => { const id = uid(); S.boards[id] = { name: 'Board ' + (Object.keys(S.boards).length + 1), items: [], view: { x: innerWidth / 2, y: innerHeight / 2, z: 1 } }; S.current = id; undoStack = []; redoStack = []; renderAll(); save(); }],
  ['Today', '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18M9 15l2 2 4-4"/>', openToday],
  ['Board versions', '<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2"/>', () => setTimeout(() => $('#histBtn').click())],
  ['Create a backup', '<path d="M5 3h12l2 2v16H5zM8 3v6h8V3M8 21v-7h8v7"/>', () => { (board().hist ||= []).push({ t: Date.now(), data: snapshot() }); if (board().hist.length > 15) board().hist.shift(); save(); $('#exportBtn').click(); toast('Backup saved and downloaded'); }],
  ['Show everything (Shift+1)', '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', showEverything],
  ['Add a frame (F)', '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 9h6"/>', () => addWidget('frame')],
  ['Add a comment (C)', '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>', () => addWidget('comment')],
  ['Add a shortcuts card', '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>', () => addWidget('links')],
  ['Add a note', '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z"/>', () => addWidget('note')],
  ['Add a to-do list', '<path d="m3 6 2 2 3-3M3 13l2 2 3-3M11 7h10M11 14h10M11 20h10"/>', () => addWidget('todo')],
  ['Add a timer', '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', () => addWidget('timer')],
  ['Templates', '<path d="M6 3h12v18l-6-4-6 4z"/>', () => setTimeout(() => $('#tplBtn').click())],
  ['Export as PNG', '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-8 9"/>', () => $('#pngBtn').click()],
  ['Export as SVG', '<path d="M8 8 4 12l4 4M16 8l4 4-4 4"/>', () => $('#svgBtn').click()],
  ['Export as PDF', '<path d="M12 15V4m0 0L8 8m4-4 4 4M5 14v5h14v-5"/>', () => $('#pdfBtn').click()],
  ['Share board (export file)', '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="m8.2 10.8 7.6-3.6M8.2 13.2l7.6 3.6"/>', () => $('#exportBtn').click()],
  ['Import a board', '<path d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14"/>', () => $('#importBtn').click()],
  ['Switch theme', '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z"/>', () => $('#themeBtn').click()],
  ['Turn on notifications (reminders)', '<path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2 2 0 0 0 4 0"/>', async () => { if (!('Notification' in window)) return toast('Notifications are not supported'); const r = await Notification.requestPermission(); toast(r === 'granted' ? 'Notifications on' : 'Notifications blocked'); }],
];
openSearch = function () {
  hideMenus(); document.getElementById('palette')?.remove();
  const ov = mk('div', 'pal-ov', { id: 'palette' }), box = mk('div', 'pal'); ov.append(box);
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Search and actions');
  const top = mk('div', 'pal-top', {}, '<svg viewBox="0 0 24 24" class="ic"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>');
  const inp = mk('input', '', { type: 'text', placeholder: 'Search for a note, a task, an action…', autocomplete: 'off', spellcheck: false }); inp.setAttribute('aria-label', 'Search');
  top.append(inp); const list = mk('div', 'pal-list'); list.setAttribute('role', 'listbox'); box.append(top, list); document.body.append(ov);
  let rows = [], idx = 0;
  const close = () => ov.remove();
  const paint = () => { rows.forEach((r, i) => r.el.classList.toggle('on', i === idx)); rows[idx]?.el.scrollIntoView({ block: 'nearest' }); };
  const build = () => {
    list.replaceChildren(); rows = []; idx = 0; const q = inp.value.trim().toLowerCase();
    const add = (icon, label, sub, fn) => { const el = mk('button', 'pal-row', { type: 'button' }); el.setAttribute('role', 'option');
      el.innerHTML = `<svg viewBox="0 0 24 24" class="ic">${icon}</svg><span><span class="pal-l"></span><small class="pal-s"></small></span>`; el.querySelector('.pal-l').textContent = label; el.querySelector('.pal-s').textContent = sub || '';
      el.onclick = () => { close(); fn(); }; el.onmousemove = () => { const i = rows.findIndex(r => r.el === el); if (i !== idx) { idx = i; paint(); } }; list.append(el); rows.push({ el }); };
    if (q) { let n = 0; const ic = '<path d="M5 4h10l4 4v12H5zM14 4v5h5"/>';
      for (const it of items()) for (const f of flatText(it)) { const i = f.text.toLowerCase().indexOf(q); if (i < 0 || n > 25) continue; n++; add(ic, f.text.slice(Math.max(0, i - 25), i + 70).replace(/\s+/g, ' '), `${it.type} · ${f.label}`, () => focusItem(it)); } }
    ACTIONS.filter(a => !q || a[0].toLowerCase().includes(q)).forEach(a => add(a[1], a[0], '', a[2]));
    if (!rows.length) list.append(mk('div', 'empty', { textContent: 'No results.' })); paint();
  };
  inp.oninput = build; build(); inp.focus();
  ov.addEventListener('pointerdown', e => { if (e.target === ov) close(); });
  box.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } else if (e.key === 'ArrowDown') { e.preventDefault(); idx = Math.min(rows.length - 1, idx + 1); paint(); } else if (e.key === 'ArrowUp') { e.preventDefault(); idx = Math.max(0, idx - 1); paint(); } else if (e.key === 'Enter') { e.preventDefault(); rows[idx]?.el.click(); } });
};
addEventListener('keydown', e => {
  if (e.target.closest?.('input,textarea,select,[contenteditable]') || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === '!') showEverything(); else if (e.key.toLowerCase() === 'f') addWidget('frame'); else if (e.key.toLowerCase() === 'c') addWidget('comment');
});

/* ---------- minimap ---------- */
(function minimap() {
  const W = 190, H = 124, cv = mk('canvas', 'minimap', { width: W * 2, height: H * 2 }); cv.style.cssText = `width:${W}px;height:${H}px`;
  cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', 'Board minimap. Click or drag to move the view.'); cv.title = 'Minimap — click or drag to navigate';
  document.body.append(cv); const g = cv.getContext('2d'); let map = null, last = '';
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  function bounds() {
    const v = view(), vx0 = -v.x / v.z, vy0 = -v.y / v.z, vx1 = vx0 + innerWidth / v.z, vy1 = vy0 + innerHeight / v.z;
    let x0 = vx0, y0 = vy0, x1 = vx1, y1 = vy1;
    for (const i of items()) {
      const r = i.type === 'stroke' ? [Math.min(...i.pts.map(p => p[0])), Math.min(...i.pts.map(p => p[1])), Math.max(...i.pts.map(p => p[0])), Math.max(...i.pts.map(p => p[1]))] : [i.x, i.y, i.x + (i.w || 0), i.y + (i.h || 0)];
      x0 = Math.min(x0, r[0]); y0 = Math.min(y0, r[1]); x1 = Math.max(x1, r[2]); y1 = Math.max(y1, r[3]);
    }
    return { x0, y0, x1, y1, vx0, vy0, vx1, vy1 };
  }
  function paint() {
    if (!S?.boards) return;
    const v = view(), sig = JSON.stringify([v, S.current, items().length, items().map(i => [i.x, i.y, i.w, i.h, i.pts?.length]), document.documentElement.dataset.theme, innerWidth, innerHeight]);
    if (sig === last) return; last = sig;
    const b = bounds(), pad = 10, bw = Math.max(1, b.x1 - b.x0), bh = Math.max(1, b.y1 - b.y0), s = Math.min((W - pad * 2) / bw, (H - pad * 2) / bh);
    const ox = (W - bw * s) / 2 - b.x0 * s, oy = (H - bh * s) / 2 - b.y0 * s; map = { s, ox, oy };
    g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, W, H); const fg = css('--fg'), acc = css('--acc'), line = css('--line'), mut = css('--mut');
    for (const i of items()) {
      if (i.type === 'stroke') { g.strokeStyle = i.color; g.lineWidth = 1.2; g.beginPath(); i.pts.forEach((p, k) => (k ? g.lineTo(p[0] * s + ox, p[1] * s + oy) : g.moveTo(p[0] * s + ox, p[1] * s + oy))); g.stroke(); continue; }
      const x = i.x * s + ox, y = i.y * s + oy, w = Math.max(2, (i.w || 0) * s), h = Math.max(2, (i.h || 0) * s);
      if (i.type === 'shape') { g.strokeStyle = i.color; g.lineWidth = 1.2; g.strokeRect(x, y, w, h); }
      else if (i.type === 'frame') { g.strokeStyle = mut; g.setLineDash([3, 2]); g.strokeRect(x, y, w, h); g.setLineDash([]); }
      else { g.fillStyle = i.type === 'comment' ? '#ffe27a' : line; g.fillRect(x, y, w, h); g.strokeStyle = mut; g.lineWidth = 0.6; g.strokeRect(x, y, w, h); }
    }
    g.strokeStyle = acc; g.lineWidth = 1.6; g.fillStyle = acc + '22'; const rx = b.vx0 * s + ox, ry = b.vy0 * s + oy, rw = (b.vx1 - b.vx0) * s, rh = (b.vy1 - b.vy0) * s;
    g.fillRect(rx, ry, rw, rh); g.strokeRect(rx, ry, rw, rh); void fg;
  }
  function go(e) { if (!map) return; const r = cv.getBoundingClientRect(), wx = ((e.clientX - r.left) - map.ox) / map.s, wy = ((e.clientY - r.top) - map.oy) / map.s, v = view(); v.x = innerWidth / 2 - wx * v.z; v.y = innerHeight / 2 - wy * v.z; applyView(); }
  let drag = false;
  cv.addEventListener('pointerdown', e => { drag = true; cv.setPointerCapture(e.pointerId); go(e); });
  cv.addEventListener('pointermove', e => { if (drag) go(e); });
  cv.addEventListener('pointerup', () => { drag = false; save(); });
  setInterval(paint, 200); paint();
})();

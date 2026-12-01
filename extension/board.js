'use strict';
/* Boardwise — original implementation. All data stays local. */
const $ = (s, r = document) => r.querySelector(s);
const NS = 'http://www.w3.org/2000/svg';
const uid = () => Math.random().toString(36).slice(2, 10);
const COLORS = ['#ffffff', '#ff6b6b', '#ffd166', '#6bff8f', '#6bd0ff', '#c792ff'];

/* ---------- storage (chrome.storage.local, fallback to localStorage) ---------- */
const store = {
  async get() {
    try {
      if (globalThis.chrome?.storage?.local) return (await chrome.storage.local.get('bw')).bw;
      return JSON.parse(localStorage.getItem('bw') || 'null');
    } catch { return null; }
  },
  async set(v) {
    try {
      if (globalThis.chrome?.storage?.local) await chrome.storage.local.set({ bw: v });
      else localStorage.setItem('bw', JSON.stringify(v));
    } catch (e) { toast('Could not save: ' + e.message); }
  },
};

/* ---------- state ---------- */
let S; // {theme, current, boards:{id:{name,items,view,hist}}}
let tool = 'hand', pen = { color: COLORS[3], size: 3 }, shapeKind = 'rect', shapeColor = COLORS[0], eraserSize = 2;
const sel = new Set(), fresh = new Set(), openRows = new Set(); let hideDone = false;
let undoStack = [], redoStack = [];
const board = () => S.boards[S.current];
const items = () => board().items;
const view = () => board().view;

let saveT;
function save() { clearTimeout(saveT); saveT = setTimeout(() => store.set(S), 250); }
function snapshot() { return JSON.stringify(items()); }
function commit() { // call BEFORE a mutation
  undoStack.push(snapshot()); if (undoStack.length > 60) undoStack.shift(); redoStack = [];
}
function restore(json) { board().items = JSON.parse(json); sel.clear(); renderAll(); save(); }
function undo() { if (!undoStack.length) return; redoStack.push(snapshot()); restore(undoStack.pop()); }
function redo() { if (!redoStack.length) return; undoStack.push(snapshot()); restore(redoStack.pop()); }
let lastHist = 0;
function autoHistory() { // keep up to 15 restore points, at most one per minute
  if (Date.now() - lastHist < 60000) return; lastHist = Date.now();
  const h = (board().hist ||= []); h.push({ t: Date.now(), data: snapshot() }); if (h.length > 15) h.shift();
}
function changed() { autoHistory(); save(); }

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2200);
}
const svgEl = (n, a = {}) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); return e; };

/* ---------- viewport ---------- */
const vp = $('#viewport'), world = $('#world'), draw = $('#draw'), wl = $('#widgets');
function applyView() {
  const v = view();
  world.style.transform = `translate(${v.x}px,${v.y}px) scale(${v.z})`;
  vp.style.backgroundSize = `${24 * v.z}px ${24 * v.z}px`;
  vp.style.backgroundPosition = `${v.x}px ${v.y}px`;
  $('#zoomLabel').textContent = Math.round(v.z * 100) + '%';
  if (typeof updateSel === 'function') updateSel();
}
const toWorld = (cx, cy) => ({ x: (cx - view().x) / view().z, y: (cy - view().y) / view().z });
function zoomAt(cx, cy, nz) {
  const v = view(), z = Math.min(4, Math.max(0.15, nz)), w = toWorld(cx, cy);
  v.z = z; v.x = cx - w.x * z; v.y = cy - w.y * z; applyView(); save();
}
vp.addEventListener('wheel', e => {
  if (e.target.closest('.w') && !e.ctrlKey) return;
  e.preventDefault();
  if (e.ctrlKey || e.metaKey) zoomAt(e.clientX, e.clientY, view().z * Math.exp(-e.deltaY * 0.01));
  else { view().x -= e.deltaX; view().y -= e.deltaY; applyView(); save(); }
}, { passive: false });
$('#zoomIn').onclick = () => zoomAt(innerWidth / 2, innerHeight / 2, view().z * 1.2);
$('#zoomOut').onclick = () => zoomAt(innerWidth / 2, innerHeight / 2, view().z / 1.2);
$('#zoomLabel').onclick = () => zoomAt(innerWidth / 2, innerHeight / 2, 1);
$('#centerBtn').onclick = () => { Object.assign(view(), { x: innerWidth / 2, y: innerHeight / 2, z: 1 }); applyView(); save(); };

/* ---------- drawn items (SVG): stroke, shape ---------- */
function pathOf(pts) {
  if (pts.length < 2) return `M${pts[0][0]} ${pts[0][1]}l0.01 0`;
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
    d += `Q${pts[i][0]} ${pts[i][1]} ${mx} ${my}`;
  }
  const l = pts[pts.length - 1]; return d + `L${l[0]} ${l[1]}`;
}
function drawnNode(it) {
  const base = { 'data-id': it.id, stroke: it.color, 'stroke-width': it.size || 3, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  let n;
  if (it.type === 'stroke') n = svgEl('path', { ...base, d: pathOf(it.pts) });
  else if (it.type === 'shape') {
    const { x, y, w, h } = it, k = it.kind;
    if (k === 'rect') n = svgEl('rect', { ...base, x, y, width: w, height: h, rx: 6 });
    else if (k === 'ellipse') n = svgEl('ellipse', { ...base, cx: x + w / 2, cy: y + h / 2, rx: w / 2, ry: h / 2 });
    else if (k === 'triangle') n = svgEl('polygon', { ...base, points: `${x + w / 2},${y} ${x + w},${y + h} ${x},${y + h}` });
    else if (k === 'diamond') n = svgEl('polygon', { ...base, points: `${x + w / 2},${y} ${x + w},${y + h / 2} ${x + w / 2},${y + h} ${x},${y + h / 2}` });
    else { // line / arrow
      const g = svgEl('g', { 'data-id': it.id });
      const a = { stroke: it.color, 'stroke-width': it.size || 3, 'stroke-linecap': 'round', fill: 'none' };
      g.append(svgEl('line', { ...a, x1: x, y1: y, x2: x + w, y2: y + h }));
      if (k === 'arrow') {
        const ang = Math.atan2(h, w), L = 14 + (it.size || 3) * 2;
        const p = s => `${x + w - L * Math.cos(ang + s)},${y + h - L * Math.sin(ang + s)}`;
        g.append(svgEl('polyline', { ...a, points: `${p(0.5)} ${x + w},${y + h} ${p(-0.5)}` }));
      }
      n = g;
    }
  }
  if (sel.has(it.id)) n.classList.add('sel');
  return n;
}
function renderDrawn() {
  draw.replaceChildren();
  for (const it of items()) if (it.type === 'stroke' || it.type === 'shape') draw.append(drawnNode(it));
}

/* ---------- widgets (DOM) ---------- */
const WDEF = {
  note: { w: 380, h: 320 }, todo: { w: 460, h: 380 }, table: { w: 420, h: 260 },
  timer: { w: 320, h: 200 }, text: { w: 240, h: 44 }, image: { w: 260, h: 200 },
  frame: { w: 520, h: 360 }, comment: { w: 240, h: 150 }, links: { w: 320, h: 260 }, coin: { w: 220, h: 220 }, tracker: { w: 340, h: 300 }, tictac: { w: 260, h: 320 },
};
function newItem(type, extra = {}) {
  const c = toWorld(innerWidth / 2, innerHeight / 2), d = WDEF[type], off = (items().length % 6) * 24;
  const base = { id: uid(), type, x: Math.round(c.x - d.w / 2 + off), y: Math.round(c.y - d.h / 2 + off), w: d.w, h: d.h };
  if (type === 'note') base.tabs = [{ name: 'Note 1', html: '' }], base.tab = 0;
  if (type === 'todo') base.tabs = [{ name: 'To do', tasks: [] }], base.tab = 0;
  if (type === 'table') base.cells = Array.from({ length: 3 }, () => ['', '', '']);
  if (type === 'timer') base.mode = 0, base.modes = [{ n: 'Work', m: 25 }, { n: 'Short Break', m: 5 }, { n: 'Long Break', m: 15 }];
  if (type === 'text') base.html = '';
  return Object.assign(base, extra);
}
function addWidget(type, extra) {
  commit(); const it = newItem(type, extra); items().push(it); sel.clear(); sel.add(it.id); fresh.add(it.id); renderAll(); changed();
  const el = wl.querySelector(`[data-wid="${it.id}"] [contenteditable],[data-wid="${it.id}"] input.tx`); el?.focus();
}
function mk(tag, cls, attrs = {}, html) { const e = document.createElement(tag); if (cls) e.className = cls; Object.assign(e, attrs); if (html != null) e.innerHTML = html; return e; }
const ICON = {
  x: '<svg viewBox="0 0 24 24" class="ic sm"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  plus: '<svg viewBox="0 0 24 24" class="ic sm"><path d="M12 5v14M5 12h14"/></svg>',
  unlock: '<svg viewBox="0 0 24 24" class="ic sm"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/></svg>',
  lock: '<svg viewBox="0 0 24 24" class="ic sm"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  trash: '<svg viewBox="0 0 24 24" class="ic sm"><path d="M4 7h16M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
};
const hbtn = (icon, title, fn, on) => { const b = mk('button', 'hbtn' + (on ? ' on' : ''), { type: 'button', title }, icon); b.setAttribute('aria-label', title); b.onclick = e => { e.stopPropagation(); fn(); }; return b; };
function tabsHeader(it, onChange) {
  const tabs = mk('div', 'tabs');
  it.tabs.forEach((t, i) => {
    const b = mk('button', 'tab' + (i === it.tab ? ' on' : ''), { type: 'button', textContent: t.name });
    b.onclick = e => { e.stopPropagation(); it.tab = i; onChange(); };
    b.ondblclick = e => {
      e.stopPropagation(); const inp = mk('input'); inp.value = t.name; b.replaceChildren(inp); inp.focus(); inp.select();
      const done = () => { t.name = inp.value.trim() || t.name; changed(); onChange(); };
      inp.onblur = done; inp.onkeydown = ev => { if (ev.key === 'Enter') inp.blur(); };
    };
    b.title = 'Double-click to rename'; tabs.append(b);
    if (i === it.tab && it.tabs.length > 1) { const x = mk('span', 'tabx', { title: 'Close tab', innerHTML: ICON.x }); x.setAttribute('role', 'button'); x.setAttribute('aria-label', 'Close tab');
      x.onclick = ev => { ev.stopPropagation(); if (!confirm('Close this tab and its content?')) return; it.tabs.splice(it.tab, 1); it.tab = Math.max(0, it.tab - 1); changed(); onChange(); }; b.append(x); }
  });
  return tabs;
}
function removeItem(id) { commit(); board().items = items().filter(i => i.id !== id); sel.delete(id); renderAll(); changed(); }
function removeSelected() { if (!sel.size) return; commit(); const n = sel.size; board().items = items().filter(i => !sel.has(i.id)); sel.clear(); renderAll(); changed(); toast(n > 1 ? `Deleted ${n} items` : 'Deleted'); }

function buildWidget(it) {
  const el = mk('div', `w ${it.type}-w${it.locked ? ' locked' : ''}${sel.has(it.id) ? ' sel' : ''}${fresh.has(it.id) ? ' enter' : ''}`); fresh.delete(it.id);
  el.dataset.wid = it.id; Object.assign(el.style, { left: it.x + 'px', top: it.y + 'px', width: it.w + 'px', height: it.h + 'px' });
  const rerender = () => { const n = buildWidget(it); el.replaceWith(n); watchSize(n, it); };
  const hd = mk('div', 'hd'); el.append(hd);
  const bd = mk('div', 'bd'); el.append(bd);
  const ctl = [hbtn(it.locked ? ICON.lock : ICON.unlock, it.locked ? 'Unlock position' : 'Lock position', () => { it.locked = !it.locked; changed(); rerender(); }, it.locked),
               hbtn('<svg viewBox="0 0 24 24" class="ic sm"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/></svg>', 'Duplicate', () => { commit(); const c = JSON.parse(JSON.stringify(it)); c.id = uid(); c.x += 32; c.y += 32; delete c.running; items().push(c); sel.clear(); sel.add(c.id); fresh.add(c.id); renderAll(); changed(); }),
               hbtn(ICON.trash, 'Delete', () => removeItem(it.id))];
  if (it.type === 'note' || it.type === 'todo') {
    hd.append(tabsHeader(it, rerender), hbtn(ICON.plus, 'New tab', () => {
      it.tabs.push(it.type === 'note' ? { name: 'Note ' + (it.tabs.length + 1), html: '' } : { name: 'To do ' + (it.tabs.length + 1), tasks: [] });
      it.tab = it.tabs.length - 1; changed(); rerender();
    }));
  } else hd.append(mk('div', 'tabs', { textContent: window.BWX?.title?.[it.type] || '' }));
  hd.append(...ctl);
  if (it.type === 'note') buildNote(it, bd);
  else if (it.type === 'todo') buildTodo(it, bd);
  else if (it.type === 'table') buildTable(it, bd);
  else if (it.type === 'timer') buildTimer(it, bd, rerender);
  else if (it.type === 'text') { el.removeChild(hd); buildText(it, bd); el.prepend(mk('div', 'hd', {}, '')); el.firstChild.style.display = 'none'; attachTextChrome(el, it); }
  else if (window.BWX?.build[it.type]) window.BWX.build[it.type](it, bd, hd, el, rerender);
  else if (it.type === 'image') { el.classList.add('w-img'); const im = mk('img'); im.src = it.src; im.alt = ''; im.style.cssText = 'width:100%;height:100%;object-fit:contain;pointer-events:none'; bd.append(im); }
  // selection on any press inside; drag by header (or whole widget for images)
  const dragEl = it.type === 'image' ? el : hd;
  el.addEventListener('pointerdown', e => { if (e.button === 0 && !e.target.closest('button,select')) pickItem(it.id, e.shiftKey); }, true);
  dragEl.addEventListener('pointerdown', e => { if (e.button !== 0 || e.target.closest('button,input,select,textarea')) return; startMove(e, dragEl); });
  return el;
}
function watchSize() {} // sizes are changed only through the selection handles

function buildTodo(it, bd) {
  const t = it.tabs[it.tab], list = mk('div', 'todo-list'), td = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  if (!t.tasks.length) list.append(mk('div', 'todo-empty', { textContent: 'No tasks yet. Add one below.' }));
  t.tasks.forEach((k, i) => {
    if (hideDone && k.done) return;
    const row = mk('div', 'todo-row' + (k.done ? ' done' : '') + (openRows.has(k) ? ' open' : '')), line = mk('div', 'todo-line');
    row.dataset.pri = k.pri || '';
    const cb = mk('input', '', { type: 'checkbox', checked: !!k.done }); cb.setAttribute('aria-label', 'Done');
    cb.onchange = () => {
      if (cb.checked && k.repeat && k.due) { const d = new Date(k.due + 'T00:00'); if (k.repeat === 'daily') d.setDate(d.getDate() + 1); else if (k.repeat === 'weekly') d.setDate(d.getDate() + 7); else d.setMonth(d.getMonth() + 1); k.due = d.toISOString().slice(0, 10); toast('Repeats — next due ' + k.due); changed(); renderWidgets(); return; }
      k.done = cb.checked; row.classList.toggle('done', k.done); changed(); if (hideDone) setTimeout(renderWidgets, 250); };
    const tx = mk('input', 'tx', { type: 'text', value: k.text }); tx.setAttribute('aria-label', 'Task');
    tx.oninput = () => { k.text = tx.value; changed(); };
    const chip = mk('span', 'chip' + (k.due && k.due < td && !k.done ? ' late' : ''), { textContent: k.due ? k.due.slice(5).replace('-', '/') : '' }); chip.hidden = !k.due;
    const more = hbtn('<svg viewBox="0 0 24 24" class="ic sm"><path d="m6 9 6 6 6-6"/></svg>', 'Task options', () => { const o = row.classList.toggle('open'); o ? openRows.add(k) : openRows.delete(k); more.setAttribute('aria-expanded', o); });
    more.classList.add('more'); more.setAttribute('aria-expanded', row.classList.contains('open'));
    const x = hbtn(ICON.x, 'Delete task', () => { t.tasks.splice(i, 1); changed(); renderWidgets(); }); x.classList.add('x');
    line.append(cb, tx, chip, more, x);
    // options stay hidden until the arrow is pressed
    const opts = mk('div', 'todo-opts'), inner = mk('div');
    const due = mk('input', 'due', { type: 'date', value: k.due || '' }); due.title = 'Due date'; due.setAttribute('aria-label', 'Due date');
    due.oninput = () => { k.due = due.value; chip.hidden = !k.due; chip.textContent = k.due ? k.due.slice(5).replace('-', '/') : ''; chip.classList.toggle('late', !!k.due && k.due < td && !k.done); changed(); };
    const pri = mk('select', 'pri', {}, '<option value="">Priority</option><option value="high">High</option><option value="med">Medium</option><option value="low">Low</option>'); pri.value = k.pri || ''; pri.setAttribute('aria-label', 'Priority');
    pri.onchange = () => { k.pri = pri.value; row.dataset.pri = k.pri; changed(); };
    const rep = mk('select', 'pri', {}, '<option value="">No repeat</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option>'); rep.value = k.repeat || ''; rep.setAttribute('aria-label', 'Repeat');
    rep.onchange = () => { k.repeat = rep.value; changed(); };
    const bell = hbtn('<svg viewBox="0 0 24 24" class="ic sm"><path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2 2 0 0 0 4 0"/></svg>', 'Remind me on the due date', () => { k.remind = !k.remind; bell.classList.toggle('on', k.remind); changed(); toast(k.remind ? 'Reminder on (shown when you open a tab)' : 'Reminder off'); }, k.remind);
    const cal = hbtn('<svg viewBox="0 0 24 24" class="ic sm"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>', 'Add to calendar', () => window.BWX?.calendar(k));
    inner.append(due, pri, rep, bell, cal); opts.append(inner); row.append(line, opts); list.append(row);
  });
  const add = mk('form', 'todo-add'); const inp = mk('input', '', { type: 'text', placeholder: 'Add a task…' }); inp.setAttribute('aria-label', 'New task');
  const btn = mk('button', 'btn', { type: 'submit' }, ICON.plus); btn.setAttribute('aria-label', 'Add task');
  add.onsubmit = e => { e.preventDefault(); const v = inp.value.trim(); if (!v) return; t.tasks.push({ text: v, done: false }); changed(); renderWidgets(); setTimeout(() => $(`[data-wid="${it.id}"] .todo-add input`)?.focus()); };
  add.append(inp, btn); bd.append(list, add);
}
function rtBar(target, withLink = true) {
  const bar = mk('div', 'rt-bar');
  const cmd = (label, c, title, st) => { const b = mk('button', '', { type: 'button', title, innerHTML: label }); b.style.cssText = st || ''; b.onmousedown = e => e.preventDefault(); b.onclick = () => { document.execCommand(c); target.dispatchEvent(new Event('input')); }; return b; };
  bar.append(cmd('B', 'bold', 'Bold', 'font-weight:800'), cmd('I', 'italic', 'Italic', 'font-style:italic'), cmd('U', 'underline', 'Underline', 'text-decoration:underline'), cmd('S', 'strikeThrough', 'Strikethrough', 'text-decoration:line-through'));
  const hl = mk('button', '', { type: 'button', title: 'Highlight', innerHTML: '<span style="background:#ffe27a;color:#000;padding:0 5px;border-radius:3px">H</span>' });
  hl.onmousedown = e => e.preventDefault(); hl.onclick = () => { document.execCommand('hiliteColor', false, '#ffe27a'); target.dispatchEvent(new Event('input')); }; bar.append(hl);
  if (withLink) { const l = mk('button', '', { type: 'button', title: 'Link', innerHTML: '<svg viewBox="0 0 24 24" class="ic sm"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>' });
    l.onmousedown = e => e.preventDefault(); l.onclick = () => { const u = prompt('Link URL (https://…)'); if (u && /^https?:\/\//i.test(u)) { document.execCommand('createLink', false, u); target.dispatchEvent(new Event('input')); } else if (u) toast('Only http(s) links are allowed'); }; bar.append(l); }
  const mic = mk('button', '', { type: 'button', title: 'Dictate', innerHTML: '<svg viewBox="0 0 24 24" class="ic sm"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>' });
  mic.onmousedown = e => e.preventDefault(); mic.onclick = () => window.BWX?.dictate(target, mic); bar.append(mic);
  const col = mk('input', '', { type: 'color', title: 'Text color', value: '#ff6b6b' }); col.oninput = () => { document.execCommand('foreColor', false, col.value); target.dispatchEvent(new Event('input')); }; bar.append(col);
  const sel = mk('select', '', {}, '<option value="3">Normal</option><option value="5">Large</option><option value="6">Heading</option><option value="2">Small</option>');
  sel.title = 'Text size'; sel.onchange = () => { target.focus(); document.execCommand('fontSize', false, sel.value); target.dispatchEvent(new Event('input')); }; bar.append(sel);
  return bar;
}
// sanitize pasted/stored HTML: strip scripts, handlers, unsafe URLs
function clean(html) {
  const d = new DOMParser().parseFromString(`<body>${html}`, 'text/html');
  d.querySelectorAll('script,style,iframe,object,embed,link,meta,form').forEach(n => n.remove());
  d.body.querySelectorAll('*').forEach(n => {
    for (const a of [...n.attributes]) {
      const nm = a.name.toLowerCase();
      if (nm.startsWith('on') || (nm === 'href' && !/^https?:/i.test(a.value)) || (nm === 'src')) n.removeAttribute(a.name);
    }
    if (n.tagName === 'A') { n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener noreferrer'); }
  });
  return d.body.innerHTML;
}
function richEditor(getHtml, setHtml, ph) {
  const ed = mk('div', 'rt', { contentEditable: 'true' }); ed.dataset.ph = ph; ed.innerHTML = clean(getHtml());
  ed.setAttribute('role', 'textbox'); ed.setAttribute('aria-multiline', 'true'); ed.setAttribute('aria-label', ph);
  ed.oninput = e => { setHtml(ed.innerHTML); changed(); if (e?.data === '/') window.BWX?.slash(ed); };
  ed.onpaste = e => { e.preventDefault(); const t = (e.clipboardData || window.clipboardData).getData('text/plain'); document.execCommand('insertText', false, t); };
  return ed;
}
function buildNote(it, bd) {
  const t = it.tabs[it.tab], ed = richEditor(() => t.html, h => (t.html = h), 'Write your thoughts…');
  bd.append(rtBar(ed), ed);
}
function buildText(it, bd) { bd.append(richEditor(() => it.html, h => (it.html = h), 'Type here')); }
function attachTextChrome(el, it) {
  const x = hbtn(ICON.trash, 'Delete text', () => removeItem(it.id)); x.style.cssText = 'position:absolute;right:2px;top:2px;display:none;z-index:2';
  el.append(x); el.addEventListener('focusin', () => (x.style.display = 'grid')); el.addEventListener('focusout', () => setTimeout(() => (x.style.display = 'none'), 150));
  el.addEventListener('pointerdown', e => {
    if (e.target.closest('button') || it.locked || e.target.closest('.rt:focus')) return;
    if (!e.altKey && e.target.closest('.rt') && document.activeElement === e.target.closest('.rt')) return;
  });
  // move text by dragging its border area with Alt, or via the grab handle
  const grab = mk('div', '', {}, ''); grab.style.cssText = 'position:absolute;left:-1px;top:-14px;width:28px;height:12px;cursor:grab;border-radius:6px;background:var(--line);opacity:0;transition:.15s';
  el.style.overflow = 'visible'; el.append(grab); el.addEventListener('mouseenter', () => (grab.style.opacity = '1')); el.addEventListener('mouseleave', () => (grab.style.opacity = '0'));
  grab.addEventListener('pointerdown', e => {
    e.preventDefault(); const sx = e.clientX, sy = e.clientY, ox = it.x, oy = it.y; let moved = false; grab.setPointerCapture(e.pointerId);
    const mv = ev => { if (!moved) { commit(); moved = true; } it.x = ox + (ev.clientX - sx) / view().z; it.y = oy + (ev.clientY - sy) / view().z; el.style.left = it.x + 'px'; el.style.top = it.y + 'px'; };
    const up = () => { grab.removeEventListener('pointermove', mv); grab.removeEventListener('pointerup', up); if (moved) changed(); };
    grab.addEventListener('pointermove', mv); grab.addEventListener('pointerup', up);
  });
}
function buildTable(it, bd) {
  const tb = mk('table', 'tbl'), body = mk('tbody'); tb.append(body);
  it.cells.forEach((r, ri) => { const tr = mk('tr'); r.forEach((c, ci) => { const td = mk('td', '', { contentEditable: 'true', textContent: c }); td.oninput = () => { it.cells[ri][ci] = td.textContent; changed(); }; tr.append(td); }); body.append(tr); });
  const act = mk('div', 'tbl-act'); const re = () => { const n = buildWidget(it); wl.querySelector(`[data-wid="${it.id}"]`).replaceWith(n); watchSize(n, it); };
  const b = (t, f) => { const x = mk('button', 'btn ghost', { type: 'button', textContent: t }); x.onclick = () => { f(); changed(); re(); }; return x; };
  act.append(b('+ Row', () => it.cells.push(it.cells[0].map(() => ''))), b('+ Column', () => it.cells.forEach(r => r.push(''))),
    b('− Row', () => { if (it.cells.length > 1) it.cells.pop(); }), b('− Column', () => { if (it.cells[0].length > 1) it.cells.forEach(r => r.pop()); }));
  bd.append(tb, act);
}
const tick = {};
function buildTimer(it, bd, rerender) {
  const m = it.modes[it.mode], total = m.m * 60000;
  const time = mk('div', 'timer-time'), barW = mk('div', 'timer-bar'), fill = mk('i'); barW.append(fill);
  const act = mk('div', 'timer-act'), go = mk('button', 'btn', { type: 'button' }), rs = mk('button', 'btn ghost', { type: 'button', textContent: 'Reset' });
  const left = () => it.running ? Math.max(0, it.end - Date.now()) : (it.left ?? total);
  const paint = () => {
    const l = left(), s = Math.ceil(l / 1000); time.textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
    fill.style.width = (100 * (1 - l / total)) + '%'; go.textContent = it.running ? 'Pause' : 'Start';
    if (it.running && l <= 0) { it.running = false; it.left = undefined; changed(); toast(m.n + ' finished'); clearInterval(tick[it.id]); try { new AudioContext().resume(); } catch {} paint(); }
  };
  go.onclick = () => {
    if (it.running) { it.left = left(); it.running = false; clearInterval(tick[it.id]); }
    else { it.end = Date.now() + left(); it.running = true; clearInterval(tick[it.id]); tick[it.id] = setInterval(paint, 250); }
    changed(); paint();
  };
  rs.onclick = () => { it.running = false; it.left = undefined; clearInterval(tick[it.id]); changed(); paint(); };
  act.append(go, rs);
  const hd = bd.parentElement.querySelector('.hd .tabs'); hd.replaceChildren();
  it.modes.forEach((md, i) => { const b = mk('button', 'tab' + (i === it.mode ? ' on' : ''), { type: 'button', textContent: md.n }); b.onclick = () => { it.mode = i; it.running = false; it.left = undefined; clearInterval(tick[it.id]); changed(); rerender(); }; hd.append(b); });
  bd.append(time, barW, act); clearInterval(tick[it.id]); if (it.running) tick[it.id] = setInterval(paint, 250); paint();
}
function renderWidgets() {
  const keep = document.activeElement; wl.replaceChildren();
  for (const it of [...items()].sort((a, b) => (b.type === 'frame') - (a.type === 'frame'))) if (!['stroke', 'shape'].includes(it.type)) { const el = buildWidget(it); wl.append(el); watchSize(el, it); }
  void keep;
}
function renderAll() { renderDrawn(); renderWidgets(); applyView(); updateSel(); $('#boardName').textContent = board().name; syncTool(); }

/* ---------- pointer tools ---------- */
function setTool(t) { tool = t; hideTray(); syncTool(); if (t === 'pen' || t === 'eraser' || t === 'shape') showTray(); }
function syncTool() {
  document.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === tool));
  vp.className = tool === 'hand' ? 'pan' : tool === 'select' ? 'selecting' : tool === 'eraser' ? 'erase' : 'draw';
  $('#undoBtn').disabled = !undoStack.length; $('#redoBtn').disabled = !redoStack.length;
  $('#undoBtn').style.opacity = undoStack.length ? 1 : .4; $('#redoBtn').style.opacity = redoStack.length ? 1 : .4;
}
document.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => setTool(tool === b.dataset.tool && b.dataset.tool !== 'hand' && !$('#tray').hidden ? 'hand' : b.dataset.tool));
document.querySelectorAll('[data-add]').forEach(b => b.onclick = () => { hideTray(); tool = 'hand'; syncTool(); addWidget(b.dataset.add); });

let cur = null, curNode = null, panning = null, erasing = false, drag = null, marquee = null;

/* --- geometry & selection --- */
function bbox(it) {
  if (it.type === 'stroke') { const xs = it.pts.map(p => p[0]), ys = it.pts.map(p => p[1]), x = Math.min(...xs), y = Math.min(...ys); return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }; }
  if (it.type === 'shape') return { x: Math.min(it.x, it.x + it.w), y: Math.min(it.y, it.y + it.h), w: Math.abs(it.w), h: Math.abs(it.h) };
  return { x: it.x, y: it.y, w: it.w || 0, h: it.h || 0 };
}
const selItems = () => items().filter(i => sel.has(i.id));
function syncSelClasses() {
  wl.querySelectorAll('.w').forEach(n => n.classList.toggle('sel', sel.has(n.dataset.wid)));
  draw.querySelectorAll('[data-id]').forEach(n => n.classList.toggle('sel', sel.has(n.dataset.id))); updateSel();
}
function pickItem(id, add) { if (add) { sel.has(id) ? sel.delete(id) : sel.add(id); } else if (!sel.has(id)) { sel.clear(); sel.add(id); } syncSelClasses(); }
function clearSel() { if (sel.size) { sel.clear(); syncSelClasses(); } }
const selbox = mk('div', '', { id: 'selbox', hidden: true });
['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].forEach(d => { const h = mk('i', 'h'); h.dataset.d = d; selbox.append(h); }); world.append(selbox);
function updateSel() {
  const its = selItems(); if (!its.length) { selbox.hidden = true; return; }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  its.forEach(i => { const b = bbox(i); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); });
  const pad = its.length > 1 || its[0].type === 'stroke' || its[0].type === 'shape' ? 6 : 0;
  selbox.hidden = false; Object.assign(selbox.style, { left: x0 - pad + 'px', top: y0 - pad + 'px', width: x1 - x0 + pad * 2 + 'px', height: y1 - y0 + pad * 2 + 'px' });
  selbox.style.setProperty('--hz', 1 / view().z); selbox.classList.toggle('multi', its.length > 1 || its[0].locked);
}
function startMove(e, cap) {
  const ids = new Set(sel);
  for (const f of items().filter(i => ids.has(i.id) && i.type === 'frame')) // a frame carries what sits inside it
    for (const i of items()) if (!ids.has(i.id) && i.type !== 'frame') { const b = bbox(i), cx = b.x + b.w / 2, cy = b.y + b.h / 2; if (cx > f.x && cx < f.x + f.w && cy > f.y && cy < f.y + f.h) ids.add(i.id); }
  const mv = items().filter(i => ids.has(i.id) && !i.locked); if (!mv.length) return;
  const orig = mv.map(i => i.type === 'stroke' ? i.pts.map(p => [...p]) : [i.x, i.y]), sx = e.clientX, sy = e.clientY; let moved = false;
  cap.setPointerCapture(e.pointerId);
  const onmove = ev => {
    if (!moved) { if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 3) return; commit(); moved = true; }
    const dx = (ev.clientX - sx) / view().z, dy = (ev.clientY - sy) / view().z;
    mv.forEach((i, k) => { if (i.type === 'stroke') i.pts = orig[k].map(([a, b]) => [a + dx, b + dy]); else { i.x = orig[k][0] + dx; i.y = orig[k][1] + dy; const el = wl.querySelector(`[data-wid="${i.id}"]`); if (el) { el.style.left = i.x + 'px'; el.style.top = i.y + 'px'; } } });
    if (mv.some(i => i.type === 'stroke' || i.type === 'shape')) renderDrawn(); updateSel();
  };
  const up = () => { cap.removeEventListener('pointermove', onmove); cap.removeEventListener('pointerup', up); cap.removeEventListener('pointercancel', up); if (moved) changed(); };
  cap.addEventListener('pointermove', onmove); cap.addEventListener('pointerup', up); cap.addEventListener('pointercancel', up);
}
selbox.addEventListener('pointerdown', e => {
  const h = e.target.closest('.h'); if (!h || e.button !== 0) return; e.preventDefault(); e.stopPropagation();
  const it = selItems()[0]; if (!it || it.locked) return; const dir = h.dataset.d, b0 = bbox(it), o = JSON.parse(JSON.stringify(it)), ratio = b0.w / (b0.h || 1), min = it.type === 'stroke' || it.type === 'shape' ? 4 : 40; let moved = false;
  h.setPointerCapture(e.pointerId);
  const onmove = ev => {
    if (!moved) { commit(); moved = true; } const p = toWorld(ev.clientX, ev.clientY); let x0 = b0.x, y0 = b0.y, x1 = b0.x + b0.w, y1 = b0.y + b0.h;
    if (dir.includes('w')) x0 = Math.min(p.x, x1 - min); if (dir.includes('e')) x1 = Math.max(p.x, x0 + min); if (dir.includes('n')) y0 = Math.min(p.y, y1 - min); if (dir.includes('s')) y1 = Math.max(p.y, y0 + min);
    if (it.type === 'image' || (ev.shiftKey && dir.length === 2)) { const w = x1 - x0, h = w / ratio; if (dir.includes('n')) y0 = y1 - h; else y1 = y0 + h; }
    const nb = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, kx = nb.w / (b0.w || 1), ky = nb.h / (b0.h || 1), mp = (px, py) => [nb.x + (px - b0.x) * kx, nb.y + (py - b0.y) * ky];
    if (it.type === 'stroke') { it.pts = o.pts.map(([a, b]) => mp(a, b)); renderDrawn(); }
    else if (it.type === 'shape') { const [ax, ay] = mp(o.x, o.y), [bx, by] = mp(o.x + o.w, o.y + o.h);
      if (it.kind === 'line' || it.kind === 'arrow') Object.assign(it, { x: ax, y: ay, w: bx - ax, h: by - ay }); else Object.assign(it, { x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax), h: Math.abs(by - ay) }); renderDrawn(); }
    else { Object.assign(it, { x: nb.x, y: nb.y, w: nb.w, h: nb.h }); const el = wl.querySelector(`[data-wid="${it.id}"]`); if (el) Object.assign(el.style, { left: it.x + 'px', top: it.y + 'px', width: it.w + 'px', height: it.h + 'px' }); }
    updateSel();
  };
  const up = () => { h.removeEventListener('pointermove', onmove); h.removeEventListener('pointerup', up); if (moved) changed(); };
  h.addEventListener('pointermove', onmove); h.addEventListener('pointerup', up);
});
function startMarquee(e) {
  const box = mk('div', 'marquee'); document.body.append(box); const base = e.shiftKey ? new Set(sel) : new Set(); if (!e.shiftKey) clearSel();
  marquee = { sx: e.clientX, sy: e.clientY, box, base }; vp.setPointerCapture(e.pointerId);
}
function moveMarquee(e) {
  const m = marquee, x = Math.min(m.sx, e.clientX), y = Math.min(m.sy, e.clientY), w = Math.abs(e.clientX - m.sx), h = Math.abs(e.clientY - m.sy);
  Object.assign(m.box.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
  const a = toWorld(x, y), b = toWorld(x + w, y + h); sel.clear(); m.base.forEach(id => sel.add(id));
  for (const i of items()) { const r = bbox(i); if (r.x < b.x && r.x + r.w > a.x && r.y < b.y && r.y + r.h > a.y) sel.add(i.id); } syncSelClasses();
}
vp.addEventListener('pointerdown', e => {
  if (e.target.closest('.w, #selbox') || e.button !== 0 && e.button !== 1) return;
  hideMenus();
  const p = toWorld(e.clientX, e.clientY);
  if (e.button === 1 || tool === 'hand' || tool === 'select') {
    const hit = e.button === 0 && e.target.closest('[data-id]');
    if (hit) { pickItem(hit.dataset.id, e.shiftKey); startMove(e, vp); return; }
    if (e.button === 0 && (tool === 'select' || e.shiftKey)) return startMarquee(e);
    clearSel(); panning = { sx: e.clientX, sy: e.clientY, ox: view().x, oy: view().y }; vp.classList.add('panning'); vp.setPointerCapture(e.pointerId); return;
  }
  clearSel();
  if (tool === 'pen') { commit(); cur = { id: uid(), type: 'stroke', color: pen.color, size: pen.size, pts: [[p.x, p.y]] }; items().push(cur); vp.setPointerCapture(e.pointerId); renderDrawn(); curNode = draw.lastElementChild; }
  else if (tool === 'eraser') { erasing = true; commit(); eraseAt(e); vp.setPointerCapture(e.pointerId); }
  else if (tool === 'shape') {
    if (shapeKind === 'image') return;
    commit(); cur = { id: uid(), type: 'shape', kind: shapeKind, color: shapeColor, size: 3, x: p.x, y: p.y, w: 0, h: 0, ox: p.x, oy: p.y }; items().push(cur); vp.setPointerCapture(e.pointerId); renderDrawn(); curNode = draw.lastElementChild;
  }
});
vp.addEventListener('pointermove', e => {
  if (panning) { view().x = panning.ox + e.clientX - panning.sx; view().y = panning.oy + e.clientY - panning.sy; applyView(); return; }
  if (marquee) return moveMarquee(e);
  if (erasing) return eraseAt(e);
  if (!cur) return; const p = toWorld(e.clientX, e.clientY);
  if (cur.type === 'stroke') { const l = cur.pts[cur.pts.length - 1]; if (Math.hypot(p.x - l[0], p.y - l[1]) * view().z > 2) { cur.pts.push([p.x, p.y]); curNode?.setAttribute('d', pathOf(cur.pts)); } }
  else {
    let w = p.x - cur.ox, h = p.y - cur.oy;
    if (['line', 'arrow'].includes(cur.kind)) { cur.x = cur.ox; cur.y = cur.oy; cur.w = w; cur.h = h; }
    else { if (e.shiftKey) { const s = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * s; h = Math.sign(h || 1) * s; } cur.x = Math.min(cur.ox, cur.ox + w); cur.y = Math.min(cur.oy, cur.oy + h); cur.w = Math.abs(w); cur.h = Math.abs(h); }
    const n = drawnNode(cur); curNode?.replaceWith(n); curNode = n;
  }
});
const endPtr = () => {
  if (panning) { panning = null; vp.classList.remove('panning'); save(); }
  if (marquee) { marquee.box.remove(); marquee = null; }
  if (erasing) { erasing = false; changed(); }
  if (cur) {
    if (cur.type === 'shape') { if (Math.hypot(cur.w, cur.h) < 4) { items().pop(); undoStack.pop(); } else { delete cur.ox; delete cur.oy; } }
    cur = null; curNode = null; renderDrawn(); changed(); syncTool();
  }
};
vp.addEventListener('pointerup', endPtr); vp.addEventListener('pointercancel', endPtr);
function eraseAt(e) {
  const n = document.elementsFromPoint(e.clientX, e.clientY).map(x => x.closest?.('#draw [data-id]')).find(Boolean);
  const r = 10 * eraserSize; // widen the hit area for thicker erasers
  let hit = n;
  if (!hit) for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r]]) { hit = document.elementsFromPoint(e.clientX + dx, e.clientY + dy).map(x => x.closest?.('#draw [data-id]')).find(Boolean); if (hit) break; }
  if (hit) { board().items = items().filter(i => i.id !== hit.dataset.id); renderDrawn(); }
}
window.addEventListener('keydown', e => {
  const typing = e.target.closest?.('input,textarea,select,[contenteditable]');
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !typing) { e.preventDefault(); redo(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); return; }
  if (e.key === 'Escape') { hideMenus(); hideTray(); clearSel(); return; }
  if (typing) return;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSelected(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); items().forEach(i => sel.add(i.id)); syncSelClasses(); return; }
  const k = { v: 'select', h: 'hand', p: 'pen', e: 'eraser', s: 'shape' }[e.key.toLowerCase()]; if (k) setTool(k);
  if (e.key.toLowerCase() === 't') addWidget('text');
});
$('#undoBtn').onclick = undo; $('#redoBtn').onclick = redo;
$('#clearBtn').onclick = () => { if (!items().length || !confirm('Clear everything on this board? You can undo it.')) return; commit(); board().items = []; renderAll(); changed(); };

/* ---------- option tray ---------- */
function hideTray() { $('#tray').hidden = true; }
function showTray() {
  const tr = $('#tray'); tr.replaceChildren(); tr.hidden = false;
  const swatches = (get, set) => { COLORS.forEach(c => { const b = mk('button', 'swatch' + (get() === c ? ' on' : ''), { type: 'button', title: c }); b.style.background = c; b.setAttribute('aria-label', 'Color ' + c); b.onclick = () => { set(c); showTray(); }; tr.append(b); });
    const pick = mk('input', '', { type: 'color', value: get() }); pick.title = 'Custom color'; pick.style.cssText = 'width:30px;height:30px;border:0;background:none;padding:0;cursor:pointer'; pick.oninput = () => set(pick.value); tr.append(pick); };
  if (tool === 'pen') {
    [2, 4, 8].forEach(s => { const b = mk('button', 'dotbtn thick' + (pen.size === s ? ' on' : ''), { type: 'button', title: 'Size ' + s }); b.innerHTML = `<i style="width:${s + 4}px;height:${s + 4}px"></i>`; b.setAttribute('aria-label', 'Pen size ' + s); b.onclick = () => { pen.size = s; showTray(); }; tr.append(b); });
    tr.append(mk('span', 'sep')); swatches(() => pen.color, c => (pen.color = c));
  } else if (tool === 'eraser') {
    [1, 2, 3].forEach(s => { const b = mk('button', 'dotbtn thick' + (eraserSize === s ? ' on' : ''), { type: 'button', title: 'Eraser size ' + s }); b.innerHTML = `<i style="width:${s * 6 + 2}px;height:${s * 6 + 2}px"></i>`; b.setAttribute('aria-label', 'Eraser size ' + s); b.onclick = () => { eraserSize = s; showTray(); }; tr.append(b); });
  } else if (tool === 'shape') {
    const kinds = { rect: '<rect x="4" y="5" width="16" height="14" rx="2"/>', ellipse: '<circle cx="12" cy="12" r="8"/>', triangle: '<path d="M12 4 21 20H3Z"/>', diamond: '<path d="M12 3 21 12 12 21 3 12Z"/>', line: '<path d="M5 19 19 5"/>', arrow: '<path d="M5 19 19 5M10 5h9v9"/>', image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-8 9"/>' };
    for (const k in kinds) { const b = mk('button', 'dotbtn' + (shapeKind === k ? ' on' : ''), { type: 'button', title: k }); b.innerHTML = `<svg viewBox="0 0 24 24" class="ic">${kinds[k]}</svg>`; b.setAttribute('aria-label', k === 'image' ? 'Insert image' : 'Shape ' + k);
      b.onclick = () => { if (k === 'image') { $('#fileImg').click(); return; } shapeKind = k; showTray(); }; tr.append(b); }
    tr.append(mk('span', 'sep')); swatches(() => shapeColor, c => (shapeColor = c));
  }
}
$('#fileImg').onchange = e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  if (f.size > 8e6) return toast('Image is larger than 8 MB');
  const r = new FileReader(); r.onload = () => { const im = new Image(); im.onload = () => { const k = Math.min(1, 480 / im.width); addWidget('image', { src: r.result, w: Math.round(im.width * k), h: Math.round(im.height * k) }); setTool('hand'); }; im.src = r.result; };
  r.readAsDataURL(f);
};

/* ---------- menus & panels ---------- */
function hideMenus() { $('#menu').hidden = true; $('#panel').hidden = true; $('#boardBtn').setAttribute('aria-expanded', 'false'); }
$('#boardBtn').onclick = e => {
  e.stopPropagation(); const m = $('#menu'); if (!m.hidden) return hideMenus(); hideMenus(); m.replaceChildren(); m.hidden = false; $('#boardBtn').setAttribute('aria-expanded', 'true');
  for (const id in S.boards) { const b = mk('button', id === S.current ? 'cur' : '', { type: 'button', textContent: (id === S.current ? '✓ ' : '') + S.boards[id].name }); b.onclick = () => { S.current = id; undoStack = []; redoStack = []; sel.clear(); renderAll(); save(); hideMenus(); }; m.append(b); }
  m.append(mk('hr'));
  const act = (t, f) => { const b = mk('button', '', { type: 'button', textContent: t }); b.onclick = () => { hideMenus(); f(); }; m.append(b); };
  act('＋ New board', () => { const id = uid(); S.boards[id] = { name: 'Board ' + (Object.keys(S.boards).length + 1), items: [], view: { x: innerWidth / 2, y: innerHeight / 2, z: 1 } }; S.current = id; undoStack = []; redoStack = []; renderAll(); save(); });
  act('Rename board', () => { const n = prompt('Board name', board().name); if (n?.trim()) { board().name = n.trim().slice(0, 40); renderAll(); save(); } });
  act('Delete board', () => { if (Object.keys(S.boards).length < 2) return toast('You need at least one board'); if (!confirm(`Delete "${board().name}"?`)) return; delete S.boards[S.current]; S.current = Object.keys(S.boards)[0]; renderAll(); save(); });
};
document.addEventListener('click', e => { if (!e.target.closest('#menu,#panel,#boardBtn,#searchBtn,#calBtn,#histBtn')) hideMenus(); });
function flatText(it) {
  if (it.type === 'note') return it.tabs.map(t => ({ label: t.name, text: new DOMParser().parseFromString(t.html || '', 'text/html').body.textContent }));
  if (it.type === 'todo') return it.tabs.flatMap(t => t.tasks.map(k => ({ label: t.name, text: k.text })));
  if (it.type === 'text') return [{ label: 'Text', text: new DOMParser().parseFromString(it.html || '', 'text/html').body.textContent }];
  if (it.type === 'table') return [{ label: 'Table', text: it.cells.flat().join(' ') }];
  return [];
}
function focusItem(it) {
  const w = it.w || 0, h = it.h || 0, v = view(); v.x = innerWidth / 2 - (it.x + w / 2) * v.z; v.y = innerHeight / 2 - (it.y + h / 2) * v.z; sel.clear(); sel.add(it.id); renderAll(); save();
}
function openSearch() {
  hideMenus(); const p = $('#panel'); p.hidden = false; p.replaceChildren(mk('h2', '', { textContent: 'Search this board' }));
  const inp = mk('input', '', { type: 'search', placeholder: 'Search notes, tasks, text…' }); inp.setAttribute('aria-label', 'Search'); const out = mk('div'); p.append(inp, out); inp.focus();
  const run = () => { out.replaceChildren(); const q = inp.value.trim().toLowerCase(); if (!q) return; let n = 0;
    for (const it of items()) for (const f of flatText(it)) { const i = f.text.toLowerCase().indexOf(q); if (i < 0 || n > 30) continue; n++;
      const b = mk('button', 'hit'); b.textContent = f.text.slice(Math.max(0, i - 20), i + 60); const sm = mk('small', '', { textContent: `${it.type} · ${f.label}` }); b.append(sm); b.onclick = () => { focusItem(it); hideMenus(); }; out.append(b); }
    if (!n) out.append(mk('div', 'empty', { textContent: 'No matches.' })); };
  inp.oninput = run;
}
$('#searchBtn').onclick = e => { e.stopPropagation(); openSearch(); };
$('#calBtn').onclick = e => {
  e.stopPropagation(); hideMenus(); const p = $('#panel'); p.hidden = false; p.replaceChildren(mk('h2', '', { textContent: 'Tasks with due dates' }));
  const rows = []; for (const it of items()) if (it.type === 'todo') for (const t of it.tabs) for (const k of t.tasks) if (k.due && !k.done) rows.push({ it, k, t });
  rows.sort((a, b) => a.k.due.localeCompare(b.k.due)); const today = new Date().toISOString().slice(0, 10);
  if (!rows.length) p.append(mk('div', 'empty', { textContent: 'No open tasks with a due date. Set one with the date field on a task.' }));
  rows.forEach(({ it, k, t }) => { const b = mk('button', 'hit'); b.textContent = k.text; const sm = mk('small', '', { textContent: `${k.due}${k.due < today ? ' · overdue' : k.due === today ? ' · today' : ''} · ${t.name}` }); if (k.due < today) sm.style.color = 'var(--danger)'; b.append(sm); b.onclick = () => { focusItem(it); hideMenus(); }; p.append(b); });
};
$('#doneBtn').onclick = () => { hideDone = !hideDone; $('#doneBtn').setAttribute('aria-pressed', hideDone); $('#doneBtn').title = hideDone ? 'Show completed tasks' : 'Hide completed tasks'; renderWidgets(); };
$('#histBtn').onclick = e => {
  e.stopPropagation(); hideMenus(); const p = $('#panel'); p.hidden = false; p.replaceChildren(mk('h2', '', { textContent: 'Version history (auto-saved restore points)' }));
  const save1 = mk('button', 'btn', { type: 'button', textContent: 'Save a restore point now' }); save1.onclick = () => { (board().hist ||= []).push({ t: Date.now(), data: snapshot() }); if (board().hist.length > 15) board().hist.shift(); save(); toast('Restore point saved'); $('#histBtn').click(); }; p.append(save1);
  const h = [...(board().hist || [])].reverse(); if (!h.length) p.append(mk('div', 'empty', { textContent: 'No restore points yet. They are created automatically as you work.' }));
  h.forEach(r => { const b = mk('button', 'hit', { type: 'button', textContent: new Date(r.t).toLocaleString() }); b.append(mk('small', '', { textContent: `${JSON.parse(r.data).length} items — click to restore` })); b.onclick = () => { commit(); restore(r.data); hideMenus(); toast('Restored'); }; p.append(b); });
};

/* ---------- theme ---------- */
const mq = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() { const t = S.theme === 'system' ? (mq.matches ? 'dark' : 'light') : S.theme; document.documentElement.dataset.theme = t; $('#themeBtn').title = 'Theme: ' + S.theme + ' (click to change)'; }
$('#themeBtn').onclick = () => { S.theme = { dark: 'light', light: 'system', system: 'dark' }[S.theme]; applyTheme(); save(); toast('Theme: ' + S.theme); };
mq.addEventListener?.('change', applyTheme);

/* ---------- import / export ---------- */
const download = (name, blob) => { const a = mk('a', '', { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
$('#exportBtn').onclick = () => download(board().name.replace(/\W+/g, '-') + '.boardwise.json', new Blob([JSON.stringify({ boardwise: 1, board: board() })], { type: 'application/json' }));
$('#importBtn').onclick = () => $('#fileJson').click();
$('#fileJson').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { const d = JSON.parse(await f.text()); if (d.boardwise !== 1 || !Array.isArray(d.board?.items)) throw 0;
    const id = uid(); S.boards[id] = { name: String(d.board.name || 'Imported').slice(0, 40), items: d.board.items, view: { x: innerWidth / 2, y: innerHeight / 2, z: 1 } }; S.current = id; undoStack = []; redoStack = []; renderAll(); save(); toast('Board imported');
  } catch { toast('Not a valid Boardwise file'); }
};
$('#pngBtn').onclick = () => {
  const ds = items().filter(i => i.type === 'stroke' || i.type === 'shape'); if (!ds.length) return toast('Nothing drawn to export');
  const b = draw.getBBox(), pad = 24, w = Math.ceil(b.width + pad * 2), h = Math.ceil(b.height + pad * 2);
  const clone = draw.cloneNode(true); clone.removeAttribute('class');
  const dark = document.documentElement.dataset.theme === 'dark';
  const xml = `<svg xmlns="${NS}" width="${w}" height="${h}" viewBox="${b.x - pad} ${b.y - pad} ${w} ${h}"><rect x="${b.x - pad}" y="${b.y - pad}" width="${w}" height="${h}" fill="${dark ? '#1f1f21' : '#ffffff'}"/>${clone.innerHTML}</svg>`;
  const im = new Image(); im.onload = () => { const c = mk('canvas'); c.width = w * 2; c.height = h * 2; const x = c.getContext('2d'); x.scale(2, 2); x.drawImage(im, 0, 0); c.toBlob(bl => download(board().name.replace(/\W+/g, '-') + '.png', bl)); };
  im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
};

/* ---------- boot ---------- */
(async function init() {
  S = await store.get();
  if (!S?.boards) { const id = uid(); S = { theme: 'dark', current: id, boards: { [id]: { name: 'My board', items: [], view: { x: innerWidth / 2, y: innerHeight / 2, z: 1 } } } }; }
  if (!S.boards[S.current]) S.current = Object.keys(S.boards)[0];
  applyTheme(); renderAll(); await new Promise(r => (document.readyState === 'loading' ? addEventListener('DOMContentLoaded', r) : setTimeout(r))); window.BWX?.init?.();
  if (!items().length && !localStorage.getItem('bw-welcome')) { try { localStorage.setItem('bw-welcome', '1'); } catch {}
    const t = newItem('todo'); t.tabs[0].tasks = [{ text: 'Welcome to Boardwise — drag this header to move me', done: false }, { text: 'Use the toolbar below to add notes, timers, tables and drawings', done: false }, { text: 'Scroll to pan, Ctrl+scroll to zoom', done: false }];
    t.x = -230; t.y = -190; items().push(t); renderAll(); save(); }
})();

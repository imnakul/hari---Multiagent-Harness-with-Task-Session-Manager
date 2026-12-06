/* Taste canvas runtime: pieces from <template> tags, pan/zoom, move handles, solo view. */
(() => {
  const setups = new Map();
  window.taste = { setup: (id, fn) => setups.set(id, fn) };
  const KEY = 'taste-layout:' + location.pathname;
  const GAP = 72, ROW_MAX = 2400;
  const css = `
    html,body{margin:0;height:100%;overflow:hidden;background:var(--canvas,#ececec);font:12px/1.4 ui-sans-serif,system-ui,sans-serif}
    #taste-world{position:absolute;left:0;top:0;transform-origin:0 0}
    .taste-piece{position:absolute}
    .taste-label{position:absolute;left:0;bottom:100%;margin-bottom:8px;display:flex;gap:6px;align-items:center;white-space:nowrap}
    .taste-label button{all:unset;cursor:pointer;color:var(--canvas-ink,#666);font:500 12px/1 ui-sans-serif,system-ui,sans-serif;padding:3px 4px;border-radius:4px}
    .taste-label button:hover{color:var(--canvas-ink-strong,#111)}
    .taste-label button:focus-visible{outline:2px solid #5ba5f6}
    .taste-handle{cursor:grab !important;letter-spacing:-2px}
    .taste-host{display:block;overflow:hidden;border-radius:2px;box-shadow:0 0 0 1px var(--canvas-line,rgba(0,0,0,.08))}
    #taste-hud{position:fixed;right:12px;bottom:12px;color:var(--canvas-ink,#666);background:var(--canvas-panel,rgba(255,255,255,.9));border:1px solid var(--canvas-line,rgba(0,0,0,.1));border-radius:8px;padding:6px 10px;font:12px ui-sans-serif,system-ui}
    body.solo{overflow:auto} body.solo #taste-world{position:static;transform:none!important;padding:40px} body.solo .taste-piece{position:static}
  `;
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const save = (o) => localStorage.setItem(KEY, JSON.stringify(o));

  function mount() {
    const style = document.createElement('style'); style.textContent = css; document.head.append(style);
    const solo = new URLSearchParams(location.search).get('solo');
    const world = document.createElement('div'); world.id = 'taste-world'; document.body.append(world);
    const saved = load();
    const pieces = [];
    for (const tpl of document.querySelectorAll('template[id]')) {
      if (solo && tpl.id !== solo) continue;
      const el = document.createElement('div'); el.className = 'taste-piece'; el.dataset.id = tpl.id;
      const label = document.createElement('div'); label.className = 'taste-label';
      const handle = document.createElement('button'); handle.className = 'taste-handle'; handle.textContent = '⠿'; handle.setAttribute('aria-label', 'Move ' + tpl.dataset.name);
      const name = document.createElement('button'); name.textContent = tpl.dataset.name || tpl.id; name.title = 'Copy name';
      name.onclick = () => navigator.clipboard?.writeText(tpl.dataset.name || tpl.id);
      label.append(handle, name);
      const host = document.createElement('div'); host.className = 'taste-host';
      host.style.width = (tpl.dataset.w || 480) + 'px'; if (tpl.dataset.h) host.style.height = tpl.dataset.h + 'px';
      const root = host.attachShadow({ mode: 'open' }); root.append(tpl.content.cloneNode(true));
      if (!solo) el.append(label);
      el.append(host); world.append(el);
      pieces.push({ el, tpl, handle, root, host });
    }
    if (solo) { document.body.classList.add('solo'); run(pieces); return; }
    // pack
    requestAnimationFrame(() => {
      let x = 0, y = 0, rowH = 0;
      for (const p of pieces) {
        const w = p.host.offsetWidth, h = p.host.offsetHeight;
        if (x > 0 && x + w > ROW_MAX) { x = 0; y += rowH + GAP; rowH = 0; }
        const s = saved[p.tpl.id];
        const px = p.tpl.dataset.x != null ? +p.tpl.dataset.x : s ? s.x : x;
        const py = p.tpl.dataset.y != null ? +p.tpl.dataset.y : s ? s.y : y;
        p.el.style.left = px + 'px'; p.el.style.top = py + 'px'; p.x = px; p.y = py;
        x += w + GAP; rowH = Math.max(rowH, h);
      }
      fit(); run(pieces);
    });
    // view
    let view = { x: 40, y: 60, z: 1 };
    const apply = () => { world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.z})`; hud.textContent = Math.round(view.z * 100) + '%  ·  1 fit  0 reset'; };
    const hud = document.createElement('div'); hud.id = 'taste-hud'; document.body.append(hud);
    function fit() {
      let mx = 0, my = 0; for (const p of pieces) { mx = Math.max(mx, p.x + p.host.offsetWidth); my = Math.max(my, p.y + p.host.offsetHeight); }
      const z = Math.min((innerWidth - 80) / mx, (innerHeight - 100) / (my + 30), 1);
      view = { x: 40, y: 60, z }; apply();
    }
    const zoomAt = (f, cx, cy) => { const z = Math.min(4, Math.max(0.05, view.z * f)); view.x = cx - (cx - view.x) * (z / view.z); view.y = cy - (cy - view.y) * (z / view.z); view.z = z; apply(); };
    addEventListener('wheel', (e) => { e.preventDefault(); if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY); else { view.x -= e.deltaX; view.y -= e.deltaY; apply(); } }, { passive: false });
    addEventListener('keydown', (e) => {
      if (e.target.closest?.('input,textarea,[contenteditable]')) return;
      if (e.key === '1') fit(); else if (e.key === '0') { view = { x: 40, y: 60, z: 1 }; apply(); }
      else if (e.key === '+' || e.key === '=') zoomAt(1.2, innerWidth / 2, innerHeight / 2);
      else if (e.key === '-') zoomAt(1 / 1.2, innerWidth / 2, innerHeight / 2);
    });
    let space = false; addEventListener('keydown', e => { if (e.code === 'Space' && e.target === document.body) { space = true; e.preventDefault(); } }); addEventListener('keyup', e => { if (e.code === 'Space') space = false; });
    let drag = null;
    addEventListener('pointerdown', (e) => {
      const h = e.target.closest?.('.taste-handle');
      if (h) { const p = pieces.find(q => q.handle === h); drag = { kind: 'move', p, sx: e.clientX, sy: e.clientY, ox: p.x, oy: p.y }; return; }
      const onPiece = e.composedPath().some(n => n.classList?.contains('taste-host'));
      if (!onPiece || space || e.button === 1) { drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, ox: view.x, oy: view.y }; e.preventDefault(); }
    });
    addEventListener('pointermove', (e) => {
      if (!drag) return;
      if (drag.kind === 'pan') { view.x = drag.ox + e.clientX - drag.sx; view.y = drag.oy + e.clientY - drag.sy; apply(); }
      else { const p = drag.p; p.x = drag.ox + (e.clientX - drag.sx) / view.z; p.y = drag.oy + (e.clientY - drag.sy) / view.z; p.el.style.left = p.x + 'px'; p.el.style.top = p.y + 'px'; }
    });
    addEventListener('pointerup', () => { if (drag?.kind === 'move') { const s = load(); s[drag.p.tpl.id] = { x: drag.p.x, y: drag.p.y }; save(s); } drag = null; });
    document.addEventListener('keydown', (e) => {
      const h = document.activeElement?.classList.contains('taste-handle') && pieces.find(q => q.handle === document.activeElement);
      if (!h || !e.key.startsWith('Arrow')) return; e.preventDefault();
      const d = e.shiftKey ? 40 : 8; if (e.key === 'ArrowLeft') h.x -= d; if (e.key === 'ArrowRight') h.x += d; if (e.key === 'ArrowUp') h.y -= d; if (e.key === 'ArrowDown') h.y += d;
      h.el.style.left = h.x + 'px'; h.el.style.top = h.y + 'px'; const s = load(); s[h.tpl.id] = { x: h.x, y: h.y }; save(s);
    }, true);
  }
  function run(pieces) { for (const p of pieces) { const fn = setups.get(p.tpl.id); if (fn) try { fn(p.root); } catch (err) { console.error(p.tpl.id, err); } } }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();

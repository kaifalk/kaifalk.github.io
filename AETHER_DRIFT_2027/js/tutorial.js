// Interaktives Tutorial in sechs Schritten und Hilfe-Panel
(() => {
  const AD = globalThis.AD, E = AD.engine;

  class Tutorial {
    constructor(app) { this.app = app; this.i = -1; this.root = document.getElementById('tour'); this.rings = document.getElementById('tourRings'); this.card = document.getElementById('tourCard'); }
    get on() { return this.i >= 0; }
    steps() {
      const a = this.app, w = a.world, s = () => a.state, me = () => s().playerId, $ = id => document.getElementById(id), ship = () => s().ships.find(h => h.owner === me() && !['worldship', 'scout'].includes(h.cls)) || s().ships.find(h => h.owner === me()), yard = () => E.yards(s(), me())[0];
      const at = o => w.jump(o.x, o.y + 20, 420), P = o => (o ? w.screenRect(o.x, o.y, o.cls ? 14 : 42, o.id) : null), dom = id => $(id)?.getBoundingClientRect(), shipyard = () => { const y = document.querySelector('.yard')?.getBoundingClientRect(), i = dom('inspect'); if (!y || !i) return null; const t = Math.max(y.top, i.top), e = Math.min(y.bottom, i.bottom); return e - t > 24 ? new DOMRect(y.left, t, y.width, e - t) : null; }, near = () => { const h = ship(); return h && s().planets.filter(p => !p.owner && !p.relic).sort((p, q) => Math.hypot(p.x - h.x, p.y - h.y) - Math.hypot(q.x - h.x, q.y - h.y))[0]; };
      return [
        { t: 'Deine Heimat', m: 'Das ist deine Heimat. Oben siehst du Credits, Cryo-Fuel und Bevölkerung: Geld, Treibstoff und Menschen wachsen jede Runde.', go: () => { a.select(null); const y = yard(); if (y) at(y); }, box: () => [P(yard()), dom('empire')] },
        { t: 'Schiff auswählen', m: 'Klicke auf dein Schiff oder auf seinen Namen.', go: () => { a.select(null); const h = ship(); if (h) { at(h); this.goal = h.id; } }, box: () => [P(s().ships.find(h => h.id === this.goal))], done: () => w.sel.length > 0 },
        { t: 'Kurs setzen', m: 'Klicke jetzt auf dieses freie System. Der Ring zeigt, wie weit dein Schiff in einer Runde kommt.', go: () => { if (!w.sel.length) { const h = ship(); if (h) a.selectShips([h.id]); } this.target = near(); if (this.target) { const h = ship(), t = this.target; w.jump((h.x + t.x) / 2, (h.y + t.y) / 2 + 20, 640); } }, box: () => [P(this.target)], done: () => s().ships.some(h => h.owner === me() && h.tx !== null) },
        { t: 'Runde beenden', m: 'Alle ziehen gleichzeitig: Befehle geben, Runde beenden, zuschauen. Klicke auf „Runde beenden“.', go: () => { this.turn = s().turn; }, box: () => [dom('btnEndTurn')], by: () => dom('turnPanel'), done: () => s().turn > this.turn && !w.rep },
        { t: 'Erstes Schiff bauen', m: 'Deine Schiffe gründen beim Erreichen freier Welten von selbst eine Kolonie. Baue jetzt in deiner Werft ein weiteres Schiff, zum Beispiel einen Frachter.', go: () => { const y = yard(); if (y) { at(y); if (y.cls) a.selectShips([y.id]); else a.select(y.id); requestAnimationFrame(() => document.querySelector('.yard')?.scrollIntoView({ block: 'end' })); } this.q = E.yards(s(), me()).reduce((n, y) => n + y.queue.length, 0); }, box: () => [shipyard() || P(yard())], by: () => (shipyard() ? dom('inspect') : null), done: () => E.yards(s(), me()).reduce((n, y) => n + y.queue.length, 0) > this.q },
        { t: 'Dein Vorteil', m: `${AD.FACTIONS[E.player(s(), me()).faction].name}: „${AD.FACTIONS[E.player(s(), me()).faction].ab.name}“ ist deine Spezialfähigkeit. Die Karte unten links bringt dich überall hin, unter Diplomatie schließt du Verträge.`, box: () => [dom('btnAbility'), dom('mini'), dom('btnDiplo')], by: () => dom('turnPanel'), last: true },
      ];
    }
    start() { this.list = this.steps(); this.root.hidden = false; this.show(0); }
    show(i) { this.i = i; const st = this.list[i]; st.go?.(); this.render(); }
    render() {
      const { h } = AD.dom, st = this.list[this.i], n = this.list.length; this.card.replaceChildren(h('h2', {}, st.t), h('p', {}, st.m), h('div', { class: 'nav' }, h('span', {}, `${this.i + 1} von ${n}`), h('button', { disabled: this.i === 0, onclick: () => this.show(this.i - 1) }, 'Zurück'), h('button', { class: 'primary', onclick: () => (st.last ? this.stop(true) : this.show(this.i + 1)) }, st.last ? 'Los geht’s' : 'Weiter')),
        h('div', { class: 'foot' }, h('label', { class: 'ck' }, Object.assign(h('input', { type: 'checkbox', onchange: e => { this.app.settings.tour = !e.target.checked; this.app.saveSettings(); } }), { checked: !this.app.settings.tour }), h('span', {}, 'Nicht mehr anzeigen')), h('button', { onclick: () => this.stop() }, 'Überspringen')));
    }
    stop(finished) { this.i = -1; this.root.hidden = true; this.rings.replaceChildren(); if (finished) { this.app.settings.tour = false; this.app.saveSettings(); this.app.toast('Tutorial abgeschlossen. Mit H öffnest du jederzeit die Hilfe.'); } }
    update() {
      if (!this.on) return; const st = this.list[this.i]; if (this.app.world.mode !== 'game') { this.stop(); return; } if (st.done?.()) { this.show(this.i + 1); return; } const open = !!document.querySelector('dialog[open]'), cine = !!this.app.world.rep; this.root.style.visibility = open || cine ? 'hidden' : 'visible'; if (open || cine) return;
      const boxes = st.box().filter(b => b && b.width > 0); while (this.rings.children.length > boxes.length) this.rings.lastChild.remove(); while (this.rings.children.length < boxes.length) { const d = document.createElement('div'); d.className = 'focus'; this.rings.append(d); }
      boxes.forEach((b, i) => { const e = this.rings.children[i].style, p = 6; e.left = `${Math.max(2, b.left - p)}px`; e.top = `${Math.max(2, b.top - p)}px`; e.width = `${Math.min(innerWidth - 6, b.width + p * 2)}px`; e.height = `${b.height + p * 2}px`; });
      const b = st.by?.() || boxes[0], W = this.card.offsetWidth, H = this.card.offsetHeight; if (!b) { this.card.style.left = `${(innerWidth - W) / 2}px`; this.card.style.top = '90px'; return; } let x = b.right + 24, y = b.top + b.height / 2 - H / 2; if (x + W > innerWidth - 12) x = b.left - W - 24; if (x < 12) { x = Math.min(innerWidth - W - 12, Math.max(12, b.left)); y = b.bottom + 24; if (y + H > innerHeight - 12) y = b.top - H - 24; } const br = document.getElementById('briefing').getBoundingClientRect(); if (br.width && x < br.right && x + W > br.left && y < br.bottom + 10) y = br.bottom + 10; this.card.style.left = `${Math.max(12, x)}px`; this.card.style.top = `${Math.min(innerHeight - H - 12, Math.max(60, y))}px`;
    }
  }

  function buildHelp(dlg, startTour) {
    const { h, icon, fi } = AD.dom, keys = [['Leertaste', 'Runde beenden, Replay überspringen'], ['Tab', 'Nächstes untätiges Schiff'], ['M', 'Übersichtskarte groß oder klein'], ['Esc', 'Zurück, schließen, Auswahl aufheben'], ['D', 'Diplomatie'], ['H', 'Diese Hilfe'], ['N', 'Ton an oder aus'], ['Strg + 1–9', 'Auswahl als Flotte speichern'], ['1–9', 'Flotte auswählen'], ['Pos1', 'Zur Heimat'], ['W A S D, Q E', 'Karte bewegen, drehen'], ['F9', 'Balance-Panel']];
    dlg.replaceChildren(h('h2', {}, 'So geht’s'), h('p', {}, 'Du gibst allen Schiffen und Welten Befehle, dann beendest du die Runde. Alle Reiche ziehen gleichzeitig, und das Replay zeigt, was passiert ist.'), h('div', { class: 'hcols' },
      h('div', {}, h('h3', {}, 'Eine Runde in sechs Phasen'), h('ol', {}, ['Tarnung und Spezialfähigkeiten', 'Alle Schiffe fliegen', 'Ionenstürme und Minen wirken', 'Gefechte und Bombardement', 'Kolonien, Landungen, Fundstücke', 'Einnahmen, Ausbau, neue Schiffe'].map(t => h('li', {}, t))),
        h('h3', {}, 'Eine Welt erobern'), h('ol', {}, ['Kampfschiffe in den Orbit bringen', 'Bombardieren, bis Schild und Geschütze fallen', 'Frachter mit Truppen landen lassen'].map(t => h('li', {}, t))), h('h3', {}, 'Rohstoffe'), h('dl', {}, AD.RES_KEYS.flatMap(k => [h('dt', { style: { color: AD.RES[k].color } }, AD.RES[k].name), h('dd', {}, AD.RES[k].tip.split('. ')[0].replace(/\.$/, '') + '.')]))),
      h('div', {}, h('h3', {}, 'Tasten'), h('dl', {}, keys.flatMap(([k, t]) => [h('dt', {}, h('kbd', {}, k)), h('dd', {}, t)])), h('h3', {}, 'Symbole'), h('dl', {}, [['base', 'Sternenbasis mit Werft'], ['build', 'Schiffe im Bau'], ['siege', 'Welt wird belagert'], ['cloak', 'Schiff ist getarnt'], ['warn', 'Antrieb beschädigt'], ['find', 'Fundstück wartet auf Entscheidung']].flatMap(([i, t]) => [h('dt', {}, icon(i)), h('dd', {}, t)]))),
      h('div', {}, h('h3', {}, 'Schiffsklassen'), h('dl', {}, AD.BUILDABLE.flatMap(k => [h('dt', {}, AD.CLASSES[k].name), h('dd', {}, AD.CLASSES[k].role.split('. ')[0].replace(/\.$/, '') + '.')]))), h('div', {}, h('h3', {}, 'Völker'), h('dl', {}, AD.FACTION_KEYS.flatMap(k => [h('dt', { style: { '--c': AD.FACTIONS[k].color, color: AD.FACTIONS[k].color } }, fi(k), AD.FACTIONS[k].short), h('dd', {}, AD.FACTIONS[k].ab.name)])))),
      h('div', { class: 'end' }, h('button', { onclick: () => { dlg.close(); startTour(); } }, 'Tutorial starten'), h('button', { class: 'primary', onclick: () => dlg.close() }, 'Schließen')));
  }
  AD.Tutorial = Tutorial; AD.buildHelp = buildHelp;
})();

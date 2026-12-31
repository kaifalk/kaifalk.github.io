// Zufallsgenerator, Galaxie-Aufbau, Terrain und Erkundungs-Ereignisse
(() => {
  const AD = globalThis.AD;

  // Mulberry32: gleicher Seed, gleiche Galaxie, gleicher Rundenverlauf
  class SeededRNG {
    constructor(seed) { this.state = seed >>> 0; }
    next() {
      let t = (this.state += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    int(min, max) { return Math.floor(this.next() * (max - min + 1)) + min; }
    range(a, b) { return a + this.next() * (b - a); }
    chance(percent) { return this.next() * 100 < percent; }
    pick(list) { return list[Math.floor(this.next() * list.length)]; }
    shuffle(list) { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
    weighted(pairs) { let s = 0; for (const p of pairs) s += p[1]; let r = this.next() * s; for (const p of pairs) { r -= p[1]; if (r <= 0) return p[0]; } return pairs[pairs.length - 1][0]; }
  }
  AD.SeededRNG = SeededRNG;
  AD.turnSeed = (gameSeed, turn) => (gameSeed ^ (turn * 2654435761)) >>> 0;
  AD.hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

  const ROOTS = ['Vespera', 'Kestrel', 'Oriax', 'Talos', 'Mirane', 'Caldera', 'Ysmir', 'Nocturn', 'Halcyon', 'Drakon', 'Velora', 'Ithaka', 'Corvus', 'Seraph', 'Obscura', 'Argent', 'Pallas', 'Tiamat', 'Lyrane', 'Umbriel', 'Zephyra', 'Kaldis', 'Morrow', 'Elyon', 'Thessa', 'Varuna', 'Ondine', 'Praxis', 'Rhea', 'Solace', 'Tarsis', 'Umbar', 'Valen', 'Wyrden', 'Xanthe', 'Ystrad', 'Zirkon', 'Aldara', 'Borealis', 'Cygnis', 'Dorne', 'Eridu', 'Fenris', 'Galene', 'Hadria', 'Ilion', 'Juno', 'Kythera', 'Lorien', 'Maris', 'Nerys', 'Osiris', 'Pyrrha', 'Quill', 'Ravenna', 'Sable', 'Tethra', 'Undine', 'Vigil', 'Wolfram'];
  const ENDS = ['Prime', 'II', 'III', 'IV', 'V', 'VII', 'IX', 'Reach', 'Minor', 'Major', 'Alpha', 'Beta', 'Tor', 'Wacht', 'Hafen', 'Tiefe'];
  const HOMES = { sol: 'Solis Prime', vesper: 'Vesper Nox', valkyr: 'Valkyrheim', khyber: 'Khyber-Stock', gilde: 'Aurelis Magna', chrono: 'Chronopolis', asche: 'Aschental', zero: 'Nullpunkt', nyx: 'Nyx-Freihafen', vortex: 'Vortex-Bastion' };

  AD.SIZES = { compact: { name: 'Kompakt', f: .8 }, balanced: { name: 'Ausgewogen', f: 1 }, wide: { name: 'Weitläufig', f: 1.35 } };
  const PER = { 2: 23, 3: 20, 4: 21, 5: 21, 6: 20, 7: 21, 8: 21, 9: 20.5, 10: 20.5 };
  AD.galaxySpec = (players, size = 'balanced') => {
    const f = (AD.SIZES[size] || AD.SIZES.balanced).f, base = players <= 3 ? 2400 : players <= 6 ? 3600 : 5000;
    // Systeme pro Spieler bleiben gleich, nur die Wege werden kürzer oder länger.
    return { size: Math.round(base * f), systems: Math.round(PER[players] * players) + players + 1 };
  };

  AD.generateGalaxy = (seed, factions, size, preset) => {
    const N = factions.length, rng = new SeededRNG((seed ^ 0x9e3779b9) >>> 0), spec = AD.galaxySpec(N, size), S = spec.size, C = S / 2;
    const planets = [], names = new Set(Object.values(HOMES)), minGap = Math.sqrt(S * S / spec.systems) * .56;
    const name = biome => { for (let i = 0; i < 400; i++) { const r = rng.pick(ROOTS), n = biome === 'belt' ? `${r}-${rng.chance(50) ? 'Gürtel' : 'Cluster'}` : `${r} ${rng.pick(ENDS)}`; if (!names.has(n)) { names.add(n); return n; } } return `System ${planets.length + 1}`; };
    const free = (x, y, gap) => x > 90 && y > 90 && x < S - 90 && y < S - 90 && planets.every(p => Math.hypot(p.x - x, p.y - y) >= gap);
    const add = (x, y, biome, o = {}) => {
      const b = AD.BIOMES[biome], v = () => rng.range(.75, 1.35), rich = o.rich || 0;
      const p = { id: `w${planets.length + 1}`, name: o.name || name(biome), x: Math.round(x), y: Math.round(y), biome, owner: null, pop: 0, cap: Math.round(b.cap * rng.range(.8, 1.2)),
        yield: { cryo: Math.round(b.cryo * v()), ti: Math.round(b.ti * v() * (1 + rich * .5)), ae: rich ? rng.int(1, 2 + Math.round(rich * 3)) : 0, xe: Math.round(b.xe * v()) + (rich ? rng.int(1, 2 + Math.round(rich * 3)) : 0) },
        starbase: false, mine: 0, fab: 0, raf: 0, def: 0, shd: 0, sh: 0, dmg: 0, queue: [], gov: null, rally: null, quar: 0, siege: 0, sieger: null, home: null, relic: false, near: false, ev: null };
      planets.push(Object.assign(p, o.set)); return p;
    };

    add(C, C, 'ice', { name: 'Aether-Relikt', rich: 1.6, set: { relic: true, cap: 500 } });
    // Heimatwelten auf einem Ring in gleichen Winkeln, danach je 4 nahe Startwelten mit gleicher Mischung
    const rot = rng.next() * Math.PI * 2, R = S * (N <= 3 ? .33 : .375), seats = rng.shuffle([...factions.keys()]), homes = [];
    seats.forEach((pi, k) => {
      const a = rot + k / N * Math.PI * 2 + rng.range(-.05, .05) * (6 / N), r = R * rng.range(.97, 1.03);
      homes[pi] = add(C + Math.cos(a) * r, C + Math.sin(a) * r, factions[pi] === 'asche' ? 'belt' : 'terra', { name: HOMES[factions[pi]], set: { home: pi, cap: factions[pi] === 'asche' ? 140 : 1100 } });
    });
    for (const h of homes) {
      const mix = rng.shuffle(['terra', 'ice', 'rock', 'belt']), a0 = rng.next() * 6.283;
      mix.forEach((b, k) => { for (let i = 0; i < 80; i++) { const a = a0 + k * 1.571 + rng.range(-.45, .45), d = rng.range(210, 330) + i * 2, x = h.x + Math.cos(a) * d, y = h.y + Math.sin(a) * d; if (free(x, y, 125)) { add(x, y, b, { set: { near: true } }); break; } } });
    }
    let guard = 0;
    while (planets.length < spec.systems && guard++ < 60000) {
      const x = rng.range(90, S - 90), y = rng.range(90, S - 90), gap = Math.max(118, minGap * (1 - guard / 70000)); if (!free(x, y, gap)) continue;
      const dHome = homes.map(h => Math.hypot(h.x - x, h.y - y)).sort((p, q) => p - q), contested = 1 - Math.min(1, (dHome[1] - dHome[0]) / (dHome[0] + 1)), centre = 1 - Math.min(1, Math.hypot(x - C, y - C) / (S * .34));
      const rich = dHome[0] < 420 ? 0 : Math.max(0, contested * .7 + centre * .9 - .35 + rng.range(-.25, .25));
      const biome = rng.weighted(rich > .5 ? [['belt', 3], ['rock', 2.4], ['volcano', 2.4], ['ice', 1.4], ['gas', 1]] : [['terra', 2.2], ['ice', 2], ['gas', 1.7], ['rock', 2], ['volcano', 1.6], ['belt', 1.3]]);
      add(x, y, biome, { rich: rich > .3 ? rich : 0 });
    }
    // Fundstücke auf rund der Hälfte der neutralen Welten
    const deck = rng.shuffle([...AD.EVENTS.keys()]); let di = 0;
    for (const p of planets) if (p.home === null && !p.relic && rng.chance(p.near ? 30 : 52)) p.ev = deck[di++ % deck.length];

    const clear = (x, y, d) => homes.every(h => Math.hypot(h.x - x, h.y - y) > d), storms = [], nebulae = [], f = (AD.PRESETS[preset] || AD.PRESETS.classic).storms;
    const nStorm = Math.round((S / 520) * f), nNeb = Math.round(S / 420);
    for (let i = 0, g = 0; i < nStorm && g < 900; g++) { const x = rng.range(150, S - 150), y = rng.range(150, S - 150); if (clear(x, y, 420)) { storms.push({ id: `st${i}`, x: Math.round(x), y: Math.round(y), radius: rng.int(70, 130), by: null, left: null }); i++; } }
    // Nebelbänke bevorzugt zwischen zwei Heimatwelten, damit Engpässe und Umwege entstehen
    for (let i = 0, g = 0; i < nNeb && g < 900; g++) {
      let x, y; if (i % 2 === 0) { const k = seats.indexOf(seats[(i / 2) % N]), a = homes[seats[k]], b = homes[seats[(k + 1) % N]], t = rng.range(.35, .65); x = a.x + (b.x - a.x) * t + rng.range(-160, 160); y = a.y + (b.y - a.y) * t + rng.range(-160, 160); } else { x = rng.range(150, S - 150); y = rng.range(150, S - 150); }
      const r = rng.int(150, 290); if (clear(x, y, r + 200) && nebulae.every(n => Math.hypot(n.x - x, n.y - y) > (n.radius + r) * .62)) { nebulae.push({ x: Math.round(x), y: Math.round(y), radius: r }); i++; }
    }
    return { size: S, planets, storms, nebulae, homes: homes.map(h => h.id) };
  };

  // Belohnung/Risiko. chance in Prozent; good/bad: Rohstoffe, hull/shield (Anteil), xp, ship (Klasse), pop, reveal, tech
  AD.EVENTS = [
    { t: 'Das schlafende Archiv', d: 'Unter dem Eis summt ein Datenkern, älter als jede bekannte Zivilisation.', o: [{ l: 'Kern anzapfen', c: 65, g: { ae: 30, reveal: 900, m: 'Der Kern gibt Sternkarten und Kristalle frei.' }, b: { hull: -.35, m: 'Eine Schutzschaltung schlägt zurück.' } }, { l: 'Von außen kopieren', c: 100, g: { reveal: 500, m: 'Du erhältst einen Teil der Sternkarten.' } }] },
    { t: 'Verlassene Werft', d: 'Zwischen Gerüsten hängt ein fast fertiges Schiff. Niemand antwortet.', o: [{ l: 'Schiff fertigstellen', c: 70, need: { cr: 60 }, g: { ship: 'corvette', m: 'Der Antrieb zündet. Eine Korvette gehört dir.' }, b: { m: 'Der Rumpf zerbricht beim Start. Die Credits sind verloren.' } }, { l: 'Zerlegen', c: 100, g: { ti: 70, m: 'Die Gerüste liefern gutes Titan-Erz.' } }] },
    { t: 'Signal im Rauschen', d: 'Ein Notruf wiederholt sich alle elf Sekunden. Er ist 300 Jahre alt.', o: [{ l: 'Dem Signal folgen', c: 55, g: { cr: 220, xp: 40, m: 'Die Frachtkapsel ist intakt und wertvoll.' }, b: { shield: -1, hull: -.2, m: 'Die Quelle war ein Köder. Plünderer greifen an.' } }, { l: 'Aufzeichnen und melden', c: 100, g: { cr: 40, m: 'Ein Museum zahlt für die Aufnahme.' } }] },
    { t: 'Kristallgarten', d: 'Aether-Kristalle wachsen hier in Spiralen. Sie reagieren auf Berührung.', o: [{ l: 'Großflächig ernten', c: 60, g: { ae: 55, m: 'Die Laderäume leuchten violett.' }, b: { ae: 8, hull: -.4, m: 'Der Garten entlädt sich in einer Kettenreaktion.' } }, { l: 'Vorsichtig schneiden', c: 100, g: { ae: 20, m: 'Ein kleiner, sicherer Ertrag.' } }] },
    { t: 'Die Überlebenden', d: 'Auf der Nachtseite brennen Lichter. Siedler eines vergessenen Schiffs bitten um Hilfe.', o: [{ l: 'Aufnehmen', c: 100, need: { cryo: 30 }, g: { pop: 120, m: 'Sie ziehen auf deine Heimatwelt und sind dankbar.' } }, { l: 'Vorräte tauschen', c: 80, g: { cr: 110, xe: 10, m: 'Ein fairer Handel.' }, b: { cr: -40, m: 'Sie nehmen die Ware und verschwinden.' } }] },
    { t: 'Treibstoffsee', d: 'Flüssiges Cryo-Fuel sammelt sich in einem Krater. Die Oberfläche zittert.', o: [{ l: 'Tanks füllen', c: 72, g: { cryo: 160, m: 'So voll waren die Tanks noch nie.' }, b: { hull: -.3, cryo: 30, m: 'Ein Geysir trifft das Schiff.' } }, { l: 'Am Rand abschöpfen', c: 100, g: { cryo: 60, m: 'Eine ruhige Schicht.' } }] },
    { t: 'Der stumme Wächter', d: 'Eine Kampfdrohne umkreist den Pol. Ihre Waffen sind warm, ihr Kennsignal unbekannt.', o: [{ l: 'Übernehmen', c: 50, g: { ship: 'interceptor', xp: 30, m: 'Sie folgt nun deinen Befehlen.' }, b: { hull: -.45, m: 'Sie eröffnet das Feuer, bevor sie abschaltet.' } }, { l: 'Meiden', c: 100, g: { xp: 10, m: 'Deine Crew lernt aus den Flugmustern.' } }] },
    { t: 'Schwarzmarkt-Boje', d: 'Eine getarnte Boje bietet Legierung an. Der Preis ist verdächtig gut.', o: [{ l: 'Kaufen', c: 75, need: { cr: 90 }, g: { xe: 55, m: 'Echte Ware, keine Fragen.' }, b: { m: 'Die Kisten sind leer.' } }, { l: 'Boje ausschlachten', c: 100, g: { xe: 12, ti: 15, m: 'Etwas Material fällt ab.' } }] },
    { t: 'Zeitriss', d: 'Die Borduhren laufen auseinander. Hinter dem Riss liegt derselbe Ort, nur jünger.', o: [{ l: 'Hindurchfliegen', c: 58, g: { xp: 160, m: 'Die Crew kehrt um Jahre erfahrener zurück.' }, b: { shield: -1, hull: -.3, m: 'Der Riss schließt sich zu früh.' } }, { l: 'Sonde schicken', c: 100, g: { ae: 14, m: 'Die Sonde bringt Proben mit.' } }] },
    { t: 'Goldene Ruinen', d: 'Türme aus Metall ragen aus dem Staub. Die Inschriften warnen vor Besuchern.', o: [{ l: 'Schatzkammer öffnen', c: 62, g: { cr: 320, m: 'Die Kammer war gut gefüllt.' }, b: { hull: -.25, cr: 40, m: 'Die Decke stürzt ein.' } }, { l: 'Bilder verkaufen', c: 100, g: { cr: 80, m: 'Forscher zahlen gern dafür.' } }] },
    { t: 'Sporenregen', d: 'Leuchtende Sporen bedecken die Hülle. Sie fressen Rost und vielleicht mehr.', o: [{ l: 'Wirken lassen', c: 66, g: { hull: 1, xp: 20, m: 'Die Hülle ist wie neu.' }, b: { hull: -.35, m: 'Sie fressen doch mehr als Rost.' } }, { l: 'Abflammen', c: 100, g: { cryo: 15, m: 'Die Asche brennt erstaunlich gut.' } }] },
    { t: 'Verirrter Konvoi', d: 'Drei Frachter ohne Navigator kreisen um die Welt.', o: [{ l: 'Heim geleiten', c: 85, need: { cryo: 25 }, g: { cr: 180, m: 'Die Reederei bedankt sich großzügig.' }, b: { cr: 30, m: 'Zwei Schiffe gehen unterwegs verloren.' } }, { l: 'Ladung beschlagnahmen', c: 60, g: { ti: 60, xe: 20, m: 'Der Konvoi leistet keinen Widerstand.' }, b: { hull: -.3, m: 'Die Frachter sind bewaffnet.' } }] },
    { t: 'Singender Mond', d: 'Der Mond erzeugt Töne im Unterlicht. Die Crew schläft nicht mehr.', o: [{ l: 'Zuhören', c: 60, g: { xp: 90, ae: 12, m: 'Im Gesang stecken Kurse und Formeln.' }, b: { shield: -1, m: 'Die Resonanz zerlegt die Schildspulen.' } }, { l: 'Abreisen', c: 100, g: { xp: 5, m: 'Stille war nie schöner.' } }] },
    { t: 'Gestrandetes Flaggschiff', d: 'Ein Riese liegt im Schlick. Seine Panzerung ist besser als alles, was du kennst.', o: [{ l: 'Panzerung bergen', c: 70, g: { xe: 60, ti: 40, m: 'Die Bergung dauert, lohnt sich aber.' }, b: { hull: -.4, xe: 10, m: 'Die Munitionskammer war noch voll.' } }, { l: 'Logbuch lesen', c: 100, g: { reveal: 700, m: 'Das Logbuch nennt nahe Systeme.' } }] },
    { t: 'Nomadenmarkt', d: 'Händler ohne Heimat haben ihre Zelte im Orbit aufgeschlagen.', o: [{ l: 'Cryo-Fuel gegen Erz', c: 100, need: { cryo: 50 }, g: { ti: 95, m: 'Beide Seiten sind zufrieden.' } }, { l: 'Karten spielen', c: 48, need: { cr: 50 }, g: { cr: 190, m: 'Heute war dein Tag.' }, b: { m: 'Heute war nicht dein Tag.' } }] },
    { t: 'Die Prüfung', d: 'Eine Stimme stellt drei Fragen. Falsche Antworten haben Folgen, sagt sie.', o: [{ l: 'Antworten', c: 50, g: { ae: 25, xe: 25, cr: 100, m: 'Drei richtige Antworten, drei Geschenke.' }, b: { shield: -1, cr: -60, m: 'Zwei von drei reichen nicht.' } }, { l: 'Schweigen', c: 100, g: { xp: 15, m: 'Auch das ist eine Antwort.' } }] },
    { t: 'Eingefrorene Flotte', d: 'Ein Dutzend Schiffe steckt im Eis. Eines sendet noch.', o: [{ l: 'Freisprengen', c: 55, need: { cryo: 40 }, g: { ship: 'frigate', m: 'Eine Fregatte löst sich und nimmt Kurs auf dich.' }, b: { ti: 20, m: 'Das Eis zerdrückt den Rumpf. Nur Schrott bleibt.' } }, { l: 'Ausrüstung bergen', c: 100, g: { ti: 45, m: 'Brauchbares Erz aus alten Rümpfen.' } }] },
    { t: 'Schwarze Bibliothek', d: 'Ein Asteroid voller Speicherstäbe. Manche sind mit Warnzeichen versehen.', o: [{ l: 'Verbotene Stäbe laden', c: 45, g: { tech: 1, m: 'Eine Entdeckung steigert deine Einnahmen dauerhaft um 5 %.' }, b: { cr: -80, shield: -1, m: 'Ein Schadprogramm räumt Konten und Schilde leer.' } }, { l: 'Freigegebene Stäbe laden', c: 100, g: { cr: 60, xp: 10, m: 'Solides Wissen, solide Bezahlung.' } }] },
    { t: 'Sturmkind', d: 'Ein kleiner Ionensturm folgt deinem Schiff wie ein Tier.', o: [{ l: 'Anlocken', c: 60, g: { cryo: 90, ae: 10, m: 'Es lädt deine Speicher und zieht weiter.' }, b: { shield: -1, hull: -.15, m: 'Es wollte wohl doch spielen.' } }, { l: 'Verscheuchen', c: 100, g: { xp: 8, m: 'Es verschwindet beleidigt.' } }] },
    { t: 'Das leere Grab', d: 'Die Gruft ist offen. Der Eintrag für den Bewohner trägt das heutige Datum.', o: [{ l: 'Hinabsteigen', c: 57, g: { cr: 160, xe: 30, m: 'Nur Beigaben, kein Bewohner.' }, b: { hull: -.35, m: 'Etwas hat deinen Platz am Steuer eingenommen. Kurz.' } }, { l: 'Eingang versiegeln', c: 100, g: { cr: 50, m: 'Die Nachbarwelten danken es dir.' } }] },
  ];
})();

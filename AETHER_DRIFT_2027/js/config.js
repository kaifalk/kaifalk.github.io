// AETHER DRIFT 2027 – Kai-Alexander Falk (KAF-Studios)
// Fraktionen, Schiffsklassen, Balance-Werte
(() => {
  const AD = (globalThis.AD ??= {});

  AD.TITLE = 'AETHER DRIFT 2027';
  AD.SAVE_KEY = 'aether_drift_2027_save_v1';
  AD.SETTINGS_KEY = 'aether_drift_2027_settings_v1';
  AD.ROOM_PREFIX = 'AETHER-';
  AD.PHASES = ['Tarnung & Fähigkeiten', 'Bewegung', 'Ionenstürme & Minen', 'Gefecht', 'Kolonien & Erkundung', 'Wirtschaft & Bau'];

  AD.RES = {
    cr: { name: 'Credits', short: 'CR', color: '#ffd27a', tip: 'Geld. Bezahlt Schiffe, Kolonien und Unterhalt. Wächst mit deiner Bevölkerung.' },
    cryo: { name: 'Cryo-Fuel', short: 'CF', color: '#7fdcff', tip: 'Treibstoff. Schiffe tanken an eigenen Kolonien. Viele Fähigkeiten brauchen ihn. Eiswelten und Gasriesen liefern viel.' },
    ti: { name: 'Titan-Erz', short: 'TI', color: '#c8b8a4', tip: 'Baustoff für jedes Schiff. Kommt aus Gürteln, Fels- und Vulkanwelten.' },
    ae: { name: 'Aether-Kristall', short: 'AE', color: '#c79bff', tip: 'Seltener Kristall für Zerstörer und Dreadnoughts. Liegt meist zwischen den Reichen.' },
    xe: { name: 'Xenon-Legierung', short: 'XE', color: '#8ff0c0', tip: 'Panzerlegierung für größere Schiffe. Liegt meist im Zentrum.' },
  };
  AD.RES_KEYS = Object.keys(AD.RES);

  // warp × Warp-Skalierung = Strecke pro Runde
  AD.CLASSES = {
    scout: { name: 'Scout', size: 'S', role: 'Aufklärer: sehr schnell, sieht weit, kämpft kaum.', hull: 30, shield: 10, atk: 4, warp: 11, sensor: 1.6, fuel: 150, burn: .7, cost: { cr: 80, ti: 10 }, build: 1, upkeep: 1, scale: .62 },
    interceptor: { name: 'Interceptor', size: 'S', role: 'Jäger: billig und flink, stark im Schwarm gegen Kleine und Dreadnoughts.', hull: 48, shield: 20, atk: 15, warp: 9, sensor: .7, fuel: 100, burn: .7, cost: { cr: 100, ti: 25 }, build: 1, upkeep: 1, scale: .72 },
    corvette: { name: 'Korvette', size: 'M', role: 'Raider: schneller Erstschlag gegen Frachter und Zerstörer.', hull: 85, shield: 40, atk: 23, warp: 8, sensor: .8, fuel: 130, burn: 1, cost: { cr: 170, ti: 45 }, build: 1, upkeep: 2, scale: .95 },
    frigate: { name: 'Fregatte', size: 'M', role: 'Eskorte: Punktverteidigung gegen Scouts, Jäger und Korvetten. Kann Minen legen.', hull: 135, shield: 75, atk: 27, warp: 7, sensor: .8, fuel: 140, burn: 1.2, cost: { cr: 260, ti: 80, xe: 10 }, build: 2, upkeep: 3, scale: 1.15 },
    destroyer: { name: 'Zerstörer', size: 'L', role: 'Schwere Geschütze gegen Großschiffe und Stationen. Scanner enttarnt nahe Schiffe. Kann Minen legen.', hull: 230, shield: 115, atk: 54, warp: 6, sensor: 1, fuel: 160, burn: 1.6, cost: { cr: 460, ti: 150, ae: 20, xe: 30 }, build: 3, upkeep: 6, scale: 1.45 },
    dreadnought: { name: 'Dreadnought', size: 'XL', role: 'Flaggschiff mit Hauptbatterie. Langsam und anfällig für Minen, Jäger und Zerstörer.', hull: 640, shield: 310, atk: 135, warp: 4.5, sensor: 1.1, fuel: 220, burn: 2.6, cost: { cr: 1250, ti: 420, ae: 90, xe: 120 }, build: 6, upkeep: 14, scale: 2.15 },
    freighter: { name: 'Frachter', size: 'AUX', role: 'Versorger: gründet starke Kolonien, betankt und repariert in der Nähe, landet Truppen auf geschwächten Feindwelten.', hull: 95, shield: 25, atk: 3, warp: 6.5, sensor: .7, fuel: 320, burn: .8, cost: { cr: 150, ti: 40 }, build: 1, upkeep: 1, scale: 1.1 },
    worldship: { name: 'Weltenschiff', size: 'XXL', role: 'Bewegliche Hauptbasis mit eigener Werft. Fördert Titan-Erz und Xenon-Legierung in Asteroidengürteln.', hull: 1100, shield: 380, atk: 60, warp: 3.5, sensor: 1.4, fuel: 900, burn: .5, cost: { cr: 0 }, build: 0, upkeep: 0, scale: 3 },
  };
  AD.BUILDABLE = ['scout', 'interceptor', 'corvette', 'frigate', 'destroyer', 'dreadnought', 'freighter'];

  // Schadensfaktor Angreifer → Ziel
  AD.COUNTER = {
    scout: {},
    interceptor: { scout: 1.5, corvette: .85, frigate: .6, destroyer: .85, dreadnought: 1.35, freighter: 1.4, base: .5 },
    corvette: { scout: 1.1, frigate: .8, destroyer: 1.25, dreadnought: 1.2, freighter: 1.8, base: .7 },
    frigate: { scout: 1.6, interceptor: 1.9, corvette: 1.25, destroyer: .7, dreadnought: .5, base: .8 },
    destroyer: { scout: .5, interceptor: .5, corvette: .8, frigate: 1.3, dreadnought: 1.35, worldship: 1.25, base: 1.6 },
    dreadnought: { scout: .4, interceptor: .45, frigate: 1.3, destroyer: 1.4, base: 1.5 },
    freighter: {}, worldship: {}, base: { interceptor: .8, dreadnought: 1.2 },
  };
  AD.RANKS = [
    { name: 'Rekrut', xp: 0, bonus: 0 }, { name: 'Veteran', xp: 120, bonus: .06 }, { name: 'Elite', xp: 360, bonus: .12 }, { name: 'Legende', xp: 900, bonus: .2 },
  ];
  AD.PEACE = [
    { name: 'Krieg', tip: 'Schiffe kämpfen, sobald sie sich begegnen.' },
    { name: 'Neutral', tip: 'Keine Gefechte, keine Zusammenarbeit.' },
    { name: 'NAP', tip: 'Nichtangriffspakt. Ein Bruch kostet Ansehen bei allen.' },
    { name: 'Handelsroute', tip: 'Beide verdienen jede Runde zusätzliche Credits.' },
    { name: 'Geteilte Sensoren', tip: 'Wie Handelsroute, dazu seht ihr, was der andere sieht.' },
    { name: 'Allianz', tip: 'Alles davon. Ihr tankt und repariert auch in den Häfen des Partners. Gewinnen kann am Ende trotzdem nur einer.' },
  ];

  // Farben nach Okabe/Ito erweitert; jede Fraktion hat zusätzlich ein eigenes Symbol.
  // ab: Kosten, Abklingzeit in Runden, Stärke. Alles im F9-Panel änderbar.
  AD.FACTIONS = {
    sol: { name: 'Solare Koalition', short: 'Solar', tag: 'Allrounder, Wirtschaft', color: '#4cc9ff', icon: 'sun', plume: '#59b8ff',
      ships: { scout: 'ADS Pfadfinder', interceptor: 'Aether-Interceptor', corvette: 'ADS Lanze', frigate: 'ADS Vanguard', destroyer: 'ADS Hyperion', dreadnought: 'ADS Sol Invictus', freighter: 'ADS Meridian' }, start: ['frigate', 'interceptor'],
      mods: { growth: 1.15, credits: 1.08 }, plus: 'Kolonien wachsen 15 % schneller und bringen 8 % mehr Credits.', minus: 'Keine Schwäche, aber auch keine Spitzenwerte im Kampf.',
      ab: { id: 'settle', name: 'Siedlungsprogramm', target: 'own', cr: 120, cryo: 0, cd: 6, power: 120, unit: 'Siedler', tip: 'Schickt sofort Siedler auf eine eigene Kolonie.' }, bot: { aggr: .45, expand: 1, trade: .5, mix: { interceptor: 2, corvette: 2, frigate: 3, destroyer: 2, dreadnought: 1 } } },
    vesper: { name: 'Vesper-Direktorat', short: 'Vesper', tag: 'Tarnung, Spionage', color: '#a884ff', icon: 'crescent', plume: '#a56bff',
      ships: { scout: 'Schemen', interceptor: 'Nachtfalter', corvette: 'Phantom-Korvette', frigate: 'Schleier-Fregatte', destroyer: 'Umbra', dreadnought: 'Letzte Dämmerung', freighter: 'Stiller Bote' }, start: ['corvette', 'scout'],
      mods: { sensor: 1.15, atk: 1.1, hull: .97 }, plus: 'Alle Kampfschiffe außer Dreadnoughts können die Phasen-Signaturmaske nutzen. Sensoren reichen 15 % weiter, 10 % mehr Feuerkraft.', minus: 'Etwas dünnere Hülle. Die Maske verbraucht Cryo-Fuel.',
      ab: { id: 'mask', name: 'Phasen-Signaturmaske', target: 'ship', cr: 0, cryo: 4, cd: 0, power: .16, unit: 'Sichtanteil', tip: 'Schaltet die Tarnung eines Schiffs um. Kosten fallen je getarntem Schiff und Runde an. Ionenstürme, Nebel und Zerstörer-Scanner heben sie auf.' }, bot: { aggr: .6, expand: .95, trade: .35, mix: { interceptor: 1, corvette: 5, frigate: 1, destroyer: 2, dreadnought: .6 } } },
    valkyr: { name: 'Valkyr-Armada', short: 'Valkyr', tag: 'Schwere Flotte, Schilde', color: '#ff9440', icon: 'shield', plume: '#ff9440',
      ships: { scout: 'Späher', interceptor: 'Sperling', corvette: 'Viper-Korvette', frigate: 'Bastion-Fregatte', destroyer: 'Hammerfall', dreadnought: 'Walhall', freighter: 'Trossknecht' }, start: ['frigate', 'corvette'],
      mods: { hull: 1.16, shield: 1.2, regen: 2.2, warp: .94 }, plus: '16 % mehr Hülle, 20 % mehr Schilde, schnelle Schild-Regeneration.', minus: '6 % langsamer.',
      ab: { id: 'wall', name: 'Schildwall', target: 'ship', cr: 80, cryo: 40, cd: 5, power: .6, unit: 'Schildbonus', tip: 'Lädt die Schilde aller eigenen Schiffe im Umkreis eines Schiffs für diese Runde weit über das Maximum.' }, bot: { aggr: .62, expand: 1.05, trade: .3, mix: { interceptor: 1, corvette: 1.5, frigate: 4, destroyer: 3, dreadnought: 2 } } },
    khyber: { name: 'Khyber-Schwarm', short: 'Khyber', tag: 'Biologisch, Schwarm', color: '#7be04a', icon: 'hive', plume: '#8dff4a',
      ships: { scout: 'Spore', interceptor: 'Stachel', corvette: 'Reißzahn', frigate: 'Panzerlarve', destroyer: 'Schlundbrecher', dreadnought: 'Schwarmmutter', freighter: 'Brutträger' }, start: ['interceptor', 'interceptor', 'corvette'],
      mods: { shield: .65, hull: 1.08, cost: .8, atk: 1.08, growth: 1.12, fleet: 1.25 }, plus: 'Schiffe kosten 20 % weniger, 25 % größere Flotten, 8 % mehr Hülle. Abschüsse bringen Cryo-Fuel und heilen die Hülle.', minus: '35 % schwächere Schilde.',
      ab: { id: 'quarantine', name: 'Orbitale Quarantäne-Sonde', target: 'foe', cr: 120, cryo: 60, cd: 6, power: 4, unit: 'Runden', range: 600, tip: 'Legt eine fremde Kolonie in Reichweite eines eigenen Schiffs lahm: keine Einnahmen, kein Wachstum, kein Bau.' }, bot: { aggr: .7, expand: 1.25, trade: .1, mix: { interceptor: 6, corvette: 3, frigate: 1, destroyer: 1.5, dreadnought: .7 } } },
    gilde: { name: 'Aurelianische Gilde', short: 'Gilde', tag: 'Handel, Söldner', color: '#ffd84a', icon: 'coin', plume: '#ffe08a',
      ships: { scout: 'Makler', interceptor: 'Goldfink', corvette: 'Kondottiere', frigate: 'Schatzwächter', destroyer: 'Schuldeneintreiber', dreadnought: 'Goldene Bilanz', freighter: 'Handelsprinz' }, start: ['corvette', 'freighter'],
      mods: { credits: 1.2, hull: .85, trade: 1.6 }, plus: '20 % mehr Credits, Handelsrouten bringen 60 % mehr.', minus: '15 % schwächere Hülle.',
      ab: { id: 'merc', name: 'Söldner-Ruf', target: 'yard', cr: 340, cryo: 0, cd: 4, power: 1, unit: 'Korvetten', tip: 'Schwarzer Markt: Söldner-Korvetten erscheinen sofort an einer eigenen Sternenbasis.' }, bot: { aggr: .3, expand: 1.1, trade: 1, mix: { interceptor: 2, corvette: 3, frigate: 2, destroyer: 1.5, dreadnought: 1 } } },
    chrono: { name: 'Chrono-Konklave', short: 'Chrono', tag: 'Wissenschaft, Raum-Zeit', color: '#e8f1ff', icon: 'ring', plume: '#7fc4ff',
      ships: { scout: 'Augenblick', interceptor: 'Sekunde', corvette: 'Meridianring', frigate: 'Äquinox', destroyer: 'Paradoxon', dreadnought: 'Ewigkeit', freighter: 'Archiv' }, start: ['frigate', 'scout'],
      mods: { cost: 1.2, atk: 1.26, shield: 1.26, hull: 1.05, fleet: .75 }, plus: '26 % mehr Feuerkraft und Schilde, 5 % mehr Hülle.', minus: 'Schiffe kosten 20 % mehr, 25 % kleinere Flotten.',
      ab: { id: 'jump', name: 'Phasensprung', target: 'jump', cr: 0, cryo: 45, cd: 2, power: 520, unit: 'Reichweite', tip: 'Versetzt ein Schiff sofort an ein Ziel in Reichweite. Danach fliegt es normal weiter.' }, bot: { aggr: .5, expand: .9, trade: .6, mix: { interceptor: 1, corvette: 2, frigate: 2, destroyer: 4, dreadnought: 2 } } },
    asche: { name: 'Asche-Nomaden', short: 'Asche', tag: 'Mobiles Weltenschiff', color: '#b7a183', icon: 'gear', plume: '#ffb060',
      ships: { scout: 'Funkenflug', interceptor: 'Nietenjäger', corvette: 'Schlackenbrecher', frigate: 'Hochofen', destroyer: 'Schmelzer', dreadnought: 'Eisenkathedrale', freighter: 'Lastesel', worldship: 'Weltenschiff Aschenherz' }, start: ['worldship', 'corvette', 'freighter', 'freighter'],
      mods: { ti: 1.25, xe: 1.25, hull: 1.1, growth: 1.1 }, plus: 'Bewegliche Hauptbasis mit Werft, fördert direkt in Asteroidengürteln. 25 % mehr Erz und Legierung, 10 % mehr Hülle.', minus: 'Keine Start-Kolonie. Geht das Weltenschiff verloren, fehlt die wichtigste Werft.',
      ab: { id: 'drill', name: 'Tiefenförderung', target: 'none', cr: 60, cryo: 30, cd: 6, power: 3, unit: 'Runden', tip: 'Verdoppelt für einige Runden die Förderung des Weltenschiffs im Asteroidengürtel.' }, bot: { aggr: .5, expand: 1.1, trade: .4, mix: { interceptor: 2, corvette: 2, frigate: 3, destroyer: 2, dreadnought: 1.5 } } },
    zero: { name: 'Null-Kollektiv', short: 'Null', tag: 'Synthetisch, E-War', color: '#ff4b3a', icon: 'square', plume: '#ff5a30',
      ships: { scout: 'Einheit 1', interceptor: 'Splitter', corvette: 'Vektor', frigate: 'Monolith', destroyer: 'Nullstelle', dreadnought: 'Singular', freighter: 'Kopierer' }, start: ['frigate', 'interceptor'],
      mods: { atk: 1.2, hull: 1.12, salvage: 2, upkeepBig: 1.5 }, plus: 'Doppelte Ausbeute aus Wrackfeldern, 20 % mehr Feuerkraft, 12 % mehr Hülle.', minus: 'Ab 21 Schiffen 50 % mehr Unterhalt.',
      ab: { id: 'jam', name: 'E-War-Störfeld', target: 'ship', cr: 0, cryo: 60, cd: 5, power: 380, unit: 'Radius', tip: 'Halbiert vier Runden lang fremde Sensoren rund um ein eigenes Schiff und erzeugt falsche Radar-Echos.' }, bot: { aggr: .6, expand: 1.1, trade: .15, mix: { interceptor: 2, corvette: 2, frigate: 3, destroyer: 3, dreadnought: 1.5 } } },
    nyx: { name: 'Corsaren von Nyx', short: 'Nyx', tag: 'Piraten, Kaperfahrt', color: '#ff7ab8', icon: 'fang', plume: '#ffc040',
      ships: { scout: 'Krähe', interceptor: 'Dolch', corvette: 'Schwarzer Habicht', frigate: 'Enterhaken', destroyer: 'Galgenvogel', dreadnought: 'Königin von Nyx', freighter: 'Hehler' }, start: ['corvette', 'interceptor'],
      mods: { hull: .92, warp: 1.1, cost: .9, atk: 1.14 }, plus: '10 % schneller, 14 % mehr Feuerkraft, Schiffe kosten 10 % weniger. Saugt im Gefecht Cryo-Fuel ab. Korvetten und größere Kampfschiffe können Welten entern.', minus: '8 % weniger Hülle.',
      ab: { id: 'board', name: 'Enterkommando', target: 'none', cr: 90, cryo: 0, cd: 3, power: .65, unit: 'Chance', tip: 'In dieser Runde werden schwer beschädigte Feindschiffe im Gefecht mit dieser Chance übernommen statt zerstört.' }, bot: { aggr: .72, expand: 1.1, trade: .2, mix: { interceptor: 3, corvette: 5, frigate: 1.5, destroyer: 2, dreadnought: .8 } } },
    vortex: { name: 'Vortex-Wächter', short: 'Vortex', tag: 'Defensiv, Terrain', color: '#2fd6b4', icon: 'spiral', plume: '#3ff0d0',
      ships: { scout: 'Brise', interceptor: 'Böe', corvette: 'Wirbel', frigate: 'Sturmwall', destroyer: 'Taifun', dreadnought: 'Auge des Orkans', freighter: 'Passat' }, start: ['frigate', 'scout'],
      mods: { warp: .92, shield: 1.1, def: 1.25, mine: 1.8, stormproof: 1 }, plus: 'Immun gegen Ionenstürme. 80 % stärkere Minenfelder, 25 % stärkere Planetenverteidigung.', minus: '8 % langsamer.',
      ab: { id: 'storm', name: 'Ionen-Anomalie', target: 'point', cr: 0, cryo: 70, cd: 4, power: 130, unit: 'Radius', range: 800, tip: 'Erzeugt einen künstlichen Ionensturm in Reichweite eigener Schiffe oder Kolonien. Er legt fremde Schilde lahm.' }, bot: { aggr: .35, expand: 1.05, trade: .6, mix: { interceptor: 1.5, corvette: 1, frigate: 4, destroyer: 3, dreadnought: 1.5 } } },
  };
  AD.FACTION_KEYS = Object.keys(AD.FACTIONS);
  // Symbole im 24er-Raster, gefüllt nach Gerade-ungerade-Regel
  AD.ICONS = {
    sun: 'M12 1l2.4 5.6 5.4-2.6-2.6 5.4L23 12l-5.800 2.600 2.600 5.400-5.400-2.600L12 23l-2.400-5.600-5.400 2.600 2.600-5.400L1 12l5.800-2.600L4.200 4l5.400 2.600z', crescent: 'M17 2A10.500 10.500 0 1 0 17 22 13 13 0 0 1 17 2z', shield: 'M12 1.500l9.500 3v7.500c0 5.500-4.200 8.700-9.500 10.500-5.300-1.800-9.500-5-9.500-10.500V4.500z', hive: 'M12 1.500l9.100 5.250v10.500L12 22.500l-9.100-5.250V6.750z',
    coin: 'M12 1.500a10.500 10.500 0 1 0 0 21 10.500 10.500 0 0 0 0-21zM8.500 8.500h7v7h-7z', ring: 'M12 1.500a10.500 10.500 0 1 0 0 21 10.500 10.500 0 0 0 0-21zM12 6.500a5.500 5.500 0 1 1 0 11 5.500 5.500 0 0 1 0-11z', gear: 'M8.500 1.500h7v7h7v7h-7v7h-7v-7h-7v-7h7z', square: 'M3 3h18v18H3z', fang: 'M1.500 3h21L12 22.500z', spiral: 'M2.500 2.500h19L14.500 12l7 9.500h-19l7-9.500z',
  };

  AD.BIOMES = {
    terra: { name: 'Terranisch', cap: 1000, cryo: 2, ti: 3, ae: 0, xe: 0 }, ice: { name: 'Eiswelt', cap: 420, cryo: 12, ti: 2, ae: 0, xe: 0 }, volcano: { name: 'Vulkanwelt', cap: 340, cryo: 0, ti: 9, ae: 0, xe: 1 },
    gas: { name: 'Gasriese', cap: 240, cryo: 18, ti: 0, ae: 0, xe: 0 }, belt: { name: 'Asteroidengürtel', cap: 110, cryo: 0, ti: 15, ae: 0, xe: 1 }, rock: { name: 'Felswelt', cap: 260, cryo: 1, ti: 7, ae: 0, xe: 0 },
  };
  AD.PRESETS = { classic: { name: 'Klassik', tip: 'Ausgewogene Wirtschaft', ecoMult: 1, storms: 1 }, blitz: { name: 'Blitz-Abend', tip: 'Viel Rohstoff, schnelle Schiffe', ecoMult: 1.8, warpScale: 22, storms: 1 }, survival: { name: 'Raue Zone', tip: 'Knappe Mittel, viele Stürme', ecoMult: .85, warpScale: 17, storms: 2.4 } };
  AD.VICTORY = {
    extinction: { name: 'Auslöschung', tip: 'Der letzte Spieler mit mindestens einer Kolonie gewinnt. Bei den Asche-Nomaden zählt auch das Weltenschiff.' },
    homeworlds: { name: 'Heimatwelten-Eroberung', tip: 'Erobere oder zerstöre alle gegnerischen Heimatwelten und halte deine eigene. Bei den Asche-Nomaden zählt das Weltenschiff.' },
    dominance: { name: 'Vorherrschaft (65 %)', tip: 'Kontrolliere allein 65 % aller Systeme. Gut für große Karten.' },
  };
  // Ausbau je Welt. Kosten steigen pro Stufe um 30 %; Bauplätze wachsen mit der Bevölkerung.
  AD.BUILDINGS = {
    mine: { name: 'Minen', max: 8, cost: { cr: 70, ti: 10 }, tip: 'Je Stufe 15 % mehr Titan-Erz, Aether-Kristall und Xenon-Legierung.' },
    fab: { name: 'Fabriken', max: 8, cost: { cr: 110, ti: 25 }, tip: 'Je Stufe 8 % mehr Credits. Eine Sternenbasis baut je Stufe 12 % schneller.' },
    raf: { name: 'Cryo-Raffinerie', max: 8, cost: { cr: 80, ti: 20 }, tip: 'Je Stufe 2 Cryo-Fuel plus 12 % und 150 Einheiten mehr Lagerplatz.' },
    def: { name: 'Abwehrgeschütze', max: 10, cost: { cr: 70, ti: 20 }, tip: 'Feuern im Gefecht selbstständig auf feindliche Schiffe im Orbit.' },
    shd: { name: 'Planetenschild', max: 5, cost: { cr: 140, ti: 30, xe: 12 }, tip: 'Fängt Bombardement ab und lädt sich jede Runde teilweise wieder auf.' },
  };
  AD.BUILDING_KEYS = Object.keys(AD.BUILDINGS);
  AD.GOVERNORS = { cr: { name: 'Wirtschaft', tip: 'Baut Fabriken, danach Raffinerien.', order: ['fab', 'fab', 'raf', 'def'] }, cryo: { name: 'Treibstoff', tip: 'Baut Raffinerien, danach Fabriken.', order: ['raf', 'raf', 'fab', 'def'] }, yard: { name: 'Werft', tip: 'Baut Minen und Fabriken. Eine Sternenbasis baut selbstständig Schiffe.', order: ['mine', 'fab', 'mine', 'def'] }, def: { name: 'Verteidigung', tip: 'Baut Geschütze und Schilde.', order: ['def', 'shd', 'def', 'fab'] } };
  AD.COSTS = { colony: { cr: 60 }, starbase: { cr: 520, ti: 160 }, mine: { cr: 40, ti: 40 } };

  AD.baseConfig = (preset = 'classic') => {
    const p = AD.PRESETS[preset] || AD.PRESETS.classic;
    return {
      ecoMult: p.ecoMult, warpScale: p.warpScale || 19, sensorRange: 260, combatRange: 42, bombard: 1, garrison: 1, mineDamage: 45, dominance: .65, pointsTurn: 120,
      ab: Object.fromEntries(AD.FACTION_KEYS.map(f => { const a = AD.FACTIONS[f].ab; return [f, { cr: a.cr, cryo: a.cryo, cd: a.cd, power: a.power }]; })),
    };
  };
})();

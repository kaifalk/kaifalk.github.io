# AETHER DRIFT 2027

Eigenständiges WeGo-Strategiespiel von Kai-Alexander Falk (KAF-Studios).

Zehn Völker kämpfen um eine Galaxie. Alle Reiche planen gleichzeitig, danach spielt ein 3D-Replay die Runde ab.

## Starten

`index.html` doppelklicken. Es gibt keine Installation und keinen Server.

- Browser: aktuelles Chrome, Edge oder Firefox mit WebGL 2
- Einzelspieler läuft ohne Internet
- Der Spielstand wird nach jeder Runde automatisch im Browser gespeichert

Alle Dateien müssen zusammen im selben Ordner bleiben.

## So läuft eine Runde

1. Tarnung und Spezialfähigkeiten
2. Alle Schiffe fliegen
3. Ionenstürme und Minen wirken
4. Gefechte und Bombardement
5. Kolonien, Landungen, Fundstücke
6. Einnahmen, Ausbau, neue Schiffe

**Eine Welt erobern:** Kampfschiffe in den Orbit bringen, bombardieren, bis Schild und Geschütze gefallen sind, dann Frachter mit Truppen landen lassen.

## Siegbedingungen

| Bedingung | Ziel |
| --- | --- |
| Auslöschung (Standard) | Als letztes Reich mindestens eine Kolonie besitzen |
| Heimatwelten-Eroberung | Alle gegnerischen Heimatwelten erobern oder zerstören und die eigene halten |
| Vorherrschaft | 65 % aller Systeme allein kontrollieren |

Bei den Asche-Nomaden zählt das Weltenschiff als Heimat.

## Steuerung

| Eingabe | Wirkung |
| --- | --- |
| Linksklick | Auswählen, mit ausgewähltem Schiff: Kurs setzen |
| Umschalt + Klick | Weitere Schiffe zur Auswahl nehmen |
| Doppelklick auf ein Schiff | Alle eigenen Schiffe an diesem Ort |
| Ziehen / rechte Maustaste / Mausrad | Verschieben / drehen / zoomen |
| Leertaste | Runde beenden, Replay überspringen |
| Tab | Nächstes untätiges Schiff |
| Strg + 1–9, 1–9 | Flotte speichern, Flotte auswählen |
| M | Übersichtskarte groß oder klein |
| D | Diplomatie |
| Pos1 | Zur Heimat |
| W A S D, Pfeile, Q E, + − | Karte bewegen, drehen, zoomen |
| N | Ton an oder aus |
| H oder ? | Hilfe |
| F9 | Balance- und Telemetrie-Panel |
| Esc | Zurück, schließen, Auswahl aufheben |

## Völker

| Volk | Schwerpunkt | Fähigkeit |
| --- | --- | --- |
| Solare Koalition | Allrounder, Wirtschaft | Siedlungsprogramm |
| Vesper-Direktorat | Tarnung, Spionage | Phasen-Signaturmaske |
| Valkyr-Armada | Schwere Flotte, Schilde | Schildwall |
| Khyber-Schwarm | Biologisch, Schwarm | Orbitale Quarantäne-Sonde |
| Aurelianische Gilde | Handel, Söldner | Söldner-Ruf |
| Chrono-Konklave | Wissenschaft, Raum-Zeit | Phasensprung |
| Asche-Nomaden | Mobiles Weltenschiff | Tiefenförderung |
| Null-Kollektiv | Synthetisch, E-War | E-War-Störfeld |
| Corsaren von Nyx | Piraten, Kaperfahrt | Enterkommando |
| Vortex-Wächter | Defensiv, Terrain | Ionen-Anomalie |

## Galaxiegröße

| Spieler | Seitenlänge (Ausgewogen) | Systeme |
| --- | --- | --- |
| 2–3 | 2.400 | 49–64 |
| 4–6 | 3.600 | 89–127 |
| 7–10 | 5.000 | 155–216 |

„Kompakt“ verkürzt alle Wege auf das 0,8-Fache, „Weitläufig“ verlängert sie auf das 1,35-Fache. Derselbe Seed erzeugt immer dieselbe Galaxie.

## Mehrspieler

- **Raum mit Code:** Spiel mit mehreren Menschen starten, „Mehrspieler“ öffnen, Raum eröffnen und den Code `AETHER-XXXX` weitergeben. Die Verbindung läuft direkt zwischen den Browsern. Für die Vermittlung ist Internet nötig.
- **Zug-Code:** Spielstand als Text oder Datei verschicken und beim Mitspieler einlesen.
- **Ein Gerät:** Bis zu vier Menschen geben das Gerät nach ihrem Zug weiter.

Ein Zug-Code enthält den ganzen Spielstand. Spiele damit nur mit Leuten, denen du vertraust.

Ein eigener Vermittlungsserver lässt sich vor den übrigen Skripten in `index.html` eintragen:

```html
<script>window.AETHER_PEER = { host: 'peer.example.org', port: 443, path: '/', secure: true };</script>
```

## Dateien

| Datei | Inhalt |
| --- | --- |
| `index.html`, `style.css` | Oberfläche |
| `js/config.js` | Völker, Schiffsklassen, Balance-Werte |
| `js/galaxy.js` | Zufallsgenerator, Galaxie, Fundstücke |
| `js/engine.js` | Regeln, Rundenauflösung, Computergegner |
| `js/core3d.js` | Renderer, Nachbearbeitung, Himmel |
| `js/ships3d.js`, `js/planets3d.js`, `js/effects3d.js` | Schiffe, Planeten, Karte und Effekte |
| `js/renderer3d.js` | Kamera, Szene, Replay |
| `js/audio.js` | Musik und Klänge, zur Laufzeit erzeugt |
| `js/net.js` | Mehrspieler und Zug-Codes |
| `js/tutorial.js`, `js/ui.js` | Tutorial, Hilfe, Menü und HUD |
| `js/vendor/`, `fonts/` | Bibliotheken und Schriften, lokal beigelegt |

Balance-Werte lassen sich dauerhaft in `js/config.js` ändern, für ein laufendes Spiel mit F9.

## Wenn etwas nicht läuft

- **„3D-Grafik nicht verfügbar“:** Hardwarebeschleunigung im Browser einschalten und den Grafiktreiber aktualisieren.
- **Ruckeln:** In den Einstellungen die Grafik auf „Standard“ stellen.
- **Spielstand weg:** Privates Surfen und das Löschen von Browserdaten entfernen ihn. Ein Zug-Code dient als Sicherung.

## Rechte

© 2027 Kai-Alexander Falk (KAF-Studios). Hinweise zu beigelegten Bibliotheken und Schriften stehen in `THIRD_PARTY_NOTICES.txt`.

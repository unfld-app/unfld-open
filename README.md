# UNFLD offen: Was mit deinem Foto und deinem Standort passiert

UNFLD ist ein kostenloser Alpha-Test. Dein Foto verlässt das Handy nicht. Dein Standort geht nur an einen fremden Dienst, wenn du das selbst einschaltest. Hier steht der Code dazu, damit du nicht glauben musst, was wir sagen.

*English summary below.*

## Dein Foto

Bei Foto-Challenges zu einem Ort vergleicht eine KI in deinem Browser das Bild mit einem Vorbild. „Der perfekte Blick“ ist ein freies Foto ohne Bewertung. In beiden Fällen bleibt das Foto auf dem Gerät. Behältst du es, liegt es im Speicher deines Browsers. Code: [`app/lens.js`](app/lens.js) und `pickPhoto`, `rateFile`, `keepPhoto` in [`app/auszug.js`](app/auszug.js).

**Früher gab es eine KI-Jury**, die Fotos nach Zustimmung an OpenAI schickte. Seit Januar 2027 ist sie abgeschaltet. OpenAI bewahrt solche Anfragen nach eigenen Angaben [bis zu 30 Tage](https://developers.openai.com/api/docs/guides/your-data) in Protokollen gegen Missbrauch auf, in einzelnen Fällen länger. Unter [jury.unfld.app](https://jury.unfld.app/) antwortet nur noch eine Absage für ältere Fassungen der App, ein Foto liest sie nicht: [`worker/worker.js`](worker/worker.js). Der frühere Code steht im Verlauf dieses Repositorys.

## Dein Standort

1. **Dein Browser fragt dich**, bevor die App den Standort bekommt. Die App benutzt ihn für Entfernung und Richtung und speichert ihn nicht. Code: `position`, `startTrip` und `persist` in [`app/auszug.js`](app/auszug.js).
2. **Den Weg berechnet** ein Dienst des FOSSGIS e.V. auf Basis von OpenStreetMap, aber nur mit eingeschaltetem Schalter ([`app/consent.js`](app/consent.js)): zu Fuß `routing.openstreetmap.de`, mit dem Rad `valhalla1.openstreetmap.de`. Er bekommt von deinem Browser direkt deinen Standort auf etwa einen Meter genau, dein Ziel und deine IP-Adresse. Weichst du mehr als 50 Meter ab, schickt die App den Standort erneut, höchstens alle 20 Sekunden. Unser Server ist nicht beteiligt. Code: [`app/directions.js`](app/directions.js) und `routeTrip`, `moved` in [`app/auszug.js`](app/auszug.js).
3. **Der Dienst für Fußwege [protokolliert Anfragen](https://routing.openstreetmap.de/about.html).** Beim Dienst für Radwege gehen wir davon aus und haben bei den Betreuern nachgefragt. Wie lange, wissen wir nicht.
4. **Die Karte** kommt von OpenFreeMap. Sie bekommt keine Koordinaten von uns, sieht aber, welchen Ausschnitt du lädst. Nutzt du deinen Standort, ist das deine Umgebung.

## Läuft wirklich dieser Code?

**In der App: Das kannst du selbst nachprüfen.** Ein Browser führt aus, was er lädt, und unsere Dateien sind unverändert lesbar. `node werkzeuge/pruefen.mjs` vergleicht die von www.unfld.app mit denen hier. Derselbe Vergleich läuft jeden Tag automatisch, zu sehen unter „Actions“.

**Bei der Absage unter jury.unfld.app: Das geht nur teilweise.** Sie nennt den Stand, aus dem sie kommt, aber das ist ihre eigene Angabe. Die App fragt dort nicht mehr an.

## Mitlesen, melden

Fehler oder Fragen gern an service@unfld.app. Schlüssel und Passwörter stehen nicht in diesem Repository. Wer hier etwas vorschlägt, bekommt darauf keinen Zugriff.

## In English

UNFLD is a free alpha test. Your photo never leaves your phone. Your location only goes to another service if you switch that on.

- **Photo:** in photo challenges at places, an AI in your browser compares the picture with an example. “The perfect view” is a free photo without a rating. The photo stays on your device ([`app/lens.js`](app/lens.js)). An earlier AI jury that sent photos to OpenAI, with consent, has been switched off since January 2027. OpenAI says it keeps abuse monitoring logs for up to 30 days, longer in some cases.
- **Location:** your browser sends your location and destination straight to the routing services of FOSSGIS e.V.: `routing.openstreetmap.de` on foot, `valhalla1.openstreetmap.de` by bike. The first logs requests, and we assume the second does too. We do not know for how long.
- **Is this the code that runs?** For the app you can check it yourself with `node werkzeuge/pruefen.mjs`. The address jury.unfld.app only answers that the jury is switched off.

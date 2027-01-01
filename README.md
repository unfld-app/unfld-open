# UNFLD offen: Was mit deinem Foto und deinem Standort passiert

UNFLD ist ein kostenloser Alpha-Test. Zwei Funktionen schicken etwas an fremde Dienste, und beide sind aus, bis du sie selbst einschaltest. Hier steht der Code dazu, damit du nicht glauben musst, was wir sagen.

*English summary below.*

## Dein Foto

Bei Foto-Challenges zu einem Ort vergleicht dein Handy das Bild selbst mit einem Vorbild. Das Foto bleibt dabei auf dem Gerät, auch wenn die KI-Jury aus ist. Code: [`app/lens.js`](app/lens.js). Nur bei den übrigen Foto-Challenges kannst du die KI-Jury fragen, und dann geht das Foto diesen Weg:

```
Handy  →  Cloudflare Worker (jury.unfld.app)  →  OpenAI
          prüft, ergänzt Aufgabe und Schlüssel
       ←  Punkte und ein Satz  ←
```

1. **Auf deinem Handy** zeichnet die App das Foto neu, höchstens 960 Pixel lang. Dabei verschwinden Aufnahmeort und alle anderen Metadaten. Erst wenn du auf „Von der KI-Jury bewerten lassen“ tippst, geht es los. Vorher bestätigst du beim Einschalten, dass du mindestens 16 bist und keine erkennbaren Personen fotografierst, auch nicht dich selbst. Code: [`app/jury.js`](app/jury.js), Zustimmung und Knopf: [`app/auszug.js`](app/auszug.js).
2. **Unser Worker bei Cloudflare** nimmt Foto, Nummer der Challenge und Sprache an. Er prüft, ob es ein JPEG ist, holt den Text der Aufgabe, hängt unseren Prompt und den geheimen Schlüssel an und fragt OpenAI. Das Modell vergibt keine Punkte, es beantwortet feste Fragen zum Foto, und der Worker rechnet daraus die Punkte. Dein Foto geht dafür zweimal gleichzeitig an OpenAI: einmal mit den Fragen zur Aufgabe und einmal nur mit der Frage, ob Menschen zu sehen sind. Das Modell antwortet jeweils dreimal. Meldet OpenAI eine Störung, wiederholt der Worker den betroffenen Aufruf einmal. Er schreibt das Foto nirgends hin und hat Protokolle abgeschaltet. Code: [`worker/worker.js`](worker/worker.js), Prompt: [`worker/prompt.js`](worker/prompt.js), Einstellungen: [`worker/wrangler.toml`](worker/wrangler.toml).
3. **Unser eigener Server** bekommt das Foto nie zu sehen. Die App unter [www.unfld.app](https://www.unfld.app/) kommt von Cloudflare. Von unserem Server holt der Worker nur die Liste der Aufgaben.

Was der Worker sich merkt: das Datum und wie viele Fotos heute bewertet wurden, für alle zusammen. Damit niemand den Dienst überlastet, zählt Cloudflare außerdem kurz mit, wie viele Fotos von einer IP-Adresse kommen. Cloudflare betreibt die Technik dazwischen und verarbeitet deshalb Foto und IP-Adresse auf dem Weg.

Erkennt die KI trotzdem eine Person, gibt es keine Punkte und einen Hinweis. Das Foto war dann schon bei OpenAI, denn erst dort fällt es auf.

### Was OpenAI zusagt und was nicht

Das sagt OpenAI, nicht wir. Gelesen am 30.12.2026, die Seiten selbst nennen kein Datum.

| Frage | Zusage | Einschränkung |
| --- | --- | --- |
| Wird mit dem Foto trainiert? | Nein, [Daten aus der API werden nicht zum Training benutzt](https://developers.openai.com/api/docs/guides/your-data). | Es sei denn, der Betreiber stimmt ausdrücklich zu. Das haben wir nicht vor. |
| Wie lange bleibt es? | [Bis zu 30 Tage](https://developers.openai.com/api/docs/guides/your-data) in Protokollen gegen Missbrauch. | Länger, wenn ein Gesetz es verlangt oder es zum Schutz nötig ist. Eine Löschung nach 30 Tagen ist also nicht in jedem Fall zugesagt. |
| Schaut jemand hin? | Bilder werden [automatisch auf Darstellungen von Kindesmissbrauch geprüft](https://developers.openai.com/api/docs/guides/your-data). | Schlägt die Prüfung an, bleibt das Bild gespeichert und Menschen sehen es sich an. |
| Wo wird es verarbeitet? | Eine [Verarbeitung nur in Europa](https://developers.openai.com/api/docs/guides/data-residency) gibt es, sie muss für Bilder eigens genehmigt werden. | Wir nutzen sie nicht. Rechne damit, dass dein Foto in den USA verarbeitet wird. |
| Dürfen Kinder mitmachen? | OpenAI verlangt [für Kinder unter 13 oder unter dem Alter der digitalen Einwilligung](https://developers.openai.com/api/docs/guides/safety-checks/under-18-api-guidance), dass gar nichts gespeichert wird. | Das haben wir nicht. Deshalb gilt die Jury ab 16 und ist im Kids-Modus aus. Du bestätigst dein Alter, prüfen können wir es nicht. |

`store: false` im Code heißt: OpenAI legt die Antwort nicht zum späteren Abruf ab. Die 30 Tage oben gelten trotzdem.

## Dein Standort

1. **Dein Browser fragt dich**, bevor die App den Standort bekommt. Die App benutzt ihn für Entfernung und Richtung und speichert ihn nicht. Code: `position`, `startTrip` und `persist` in [`app/auszug.js`](app/auszug.js).
2. **Den Weg berechnet** ein Dienst des FOSSGIS e.V. auf Basis von OpenStreetMap, aber nur mit eingeschaltetem Schalter: zu Fuß `routing.openstreetmap.de`, mit dem Rad `valhalla1.openstreetmap.de`. Er bekommt von deinem Browser direkt deinen Standort auf etwa einen Meter genau, dein Ziel und deine IP-Adresse. Weichst du mehr als 50 Meter ab, schickt die App den Standort erneut, höchstens alle 20 Sekunden. Unser Server ist nicht beteiligt. Code: [`app/directions.js`](app/directions.js) und `routeTrip`, `moved` in [`app/auszug.js`](app/auszug.js).
3. **Der Dienst für Fußwege [protokolliert Anfragen](https://routing.openstreetmap.de/about.html).** Beim Dienst für Radwege gehen wir davon aus und haben bei den Betreuern nachgefragt. Wie lange, wissen wir nicht.
4. **Die Karte** kommt von OpenFreeMap. Sie bekommt keine Koordinaten von uns, sieht aber, welchen Ausschnitt du lädst. Nutzt du deinen Standort, ist das deine Umgebung.

## Läuft wirklich dieser Code?

**In der App: Das kannst du selbst nachprüfen.** Ein Browser führt aus, was er lädt, und unsere Dateien sind unverändert lesbar. `node werkzeuge/pruefen.mjs` vergleicht die von www.unfld.app mit denen hier. Derselbe Vergleich läuft jeden Tag automatisch, zu sehen unter „Actions“.

**Beim Worker: Das geht nur teilweise.** Seit dem 31.12.2026 liefern wir ihn aus dem Zweig `main` hier aus, das Protokoll dazu ist öffentlich. Unter [jury.unfld.app](https://jury.unfld.app/) nennt er den Stand, aus dem er kommt. Diese Angabe macht er aber selbst. Wer Zugang zu unserem Cloudflare-Konto hat, könnte theoretisch etwas anderes hochladen, und das könntest du von außen nicht sehen. Wenn dir das nicht reicht, lass den Schalter aus. Alle Challenges zählen auch ohne Bewertung.

## Mitlesen, melden

Fehler oder Fragen gern an service@unfld.app. Schlüssel und Passwörter stehen nicht in diesem Repository. Wer hier etwas vorschlägt, bekommt darauf keinen Zugriff.

## In English

UNFLD is a free alpha test. Two features send data to other services, and both stay off until you switch them on.

- **Photo comparison:** in photo challenges at places, your phone compares the picture with an example itself. The photo stays on your device ([`app/lens.js`](app/lens.js)).
- **Photo for the AI jury:** in the other photo challenges, your phone redraws the photo (960 px at most, no metadata) and sends it to our Cloudflare Worker, which adds the task and the secret key, asks OpenAI fixed questions about it and works out the score from the answers. It is sent twice at the same time, once for the task and once only to ask whether people are visible. If OpenAI reports an outage, the affected request is repeated once. The Worker does not store or log the photo, and our own server never receives it. OpenAI says it does not train on API data and keeps abuse monitoring logs for up to 30 days, longer in some cases.
- **Location:** your browser sends your location and destination straight to the routing services of FOSSGIS e.V.: `routing.openstreetmap.de` on foot, `valhalla1.openstreetmap.de` by bike. The first logs requests, and we assume the second does too. We do not know for how long.
- **Is this the code that runs?** For the app you can check it yourself with `node werkzeuge/pruefen.mjs`. The Worker is deployed from this repository and reports its commit, but that is its own statement and not proof.

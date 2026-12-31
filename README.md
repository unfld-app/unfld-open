# UNFLD offen: Was mit deinem Foto und deinem Standort passiert

UNFLD ist ein kostenloser Alpha-Test. Zwei Funktionen schicken etwas an fremde Dienste, und beide sind aus, bis du sie selbst einschaltest. Hier steht der Code dazu, damit du nicht glauben musst, was wir sagen.

*English summary below.*

## Dein Foto

```
Handy  →  Cloudflare Worker (jury.unfld.app)  →  OpenAI
          prüft, ergänzt Aufgabe und Schlüssel
       ←  Punkte und ein Satz  ←
```

1. **Auf deinem Handy** zeichnet die App das Foto neu, höchstens 960 Pixel lang. Dabei verschwinden Aufnahmeort und alle anderen Metadaten. Erst wenn du auf „Von der KI-Jury bewerten lassen“ tippst, geht es los. Vorher bestätigst du beim Einschalten, dass du mindestens 16 bist und keine erkennbaren Personen fotografierst, auch nicht dich selbst. Code: [`app/jury.js`](app/jury.js), Zustimmung und Knopf: [`app/auszug.js`](app/auszug.js).
2. **Unser Worker bei Cloudflare** nimmt Foto, Nummer der Challenge und Sprache an. Er prüft, ob es ein JPEG ist, holt den Text der Aufgabe, hängt unseren Prompt und den geheimen Schlüssel an und fragt OpenAI. Das Modell vergibt keine Punkte, es beantwortet feste Fragen zum Foto, und der Worker rechnet daraus die Punkte. Dein Foto geht dafür einmal an OpenAI, das Modell antwortet dreimal darauf. Nur wenn OpenAI eine Störung meldet, schickt der Worker es ein zweites Mal. Er schreibt das Foto nirgends hin und hat Protokolle abgeschaltet. Code: [`worker/worker.js`](worker/worker.js), Prompt: [`worker/prompt.js`](worker/prompt.js), Einstellungen: [`worker/wrangler.toml`](worker/wrangler.toml).
3. **Unser eigener Server** bekommt das Foto nie zu sehen. Er liefert nur die App und die Liste der Aufgaben aus.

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
2. **Den Weg berechnet** ein Dienst des FOSSGIS e.V. auf Basis von OpenStreetMap, aber nur mit eingeschaltetem Schalter. Er bekommt von deinem Browser direkt deinen Standort auf etwa einen Meter genau, dein Ziel und deine IP-Adresse. Weichst du mehr als 50 Meter ab, schickt die App den Standort erneut, höchstens alle 20 Sekunden. Unser Server ist nicht beteiligt. Code: [`app/directions.js`](app/directions.js) und `routeTrip`, `moved` in [`app/auszug.js`](app/auszug.js).
3. **Der Dienst [protokolliert Anfragen](https://routing.openstreetmap.de/about.html).** Wie lange, wissen wir nicht.
4. **Die Karte** kommt von OpenFreeMap. Sie bekommt keine Koordinaten von uns, sieht aber, welchen Ausschnitt du lädst. Nutzt du deinen Standort, ist das deine Umgebung.

## Läuft wirklich dieser Code?

**In der App: Das kannst du selbst nachprüfen.** Ein Browser führt aus, was er lädt, und unsere Dateien sind unverändert lesbar. `node werkzeuge/pruefen.mjs` vergleicht sie mit denen hier. Künftig läuft derselbe Vergleich jeden Tag automatisch, zu sehen unter „Actions“.

**Beim Worker: Das geht nur teilweise.**

> **Stand 31.12.2026: noch nicht umgestellt.** Der laufende Worker wird noch aus einem internen Repository ausgeliefert. Prüfung des Fotos, Prompt und Weitergabe an OpenAI sind dort gleich. Hier ist nur neu, dass er seinen Stand anzeigt. Bis zur Umstellung meldet der Vergleich beim Worker deshalb „ANDERS“.

Nach der Umstellung wird er nur noch aus dem Zweig `main` hier ausgeliefert, mit öffentlichem Protokoll. Unter [jury.unfld.app](https://jury.unfld.app/) nennt er dann den Stand, aus dem er kommt. Diese Angabe macht er aber selbst. Wer Zugang zu unserem Cloudflare-Konto hat, könnte theoretisch etwas anderes hochladen, und das könntest du von außen nicht sehen. Wenn dir das nicht reicht, lass den Schalter aus. Alle Challenges zählen auch ohne Bewertung.

## Mitlesen, melden

Fehler oder Fragen gern an service@unfld.app. Schlüssel und Passwörter stehen nicht in diesem Repository. Wer hier etwas vorschlägt, bekommt darauf keinen Zugriff.

## In English

UNFLD is a free alpha test. Two features send data to other services, and both stay off until you switch them on.

- **Photo:** your phone redraws the photo (960 px at most, no metadata) and sends it to our Cloudflare Worker, which adds the task and the secret key, asks OpenAI fixed questions about it and works out the score from the answers. It is sent once, or a second time if OpenAI reports an outage. The Worker does not store or log the photo, and our own server never receives it. OpenAI says it does not train on API data and keeps abuse monitoring logs for up to 30 days, longer in some cases.
- **Location:** your browser sends your location and destination straight to the routing service of FOSSGIS e.V., which logs requests. We do not know for how long.
- **Is this the code that runs?** For the app you can check it yourself with `node werkzeuge/pruefen.mjs`. The Worker is not deployed from this repository yet (as of 31 December 2026). Once it is, it will report its commit, but that is its own statement and not proof.

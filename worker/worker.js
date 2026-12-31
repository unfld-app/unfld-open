// Foto-Jury der UNFLD-App: nimmt ein Foto entgegen, lässt es von OpenAI bewerten und vergisst es.
// Das Foto berührt keinen eigenen Server und keine Datenbank. Dieser Worker schreibt keine Protokolle.
//
// Der Aufruf braucht keinen Schlüssel, weil die App öffentlich im Browser läuft. Damit daraus kein offener
// Zugang zum Modell wird, schickt die App nur Challenge-ID, Sprache und JPEG, nie einen Prompt.
// Szene und Auftrag holt der Worker aus der veröffentlichten App (jury.json).
import { FORMAT, PEOPLE, PEOPLE_FORMAT, points, prompt } from './prompt.js'

const MAX_BODY = 1_500_000 // Base64, rund 1 MB JPEG
const KEEP_BRIEFS = 600_000

export default {
  async fetch(request, env) {
    const [first] = origins(env), from = request.headers.get('Origin')
    const cors = { 'Access-Control-Allow-Origin': origins(env).includes(from) ? from : first, 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' }
    // Im Browser geöffnet zeigt die Adresse, welcher Stand aus dem öffentlichen Repository gerade läuft.
    if (request.method === 'GET') return Response.json({ dienst: 'UNFLD Foto-Jury', stand: env.STAND, quelltext: env.QUELLTEXT + '/tree/' + env.STAND + '/worker' }, { headers: { 'Cache-Control': 'no-store' } })
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    const { status = 200, ...body } = await judge(request, env).catch(() => ({ status: 502, error: 'Bewertung fehlgeschlagen' }))
    return Response.json(body, { status, headers: { ...cors, 'Cache-Control': 'no-store' } })
  }
}

// Adressen, unter denen die App läuft, durch Leerzeichen getrennt.
const origins = env => env.ORIGINS.split(' ')

async function judge(request, env) {
  if (request.method !== 'POST') return { status: 405, error: 'Nur POST' }
  if (!origins(env).includes(request.headers.get('Origin'))) return { status: 403, error: 'Nur aus der UNFLD-App' }
  if (Number(request.headers.get('Content-Length')) > MAX_BODY) return { status: 413, error: 'Foto zu groß' }
  const { success } = await env.PER_MINUTE.limit({ key: request.headers.get('CF-Connecting-IP') || '-' })
  if (!success) return { status: 429, error: 'Zu viele Fotos in kurzer Zeit' }

  const text = await request.text()
  if (text.length > MAX_BODY) return { status: 413, error: 'Foto zu groß' }
  let input
  try { input = JSON.parse(text) } catch { return { status: 400, error: 'Kein JSON' } }
  const { challenge, image, lang = 'de' } = input ?? {}
  if (typeof challenge !== 'string' || !/^[\w-]{1,160}$/.test(challenge) || !['de', 'en'].includes(lang)) return { status: 422, error: 'Angaben unvollständig' }
  // „/9j/“ sind in Base64 die ersten drei Bytes jedes JPEG.
  if (typeof image !== 'string' || !/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(image)) return { status: 400, error: 'Kein JPEG' }

  const brief = findBrief(await loadBriefs(env), challenge)
  if (!brief) return { status: 404, error: 'Unbekannte Challenge' }
  // Erst hier zählen: Ungültige Anfragen kosten nichts.
  const day = await env.DAY.get(env.DAY.idFromName('alle')).fetch('https://day/?limit=' + env.DAILY_LIMIT)
  if (!day.ok) return { status: 429, error: 'Tageslimit erreicht' }
  return score(brief, image, lang, env)
}

// Eigene Funktion, damit unsere Vergleichsmessung genau das misst, was die App bekommt.
export async function score(brief, image, lang, env) {
  // Zwei getrennte Fragen zum selben Foto, gleichzeitig gestellt: Wie gut trifft es den Auftrag? Und ist jemand zu sehen?
  const [verdicts, people] = await Promise.all([ask(prompt(brief, lang), FORMAT, image, env), ask(PEOPLE, PEOPLE_FORMAT, image, env)])
  // Ohne Antwort auf die zweite Frage gibt es keine Bewertung.
  const failed = [verdicts, people].find(answer => answer.error)
  if (failed) return failed
  // Hier genügt eine von drei Antworten: Lieber einmal zu oft ablehnen, als jemanden zu beschreiben.
  if (people.some(text => /"nah"/.test(text))) return nobody(lang)
  return middle(verdicts.map(text => { try { return parseVerdict(text, lang) } catch { return UNREADABLE } }))
}

// Liefert die Texte der drei Antworten oder {status, error}.
async function ask(text, format, image, env) {
  const send = () => fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + env.OPENAI_JURY_KEY, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({
      model: env.MODEL, reasoning_effort: 'none', max_completion_tokens: 1024, store: false, n: 3, response_format: format,
      messages: [{ role: 'user', content: [
        { type: 'text', text },
        { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + image } }
      ] }]
    })
  })
  let response = await send()
  // Eine Störung beim Anbieter dauert oft nur einen Moment.
  if (response.status >= 500) response = await send()
  // Nur der Status, nie der Text des Anbieters: Er kann Teile des Schlüssels enthalten.
  if (!response.ok) return { status: 502, error: 'Bewertung fehlgeschlagen (' + response.status + ')' }
  const texts = ((await response.json()).choices ?? []).map(choice => choice.message?.content ?? '')
  return texts.length ? texts : UNREADABLE
}

// Das Modell antwortet dreimal auf dasselbe Foto, es zählt die mittlere Antwort. So entscheidet kein Ausreißer.
// „Falsches Motiv“ (1 Punkt) zählt nur einstimmig: Das Modell erkennt richtige Orte manchmal nicht wieder.
export function middle(verdicts) {
  const good = verdicts.filter(v => !v.error), people = good.filter(v => v.people)
  if (!good.length) return UNREADABLE
  if (people.length * 2 > good.length) return people[0]
  const seen = good.filter(v => !v.people), right = seen.filter(v => v.score > 1), rest = (right.length ? right : seen).sort((a, b) => a.score - b.score)
  return rest[(rest.length - 1) >> 1]
}
const UNREADABLE = { status: 502, error: 'Bewertung nicht lesbar' }

const NO_PEOPLE = {
  de: 'Da ist jemand im Bild. Personen sind hier nicht erlaubt, deshalb gibt es keine Punkte. Versuch es gern noch einmal, nur mit dem Ort.',
  en: 'There is someone in the picture. People are not allowed here, so there are no points. Feel free to try again with just the place.'
}
const nobody = lang => ({ score: 0, reason: NO_PEOPLE[lang] || NO_PEOPLE.de, people: true })
export function parseVerdict(content, lang = 'de') {
  const data = JSON.parse(/\{[^]*\}/.exec(content || '')?.[0] ?? 'null')
  const score = points(data ?? {}), reason = String(data?.reason ?? '').trim()
  // Personen sind nicht erlaubt: keine Punkte, und der Text des Modells über das Foto geht nicht weiter.
  if (data?.people === 'nah') return nobody(lang)
  if (!Number.isFinite(score) || !reason) return UNREADABLE
  return { score, reason: reason.slice(0, 600) }
}

let briefs = { text: '', at: 0 }
// Schlägt das Erneuern fehl, gilt der letzte Stand weiter.
async function loadBriefs(env) {
  if (briefs.text && Date.now() - briefs.at < KEEP_BRIEFS) return briefs.text
  try {
    const response = await fetch(env.BRIEFS, { cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 600, '300-599': 0 } }, signal: AbortSignal.timeout(10_000) })
    if (!response.ok) throw Error()
    briefs = { text: await response.text(), at: Date.now() }
  } catch (error) { if (!briefs.text) throw error }
  return briefs.text
}

// Die Datei hat fast 4 MB. Ganz einlesen (JSON.parse) würde die Rechenzeit eines Workers sprengen, deshalb nur den
// einen Eintrag herausschneiden. „},"“ kann in einem JSON-Text nicht vorkommen, dort stünde „},\"“.
export function findBrief(text, id) {
  const key = JSON.stringify(id) + ':{', at = text.indexOf(key)
  if (at < 0) return null
  const start = at + key.length - 1, next = text.indexOf('},"', start)
  return JSON.parse(next < 0 ? text.slice(start, text.lastIndexOf('}')) : text.slice(start, next + 1))
}

// Zählt alle Bewertungen eines Tages (UTC) und deckelt so die Kosten. Speichert nur Datum und Anzahl.
export class DayCounter {
  constructor(state) { this.storage = state.storage }
  async fetch(request) {
    const today = new Date().toISOString().slice(0, 10), saved = await this.storage.get('day')
    const count = saved?.today === today ? saved.count : 0
    if (count >= Number(new URL(request.url).searchParams.get('limit'))) return new Response(null, { status: 429 })
    await this.storage.put('day', { today, count: count + 1 })
    return new Response(null, { status: 204 })
  }
}

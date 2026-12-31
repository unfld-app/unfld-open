import test from 'node:test'
import assert from 'node:assert/strict'
import worker, { DayCounter, findBrief, parseVerdict } from './worker.js'

const ORIGIN = 'https://dev.unfld.app', JPEG = '/9j/' + 'A'.repeat(200)
const BRIEFS = { 'x-s2': { scene: 'Dom "},{" {Florenz}', task: ['Fotografiere das Portal', 'Photograph the gate'] }, 'nur-de': { scene: 'Bar', task: ['Theke im Schatten', ''], motif: true } }

function setup({ reply = { score: 8, reason: 'Nice {arch}!' }, status = 200, limit = 2000, perMinute = 99 } = {}) {
  const asked = [], store = new Map()
  let left = perMinute
  const day = new DayCounter({ storage: { get: async k => store.get(k), put: async (k, v) => { store.set(k, v) } } })
  const env = {
    MODEL: 'gpt-6-luna', BRIEFS: 'https://app.test/jury.json', ORIGIN, DAILY_LIMIT: limit, OPENAI_JURY_KEY: 'sk-GEHEIM',
    PER_MINUTE: { limit: async () => ({ success: left-- > 0 }) },
    DAY: { idFromName: name => name, get: () => ({ fetch: url => day.fetch(new Request(url)) }) }
  }
  globalThis.fetch = async (url, init) => {
    if (url === env.BRIEFS) return new Response(JSON.stringify(BRIEFS))
    asked.push({ url, init, body: JSON.parse(init.body) })
    return status === 200 ? Response.json({ choices: [{ message: { content: '```json\n' + JSON.stringify(reply) + '\n```' } }] }) : new Response('{"error":{"message":"key sk-GEHEIM"}}', { status })
  }
  const post = async (body = {}, headers = {}) => {
    const response = await worker.fetch(new Request('https://jury.test/', { method: 'POST', headers: { Origin: ORIGIN, ...headers }, body: typeof body === 'string' ? body : JSON.stringify({ challenge: 'x-s2', image: JPEG, lang: 'en', ...body }) }), env)
    return { status: response.status, cors: response.headers.get('Access-Control-Allow-Origin'), text: await response.text() }
  }
  return { asked, env, post }
}

test('bewertet das Foto und legt bei OpenAI nichts ab', async () => {
  const { asked, post } = setup(), answer = await post()
  assert.deepEqual([answer.status, answer.cors, JSON.parse(answer.text)], [200, ORIGIN, { score: 8, reason: 'Nice {arch}!' }])
  const [{ url, body }] = asked, [text, photo] = body.messages[0].content
  assert.equal(url, 'https://api.openai.com/v1/chat/completions')
  assert.deepEqual([body.model, body.reasoning_effort, body.store], ['gpt-6-luna', 'none', false])
  assert.ok(text.text.includes('Photograph the gate') && text.text.includes('Answer in English') && !text.text.includes('Fotografiere das Portal') && !text.text.includes('Referenzbild'))
  assert.ok(text.text.includes(BRIEFS['x-s2'].scene) && text.text.includes('"score": <ganze Zahl 0-10>'))
  assert.equal(photo.image_url.url, 'data:image/jpeg;base64,' + JPEG)
})

test('deutscher Auftrag genügt, Bildbeschreibung gilt nur als Referenz', async () => {
  const { asked, post } = setup()
  assert.equal((await post({ challenge: 'nur-de' })).status, 200)
  assert.match(asked[0].body.messages[0].content[0].text, /Theke im Schatten[^]*Der Gast kennt nur den Ort[^]*Answer in English/)
})

test('weist alles andere ab, ohne das Modell zu fragen', async () => {
  const { asked, env, post } = setup()
  const status = async (...args) => (await post(...args)).status
  assert.equal(await status({ challenge: 'nope' }), 404)
  assert.equal(await status({ challenge: 'constructor' }), 404)
  assert.equal(await status({ challenge: 'x"y' }), 422)
  assert.equal(await status({ lang: 'xx' }), 422)
  assert.equal(await status({ image: 'R0lGODlh' + 'A'.repeat(99) }), 400)
  assert.equal(await status({ image: JPEG + '", "x' }), 400)
  assert.equal(await status('{'), 400)
  assert.equal(await status({ image: '/9j/' + 'A'.repeat(1_600_000) }), 413)
  assert.equal(await status({}, { Origin: 'https://fremd.test' }), 403)
  assert.equal((await worker.fetch(new Request('https://jury.test/', { method: 'PUT' }), env)).status, 405)
  assert.equal((await worker.fetch(new Request('https://jury.test/', { method: 'OPTIONS' }), env)).status, 204)
  assert.equal(asked.length, 0)
})

test('zeigt den laufenden Stand und verrät dabei nichts', async () => {
  const { env } = setup(), text = await (await worker.fetch(new Request('https://jury.test/'), { ...env, STAND: 'abc', QUELLTEXT: 'https://code.test' })).text()
  assert.equal(JSON.parse(text).quelltext, 'https://code.test/tree/abc/worker')
  assert.ok(!text.includes('GEHEIM'))
})

test('Grenzen je Minute und Tag', async () => {
  const minute = setup({ perMinute: 1 })
  assert.deepEqual([(await minute.post()).status, (await minute.post()).status], [200, 429])
  const day = setup({ limit: 2 })
  assert.deepEqual([(await day.post()).status, (await day.post()).status, (await day.post()).status], [200, 200, 429])
  assert.equal(day.asked.length, 2)
})

test('Fehler des Anbieters verraten nichts und niemand schreibt ins Protokoll', async t => {
  const logs = ['log', 'warn', 'error', 'info'].map(name => t.mock.method(console, name, () => {}))
  const answer = await setup({ status: 401 }).post()
  assert.equal(answer.status, 502)
  assert.ok(!answer.text.includes('GEHEIM') && answer.text.includes('401'))
  assert.equal((await setup({ reply: 'Tolles Foto!' }).post()).status, 502)
  await setup().post()
  assert.ok(logs.every(log => log.mock.callCount() === 0))
})

test('Personen im Bild: keine Punkte, nichts über die Person', async () => {
  const { asked, post } = setup({ reply: { people: true, score: 9, reason: 'Der Mann mit Hut' } }), answer = JSON.parse((await post()).text)
  assert.deepEqual([answer.score, answer.people, /Hut/.test(answer.reason), /People are not allowed/.test(answer.reason)], [0, true, false, true])
  assert.match(asked[0].body.messages[0].content[0].text, /Fotos mit Menschen sind in dieser App nicht erlaubt/)
  assert.equal('people' in parseVerdict('{"people": false, "score": 7, "reason": "a"}'), false)
})

test('Punkte bleiben zwischen 0 und 10', () => {
  assert.equal(parseVerdict('{"score": 11, "reason": "a"}').score, 10)
  assert.equal(parseVerdict('{"score": "7", "reason": "a"}').score, 7)
  assert.equal(parseVerdict('{"score": -2, "reason": "a"}').score, 0)
  assert.equal(parseVerdict('{"reason": "a"}').status, 502)
})

test('findet jeden Auftrag in der großen Datei', () => {
  const text = JSON.stringify(BRIEFS)
  for (const id in BRIEFS) assert.deepEqual(findBrief(text, id), BRIEFS[id])
  assert.equal(findBrief(text, 'x-s'), null)
})

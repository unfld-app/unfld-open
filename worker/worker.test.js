import test from 'node:test'
import assert from 'node:assert/strict'
import worker, { DayCounter, findBrief, middle, parseVerdict } from './worker.js'

const ORIGIN = 'https://dev.unfld.app', JPEG = '/9j/' + 'A'.repeat(200)
const BRIEFS = { 'x-s2': { scene: 'Dom "},{" {Florenz}', task: ['Fotografiere das Portal', 'Photograph the gate'] }, 'nur-de': { scene: 'Bar', task: ['Theke im Schatten', ''], motif: true } }

function setup({ reply = { match: 'ja', complete: 'fast', view: 'ja', reason: 'Nice {arch}!' }, status = 200, limit = 2000, perMinute = 99 } = {}) {
  const asked = [], store = new Map()
  let left = perMinute
  const day = new DayCounter({ storage: { get: async k => store.get(k), put: async (k, v) => { store.set(k, v) } } })
  const env = {
    MODEL: 'gpt-6-luna', BRIEFS: 'https://app.test/jury.json', ORIGINS: ORIGIN + ' https://unfld.app', DAILY_LIMIT: limit, OPENAI_JURY_KEY: 'sk-GEHEIM',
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
  assert.ok(text.text.includes(BRIEFS['x-s2'].scene) && text.text.includes('"match": ""'))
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

test('beide Adressen der App dürfen fragen, ähnliche nicht', async () => {
  const { env, post } = setup(), second = await post({}, { Origin: 'https://unfld.app' })
  assert.deepEqual([second.status, second.cors], [200, 'https://unfld.app'])
  for (const Origin of ['https://www.unfld.app', 'https://unfld.app.example.org', 'http://unfld.app', 'null', '']) assert.equal((await post({}, { Origin })).status, 403)
  const asked = await worker.fetch(new Request('https://jury.test/', { method: 'OPTIONS', headers: { Origin: 'https://unfld.app' } }), env)
  assert.deepEqual([asked.status, asked.headers.get('Access-Control-Allow-Origin')], [204, 'https://unfld.app'])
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
  assert.equal(day.asked.length, 4)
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

test('eine Störung beim Anbieter wird genau einmal wiederholt', async () => {
  const down = setup({ status: 503 })
  assert.deepEqual([(await down.post()).status, down.asked.length], [502, 4])
  const refused = setup({ status: 400 })
  assert.deepEqual([(await refused.post()).status, refused.asked.length], [502, 2])
})

test('eine einzige von drei Stimmen für eine Person genügt', async () => {
  const { post } = setup(), judge = globalThis.fetch
  let votes = ['klein', 'nah', 'keine']
  globalThis.fetch = async (url, init) => init?.body?.includes('"name":"people"') ? Response.json({ choices: votes.map(people => ({ message: { content: JSON.stringify({ people }) } })) }) : judge(url, init)
  assert.deepEqual([JSON.parse((await post()).text).score, JSON.parse((await post()).text).people], [0, true])
  votes = ['klein', 'klein', 'keine']
  assert.equal(JSON.parse((await post()).text).score, 8)
  votes = []
  assert.equal((await post()).status, 502)
})

test('Personen im Bild: keine Punkte, nichts über die Person', async () => {
  const { asked, post } = setup({ reply: { people: 'nah', score: 9, reason: 'Der Mann mit Hut' } }), answer = JSON.parse((await post()).text)
  assert.deepEqual([answer.score, answer.people, /Hut/.test(answer.reason), /People are not allowed/.test(answer.reason)], [0, true, false, true])
  assert.match(asked[0].body.messages[0].content[0].text, /Sind echte Menschen zu sehen/)
  assert.equal('people' in parseVerdict('{"people": "klein", "match": "ja", "reason": "a"}'), false)
})

test('der Code rechnet die Punkte: falsches Motiv unter fehlendem Detail unter geschafft', () => {
  const rate = (more = {}) => parseVerdict(JSON.stringify({ match: 'ja', detail: 'keins', complete: 'ja', view: 'ja', reason: 'a', ...more })).score
  assert.deepEqual([rate({ strong: true }), rate(), rate({ complete: 'fast', view: 'fast' }), rate({ complete: 'nein' }), rate({ complete: 'nein', view: 'nein' })], [10, 9, 7, 6, 4])
  assert.deepEqual([rate({ detail: 'deutlich' }), rate({ detail: 'fehlt' }), rate({ detail: 'fehlt', view: 'nein' }), rate({ match: 'nein' }), rate({ screen: true })], [9, 4, 3, 1, 1])
  // Punkte, die das Modell selbst nennt, zählen nicht.
  assert.equal(rate({ match: 'nein', score: 10 }), 1)
  for (const broken of ['{"score": 7, "reason": "a"}', '{"match": "ja"}', 'null', '']) assert.equal(parseVerdict(broken).status, 502)
})

test('die mittlere von drei Antworten zählt', () => {
  const v = score => ({ score, reason: 'r' + score }), person = { score: 0, reason: 'p', people: true }, bad = { status: 502, error: 'x' }
  assert.deepEqual([middle([v(9), v(3), v(8)]).reason, middle([v(9), bad, v(3)]).reason, middle([bad, bad, v(7)]).reason], ['r8', 'r3', 'r7'])
  assert.deepEqual([middle([person, person, v(9)]).people, middle([person, v(9), v(8)]).reason], [true, 'r8'])
  assert.deepEqual([middle([v(1), v(1), v(9)]).score, middle([v(1), v(1), v(1)]).score], [9, 1])
  assert.deepEqual([middle([bad, bad]).status, middle([]).status], [502, 502])
})

test('findet jeden Auftrag in der großen Datei', () => {
  const text = JSON.stringify(BRIEFS)
  for (const id in BRIEFS) assert.deepEqual(findBrief(text, id), BRIEFS[id])
  assert.equal(findBrief(text, 'x-s'), null)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import worker from './worker.js'
const env = { STAND: 'abc', QUELLTEXT: 'https://code.test' }, ask = (method, body) => worker.fetch(new Request('https://jury.test/', { method, body }), env)

test('sagt jedes Foto ab, ohne es zu lesen oder weiterzugeben', async t => {
  const sent = t.mock.method(globalThis, 'fetch', () => { throw Error('nichts senden') }), request = new Request('https://jury.test/', { method: 'POST', body: '{"image":"/9j/"}' })
  const answer = await worker.fetch(request, env)
  assert.deepEqual([answer.status, answer.headers.get('Access-Control-Allow-Origin'), request.bodyUsed, sent.mock.callCount()], [410, '*', false, 0])
  assert.equal((await ask('PUT', 'x')).status, 410)
  assert.equal((await ask('OPTIONS')).status, 204)
})

test('zeigt den laufenden Stand', async () => assert.equal((await (await ask('GET')).json()).quelltext, 'https://code.test/tree/abc/worker'))

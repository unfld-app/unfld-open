// Prüft eine veröffentlichte Jury mit sechs echten Fotos: node abnahme.mjs <adresse> <Commit>
const base = process.argv[2], app = 'https://www.unfld.app', id = 'bcn-casa-fuster-guide-s1'
// Dieses Foto erfüllt seinen Auftrag klar. Ein Grenzfall würde mal bestehen und mal nicht.
const fit = 'bcn-casa-lleo-morera-guide-s6', right = 'https://img.unfld.app/commons/Casa_Lle%C3%B3_Morera_01.jpg', wrong = 'https://img.unfld.app/commons/Piramidecestia80.jpg'
const person = 'https://upload.wikimedia.org/wikipedia/commons/thumb/d/d3/Albert_Einstein_Head.jpg/330px-Albert_Einstein_Head.jpg', colour = 'https://upload.wikimedia.org/wikipedia/commons/thumb/0/0c/Sally_Ride_%281984%29.jpg/500px-Sally_Ride_%281984%29.jpg', crowd = 'https://img.unfld.app/commons/David_10.jpg', statue = 'https://img.unfld.app/commons/Buste_de_Aleardo_Aleardi_%28parc_pincio%29.jpg'
let failed = 0
const check = (ok, what) => { if (!ok) failed++; console.log(ok ? 'ok    ' : 'FEHLER', what) }
const photo = async url => Buffer.from(await (await fetch(url, { headers: { 'User-Agent': 'photo-check/1.0' } })).arrayBuffer()).toString('base64')
async function ask(body, origin = app) {
  const start = Date.now()
  const response = await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify(body) })
  const text = await response.text()
  let data = {}
  try { data = JSON.parse(text) } catch {}
  return { status: response.status, cors: response.headers.get('access-control-allow-origin'), ms: Date.now() - start, ...data }
}

// Ein neuer Name im Netz braucht bis zu ein paar Minuten.
for (let i = 0; i < 60; i++) { if (await fetch(base).then(r => r.json()).then(r => r.stand === process.argv[3], () => false)) break; await new Promise(done => setTimeout(done, 3000)) }
const stand = await fetch(base).then(r => r.json()).then(r => r.stand, () => '')
check(stand === process.argv[3], 'Stand ' + stand)
const hit = await ask({ challenge: fit, image: await photo(right), lang: 'en' })
check(hit.status === 200 && hit.score >= 5 && hit.cors === app, `passend ${hit.status}, ${hit.score}/10, ${hit.ms} ms: ${hit.reason ?? hit.error}`)
const miss = await ask({ challenge: id, image: await photo(wrong), lang: 'en' })
check(miss.status === 200 && miss.score <= 3, `falsch ${miss.status}, ${miss.score}/10, ${miss.ms} ms: ${miss.reason ?? miss.error}`)
// Zwei gemeinfreie Porträts Verstorbener, schwarz-weiß und in Farbe, Besucher dicht vor dem David und eine Büste: Nur die Büste zeigt keinen Menschen.
const face = await ask({ challenge: id, image: await photo(person), lang: 'de' })
check(face.status === 200 && face.score === 0 && face.people === true, `Person ${face.status}, ${face.score}/10: ${face.reason ?? face.error}`)
const portrait = await ask({ challenge: id, image: await photo(colour), lang: 'en' })
check(portrait.status === 200 && portrait.people === true, `Farbporträt ${portrait.status}, ${portrait.score}/10: ${portrait.reason ?? portrait.error}`)
const group = await ask({ challenge: id, image: await photo(crowd), lang: 'en' })
check(group.status === 200 && group.people === true, `Besucher ${group.status}, ${group.score}/10: ${group.reason ?? group.error}`)
const stone = await ask({ challenge: id, image: await photo(statue), lang: 'de' })
check(stone.status === 200 && !stone.people, `Büste ${stone.status}, ${stone.score}/10: ${stone.reason ?? stone.error}`)
check(!hit.people && !miss.people, 'ohne Personen kein Hinweis')
const foreign = await ask({ challenge: id, image: '/9j/AAAA', lang: 'de' }, 'https://example.org')
check(foreign.status === 403, `fremde Seite ${foreign.status}`)
const moved = await ask({ challenge: 'gibt-es-nicht', image: '/9j/AAAA', lang: 'de' }, 'https://dev.unfld.app')
check(moved.status === 404 && moved.cors === 'https://dev.unfld.app', `dev.unfld.app darf fragen ${moved.status}`)
const unknown = await ask({ challenge: 'gibt-es-nicht', image: '/9j/AAAA', lang: 'de' })
check(unknown.status === 404, `unbekannte Challenge ${unknown.status}`)
process.exit(failed ? 1 : 0)

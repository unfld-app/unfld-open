// Prüft, dass die Jury abgeschaltet ist: node abnahme.mjs <adresse> <Commit>
const [base, commit] = process.argv.slice(2)
// Ein neuer Stand braucht bis zu ein paar Minuten.
for (let i = 0; i < 60; i++) { if (await fetch(base).then(r => r.json()).then(r => r.stand === commit, () => false)) break; await new Promise(done => setTimeout(done, 3000)) }
const stand = await fetch(base).then(r => r.json()).then(r => r.stand, () => ''), { status } = await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://www.unfld.app' }, body: '{}' })
console.log('Stand', stand, 'Antwort auf ein Foto', status)
process.exit(stand === commit && status === 410 ? 0 : 1)

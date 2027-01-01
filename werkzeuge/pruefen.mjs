// node werkzeuge/pruefen.mjs: Läuft online genau das, was hier steht?
//   App: Die Dateien im Browser sind unverändert lesbar, deshalb ist das ein echter Vergleich.
//   Worker: Er nennt den Commit, aus dem er ausgeliefert wurde. Das ist seine eigene Angabe, siehe README.
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
const app = 'https://www.unfld.app/', here = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
let failed = 0
const check = (ok, what) => { if (!ok) failed++; console.log(ok ? 'gleich  ' : 'ANDERS  ', what) }
const load = async url => { const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) throw Error(url + ': ' + r.status); return r.text() }

for (const file of ['lens.js', 'consent.js', 'directions.js']) check(await load(app + file) === here('app/' + file), 'app/' + file)
// Der Stand der App (TEST_BUILD) wird erst beim Veröffentlichen eingesetzt.
check((await load(app + 'testlog.js')).replace(/(TEST_BUILD=')[0-9a-f]+'/, "$1__BUILD__'") === here('app/testlog.js'), 'app/testlog.js')
const live = await load(app + 'app.js')
for (const block of here('app/auszug.js').split(/\n\n+/).filter(b => !b.startsWith('//'))) check(live.includes(block.trimEnd()), 'app/auszug.js: ' + block.split('\n')[0].slice(0, 70))

const { stand = '' } = JSON.parse(await load('https://jury.unfld.app/').catch(() => '{}'))
let same = false
if (/^[0-9a-f]{40}$/.test(stand)) try { execFileSync('git', ['diff', '--quiet', stand, 'HEAD', '--', 'worker'], { stdio: 'ignore' }); same = true } catch {}
check(same, 'worker, laut eigener Angabe Stand ' + (stand || 'unbekannt'))
process.exit(failed ? 1 : 0)

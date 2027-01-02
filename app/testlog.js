// Protokoll für Testertage. Nur ein Testlink (#test/J1) und die Zustimmung danach schalten es ein, sonst schreibt diese Datei nichts.
// Es liegt in einem eigenen Speicher auf dem Gerät und verlässt ihn nur, wenn die Person die Datei selbst teilt. Hier gibt es keinen Versand.
// Nicht hinein gehören Fotos, Koordinaten, Namen, selbst geschriebene Texte und Suchwörter. Die Datei ist immer englisch, damit alle dieselbe auswerten.
const TEST_SLOT='unfld-testprotokoll', TEST_MAX=5000
// Setzt scripts/build.mjs ein, damit jede Datei sagt, zu welchem Stand der App sie gehört.
export const TEST_BUILD='__BUILD__'
// Kurze Kennung des Testlaufs, nie ein Name. Wer dahinter steht, steht nur im Testplan.
export const isTestCode=x=>/^[A-Za-z]\d{1,3}$/.test(x||'')
// S1 bis S999: Ein Programm spielt den Test durch. Es gibt niemanden, der zustimmen könnte, und das Protokoll gehört zu keiner Person.
export const isSimulation=x=>/^S\d{1,3}$/i.test(x||'')
const mayLog=(code,consent)=>isSimulation(code)?!!consent?.simulated:!!consent?.join
let testRecord=readTest(), testLost=false
function readTest(){
  try{const x=JSON.parse(localStorage.getItem(TEST_SLOT));return isTestCode(x?.code)&&mayLog(x.code,x.consent)&&Array.isArray(x.entries)?x:null}catch{return null}
}
function writeTest(){
  try{localStorage.setItem(TEST_SLOT,JSON.stringify(testRecord));testLost=false}catch{testLost=true}
}
export const testCode=()=>testRecord?.code||''
// {version, lang, join, photos}: Fassung des Textes und beide Antworten. Liegt im Protokoll, damit es keines ohne Zustimmung gibt.
export const testConsent=()=>testRecord?.consent||null
const consentText=c=>'taking part yes, photos '+(c.photos?'yes':'no')+', text in '+(c.lang==='en'?'English':'German')
export function changeConsent(consent){
  if(!testRecord||!consent.join)return
  testRecord.consent=consent;writeTest();note('consent changed',consent.version,consentText(consent))
}
// Der Speicher ist voll oder gesperrt: Das Protokoll lebt dann nur, bis die Seite neu lädt.
export const testUnsaved=()=>testLost
export const testCount=()=>testRecord?.entries.length||0
// Derselbe Link setzt ein begonnenes Protokoll fort, auch ein anderer löscht nichts.
export function startTest(code,consent){
  if(!mayLog(code,consent))return
  // Ein simulierter Durchgang und der Test einer Person teilen sich nie ein Protokoll. Das einer Person bleibt immer stehen.
  if(testRecord&&isSimulation(code)!==isSimulation(testCode())){if(isSimulation(code))return;endTest()}
  const was=testCode(), before=testConsent()
  testRecord={code,consent,entries:testRecord?.entries||[]};writeTest()
  if(isSimulation(code)){if(!before)note('simulated run','','no person takes part')}
  else if(before?.version!==consent.version||before.photos!==consent.photos)note('consent given',consent.version,consentText(consent))
  note('test link opened','',was&&was!==code?'was '+was+', now '+code:code)
}
export function endTest(){testRecord=null;testLost=false;try{localStorage.removeItem(TEST_SLOT)}catch{}}
const tidyText=x=>String(x??'').replace(/[|\s]+/g,' ').trim().slice(0,200)
export function note(event,id='',text=''){
  if(!testRecord)return
  // Ein zweites Fenster schreibt in dasselbe Protokoll oder hat es gelöscht.
  if(!testLost){testRecord=readTest();if(!testRecord)return}
  const {entries}=testRecord
  if(entries.length>TEST_MAX)return
  entries.push(entries.length===TEST_MAX?[Date.now(),'log full','','']:[Date.now(),event,tidyText(id),tidyText(text)]);writeTest()
}
// Fehlermeldungen können Adressen mit Koordinaten enthalten. Übrig bleiben der Dienst und ganze Zahlen.
export const errorText=e=>tidyText((e?.message!==undefined?(e.name||'Error')+': '+e.message:String(e)).replace(/(?:https?|blob|data):\/*([^\/\s?#]*)\S*/g,'$1').replace(/-?\d+\.\d+/g,'#'))
// Gerät in Worten statt der ganzen Browserkennung.
export function deviceText(ua,touch=0){
  const ios=/iPhone|iPad|iPod/.test(ua)||/Macintosh/.test(ua)&&touch>1
  const device=ios?(/iPhone/.test(ua)?'iPhone':'iPad'):/Android/.test(ua)?'Android '+(ua.match(/Android (\d+)/)?.[1]||''):/Windows/.test(ua)?'Windows':/Macintosh/.test(ua)?'Mac':'other device'
  const browser=embedded(ua,touch)?'browser inside another app':/EdgA?\/|EdgiOS/.test(ua)?'Edge':/SamsungBrowser/.test(ua)?'Samsung Internet':/Firefox|FxiOS/.test(ua)?'Firefox':/Chrome|CriOS/.test(ua)?'Chrome':/Safari/.test(ua)?'Safari':'other browser'
  return device.trim()+', '+browser+(ua.match(/Version\/(\d+(?:\.\d+)?)/)?' '+ua.match(/Version\/(\d+(?:\.\d+)?)/)[1]:'')
}
// Browser, die in einer anderen App stecken, etwa in einem Chat. Dort kann das Protokoll beim Schließen verloren gehen und Teilen fehlen.
// Nicht jeder gibt sich zu erkennen: Safari in einem Fenster über einer App sieht aus wie Safari.
export function embedded(ua,touch=0){
  const ios=/iPhone|iPad|iPod/.test(ua)||/Macintosh/.test(ua)&&touch>1
  return ios?!/Safari\//.test(ua)||/FBA[NV]|Instagram|Line\//.test(ua):/Android/.test(ua)&&/; wv\)|FBA[NV]|Instagram/.test(ua)
}
const two=n=>String(n).padStart(2,'0')
export const stamp=at=>{const d=new Date(at);return d.getFullYear()+'-'+two(d.getMonth()+1)+'-'+two(d.getDate())+' '+two(d.getHours())+':'+two(d.getMinutes())+':'+two(d.getSeconds())}
// Eine Zeile je Ereignis: Zeit | Ereignis | Kennung | Erklärung. scripts/testprotokoll.mjs liest genau dieses Format.
export function testFile(){
  if(!testRecord)return ''
  return ['UNFLD test log '+testRecord.code,
    'This file was written on your device. Nothing was sent automatically.',
    'It contains no photos, no coordinates, no names, no search words and no text you typed.',
    'Photos from challenges are separate files. You choose which ones to share.',
    'The places and times still show roughly where you were.',
    'time (local) | event | id | details','',
    ...testRecord.entries.map(([at,event,id,text])=>[stamp(at),event,id,text].join(' | '))].join('\n')+'\n'
}

// Wege zu Fuß und mit dem Rad, live berechnet auf Basis von OpenStreetMap. Der Browser fragt den Dienst direkt.
// Es ist der Gemeinschaftsserver des FOSSGIS e.V.: höchstens eine Anfrage pro Sekunde, keine starke Nutzung, keine Garantie.
// Für viele Nutzer braucht UNFLD einen eigenen OSRM-Server. Dann ändert sich nur diese Adresse.
const routing='https://routing.openstreetmap.de'
// Hauptschalter für alle. Gefragt wird nur, wenn der Nutzer zustimmt (allowed('way') in app.js).
// Wer ihn auf false stellt, muss den Datenschutztext in legal.js anpassen.
export let liveWays=true
const profiles={foot:'routed-foot/route/v1/foot/',bike:'routed-bike/route/v1/bike/'}
const pause=1100, reach=400
const known=new Map()
let queue=Promise.resolve(), lastAsk=0

async function request(url,signal){
  const wait=lastAsk+pause-Date.now()
  if(wait>0)await new Promise(ok=>setTimeout(ok,wait))
  signal?.throwIfAborted()
  lastAsk=Date.now()
  const response=await fetch(url,{signal:signal?AbortSignal.any?.([signal,AbortSignal.timeout(8000)])??signal:AbortSignal.timeout(8000)})
  // „Kein Weg gefunden“ kommt als 400 mit JSON.
  if(!response.ok&&response.status!==400)throw Object.assign(Error('Routing '+response.status),{status:response.status})
  return response.json()
}
// points: [[lon,lat],…]. Liefert je Abschnitt {mode,m,s,line,steps} oder null, wo ein Punkt zu weit vom nächsten Weg liegt.
// Fehler tragen kind: none (kein Weg) oder down (Dienst oder Netz).
export async function askWay(points,mode,signal){
  const path=points.map(p=>p.map(n=>n.toFixed(5)).join()).join(';'), key=mode+path
  if(known.has(key))return known.get(key)
  const url=routing+'/'+profiles[mode]+path+'?overview=false&geometries=geojson&steps=true'
  // Der Server lässt einzelne Verbindungen fallen. Ein neuer Versuch hilft meist.
  const attempt=left=>request(url,signal).catch(error=>{if(!left||signal?.aborted||error.status===429)throw error;return attempt(left-1)})
  const job=queue.then(()=>attempt(2))
  queue=job.catch(()=>{})
  let data
  try{data=await job}catch(error){throw Object.assign(Error(error.message),{kind:'down'})}
  if(data.code!=='Ok')throw Object.assign(Error('Routing: '+data.code),{kind:'none'})
  const near=data.waypoints.map(w=>w.distance<=reach)
  const legs=data.routes[0].legs.map((leg,i)=>near[i]&&near[i+1]?readLeg(leg,mode):null)
  if(!legs.some(Boolean))throw Object.assign(Error('Kein Weg in der Nähe'),{kind:'none'})
  if(known.size>60)known.delete(known.keys().next().value)
  known.set(key,legs)
  return legs
}
function readLeg(leg,mode){
  const line=[], steps=[];let at=0
  for(const {maneuver,name,ref,distance,geometry,mode:how} of leg.steps){
    for(const c of geometry.coordinates)if(!line.length||c[0]!==line.at(-1)[0]||c[1]!==line.at(-1)[1])line.push(c)
    const step={type:maneuver.type,turn:maneuver.modifier||'',exit:maneuver.exit,name:name||ref||'',push:how==='pushing bike',at}, before=steps.at(-1)
    // Geradeaus auf derselben Straße ist keine Anweisung.
    const straight=!['depart','arrive'].includes(step.type)&&(!step.turn||step.turn==='straight')&&!step.exit
    if(!(before&&straight&&step.name===before.name&&step.push===before.push))steps.push(step)
    at+=distance
  }
  if(line.length===1)line.push(line[0])
  return {mode,m:leg.distance,s:leg.duration,line,steps}
}
const TURNS={left:['links abbiegen','turn left'],right:['rechts abbiegen','turn right'],'slight left':['halb links','bear left'],'slight right':['halb rechts','bear right'],'sharp left':['scharf links abbiegen','turn sharp left'],'sharp right':['scharf rechts abbiegen','turn sharp right'],uturn:['umdrehen','turn around'],straight:['geradeaus','go straight']}
const upper=s=>s[0].toUpperCase()+s.slice(1)
// Eine Anweisung in Worten, zum Beispiel „Links abbiegen: Via Roma“.
export function sayStep(step,lang='de'){
  const T=(de,en)=>lang==='en'?en:de
  if(step.type==='arrive')return T('Ziel erreicht','You have arrived')
  const text=step.type==='depart'?T('Start','Start'):step.exit?T('Im Kreisverkehr die '+step.exit+'. Ausfahrt nehmen','At the roundabout take exit '+step.exit):upper((TURNS[step.turn]||TURNS.straight)[lang==='en'?1:0])
  return text+(step.name?': '+step.name:'')+(step.push?T(' (Rad schieben)',' (push your bike)'):'')
}
export const stepIcon=step=>step.type==='arrive'?'pin':/left/.test(step.turn)?'turnleft':/right/.test(step.turn)?'turnright':step.turn==='uturn'?'restart':'straight'

// Wo auf der Linie befindet sich jemand? at: Meter seit dem Start, off: Abstand zur Linie in Metern.
export function progressOn(line,[lon,lat]){
  const ky=111320, kx=ky*Math.cos(lat*Math.PI/180), xy=line.map(c=>[(c[0]-lon)*kx,(c[1]-lat)*ky])
  let best={at:0,off:Infinity}, done=0
  for(let i=1;i<xy.length;i++){
    const [ax,ay]=xy[i-1], dx=xy[i][0]-ax, dy=xy[i][1]-ay, len=Math.hypot(dx,dy), t=len?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/len**2)):0
    const off=Math.hypot(ax+t*dx,ay+t*dy)
    if(off<best.off)best={at:done+t*len,off}
    done+=len
  }
  return best
}

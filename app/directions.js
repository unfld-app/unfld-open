// Wege zu Fuß und mit dem Rad, live berechnet auf Basis von OpenStreetMap. Der Browser fragt den Dienst direkt.
// Beides sind Gemeinschaftsserver des FOSSGIS e.V.: höchstens eine Anfrage pro Sekunde, keine starke Nutzung, keine Garantie.
// Zu Fuß rechnet OSRM. Das Rad rechnet Valhalla, weil das Radprofil des OSRM-Servers Abschnitte mit über 60 km/h ansetzt und dafür Umwege fährt.
// Für viele Nutzer braucht UNFLD einen eigenen Server. Dann ändern sich nur diese Adressen.
import {mustMay} from './consent.js'
import {translate} from './i18n.js'
const footUrl='https://routing.openstreetmap.de/routed-foot/route/v1/foot/', bikeUrl='https://valhalla1.openstreetmap.de/route'
// Hauptschalter für alle. Gefragt wird nur, wenn der Nutzer zustimmt (allowed('way') in app.js).
// Wer ihn auf false stellt, muss den Datenschutztext in legal.js anpassen.
export let liveWays=true
// use_hills: Mit dem Standardwert fährt Valhalla große Umwege um Hügel.
const bikeOptions={bicycle_type:'City',use_hills:.8}
const pause=1100, reach=400
const known=new Map()
let queue=Promise.resolve(), lastAsk=0

async function request(url,signal,headers,may){
  // Vor dem Warten, damit Widerrufenes die Schlange nicht aufhält, und danach, direkt vor dem Versand.
  mustMay(may)
  const wait=lastAsk+pause-Date.now()
  if(wait>0)await new Promise(ok=>setTimeout(ok,wait))
  signal?.throwIfAborted();mustMay(may)
  lastAsk=Date.now()
  const response=await fetch(url,{...headers&&{headers},signal:signal?AbortSignal.any?.([signal,AbortSignal.timeout(8000)])??signal:AbortSignal.timeout(8000)})
  // „Kein Weg gefunden“ kommt als 400 mit JSON.
  if(!response.ok&&response.status!==400)throw Object.assign(Error('Routing '+response.status),{status:response.status})
  return response.json()
}
// points: [[lon,lat],…]. Liefert je Abschnitt {mode,m,s,line,steps} oder null, wo ein Punkt zu weit vom nächsten Weg liegt.
// may() sagt, ob die Zustimmung noch gilt. Ohne may wird nichts gesendet, auch kein neuer Versuch.
// Fehler tragen kind: none (kein Weg), down (Dienst oder Netz) oder off (keine Zustimmung mehr).
export async function askWay(points,mode,signal,may){
  const path=points.map(p=>p.map(n=>n.toFixed(5)).join()).join(';'), key=mode+path
  if(known.has(key))return known.get(key)
  const bike=mode==='bike', url=bike?bikeUrl+'?json='+encodeURIComponent(JSON.stringify({locations:points.map(([lon,lat])=>({lon:+lon.toFixed(5),lat:+lat.toFixed(5)})),costing:'bicycle',costing_options:{bicycle:bikeOptions}})):footUrl+path+'?overview=false&geometries=geojson&steps=true'
  // Der Server lässt einzelne Verbindungen fallen. Ein neuer Versuch hilft meist.
  const attempt=left=>request(url,signal,bike&&{'X-Client-Id':'unfld.app'},may).catch(error=>{if(!left||signal?.aborted||error.kind==='off'||error.status===429)throw error;return attempt(left-1)})
  const job=queue.then(()=>attempt(2))
  queue=job.catch(()=>{})
  let data
  try{data=await job}catch(error){throw Object.assign(Error(error.message),{kind:error.kind||'down'})}
  mustMay(may)
  if(bike?!data.trip:data.code!=='Ok')throw Object.assign(Error('Routing: '+(data.code||data.error)),{kind:'none'})
  const near=bike?null:data.waypoints.map(w=>w.distance<=reach)
  let odd=false
  const legs=bike?data.trip.legs.map((raw,i)=>{
    const leg=readBikeLeg(raw)
    if(apart(points[i],leg.line[0])>reach||apart(points[i+1],leg.line.at(-1))>reach)return null
    if(believable(leg,apart(points[i],points[i+1])))return leg
    odd=true;return null
  }):data.routes[0].legs.map((leg,i)=>near[i]&&near[i+1]?readLeg(leg,mode):null)
  if(!legs.some(Boolean))throw Object.assign(Error(odd?'Radweg unglaubwürdig':'Kein Weg in der Nähe'),{kind:'none',odd})
  if(known.size>60)known.delete(known.keys().next().value)
  known.set(key,legs)
  return legs
}
// Luftlinie in Metern zwischen zwei Punkten [lon,lat], genau genug innerhalb einer Stadt.
const apart=([a,b],[c,d])=>Math.hypot((a-c)*Math.cos(b*Math.PI/180),b-d)*111320
// Schutz vor unsinnigen Radwegen: im Schnitt über 25 km/h, ein Abschnitt über 35 km/h oder ein absurder Umweg.
// Die Grenze zum Umweg ist weit, weil Hügel, Flüsse und Fußgängerzonen echte Umwege erzwingen (Florenz: das 3,8-Fache der Luftlinie).
function believable(leg,air){
  const fast=leg.steps.some((s,i)=>{const m=(leg.steps[i+1]?.at??leg.m)-s.at;return m>150&&m/s.s>35/3.6})
  return !fast&&leg.m/Math.max(leg.s,1)<=25/3.6&&!(air>=1000&&leg.m>air*5)
}
// Valhalla packt die Linie in Text: Differenzen mit sechs Nachkommastellen, Breite vor Länge.
function unpack(shape){
  const line=[];let i=0, lat=0, lon=0
  const next=()=>{let shift=0, value=0, byte;do{byte=shape.charCodeAt(i++)-63;value|=(byte&31)<<shift;shift+=5}while(byte>=32);return value&1?~(value>>1):value>>1}
  while(i<shape.length){lat+=next();lon+=next();line.push([lon/1e6,lat/1e6])}
  return line
}
// Nummern der Valhalla-Anweisungen, übersetzt in die Wörter von OSRM.
const BIKE_TURNS={9:'slight right',10:'right',11:'sharp right',12:'uturn',13:'uturn',14:'sharp left',15:'left',16:'slight left',18:'slight right',19:'slight left',20:'slight right',21:'slight left',23:'slight right',24:'slight left',37:'slight right',38:'slight left'}
function readBikeLeg({summary,shape,maneuvers}){
  const steps=[], line=unpack(shape);let at=0
  for(const {type,street_names,length,time,roundabout_exit_count:exit,travel_mode} of maneuvers){
    const kind=type<=3?'depart':type<=6?'arrive':'turn', step={type:kind,turn:kind==='turn'?BIKE_TURNS[type]||'straight':'',exit:type===26?exit:undefined,name:kind==='arrive'?'':street_names?.[0]||'',push:travel_mode==='pedestrian',at,s:time}, before=steps.at(-1)
    // Die Ausfahrt (27) gehört zum Kreisverkehr davor. Geradeaus auf derselben Straße ist keine Anweisung.
    const out=type===27&&before?.exit, same=kind==='turn'&&step.turn==='straight'&&!step.exit&&step.name===before?.name&&step.push===before?.push
    if(out||same){before.s+=time;if(out)before.name=step.name||before.name}
    else steps.push(step)
    at+=length*1000
  }
  if(line.length===1)line.push(line[0])
  return {mode:'bike',m:summary.length*1000,s:summary.time,line,steps}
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
  const T=(de,en)=>translate(lang,de,en)
  if(step.type==='arrive')return T('Ziel erreicht','You have arrived')
  const text=step.type==='depart'?T('Start','Start'):step.exit?T('Im Kreisverkehr die '+step.exit+'. Ausfahrt nehmen','At the roundabout take exit '+step.exit):upper(T(...TURNS[step.turn]||TURNS.straight))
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

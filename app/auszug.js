// Wörtliche Auszüge aus der App (https://www.unfld.app/app.js), generiert. Nicht ausführbar, nur zum Lesen.
// werkzeuge/pruefen.mjs vergleicht jeden Block mit der App, die gerade online ist.

// == Zustimmung: Voreinstellung Aus, im Kids-Modus nie

const allowed=key=>({jury:juryOpen,way:liveWays})[key]&&state.consent[key]===true&&!kids()

const kids=()=>[state.activeRoute?.variant,state.variant].includes('kids')

const juryPledge=()=>'<div class="pledge" data-pledge hidden><p><strong>'+T('Schön, dass du mitmachst! Bitte bestätige noch kurz:','Great that you are joining in! Please confirm:')+'</strong></p>'
  +[T('Ich bin mindestens 16 Jahre alt.','I am at least 16 years old.'),T('Auf meinen Fotos sind keine erkennbaren Personen, auch nicht ich selbst.','My photos show no recognisable people, not even me.')].map(text=>'<label><input type="checkbox"><span>'+text+'</span></label>').join('')
  +'<p class="muted small">'+T('Winzige Passanten in der Ferne, die niemand erkennen kann, sind in Ordnung.','Tiny passers-by in the distance whom nobody can recognise are fine.')+'</p>'+B(T('KI-Jury einschalten','Turn on the AI jury'),'pledge','','primary block')+'</div>'

const pledges=()=>[...document.querySelectorAll('[data-pledge]')]

const pledged=()=>pledges().some(box=>!box.hidden&&[...box.querySelectorAll('input')].every(i=>i.checked))

function showPledge(on){pledges().forEach(box=>{box.hidden=!on;box.querySelectorAll('input').forEach(i=>{i.checked=false})})}

function toggleConsent(key){
  if(!Object.hasOwn(state.consent,key))return
  if(key==='jury'&&!state.consent.jury&&!pledged()){const open=pledges().some(box=>!box.hidden);showPledge(!open);return}
  if(key==='jury')showPledge(false)
  state.consent[key]=!state.consent[key];persist()
  document.querySelectorAll('[data-action="consent:'+key+'"]').forEach(b=>b.setAttribute('aria-checked',state.consent[key]))
  if(key==='jury'&&$('#jury')){renderShot();$('#jury .switch')?.focus({preventScroll:true})}
  if(key!=='way')return
  if(state.way)routeTrip()
  if(['route','plan'].includes(state.view))render()
}

// == Standort: abfragen, Weg holen, mitlaufen, neu fragen

const position=()=>new Promise((ok,fail)=>navigator.geolocation?navigator.geolocation.getCurrentPosition(ok,fail,{enableHighAccuracy:true,timeout:12000,maximumAge:15000}):fail(Error('kein GPS')))

function startTrip(id){
  trip?.ask?.abort()
  const mine=trip={id,status:'locate'}, p=obj(id), c=cities[p.city]
  showTrip()
  return position().then(({coords})=>{
    if(trip!==mine)return
    const here={latitude:coords.latitude,longitude:coords.longitude}
    if(distanceKm(p,here)>FAR_KM)mine.note='far'
    else{state.geo=here;mine.start=[here.longitude,here.latitude];mine.live=true}
  },()=>{mine.note='nogps'}).then(()=>{
    if(trip!==mine)return
    if(!mine.live){state.geo=null;mine.start=[c.lon,c.lat]}
    return routeTrip()
  })
}

async function routeTrip(moving=false){
  const mine=trip;if(!mine?.start)return
  mine.ask?.abort()
  if(!allowed('way')){Object.assign(mine,{ask:null,way:null,status:'off'});cameraKey='';showTrip();return followTrip()}
  const ask=mine.ask=new AbortController(), mode=state.travel
  mine.asked=Date.now()
  if(!moving){mine.status='load';mine.way=null;showTrip()}
  try{
    const [way]=await askWay([mine.start,lngLat(obj(mine.id))],mode,ask.signal)
    if(trip!==mine||mine.ask!==ask)return
    Object.assign(mine,{way,status:'ready',at:0})
  }catch(error){
    if(trip!==mine||mine.ask!==ask)return
    console.warn('Hinweg:',error)
    // Unterwegs bleibt der bisherige Weg stehen.
    if(moving)return
    mine.status=error.kind==='none'?'none':'down';mine.odd=error.odd
  }
  if(!moving)cameraKey=''
  showTrip();followTrip()
}

function followTrip(){
  const on=trip?.live&&trip.status==='ready'&&state.way===trip.id&&onMap()&&!!navigator.geolocation?.watchPosition
  if(on&&watcher===null)watcher=navigator.geolocation.watchPosition(moved,()=>{},{enableHighAccuracy:true,maximumAge:5000})
  if(!on&&watcher!==null){navigator.geolocation.clearWatch(watcher);watcher=null}
}

function moved({coords}){
  if(!trip?.way||trip.arrived||(coords.accuracy||0)>100)return
  state.geo={latitude:coords.latitude,longitude:coords.longitude};cameraKey=cameraId()
  const here=[coords.longitude,coords.latitude], {at,off}=progressOn(trip.way.line,here)
  trip.at=at;trip.start=here
  if(distanceKm(obj(trip.id),state.geo)<.03)trip.arrived=true
  else if(off>50+(coords.accuracy||0)&&Date.now()-trip.asked>20000)routeTrip(true)
  if(onMap()){renderTrip();drawMap()}
}

function endTrip(){trip?.ask?.abort();trip=null;followTrip()}

// == Gespeichert wird nur, was hier steht. Der Standort (state.geo) ist nicht dabei

function persist(){remember();if(packs[state.city]&&state.recent[0]!==state.city)state.recent=[state.city,...state.recent.filter(c=>packs[c]&&c!==state.city)];let save='';try{const {cards,recent,guideRuns,lang,city,saved,visited,done,missed,scores,bests,xp,custom,completedRoutes,activeRoute,interests,name,units,tempo,travel,consent:agreed}=state;save=JSON.stringify({cards,recent,guideRuns,lang,city,saved,visited,done,missed,scores,bests,xp,custom,completedRoutes,activeRoute,interests,name,units,tempo,travel,agreed,...(sheetUI&&{columns:state.columns,log:state.log,trips:state.trips,ratings:state.ratings,reports:state.reports,noticed:state.noticed,heard:state.heard})});localStorage.setItem(STORE,save);unsaved=''}catch(error){if(unsaved!==save)setTimeout(()=>toast(T('Dein Fortschritt lässt sich gerade nicht speichern. Vielleicht ist der Speicher voll.','Your progress cannot be saved right now. Storage may be full.')),0);unsaved=save;console.warn(error)}keepStorage()}

// == Foto: auswählen, erst auf Knopfdruck bewerten lassen

function pickPhoto(file){
  if(!shot||!file)return
  shot.request?.abort();if(shot.url)URL.revokeObjectURL(shot.url)
  shot={id:shot.id,file,url:URL.createObjectURL(file),step:'ready'}
  if(lensModel(challenges.find(c=>c.id===shot.id)))return rateFile()
  renderShot()
}

async function judgeShot(){
  const mine=shot;if(!allowed('jury')||!mine?.file||mine.step==='wait')return
  const request=mine.request=new AbortController();mine.step='wait';renderShot()
  try{
    const {score,reason,people}=await askJury({challenge:mine.id,file:mine.file,lang:state.lang,signal:request.signal})
    if(shot!==mine)return
    if(people){mine.step='people';return renderShot()}
    Object.assign(mine,{step:'result',score,reason})
    state.scores[mine.id]=Math.max(score,state.scores[mine.id]??0)
    if(score>=JURY_PASS&&!state.done.includes(mine.id))mine.gained=award(mine.id)
    persist();render()
  }catch(error){
    if(shot!==mine)return
    console.warn('KI-Jury:',error);Object.assign(mine,{step:'error',error:error.kind||'down'})
  }
  renderShot()
}

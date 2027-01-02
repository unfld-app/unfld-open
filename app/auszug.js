// Wörtliche Auszüge aus der App (https://www.unfld.app/app.js), generiert. Nicht ausführbar, nur zum Lesen.
// werkzeuge/pruefen.mjs vergleicht jeden Block mit der App, die gerade online ist.

// == Zustimmung: Voreinstellung Aus, im Kids-Modus nie. Der Speicher dazu: consent.js

const allowed=key=>({way:liveWays})[key]&&!!consentId(key)&&!kids()

function permit(key){const id=allowed(key)&&consentId(key);return ()=>!!id&&allowed(key)&&consentId(key)===id}

const kids=()=>[state.activeRoute?.variant,state.variant].includes('kids')

function toggleConsent(key){
  if(!PURPOSES.includes(key))return
  const on=!lit[key]
  if(on&&kids())return toast(T('Im Kids-Modus bleibt das aus.','This stays off in Kids mode.'))
  if(!on)withdrawConsent(key)
  else if(!giveConsent(key))toast(T('Das lässt sich gerade nicht speichern und bleibt deshalb aus.','This cannot be saved right now, so it stays off.'))
  checkConsent()
  if(!allowed(key))return
  if(state.way)routeTrip()
  if(['route','plan'].includes(state.view))render()
}

function checkConsent(){
  for(const key of PURPOSES){
    const was=lit[key], id=consentId(key);if(was===id)continue
    lit[key]=id
    if(was)stopWays()
    document.querySelectorAll('[data-action="consent:'+key+'"]').forEach(b=>b.setAttribute('aria-checked',!!id))
    if(state.way)showTrip()
  }
}

function stopWays(){
  routeAsks?.abort();routeAsks=null
  for(const [key,entry] of routeWays)if(!entry.ready)routeWays.delete(key)
  trip?.ask?.abort();if(trip?.start)wayOff(trip)
  if(['route','plan','player'].includes(state.view)||state.view==='map'&&state.routeStops){cameraKey='';render()}
}

// == Standort: abfragen, Weg holen, mitlaufen, neu fragen

const position=()=>new Promise((ok,fail)=>navigator.geolocation?navigator.geolocation.getCurrentPosition(ok,fail,{enableHighAccuracy:true,timeout:12000,maximumAge:15000}):fail(Error('kein GPS')))

const notePosition=({coords})=>note('location found','','accurate to '+Math.round(coords.accuracy||0)+' m')

const noteNoPosition=error=>note('location not available','',['','not allowed','not found','took too long'][error?.code]||'')

function startTrip(id){
  trip?.ask?.abort()
  const mine=trip={id,status:'locate'}, p=obj(id), c=cities[p.city]
  showTrip()
  return position().then(pos=>{
    notePosition(pos);const {coords}=pos
    if(trip!==mine)return
    const here={latitude:coords.latitude,longitude:coords.longitude}
    if(distanceKm(p,here)>FAR_KM)mine.note='far'
    else{state.geo=here;mine.start=[here.longitude,here.latitude];mine.live=true}
  },error=>{noteNoPosition(error);mine.note='nogps'}).then(()=>{
    if(trip!==mine)return
    if(!mine.live){state.geo=null;mine.start=[c.lon,c.lat]}
    return routeTrip()
  })
}

async function routeTrip(moving=false){
  const mine=trip;if(!mine?.start)return
  mine.ask?.abort()
  if(!allowed('way'))return wayOff(mine)
  const ask=mine.ask=new AbortController(), mode=state.travel
  mine.asked=Date.now()
  if(!moving){mine.status='load';mine.way=null;showTrip()}
  try{
    const [way]=await askWay([mine.start,lngLat(obj(mine.id))],mode,ask.signal,permit('way'))
    if(trip!==mine||mine.ask!==ask)return
    Object.assign(mine,{way,status:'ready',at:0})
  }catch(error){
    if(trip!==mine||mine.ask!==ask)return
    if(error.kind==='off')return wayOff(mine)
    console.warn('Hinweg:',error)
    // Unterwegs bleibt der bisherige Weg stehen.
    if(moving)return
    mine.status=error.kind==='none'?'none':'down';mine.odd=error.odd
  }
  if(!moving)cameraKey=''
  showTrip();followTrip()
}

function wayOff(mine){Object.assign(mine,{ask:null,way:null,status:'off'});cameraKey='';showTrip();followTrip()}

function followTrip(){
  const on=trip?.live&&['ready','off','down','none'].includes(trip.status)&&state.way===trip.id&&onMap()&&!!navigator.geolocation?.watchPosition
  if(on&&watcher===null)watcher=navigator.geolocation.watchPosition(moved,()=>{},{enableHighAccuracy:true,maximumAge:5000})
  if(!on&&watcher!==null){navigator.geolocation.clearWatch(watcher);watcher=null}
}

function moved({coords}){
  if(!trip?.live||trip.status==='load'||trip.arrived||(coords.accuracy||0)>100)return
  state.geo={latitude:coords.latitude,longitude:coords.longitude};cameraKey=cameraId()
  const here=[coords.longitude,coords.latitude], {at,off}=trip.way?progressOn(trip.way.line,here):{at:0,off:0}
  trip.at=at;trip.start=here
  if(distanceKm(obj(trip.id),state.geo)<.03){trip.arrived=true;note('directions: arrived',trip.id,testName(trip.id))}
  else if(off>50+(coords.accuracy||0)&&Date.now()-trip.asked>20000)routeTrip(true)
  if(onMap()){renderTrip();if(!trip.way&&realMap&&$('#mapviewport').classList.contains('live'))drawWay();drawMap()}
}

function endTrip(){trip?.ask?.abort();trip=null;followTrip()}

// == Gespeichert wird nur, was hier steht. Der Standort (state.geo) ist nicht dabei

function persist(){remember();watchTest();if(packs[state.city]&&state.recent[0]!==state.city)state.recent=[state.city,...state.recent.filter(c=>packs[c]&&c!==state.city)];let save='';try{const {cards,recent,guideRuns,lang,city,saved,visited,done,missed,scores,bests,xp,custom,completedRoutes,activeRoute,interests,name,units,tempo,travel}=state;save=JSON.stringify({cards,recent,guideRuns,lang,city,saved,visited,done,missed,scores,bests,xp,custom,completedRoutes,activeRoute,interests,name,units,tempo,travel,...(sheetUI&&{columns:state.columns,log:state.log,trips:state.trips,ratings:state.ratings,reports:state.reports,noticed:state.noticed,heard:state.heard})});localStorage.setItem(STORE,save);unsaved=''}catch(error){if(unsaved!==save)setTimeout(()=>toast(T('Dein Fortschritt lässt sich gerade nicht speichern. Vielleicht ist der Speicher voll.','Your progress cannot be saved right now. Storage may be full.')),0);unsaved=save;console.warn(error)}keepStorage()}

// == Foto: auswählen und im Browser vergleichen. Die App verschickt es nicht

const lensModel=c=>sheetUI&&c.photo&&!kids()&&!obj(c.place)?.care?thumb(c.detail||c.art):null

function pickPhoto(file){
  if(!shot||!file)return
  note('photo chosen',shot.id)
  if(shot.url)URL.revokeObjectURL(shot.url)
  shot={id:shot.id,file,url:URL.createObjectURL(file),step:'ready'}
  if(lensModel(challenges.find(c=>c.id===shot.id)))return rateFile()
  keepTestPhoto(shot.id,file)
  renderShot()
}

async function rateFile(){
  const mine=shot;mine.busy=true;renderShot()
  try{await rated(mine,await judgeFile(mine.file,lensModel(challenges.find(c=>c.id===mine.id))))}catch(error){keepTestPhoto(mine.id,mine.file);lensFailed(mine,error)}
}

async function keepPhoto(mine=shot,quiet=false){
  const c=challenges.find(c=>c.id===mine?.id);if(!mine?.file||mine.kept||!c)return
  mine.kept=true
  try{
    await savePhoto({challenge:c.id,place:c.place||'',name:c.name,at:Date.now()},mine.file);setAlbum(await listPhotos())
    if(c.place)logEvent('photo',c.place,{ref:c.id,name:c.name});persist();if(!quiet)toast(T('Foto bleibt auf diesem Gerät','Photo kept on this device'));else if(['guide','profile','album','trip'].includes(state.view))render()
  }catch(error){mine.kept=false;console.warn('Foto:',error);toast(T('Das Foto konnte nicht gespeichert werden.','The photo could not be saved.'))}
  if(shot===mine)renderShot()
}

// == Testmodus, nur mit Testlink und Zustimmung: Fotos aus Challenges liegen zusätzlich auf dem Gerät, bis man sie selbst teilt. Protokoll: testlog.js

async function keepTestPhoto(id,file,percent){
  tryTask()
  const c=challenges.find(c=>c.id===id);if(!sheetUI||!testConsent()?.photos||!file||!c)return
  const at=Date.now(), rate=percent===undefined?'not compared':percent+' %'
  try{
    const no=await saveTestPhoto({challenge:id,percent,at},file,[testCode(),testName(c.place),c.name[1]||l(c.name),id,rate,stamp(at).slice(0,16)].filter(Boolean).join(' · '))
    if(!testConsent()?.photos)await clearTestPhotos();else note('test photo stored',photoName({id:no,challenge:id,percent}),testName(c.place)+', '+rate)
  }catch(error){console.warn('Testfoto:',error)}
}

// Foto-Challenge im Handy: vergleicht das Kamerabild laufend mit dem Vorbild der Challenge. Kein Bild verlässt das Gerät, auch ohne Zustimmung zur KI-Jury.
// Das versprechen `optIn` in app.js und der Datenschutztext in legal.js, geprüft in tests/kamera.browser.mjs.
// Bibliothek und Modell liegen bei den Probeseiten und kommen erst beim Öffnen der Kamera (rund 14 MB).
// deploy-live.yml liefert genau diese Dateien auch auf unfld.app aus. Mit `false` kommt der frühere Ablauf mit der KI-Jury zurück.
export const lensOpen=()=>true
const at=path=>new URL(path,document.baseURI).href
let ready=null
async function unzip(path,type){
  const response=await fetch(at(path));if(!response.ok)throw Error(path+': '+response.status)
  const buffer=await response.arrayBuffer(), [a,b]=new Uint8Array(buffer,0,2)
  const body=a===0x1f&&b===0x8b?new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip')):buffer
  return new Blob([await new Response(body).arrayBuffer()],{type})
}
function load(){
  return ready??=(async()=>{
    const [{ImageEmbedder},wasm,model]=await Promise.all([import(at('./pose-duell/vendor/vision_bundle.js')),unzip('./pose-duell/vendor/vision_wasm_internal.wasm.gz','application/wasm'),unzip('./foto-vergleich/vendor/mobilenet_v3_large.tflite.gz','application/octet-stream')])
    const wasmBinaryPath=URL.createObjectURL(wasm)
    try{
      const embedder=await ImageEmbedder.createFromOptions({wasmLoaderPath:at('./pose-duell/vendor/vision_wasm_internal.js'),wasmBinaryPath},{baseOptions:{modelAssetBuffer:new Uint8Array(await model.arrayBuffer()),delegate:'CPU'},runningMode:'IMAGE',l2Normalize:true})
      return canvas=>embedder.embed(canvas).embeddings[0].floatEmbedding
    }finally{URL.revokeObjectURL(wasmBinaryPath)}
  })().catch(error=>{ready=null;throw error})
}
// Mittlerer Ausschnitt 4:3, bei der Kamera genau das, was im Rahmen zu sehen ist.
function crop(source,w,h){
  const canvas=document.createElement('canvas'), k=Math.min(w/4,h/3)
  canvas.width=960;canvas.height=720
  canvas.getContext('2d').drawImage(source,(w-k*4)/2,(h-k*3)/2,k*4,k*3,0,0,960,720)
  return canvas
}
async function picture(url,cors){
  const img=new Image();if(cors)img.crossOrigin='anonymous'
  img.src=url;await img.decode();return crop(img,img.naturalWidth,img.naturalHeight)
}
// Liefert eine Funktion, die ein Bild mit dem Vorbild vergleicht: 0 bis 100 Prozent.
export async function likeness(model){
  const describe=await load(), goal=describe(await picture(model,true))
  return canvas=>Math.round(Math.max(0,describe(canvas).reduce((sum,v,i)=>sum+v*goal[i],0))*100)
}
export async function judgeFile(file,model){
  const url=URL.createObjectURL(file)
  try{const [rate,canvas]=await Promise.all([likeness(model),picture(url)]);return {percent:rate(canvas),canvas}}
  finally{URL.revokeObjectURL(url)}
}
// Kamera im Element `video`. onRate(jetzt, bester Wert) kommt mehrmals pro Sekunde. stop() liefert das beste Bild.
export async function openLens({video,model,signal,onRate}){
  const loading=likeness(model);loading.catch(()=>{})
  if(!navigator.mediaDevices?.getUserMedia)throw new DOMException('','NotFoundError')
  const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:'environment',width:{ideal:1280},height:{ideal:960}}})
  const off=()=>stream.getTracks().forEach(t=>t.stop())
  signal.addEventListener('abort',off)
  if(signal.aborted){off();return null}
  const best={percent:-1,canvas:null}
  try{
    video.srcObject=stream;await video.play()
    const rate=await loading
    const look=()=>{
      if(signal.aborted)return
      if(video.videoWidth){
        const canvas=crop(video,video.videoWidth,video.videoHeight), percent=rate(canvas)
        if(percent>best.percent)Object.assign(best,{percent,canvas})
        onRate(percent,best.percent)
      }
      setTimeout(look,120)
    }
    look()
  }catch(error){off();throw error}
  return {stop(){off();return best}}
}
export const toFile=canvas=>new Promise((done,fail)=>canvas.toBlob(blob=>blob?done(new File([blob],'foto.jpg',{type:'image/jpeg'})):fail(Error('kein Bild')),'image/jpeg',.85))

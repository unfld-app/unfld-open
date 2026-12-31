// KI-Jury der Foto-Challenges: verkleinert das Foto im Browser und holt die Bewertung vom Cloudflare Worker.
// Der Schlüssel für das Modell liegt nur dort. Mitgeschickt werden Challenge-ID, Sprache und Bild.
const endpoint='https://jury.unfld.app/'
const longEdge=960
// Hauptschalter für alle. Gesendet wird nur, wenn der Nutzer zustimmt (allowed('jury') in app.js).
// Wer ihn auf false stellt, muss den Datenschutztext in legal.js anpassen.
export let juryOpen=true

// Neu gezeichnet verliert das Foto auch seine Metadaten, zum Beispiel den Aufnahmeort.
async function shrink(file){
  const url=URL.createObjectURL(file)
  try{
    const img=new Image();img.src=url;await img.decode()
    const scale=Math.min(1,longEdge/Math.max(img.naturalWidth,img.naturalHeight)), canvas=document.createElement('canvas')
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale))
    const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height)
    const data=canvas.toDataURL('image/jpeg',.8)
    if(!data.startsWith('data:image/jpeg'))throw Error('kein JPEG')
    return data.slice(data.indexOf(',')+1)
  }catch{throw Object.assign(Error('Foto nicht lesbar'),{kind:'photo'})}
  finally{URL.revokeObjectURL(url)}
}
// Liefert {score, reason, people} oder wirft einen Fehler mit kind: photo, busy oder down.
export async function askJury({challenge,file,lang,signal}){
  const image=await shrink(file)
  let response
  try{response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({challenge,image,lang}),signal:AbortSignal.any?.([signal,AbortSignal.timeout(40000)])??signal})}
  catch(error){throw Object.assign(error,{kind:'down'})}
  if(!response.ok)throw Object.assign(Error('Jury '+response.status),{kind:response.status===429?'busy':'down'})
  const {score,reason,people}=await response.json().catch(()=>({}))
  if(!Number.isInteger(score)||!reason)throw Object.assign(Error('Antwort unvollständig'),{kind:'down'})
  return {score,reason,people:people===true}
}

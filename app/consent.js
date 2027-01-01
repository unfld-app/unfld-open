// Zustimmung zu den Live-Wegen. Liegt in einem eigenen Speicher je Zweck, nie im Spielstand:
// Sonst schriebe ein zweites offenes Fenster eine widerrufene Zustimmung mit dem Fortschritt wieder zurück.
// Es gilt nur, was gerade gespeichert ist. Lässt sich der Speicher nicht lesen, heißt das Nein.
export const PURPOSES=['way']
// Ändert sich, wozu man zustimmt, hier hochzählen: Dann wird neu gefragt.
const VERSION={way:1}
const slot=key=>'unfld-zustimmung-'+key
// Kennung der geltenden Zustimmung oder ''. Jedes Einschalten bekommt eine neue, damit Anfragen von vor einem Widerruf nicht wieder gelten.
export function consentId(key){
  try{const id=localStorage.getItem(slot(key));return id?.startsWith(VERSION[key]+':')?id:''}catch{return ''}
}
// Liefert, ob die Wahl wirklich gespeichert ist.
export function giveConsent(key){
  try{localStorage.setItem(slot(key),VERSION[key]+':'+Math.random().toString(36).slice(2))}catch(error){console.warn('Zustimmung:',error);return false}
  return !!consentId(key)
}
// Löschen geht auch, wenn der Speicher voll ist.
export function withdrawConsent(key){try{localStorage.removeItem(slot(key))}catch(error){console.warn('Zustimmung:',error)}}
// Direkt vor jedem Versand und nach jeder Antwort: Gilt die Zustimmung noch, mit der die Anfrage begann?
export function mustMay(may){if(!may?.())throw Object.assign(Error('Keine Zustimmung'),{kind:'off'})}

// jury.unfld.app ist seit Januar 2027 abgeschaltet. Die App bewertet Fotos nur noch auf dem Handy.
// Ältere, noch nicht aktualisierte Fassungen der App bekommen hier eine klare Absage. Ein mitgeschicktes Foto wird nicht gelesen.
const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Cache-Control': 'no-store' }

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
    // Im Browser geöffnet zeigt die Adresse, welcher Stand aus dem öffentlichen Repository gerade läuft.
    if (request.method === 'GET') return Response.json({ dienst: 'UNFLD Foto-Jury, abgeschaltet', stand: env.STAND, quelltext: env.QUELLTEXT + '/tree/' + env.STAND + '/worker' }, { headers })
    return Response.json({ error: 'Die Foto-Jury ist abgeschaltet' }, { status: 410, headers })
  }
}

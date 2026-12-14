// =====================================================================
//  db.js - L'ARCHIVIO DELLE PAROLE
//
//  Usa IndexedDB, il "database" interno del browser. Pensalo come un
//  file indicizzato COBOL: ogni PAROLA è un record con chiave ID.
//
//  Tracciato del record PAROLA:
//    id           numero (assegnato in automatico)
//    testo        "cane"
//    gruppi       ["famiglia", "donne"]  (una parola può stare in più gruppi)
//    audio        il suono (Blob = dato binario, come un campo PIC X lunghissimo)
//    foto         l'immagine (Blob) oppure null
//    attiva       true = entra nelle sessioni, false = "a riposo"
//    stato        "nuova" / "in corso" / "acquisita" (servirà nella Fase 3)
//    viste        quante volte è stata mostrata
//    ultimaVista  data e ora dell'ultima volta (millisecondi)
//    creata       data e ora di inserimento
// =====================================================================

const DB = (() => {
  const NOME = 'leggiamo';
  const VERSIONE = 1;
  let connessione = null;

  // OPEN del file (lo crea la prima volta)
  function apri() {
    return new Promise((ok, ko) => {
      if (connessione) return ok(connessione);
      const r = indexedDB.open(NOME, VERSIONE);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('parole')) {
          d.createObjectStore('parole', { keyPath: 'id', autoIncrement: true });
        }
      };
      r.onsuccess = () => { connessione = r.result; ok(connessione); };
      r.onerror = () => ko(r.error);
    });
  }

  // Esegue un'operazione e aspetta che sia completata
  async function esegui(modo, operazione) {
    const d = await apri();
    return new Promise((ok, ko) => {
      const t = d.transaction('parole', modo);
      const richiesta = operazione(t.objectStore('parole'));
      t.oncomplete = () => ok(richiesta ? richiesta.result : undefined);
      t.onerror = () => ko(t.error);
      t.onabort = () => ko(t.error);
    });
  }

  // Conversione dei record vecchi: il campo "gruppo" (uno solo)
  // diventa "gruppi" (un elenco, come una OCCURS in COBOL)
  function normalizza(p) {
    if (p && !Array.isArray(p.gruppi)) {
      p.gruppi = p.gruppo ? [p.gruppo] : [];
      delete p.gruppo;
    }
    return p;
  }

  return {
    normalizza,
    tutte:    async () => (await esegui('readonly', s => s.getAll())).map(normalizza), // READ di tutto il file
    leggi:    async id => normalizza(await esegui('readonly', s => s.get(id))),       // READ per chiave
    salva:    rec => esegui('readwrite', s => s.put(rec)),   // WRITE o REWRITE (restituisce l'id)
    cancella: id  => esegui('readwrite', s => s.delete(id)), // DELETE
  };
})();

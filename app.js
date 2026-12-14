// =====================================================================
//  app.js - IL PROGRAMMA PRINCIPALE
//
//  Struttura (come le SECTION di una PROCEDURE DIVISION):
//    1. Impostazioni
//    2. Utilità (schermate, finestre di dialogo, foto)
//    3. Home e "cancello" per i nonni
//    4. Sessione "cartellone"
//    5. Area nonni: elenco parole, inserimento/modifica, importazione
//    6. Impostazioni (scheda)
//    7. Copia di sicurezza
//    8. Avvio
// =====================================================================

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

// ---------------------------------------------------------------------
// 1. IMPOSTAZIONI (salvate nel localStorage del browser)
// ---------------------------------------------------------------------
const IMP_BASE = {
  perSessione: 5,        // Doman: gruppi di 5 parole
  automatico: true,      // avanza da solo
  pausa: 1.5,            // secondi di pausa dopo il suono
  attesaVoce: 1,         // secondi tra la comparsa della parola e la voce
  suono: true,           // false = la parola la dice il nonno (o la bambina!)
  bianco: 0.3,           // secondi di schermo bianco tra una parola e l'altra
  colore: '#d00000',     // rosso
  dimensione: 38,        // altezza della parola in % dello schermo
  casuale: true,         // mescola l'ordine a ogni sessione
  fotoDopo: false,       // foto mostrata DOPO la parola (spento di base)
  pulisciAudio: true,    // taglia silenzi e uniforma volume
};
let imp = { ...IMP_BASE };
try { Object.assign(imp, JSON.parse(localStorage.getItem('leggiamo-imp') || '{}')); } catch (e) {}
function salvaImp() {
  try { localStorage.setItem('leggiamo-imp', JSON.stringify(imp)); } catch (e) {}
  document.documentElement.style.setProperty('--colore-parola', imp.colore);
}

// ---------------------------------------------------------------------
// 2. UTILITÀ
// ---------------------------------------------------------------------
function mostra(id) {
  $$('.schermata').forEach(s => s.classList.toggle('attiva', s.id === id));
}
const attesa = ms => new Promise(ok => setTimeout(ok, ms));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Finestra di dialogo: riceve l'HTML interno, restituisce l'elemento
function apriFinestra(html) {
  $('#finestra').innerHTML = html;
  $('#velo').classList.remove('nascosto');
  return $('#finestra');
}
function chiudiFinestra() {
  $('#velo').classList.add('nascosto');
  $('#finestra').innerHTML = '';
}
// Domanda sì/no; restituisce una Promise con true/false
function conferma(testo, si = 'Sì', no = 'Annulla') {
  return new Promise(ok => {
    const f = apriFinestra(`<p>${testo}</p><div class="pulsanti">
      <button class="btn" data-r="0">${no}</button><button class="btn primario" data-r="1">${si}</button></div>`);
    f.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { chiudiFinestra(); ok(b.dataset.r === '1'); });
  });
}
function avviso(testo) { return conferma(testo, 'OK', 'Chiudi'); }
// Chiede un testo; restituisce una Promise con il testo, o null se annullato
function chiediTesto(titolo, valore = '') {
  return new Promise(ok => {
    const f = apriFinestra(`<h2>${titolo}</h2>
      <input type="text" id="d-testo" value="${esc(valore)}" autocomplete="off" autocapitalize="none">
      <div class="pulsanti"><button class="btn" data-r="0">Annulla</button><button class="btn primario" data-r="1">OK</button></div>`);
    const campo = f.querySelector('#d-testo');
    const fine = si => { const v = campo.value.trim(); chiudiFinestra(); ok(si && v ? v : null); };
    f.querySelectorAll('[data-r]').forEach(b => b.onclick = () => fine(b.dataset.r === '1'));
    campo.onkeydown = e => { if (e.key === 'Enter') fine(true); };
    campo.focus(); campo.select();
  });
}

// Riduce le foto (quelle del tablet sono enormi) a max 1280 pixel
async function riduciFoto(file) {
  const img = await createImageBitmap(file);
  const scala = Math.min(1, 1280 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * scala); c.height = Math.round(img.height * scala);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.85));
}

// ---------------------------------------------------------------------
// 3. HOME e CANCELLO PER I NONNI
// ---------------------------------------------------------------------
async function disegnaHome() {
  const parole = (await DB.tutte()).filter(p => p.attiva);
  const conteggio = {};
  parole.forEach(p => p.gruppi.forEach(g => conteggio[g] = (conteggio[g] || 0) + 1));
  const gruppi = Object.keys(conteggio).sort((a, b) => a.localeCompare(b));
  const nParole = n => `${n} ${n === 1 ? 'parola' : 'parole'}`;
  let html = gruppi.map(g => `<button data-g="${esc(g)}">${esc(g)}<small>${nParole(conteggio[g])}</small></button>`).join('');
  // "tutte" serve se ci sono più gruppi, o parole senza gruppo
  if (gruppi.length > 1 || parole.some(p => !p.gruppi.length))
    html += `<button data-g="">tutte<small>${nParole(parole.length)}</small></button>`;
  $('#gruppi').innerHTML = html;
  $('#vuoto').classList.toggle('nascosto', parole.length > 0);
  $$('#gruppi button').forEach(b => b.onclick = () => avviaSessione(b.dataset.g));
}

// Tenere premuto 3 secondi l'ingranaggio per entrare nell'area nonni
(() => {
  const ing = $('#ingranaggio');
  let timer = null;
  const annulla = () => { clearTimeout(timer); ing.classList.remove('premuto'); };
  ing.addEventListener('pointerdown', e => {
    e.preventDefault();
    ing.classList.add('premuto');
    timer = setTimeout(() => { annulla(); apriAreaNonni(); }, 3000);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => ing.addEventListener(ev, annulla));
  ing.addEventListener('contextmenu', e => e.preventDefault());
})();

// ---------------------------------------------------------------------
// 4. SESSIONE "CARTELLONE"
// ---------------------------------------------------------------------
let sessione = null;   // { lista, indice, giro }
let blocco = null;     // per tenere acceso lo schermo
let ultimaMostrata = null;   // id dell'ultima parola della sessione precedente

// Mescolamento di Fisher-Yates: come mescolare un mazzo di carte.
// Dall'ultima posizione alla seconda, scambia ogni carta con una
// scelta a caso tra quelle che la precedono (lei compresa).
// Ogni ordine possibile ha la stessa probabilità.
function mescola(v) {
  for (let i = v.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [v[i], v[j]] = [v[j], v[i]];
  }
  return v;
}

async function avviaSessione(gruppo) {
  let lista = (await DB.tutte()).filter(p => p.attiva && (!gruppo || p.gruppi.includes(gruppo)));
  // Prima le parole viste meno volte e da più tempo
  lista.sort((a, b) => (a.viste - b.viste) || ((a.ultimaVista || 0) - (b.ultimaVista || 0)));
  lista = lista.slice(0, imp.perSessione);
  if (!lista.length) return;
  if (imp.casuale) {
    mescola(lista);
    // La prima parola non deve essere l'ultima vista nella sessione precedente
    if (lista.length > 1 && lista[0].id === ultimaMostrata) {
      const j = 1 + Math.floor(Math.random() * (lista.length - 1));
      [lista[0], lista[j]] = [lista[j], lista[0]];
    }
  }

  sessione = { lista, indice: -1, giro: 0 };
  mostra('sessione');
  try { await document.documentElement.requestFullscreen(); } catch (e) {}
  try { blocco = await navigator.wakeLock.request('screen'); } catch (e) {}
  $('#avanti').classList.toggle('nascosto', imp.automatico);
  $('#indietro').classList.toggle('nascosto', imp.automatico);
  prossima();
}

function prossima() {
  if (!sessione) return;
  sessione.indice++;
  if (sessione.indice >= sessione.lista.length) return fineSessione();
  mostraParola(sessione.lista[sessione.indice]);
}

function precedente() {
  if (!sessione || sessione.indice <= 0) return;
  if (sessione.finita) {               // dalla stella si torna all'ultima parola
    sessione.finita = false;
    sessione.indice = sessione.lista.length;
    $('#avanti').classList.remove('nascosto');
  }
  sessione.indice--;
  mostraParola(sessione.lista[sessione.indice]);
}

// "giro" serve a interrompere le attese se si tocca › o × nel frattempo
async function mostraParola(p) {
  const giro = ++sessione.giro;
  const ancora = () => sessione && sessione.giro === giro;

  $('#foto').classList.add('nascosto');
  $('#stella').classList.add('nascosto');
  // La freccia indietro non serve sulla prima parola
  $('#indietro').style.visibility = sessione.indice > 0 ? 'visible' : 'hidden';
  ultimaMostrata = p.id;

  // Un attimo di bianco tra una parola e l'altra: la parola nuova
  // compare tutta intera e ferma, come un cartoncino girato
  const el = $('#parola');
  el.style.visibility = 'hidden';
  if (imp.bianco > 0) { await attesa(imp.bianco * 1000); if (!ancora()) return; }
  el.textContent = p.testo;
  el.classList.remove('nascosto');
  adatta(el);
  el.style.visibility = 'visible';

  // Lo sguardo arriva prima sulla parola, poi la voce la "legge"
  await attesa(imp.attesaVoce * 1000); if (!ancora()) return;
  if (imp.suono) { await Audio2.suona(p.audio); if (!ancora()) return; }
  else { await attesa(1000); if (!ancora()) return; }   // senza suono: tempo per dirla a voce

  p.viste = (p.viste || 0) + 1;
  p.ultimaVista = Date.now();
  DB.salva(p);

  // Foto: solo DOPO, e mai insieme alla parola
  if (imp.fotoDopo && p.foto) {
    await attesa(imp.pausa * 1000 / 2); if (!ancora()) return;
    const f = $('#foto');
    if (f.src) URL.revokeObjectURL(f.src);
    f.src = URL.createObjectURL(p.foto);
    el.classList.add('nascosto');
    f.classList.remove('nascosto');
    await attesa(2000); if (!ancora()) return;
  }
  if (imp.automatico) {
    await attesa(imp.pausa * 1000); if (!ancora()) return;
    prossima();
  }
}

// Rimpicciolisce la parola finché non entra in larghezza
function adatta(el) {
  let fs = innerHeight * imp.dimensione / 100;
  el.style.fontSize = fs + 'px';
  while (el.scrollWidth > innerWidth * 0.92 && fs > 20) {
    fs *= 0.94;
    el.style.fontSize = fs + 'px';
  }
}

function fineSessione() {
  sessione.giro++;
  $('#parola').classList.add('nascosto');
  $('#foto').classList.add('nascosto');
  $('#stella').classList.remove('nascosto');
  $('#avanti').classList.add('nascosto');
  $('#indietro').style.visibility = imp.automatico ? 'hidden' : 'visible';
  sessione.finita = true;
}

function esciSessione() {
  Audio2.ferma();
  sessione = null;
  if (blocco) { blocco.release().catch(() => {}); blocco = null; }
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  mostra('home');
  disegnaHome();
}

// Tocchi durante la sessione
$('#parola').addEventListener('click', () => {       // tocca la parola: la risente
  if (sessione && !sessione.finita && imp.suono) Audio2.suona(sessione.lista[sessione.indice].audio);
});
$('#avanti').addEventListener('click', e => { e.stopPropagation(); Audio2.ferma(); prossima(); });
$('#indietro').addEventListener('click', e => { e.stopPropagation(); Audio2.ferma(); precedente(); });
$('#esci-sessione').addEventListener('click', e => { e.stopPropagation(); esciSessione(); });
$('#cartellone').addEventListener('click', e => {    // tocco sulla stella finale: torna alla home
  if (sessione && sessione.finita) esciSessione();
});
addEventListener('resize', () => { if (sessione && !sessione.finita) adatta($('#parola')); });

// ---------------------------------------------------------------------
// 5. AREA NONNI - ELENCO PAROLE
// ---------------------------------------------------------------------
function apriAreaNonni() {
  mostra('genitori');
  apriScheda('parole');
}
$('#esci-genitori').onclick = () => { Audio2.ferma(); mostra('home'); disegnaHome(); };

function apriScheda(nome) {
  $$('.schede button').forEach(b => b.classList.toggle('attiva', b.dataset.scheda === nome));
  $$('.scheda').forEach(s => s.classList.toggle('attiva', s.id === 'scheda-' + nome));
  if (nome === 'parole') disegnaElenco();
  if (nome === 'gruppi') disegnaGruppi();
  if (nome === 'impostazioni') caricaFormImp();
  if (nome === 'archivio') mostraSpazio();
}
$$('.schede button').forEach(b => b.onclick = () => apriScheda(b.dataset.scheda));

// I gruppi creati vengono ricordati anche se sono ancora vuoti
function gruppiCreati() {
  try { return JSON.parse(localStorage.getItem('leggiamo-gruppi') || '[]'); } catch (e) { return []; }
}
function salvaGruppiCreati(lista) {
  try { localStorage.setItem('leggiamo-gruppi', JSON.stringify([...new Set(lista)])); } catch (e) {}
}
// Tutti i gruppi: quelli creati + quelli usati dalle parole, in ordine alfabetico
async function elencoGruppi() {
  const s = new Set(gruppiCreati());
  (await DB.tutte()).forEach(p => p.gruppi.forEach(g => s.add(g)));
  return [...s].sort((a, b) => a.localeCompare(b));
}

async function disegnaElenco() {
  const tutte = await DB.tutte();
  const gruppi = await elencoGruppi();
  const sel = $('#filtro-gruppo');
  const scelto = sel.value;
  sel.innerHTML = '<option value="">tutti</option>' + gruppi.map(g => `<option>${esc(g)}</option>`).join('');
  sel.value = gruppi.includes(scelto) ? scelto : '';

  const lista = tutte.filter(p => !sel.value || p.gruppi.includes(sel.value))
                     .sort((a, b) => a.testo.localeCompare(b.testo));
  // Le miniature delle foto sono URL temporanei: li libero a ogni ridisegno
  $$('#elenco img').forEach(i => URL.revokeObjectURL(i.src));
  $('#elenco').innerHTML = lista.length ? lista.map(p => `
    <li class="${p.attiva ? '' : 'riposo'}" data-id="${p.id}">
      <button class="btn piccolo" data-a="ascolta" ${p.audio ? '' : 'disabled'} aria-label="Ascolta">▶</button>
      <span class="testo">${esc(p.testo)}</span>
      ${p.foto ? `<img src="${URL.createObjectURL(p.foto)}" alt="">` : ''}
      <span class="info">${p.gruppi.length ? esc(p.gruppi.join(', ')) : '<b>nessun gruppo</b>'} · vista ${p.viste || 0} volte${p.attiva ? '' : ' · a riposo'}${p.audio ? '' : ' · <b>senza suono</b>'}</span>
      <span class="azioni">
        <button class="btn piccolo" data-a="riposo">${p.attiva ? 'metti a riposo' : 'riattiva'}</button>
        <button class="btn piccolo" data-a="modifica">modifica</button>
        <button class="btn piccolo rosso" data-a="elimina">elimina</button>
      </span>
    </li>`).join('') : '<p class="nota">Nessuna parola. Premi «+ nuova parola».</p>';
}
$('#filtro-gruppo').onchange = disegnaElenco;

$('#elenco').addEventListener('click', async e => {
  const b = e.target.closest('button[data-a]'); if (!b) return;
  const id = Number(b.closest('li').dataset.id);
  const p = await DB.leggi(id);
  switch (b.dataset.a) {
    case 'ascolta': Audio2.suona(p.audio); break;
    case 'modifica': editor(p); break;
    case 'riposo': p.attiva = !p.attiva; await DB.salva(p); disegnaElenco(); break;
    case 'elimina':
      if (await conferma(`Eliminare la parola «${esc(p.testo)}» con il suo suono e la sua foto?`, 'Elimina')) {
        await DB.cancella(id); disegnaElenco();
      }
  }
});

// ---------- Scelta dei gruppi con bottoni "accendi/spegni" ----------
const HTML_SCELTA_GRUPPI = `
  <div class="riquadro">
    <strong>Gruppi <span class="nota">(tocca per accendere o spegnere; una parola può stare in più gruppi)</span></strong>
    <div class="chip-riga"></div>
    <div class="riga">
      <input type="text" class="nuovo-gruppo" placeholder="nuovo gruppo…" autocomplete="off" autocapitalize="none">
      <button type="button" class="btn agg-gruppo">+ crea</button>
    </div>
  </div>`;

// Disegna i bottoni dentro la finestra "f"; restituisce una funzione
// che, chiamata al momento del salvataggio, dà l'elenco dei gruppi scelti
function sceltaGruppi(f, tutti, scelti) {
  const sel = new Set(scelti);
  const riga = f.querySelector('.chip-riga'), nuovo = f.querySelector('.nuovo-gruppo');
  const disegna = () => {
    const nomi = [...new Set([...tutti, ...sel])].sort((a, b) => a.localeCompare(b));
    riga.innerHTML = nomi.length
      ? nomi.map(g => `<button type="button" class="chip ${sel.has(g) ? 'scelto' : ''}" data-g="${esc(g)}">${esc(g)}</button>`).join('')
      : '<span class="nota">Nessun gruppo: scrivine uno qui sotto e premi «+ crea».</span>';
  };
  riga.onclick = e => {
    const b = e.target.closest('.chip'); if (!b) return;
    sel.has(b.dataset.g) ? sel.delete(b.dataset.g) : sel.add(b.dataset.g);
    disegna();
  };
  const aggiungi = () => {
    const g = nuovo.value.trim(); if (!g) return;
    sel.add(g); nuovo.value = ''; disegna();
  };
  f.querySelector('.agg-gruppo').onclick = aggiungi;
  nuovo.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); aggiungi(); } };
  disegna();
  return () => { aggiungi(); return [...sel]; };   // se c'è un nome scritto ma non "creato", lo prendo lo stesso
}

// ---------- Inserimento / modifica di una parola ----------
$('#nuova').onclick = () => editor(null);

async function editor(originale) {
  // Copia di lavoro del record (se nuovo, record vuoto)
  const p = originale ? { ...originale } : {
    testo: '', gruppi: $('#filtro-gruppo').value ? [$('#filtro-gruppo').value] : [], audio: null, foto: null,
    attiva: true, stato: 'nuova', viste: 0, ultimaVista: null, creata: Date.now()
  };
  const gruppi = await elencoGruppi();
  const f = apriFinestra(`
    <h2>${originale ? 'Modifica parola' : 'Nuova parola'}</h2>
    <label>Parola (in minuscolo)
      <input type="text" id="e-testo" value="${esc(p.testo)}" autocomplete="off" autocapitalize="none" spellcheck="false"></label>
    ${HTML_SCELTA_GRUPPI}
    <div class="riquadro">
      <strong>Suono</strong>
      <span id="e-stato-audio" class="nota"></span>
      <div class="riga">
        <button class="btn" id="e-registra">● registra</button>
        <label class="btn">scegli file audio… <input type="file" id="e-file-audio" accept="audio/*" hidden></label>
        <button class="btn" id="e-ascolta">▶ ascolta</button>
      </div>
    </div>
    <div class="riquadro">
      <strong>Foto <span class="nota">(facoltativa: si vede solo dopo la parola, se lo attivi nelle impostazioni)</span></strong>
      <img id="e-foto" alt="" class="nascosto">
      <div class="riga">
        <label class="btn">scegli o scatta foto… <input type="file" id="e-file-foto" accept="image/*" hidden></label>
        <button class="btn rosso" id="e-togli-foto">togli foto</button>
      </div>
    </div>
    <div class="pulsanti">
      <button class="btn" id="e-annulla">Annulla</button>
      <button class="btn primario" id="e-salva">Salva</button>
    </div>`);

  const leggiGruppi = sceltaGruppi(f, gruppi, p.gruppi);

  const aggiorna = () => {
    f.querySelector('#e-stato-audio').textContent = p.audio ? 'suono presente' : 'nessun suono: registralo o scegli un file mp3';
    f.querySelector('#e-ascolta').disabled = !p.audio;
    const img = f.querySelector('#e-foto');
    if (img.src) URL.revokeObjectURL(img.src);
    if (p.foto) { img.src = URL.createObjectURL(p.foto); img.classList.remove('nascosto'); }
    else { img.removeAttribute('src'); img.classList.add('nascosto'); }
    f.querySelector('#e-togli-foto').disabled = !p.foto;
  };
  aggiorna();

  // Registrazione: primo tocco avvia, secondo tocco ferma
  const reg = f.querySelector('#e-registra');
  let registrando = false;
  reg.onclick = async () => {
    if (!registrando) {
      try { await Audio2.iniziaRegistrazione(); }
      catch (e) { f.querySelector('#e-stato-audio').textContent = 'Microfono non disponibile: serve il permesso del browser.'; return; }
      registrando = true; reg.textContent = '■ ferma'; reg.classList.add('registrando');
    } else {
      registrando = false; reg.textContent = '● registra'; reg.classList.remove('registrando');
      let blob = await Audio2.fermaRegistrazione();
      if (blob && imp.pulisciAudio) blob = await Audio2.ripulisci(blob);
      p.audio = blob; aggiorna(); Audio2.suona(p.audio);
    }
  };
  f.querySelector('#e-file-audio').onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    p.audio = imp.pulisciAudio ? await Audio2.ripulisci(file) : file;
    // Se la parola è vuota, la ricavo dal nome del file (cane.mp3 → cane)
    const t = f.querySelector('#e-testo');
    if (!t.value.trim()) t.value = nomeDaFile(file.name);
    aggiorna(); Audio2.suona(p.audio);
  };
  f.querySelector('#e-ascolta').onclick = () => Audio2.suona(p.audio);
  f.querySelector('#e-file-foto').onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    p.foto = await riduciFoto(file); aggiorna();
  };
  f.querySelector('#e-togli-foto').onclick = () => { p.foto = null; aggiorna(); };
  f.querySelector('#e-annulla').onclick = async () => {
    if (registrando) await Audio2.fermaRegistrazione();
    Audio2.ferma(); chiudiFinestra();
  };
  f.querySelector('#e-salva').onclick = async () => {
    if (registrando) return;
    p.testo = f.querySelector('#e-testo').value.trim();
    p.gruppi = leggiGruppi();
    if (!p.testo) { f.querySelector('#e-testo').focus(); return; }
    Audio2.ferma();
    salvaGruppiCreati([...gruppiCreati(), ...p.gruppi]);

    // La chiave è la parola: se esiste già un'altra «mamma», le unisco
    const doppia = (await DB.tutte()).find(x => x.testo === p.testo && x.id !== p.id);
    if (!doppia) {
      await DB.salva(p);
    } else {
      doppia.gruppi = [...new Set([...doppia.gruppi, ...p.gruppi])];
      if (p.foto) doppia.foto = p.foto;
      if (p.audio && (!doppia.audio || await conferma(
          `«${esc(p.testo)}» esiste già: le aggiungo i gruppi scelti.<br>Vuoi anche <b>sostituire la sua voce</b> con quella nuova?`,
          'Sostituisci la voce', 'Tieni la vecchia'))) doppia.audio = p.audio;
      if (p.id) await DB.cancella(p.id);   // il record rinominato confluisce nell'altro
      await DB.salva(doppia);
    }
    chiudiFinestra();
    disegnaElenco();
  };
  if (!originale) f.querySelector('#e-testo').focus();
}

// "cane.mp3" → "cane";  "palla_rossa.mp3" → "palla rossa"
const nomeDaFile = n => n.normalize('NFC').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().toLowerCase();

// ---------- Importazione di molti file audio in una volta ----------
$('#importa-mp3').onclick = async () => {
  const gruppi = await elencoGruppi();
  const f = apriFinestra(`
    <h2>Importa più file audio</h2>
    <p class="nota">Ogni file diventa una parola: il nome del file è la parola
       (es. <b>cane.mp3</b> → «cane»). Se una parola c'è già, le aggiungo solo i gruppi scelti.</p>
    ${HTML_SCELTA_GRUPPI}
    <p id="i-stato" class="nota"></p>
    <div class="pulsanti">
      <button class="btn" id="i-annulla">Chiudi</button>
      <label class="btn primario">scegli i file… <input type="file" id="i-file" accept="audio/*" multiple hidden></label>
    </div>`);
  const leggiGruppi = sceltaGruppi(f, gruppi, $('#filtro-gruppo').value ? [$('#filtro-gruppo').value] : []);
  f.querySelector('#i-annulla').onclick = () => { chiudiFinestra(); disegnaElenco(); };
  f.querySelector('#i-file').onchange = async e => {
    const files = [...e.target.files];
    const gruppiScelti = leggiGruppi();
    salvaGruppiCreati([...gruppiCreati(), ...gruppiScelti]);
    const esistenti = new Map((await DB.tutte()).map(p => [p.testo, p]));
    let fatte = 0, aggiornate = 0;
    for (const file of files) {
      const testo = nomeDaFile(file.name);
      f.querySelector('#i-stato').textContent = `Importo «${testo}»… (${fatte + aggiornate + 1} di ${files.length})`;
      const vecchia = esistenti.get(testo);
      if (vecchia) {
        vecchia.gruppi = [...new Set([...vecchia.gruppi, ...gruppiScelti])];
        await DB.salva(vecchia); aggiornate++; continue;
      }
      const audio = imp.pulisciAudio ? await Audio2.ripulisci(file) : file;
      const nuova = { testo, gruppi: [...gruppiScelti], audio, foto: null, attiva: true, stato: 'nuova', viste: 0, ultimaVista: null, creata: Date.now() };
      nuova.id = await DB.salva(nuova);
      esistenti.set(testo, nuova); fatte++;
    }
    f.querySelector('#i-stato').textContent = `Fatto: ${fatte} parole nuove` + (aggiornate ? `, ${aggiornate} già presenti (ho aggiunto i gruppi).` : '.');
    $('#filtro-gruppo').value = '';
  };
};

// ---------------------------------------------------------------------
// 5b. AREA NONNI - SCHEDA GRUPPI
// ---------------------------------------------------------------------
async function disegnaGruppi() {
  const tutte = await DB.tutte();
  const gruppi = await elencoGruppi();
  $('#elenco-gruppi').innerHTML = gruppi.length ? gruppi.map(g => {
    const n = tutte.filter(p => p.gruppi.includes(g)).length;
    return `<li data-g="${esc(g)}">
      <span class="testo">${esc(g)}</span>
      <span class="info">${n} ${n === 1 ? 'parola' : 'parole'}</span>
      <span class="azioni">
        <button class="btn piccolo" data-a="parole">scegli le parole</button>
        <button class="btn piccolo" data-a="rinomina">rinomina</button>
        <button class="btn piccolo rosso" data-a="elimina">elimina</button>
      </span></li>`;
  }).join('') : '<p class="nota">Nessun gruppo. Scrivi un nome qui sopra e premi «+ crea gruppo».</p>';
}

$('#g-crea').onclick = async () => {
  const nome = $('#g-nuovo').value.trim(); if (!nome) return $('#g-nuovo').focus();
  salvaGruppiCreati([...gruppiCreati(), nome]);
  $('#g-nuovo').value = '';
  await disegnaGruppi();
  scegliParole(nome);       // appena creato, si scelgono subito le parole
};
$('#g-nuovo').onkeydown = e => { if (e.key === 'Enter') $('#g-crea').click(); };

$('#elenco-gruppi').addEventListener('click', async e => {
  const b = e.target.closest('button[data-a]'); if (!b) return;
  const g = b.closest('li').dataset.g;
  const tutte = await DB.tutte();
  if (b.dataset.a === 'parole') return scegliParole(g);
  if (b.dataset.a === 'rinomina') {
    const nuovo = await chiediTesto(`Nuovo nome per «${esc(g)}»`, g);
    if (!nuovo || nuovo === g) return;
    for (const p of tutte) if (p.gruppi.includes(g)) {
      p.gruppi = [...new Set(p.gruppi.map(x => x === g ? nuovo : x))];
      await DB.salva(p);
    }
    salvaGruppiCreati(gruppiCreati().map(x => x === g ? nuovo : x));
  }
  if (b.dataset.a === 'elimina') {
    if (!await conferma(`Eliminare il gruppo «${esc(g)}»?<br>Le parole <b>restano</b>: tolgo solo il gruppo.`, 'Elimina gruppo')) return;
    for (const p of tutte) if (p.gruppi.includes(g)) {
      p.gruppi = p.gruppi.filter(x => x !== g);
      await DB.salva(p);
    }
    salvaGruppiCreati(gruppiCreati().filter(x => x !== g));
  }
  disegnaGruppi();
});

// Finestra con tutte le parole: si accendono quelle che fanno parte del gruppo
async function scegliParole(g) {
  const tutte = (await DB.tutte()).sort((a, b) => a.testo.localeCompare(b.testo));
  const f = apriFinestra(`<h2>Parole del gruppo «${esc(g)}»</h2>
    <p class="nota">Tocca le parole per metterle o toglierle dal gruppo.</p>
    <div class="chip-riga">${tutte.length ? tutte.map(p =>
      `<button type="button" class="chip parola ${p.gruppi.includes(g) ? 'scelto' : ''}" data-id="${p.id}">${esc(p.testo)}</button>`).join('')
      : '<span class="nota">Non ci sono ancora parole.</span>'}</div>
    <p class="nota" id="sp-conta"></p>
    <div class="pulsanti"><button class="btn primario" id="sp-fatto">Fatto</button></div>`);
  const conta = () => f.querySelector('#sp-conta').textContent = `Nel gruppo: ${f.querySelectorAll('.chip.scelto').length}`;
  conta();
  f.querySelector('.chip-riga').onclick = async e => {
    const c = e.target.closest('.chip'); if (!c) return;
    const p = await DB.leggi(Number(c.dataset.id));
    p.gruppi = p.gruppi.includes(g) ? p.gruppi.filter(x => x !== g) : [...p.gruppi, g];
    await DB.salva(p);
    c.classList.toggle('scelto', p.gruppi.includes(g));
    conta();
  };
  f.querySelector('#sp-fatto').onclick = () => { chiudiFinestra(); disegnaGruppi(); };
}

// ---------------------------------------------------------------------
// 6. SCHEDA IMPOSTAZIONI
// ---------------------------------------------------------------------
function caricaFormImp() {
  const form = $('#form-imp');
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') el.checked = imp[el.name];
    else if (el.name === 'automatico') el.value = imp.automatico ? '1' : '0';
    else el.value = imp[el.name];
  }
  anteprima();
}
$('#form-imp').addEventListener('input', e => {
  const el = e.target;
  if (el.type === 'checkbox') imp[el.name] = el.checked;
  else if (el.name === 'automatico') imp.automatico = el.value === '1';
  else if (el.type === 'number' || el.type === 'range') {
    const n = Number(el.value);
    if (el.value !== '' && n >= Number(el.min || 0)) imp[el.name] = n;
  }
  else imp[el.name] = el.value;
  salvaImp();
  anteprima();
});
function anteprima() {
  $('#val-dim').textContent = imp.dimensione;
  // L'anteprima è alta 220 px: la scalo rispetto all'altezza vera dello schermo
  $('#anteprima span').style.fontSize = (220 * imp.dimensione / 100 * 1.6) + 'px';
}

// ---------------------------------------------------------------------
// 7. COPIA DI SICUREZZA (file .json con dentro suoni e foto)
// ---------------------------------------------------------------------
const blobInTesto = b => b ? new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); }) : null;
const testoInBlob = async s => s ? (await fetch(s)).blob() : null;

$('#esporta').onclick = async () => {
  const parole = await DB.tutte();
  const righe = [];
  for (const p of parole) righe.push({ ...p, id: undefined, audio: await blobInTesto(p.audio), foto: await blobInTesto(p.foto) });
  const file = new Blob([JSON.stringify({ app: 'leggiamo', versione: 2, impostazioni: imp, gruppi: await elencoGruppi(), parole: righe })], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  const oggi = new Date(), dd = n => String(n).padStart(2, '0');
  a.download = `leggiamo-${oggi.getFullYear()}-${dd(oggi.getMonth() + 1)}-${dd(oggi.getDate())}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};

$('#importa-copia').onchange = async e => {
  const file = e.target.files[0]; if (!file) return;
  e.target.value = '';
  let dati;
  try { dati = JSON.parse(await file.text()); if (dati.app !== 'leggiamo') throw 0; }
  catch (err) { return avviso('Questo file non è una copia di «leggiamo».'); }
  if (!await conferma(`La copia contiene ${dati.parole.length} parole. Le aggiungo a quelle presenti (alle parole già presenti aggiungo solo i gruppi)?`, 'Ripristina')) return;
  salvaGruppiCreati([...gruppiCreati(), ...(dati.gruppi || [])]);
  const esistenti = new Map((await DB.tutte()).map(p => [p.testo, p]));
  let n = 0;
  for (const r of dati.parole) {
    DB.normalizza(r);
    const vecchia = esistenti.get(r.testo);
    if (vecchia) {   // già presente: aggiungo solo i gruppi mancanti
      vecchia.gruppi = [...new Set([...vecchia.gruppi, ...r.gruppi])];
      await DB.salva(vecchia); continue;
    }
    delete r.id;
    r.audio = await testoInBlob(r.audio);
    r.foto = await testoInBlob(r.foto);
    await DB.salva(r); n++;
  }
  avviso(`Ripristinate ${n} parole.`);
  mostraSpazio();
};

async function mostraSpazio() {
  const n = (await DB.tutte()).length;
  let t = `Parole in archivio: ${n}.`;
  try { const s = await navigator.storage.estimate(); t += ` Spazio usato: ${(s.usage / 1048576).toFixed(1)} MB.`; } catch (e) {}
  try { if (await navigator.storage.persisted()) t += ' Archivio protetto dalla pulizia automatica del browser.'; } catch (e) {}
  $('#spazio').textContent = t;
}

// ---------------------------------------------------------------------
// 8. AVVIO
// ---------------------------------------------------------------------
salvaImp();
disegnaHome();
// Chiede al browser di non cancellare mai l'archivio per far spazio
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
// Il "service worker" permette all'app di funzionare anche senza internet
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

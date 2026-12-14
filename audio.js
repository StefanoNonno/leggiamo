// =====================================================================
//  audio.js - REGISTRARE, RIPULIRE E SUONARE
// =====================================================================

const Audio2 = (() => {

  // ---------- Riproduzione ----------
  const lettore = new Audio();
  let urlCorrente = null;

  // Suona un Blob e "aspetta" che finisca (restituisce una Promise)
  function suona(blob) {
    return new Promise(ok => {
      ferma();
      if (!blob) return ok();
      urlCorrente = URL.createObjectURL(blob);
      lettore.src = urlCorrente;
      lettore.onended = () => ok();
      lettore.onerror = () => ok();
      lettore.play().catch(() => ok());
    });
  }
  function ferma() {
    lettore.pause();
    lettore.onended = null;
    if (urlCorrente) { URL.revokeObjectURL(urlCorrente); urlCorrente = null; }
  }

  // ---------- Registrazione dal microfono ----------
  let registratore = null, pezzi = [], flusso = null;

  async function iniziaRegistrazione() {
    flusso = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    pezzi = [];
    registratore = new MediaRecorder(flusso);
    registratore.ondataavailable = e => { if (e.data.size) pezzi.push(e.data); };
    registratore.start();
  }

  function fermaRegistrazione() {
    return new Promise(ok => {
      if (!registratore) return ok(null);
      registratore.onstop = () => {
        flusso.getTracks().forEach(t => t.stop());   // spegne il microfono
        const blob = new Blob(pezzi, { type: registratore.mimeType || 'audio/webm' });
        registratore = null;
        ok(blob);
      };
      registratore.stop();
    });
  }

  // ---------- Pulizia del suono ----------
  // 1) taglia il silenzio prima e dopo la parola, così il suono parte
  //    nello stesso istante in cui la parola compare
  // 2) porta il volume a un livello uniforme
  // 3) salva in formato WAV a 22 kHz (leggibile da qualunque tablet)
  // Se qualcosa va storto restituisce il suono originale.
  async function ripulisci(blob) {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
      ctx.close();

      // Ricampiona a 22050 Hz mono
      const FREQ = 22050;
      const off = new OfflineAudioContext(1, Math.ceil(buf.duration * FREQ), FREQ);
      const src = off.createBufferSource();
      src.buffer = buf; src.connect(off.destination); src.start();
      const dati = (await off.startRendering()).getChannelData(0);

      // Cerca il picco e l'inizio/fine del parlato (finestre di 10 ms)
      let picco = 0;
      for (const v of dati) picco = Math.max(picco, Math.abs(v));
      if (picco < 0.005) return blob;                    // solo silenzio: lascio stare
      const fin = Math.round(FREQ / 100), soglia = picco * 0.06;
      const energia = i => { let s = 0; for (let k = i; k < i + fin && k < dati.length; k++) s = Math.max(s, Math.abs(dati[k])); return s; };
      let inizio = 0, fine = dati.length;
      for (let i = 0; i < dati.length; i += fin) if (energia(i) > soglia) { inizio = i; break; }
      for (let i = dati.length - fin; i > 0; i -= fin) if (energia(i) > soglia) { fine = i + fin; break; }
      inizio = Math.max(0, inizio - Math.round(FREQ * 0.08));          // 80 ms di margine prima
      fine = Math.min(dati.length, fine + Math.round(FREQ * 0.20));    // 200 ms dopo

      const guadagno = 0.89 / picco;
      const pezzo = dati.subarray(inizio, fine).map(v => v * guadagno);
      return codificaWav(pezzo, FREQ);
    } catch (e) {
      console.warn('Pulizia audio non riuscita, tengo l\'originale', e);
      return blob;
    }
  }

  // Scrive l'intestazione WAV (44 byte) e i campioni a 16 bit
  function codificaWav(campioni, freq) {
    const b = new ArrayBuffer(44 + campioni.length * 2), v = new DataView(b);
    const scrivi = (pos, s) => { for (let i = 0; i < s.length; i++) v.setUint8(pos + i, s.charCodeAt(i)); };
    scrivi(0, 'RIFF'); v.setUint32(4, 36 + campioni.length * 2, true); scrivi(8, 'WAVE');
    scrivi(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, freq, true); v.setUint32(28, freq * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    scrivi(36, 'data'); v.setUint32(40, campioni.length * 2, true);
    for (let i = 0; i < campioni.length; i++) {
      const s = Math.max(-1, Math.min(1, campioni[i]));
      v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return new Blob([b], { type: 'audio/wav' });
  }

  return { suona, ferma, iniziaRegistrazione, fermaRegistrazione, ripulisci };
})();

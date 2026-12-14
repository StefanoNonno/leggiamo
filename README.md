# Leggiamo — Fase 1

App per tablet (PWA) in stile Doman: parole grandi, rosse e in minuscolo, con il suono.

## I file

| File | A cosa serve |
|---|---|
| `index.html` | Le tre schermate: home, sessione, area nonni |
| `style.css` | Aspetto grafico |
| `db.js` | L'archivio delle parole (IndexedDB, nel tablet) |
| `audio.js` | Registrazione, pulizia e riproduzione dei suoni |
| `app.js` | Il programma principale |
| `sw.js` | Permette all'app di funzionare senza internet |
| `manifest.webmanifest` | Nome e icona per installarla come app |
| `font/` | Carattere Andika (licenza libera SIL OFL) |
| `icone/` | Icone dell'app |

## Come metterla sul tablet (GitHub Pages, gratuito)

Il microfono e l'installazione funzionano solo se l'app è su un indirizzo `https://`.

1. Creare un account gratuito su github.com.
2. Creare un nuovo repository pubblico, per esempio `leggiamo`.
3. «Add file → Upload files»: trascinare **il contenuto** della cartella (non la cartella stessa), poi «Commit changes».
4. Settings → Pages → Branch: `main`, cartella `/ (root)` → Save.
5. Dopo un paio di minuti l'app è su `https://NOMEUTENTE.github.io/leggiamo/`.
6. Sul tablet aprire quell'indirizzo con **Chrome** → menu ⋮ → «Installa app» (o «Aggiungi a schermata Home»).

Nota: il repository pubblico contiene solo il programma. Parole, voci e foto restano nel tablet.

## Uso

- **Area nonni:** tenere premuto l'ingranaggio in alto a destra per 3 secondi.
- **Nuova parola:** si scrive la parola, poi si registra la voce (● registra, si parla, ■ ferma) oppure si sceglie un mp3.
- **Gruppi:** una parola può stare in più gruppi (per esempio «mamma» in *famiglia* e in *donne*). Ogni parola ha una sola voce e un solo contatore, qualunque sia il gruppo.
  - Nella scheda **Gruppi** si crea un gruppo, poi con **scegli le parole** si accendono quelle che ne fanno parte. Da qui si può anche rinominare o eliminare un gruppo: le parole restano.
  - Nella finestra della parola i gruppi sono bottoni da accendere e spegnere; con **+ crea** se ne aggiunge uno nuovo.
  - Se si inserisce una parola che esiste già, le due vengono unite.
- **Importa più file audio:** si scelgono molti mp3 insieme; da `cane.mp3` nasce la parola «cane». Se la parola esiste già, le vengono aggiunti i gruppi scelti.
- **Metti a riposo:** la parola resta in archivio ma non compare nelle sessioni (rotazione alla Doman).
- **Sessione:** dalla home si tocca un gruppo. Tra una parola e l'altra c'è un attimo di schermo bianco (0,3 s, regolabile). Toccando la parola si risente il suono. In modalità manuale ‹ torna indietro e › va avanti. × chiude la sessione. L'ordine delle parole è mescolato a ogni sessione.
- **Suono:** nelle Impostazioni si regola l'attesa tra la comparsa della parola e la voce (di base 1 secondo). Si può anche spegnere il suono: la parola la dice il nonno, o la bambina stessa.
- **Copia di sicurezza:** salva un file `.json` con tutto (parole, voci, foto). Serve anche per passare i dati su un altro tablet.
- **Consiglio:** con «Fissa app» di Android (Impostazioni → Sicurezza) la bambina non può uscire dall'app.

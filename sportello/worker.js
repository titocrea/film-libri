/* Sportello dei prezzi, per l'app Collezione: un Worker di Cloudflare, che si aggiorna da solo a ogni modifica di questo file.
   Un'app web non può leggere le pagine di un negozio: questo programma le legge al suo posto e gliele passa così come sono.
   Legge SOLO la pagina di un libro, dal suo ISBN, nei tre negozi qui sotto, e risponde solo all'app.
   Non conserva nulla: né i libri chiesti né chi li chiede. */
const APP = 'https://titocrea.github.io';
const NEGOZI = {
  feltrinelli: (i) => `https://www.lafeltrinelli.it/libro/e/${i}`,
  ibs: (i) => `https://www.ibs.it/libro/e/${i}`,
  universitaria: (i) => `https://www.libreriauniversitaria.it/libro/libro/${i}`,
};
const PROVA = '9788804728962'; /* Poirot a Styles Court, 14 euro il 29 dicembre 2026 */

const isbnGiusto = (i) =>
  /^97[89]\d{10}$/.test(i) && [...i].reduce((s, c, n) => s + c * (n % 2 ? 3 : 1), 0) % 10 === 0;

/* quante volte rileggere un libro lo decide l'app: al massimo una al giorno */
const leggi = (negozio, isbn, chi) =>
  fetch(NEGOZI[negozio](isbn), {
    headers: {
      'User-Agent': chi.headers.get('User-Agent') || 'Collezione',
      Accept: 'text/html',
      'Accept-Language': 'it-IT,it;q=0.9',
    },
    signal: AbortSignal.timeout(12000),
  });

const testo = (t, stato = 200) =>
  new Response(t, {
    status: stato,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });

/* aprendo l'indirizzo dal browser: dice quali negozi rispondono */
const controllo = async (chi) => {
  const righe = await Promise.all(
    Object.keys(NEGOZI).map(async (n) => {
      try {
        const r = await leggi(n, PROVA, chi),
          t = await r.text(),
          prezzi = [...new Set((t.match(/\d{1,3},\d\d(?=\s*(?:€|&euro;|&#8364;))/g) || []).slice(0, 12))];
        const bene = r.ok && t.includes(PROVA);
        return (
          `${bene ? 'OK' : 'NO'}  ${n}: risposta ${r.status}, ${Math.round(t.length / 1000)} mila caratteri` +
          (prezzi.length ? `, prezzi visti ${prezzi.join(' / ')}` : '')
        );
      } catch (e) {
        return `NO  ${n}: ${e.name}`;
      }
    }),
  );
  return testo(`Sportello dei prezzi acceso (versione 1).\nLibro di prova: ${PROVA}\n\n${righe.join('\n')}\n`);
};

/* ?vedi=feltrinelli: la pagina di prova senza stili, disegni e programmi, per capire com'è fatta */
const vedi = async (n, chi) => {
  const r = await leggi(n, PROVA, chi),
    t = await r.text(),
    dati = t.match(/<script[^>]*ld\+json[^>]*>[\s\S]*?<\/script>/gi) || [],
    corpo = t
      .slice(Math.max(0, t.search(/<h1/i)))
      .replace(/<(script|style|svg|noscript)\b[\s\S]*?<\/\1>/gi, '')
      .replace(/\s+/g, ' ');
  return testo(`${r.status} ${r.url}\n\n${dati.join('\n').slice(0, 15000)}\n\n${corpo.slice(0, 60000)}`);
};

export default {
  async fetch(chi) {
    const u = new URL(chi.url),
      negozio = u.searchParams.get('negozio'),
      isbn = u.searchParams.get('isbn') || '',
      v = u.searchParams.get('vedi');
    if (chi.method !== 'GET') return testo('Solo lettura', 405);
    if (v) return Object.hasOwn(NEGOZI, v) ? vedi(v, chi) : testo('Negozio sconosciuto', 400);
    if (!negozio) return u.pathname === '/' ? controllo(chi) : testo('Niente qui', 404);
    if (chi.headers.get('Origin') !== APP) return testo('Rispondo solo all’app', 403);
    if (!Object.hasOwn(NEGOZI, negozio) || !isbnGiusto(isbn)) return testo('Richiesta non valida', 400);
    const intestazioni = { 'Access-Control-Allow-Origin': APP, Vary: 'Origin', 'Cache-Control': 'no-store' };
    try {
      const r = await leggi(negozio, isbn, chi);
      return new Response(r.body, {
        status: r.status,
        headers: { ...intestazioni, 'Content-Type': 'text/plain; charset=utf-8' },
      });
    } catch {
      return new Response('Il negozio non risponde', { status: 504, headers: intestazioni });
    }
  },
};

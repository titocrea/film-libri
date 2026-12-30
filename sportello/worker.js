/* Sportello dei prezzi, per l'app Collezione: un Worker di Cloudflare, che si aggiorna da solo a ogni modifica di questo file.
   Un'app web non può leggere le pagine di un negozio: questo programma apre la pagina di un libro, dal suo ISBN, e risponde
   con il prezzo di copertina. Non conserva nulla: né i libri chiesti né chi li chiede. */
const APP = 'https://titocrea.github.io';
const NEGOZI = {
  universitaria: (i) => `https://www.libreriauniversitaria.it/libro/libro/${i}`,
  /* il 30 dicembre 2026 questi due rifiutano le richieste che arrivano da Cloudflare (403) */
  feltrinelli: (i) => `https://www.lafeltrinelli.it/libro/e/${i}`,
  ibs: (i) => `https://www.ibs.it/libro/e/${i}`,
};
const PROVA = '9788804728962'; /* Poirot a Styles Court, 14 euro il 29 dicembre 2026 */
const MASSIMO = 4; /* libri per richiesta */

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
    signal: AbortSignal.timeout(8000),
  });

const euro = (t) => (t ? +t.replace(/\./g, '').replace(',', '.') : null);

/* Libreria Universitaria. Il prezzo vale solo se la pagina è proprio quella del libro chiesto e se quello scritto
   nei dati della pagina è lo stesso che si legge: altrimenti nessun prezzo, mai uno incerto.
   nuovo: prezzo di copertina (quello barrato, quando c'è lo sconto) */
const interpreta = (t, isbn) => {
  if (!new RegExp(`"(?:gtin(?:13)?|isbn)"\\s*:\\s*"${isbn}"`).test(t)) return { esito: 'assente' };
  const riga = t.match(/class="price-row"[^>]*>([\s\S]*?)<\/div>/)?.[1] || '',
    cifra = (c) => euro(riga.match(new RegExp(`class="${c}"[^>]*>\\s*(?:€|&euro;)?\\s*([\\d.]+,\\d\\d)`))?.[1]),
    vendita = cifra('current-price'),
    listino = cifra('catalog-price'),
    dati = +(t.match(/"price"\s*:\s*"?([\d.]+)/)?.[1] || 0),
    stato = t.match(/"availability"\s*:\s*"[^"]*?(\w+)"/)?.[1] || '';
  if (!vendita || Math.abs(vendita - dati) > 0.011) return { esito: 'incerto', vendita, listino, dati, stato };
  if (/Discontinued/i.test(stato)) return { esito: 'assente', stato };
  /* esaurito: per ora non lo spediscono, ma il prezzo di copertina è quello */
  return { esito: /OutOfStock|SoldOut/i.test(stato) ? 'esaurito' : 'ok', nuovo: Math.max(listino || 0, vendita), vendita, stato };
};

const prezzo = async (isbn, chi) => {
  try {
    const r = await leggi('universitaria', isbn, chi);
    if (r.status === 404 || r.status === 410) return { isbn, esito: 'assente' };
    if (!r.ok) return { isbn, esito: 'errore', stato: r.status };
    return { isbn, ...interpreta(await r.text(), isbn) };
  } catch (e) {
    return { isbn, esito: 'errore', stato: e.name };
  }
};

const risposta = (t, stato = 200, tipo = 'text/plain') =>
  new Response(t, {
    status: stato,
    headers: {
      'Content-Type': tipo + '; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': APP,
      Vary: 'Origin',
    },
  });

/* aprendo l'indirizzo dal browser: dice se funziona */
const controllo = async (chi) => {
  const righe = await Promise.all(
    Object.keys(NEGOZI).map(async (n) => {
      try {
        const r = await leggi(n, PROVA, chi);
        if (n !== 'universitaria' || !r.ok) return `${r.ok ? 'OK' : 'NO'}  ${n}: risposta ${r.status}`;
        const p = interpreta(await r.text(), PROVA);
        return `${p.esito === 'ok' ? 'OK' : 'NO'}  ${n}: ${JSON.stringify(p)}`;
      } catch (e) {
        return `NO  ${n}: ${e.name}`;
      }
    }),
  );
  return risposta(`Sportello dei prezzi acceso (versione 3).\nLibro di prova: ${PROVA}\n\n${righe.join('\n')}\n`);
};

/* ?vedi=universitaria&isbn=...: la pagina senza stili, disegni e programmi, per capire com'è fatta */
const vedi = async (n, isbn, chi) => {
  const r = await leggi(n, isbn, chi),
    t = await r.text(),
    dati = t.match(/<script[^>]*ld\+json[^>]*>[\s\S]*?<\/script>/gi) || [],
    corpo = t
      .slice(Math.max(0, t.search(/<h1/i)))
      .replace(/<(script|style|svg|noscript)\b[\s\S]*?<\/\1>/gi, '')
      .replace(/\s+/g, ' ');
  return risposta(`${r.status} ${r.url}\n\n${dati.join('\n').slice(0, 15000)}\n\n${corpo.slice(0, 60000)}`);
};

export default {
  async fetch(chi) {
    const u = new URL(chi.url),
      isbn = u.searchParams.get('isbn'),
      v = u.searchParams.get('vedi');
    if (chi.method !== 'GET') return risposta('Solo lettura', 405);
    if (u.pathname !== '/') return risposta('Niente qui', 404);
    const lista = [...new Set((isbn || '').split(',').filter(Boolean))];
    if (lista.length > MASSIMO || !lista.every(isbnGiusto)) return risposta('ISBN non valido', 400);
    if (v)
      return Object.hasOwn(NEGOZI, v) ? vedi(v, lista[0] || PROVA, chi) : risposta('Negozio sconosciuto', 400);
    if (isbn === null) return controllo(chi);
    return risposta(
      JSON.stringify(await Promise.all(lista.map((i) => prezzo(i, chi)))),
      200,
      'application/json',
    );
  },
};

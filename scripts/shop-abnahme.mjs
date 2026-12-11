// Weinshop-Anbindung (KAN-464): Abnahme der Stufe 1 gegen einen ECHTEN WooCommerce-Shop – nie gegen einen Echtshop
// eines Betriebs, nur gegen einen Testshop. Ruft dieselben Funktionen auf wie die App (src/lib/shop/woocommerce.ts,
// zuordnung.ts, weindaten.ts) und prüft, was die Attrappe der Unit-Tests nur annimmt: Statuscodes und Fehlercodes der
// REST API v3, Seitenköpfe, SKU, Meta-Felder (ohne Dubletten, fremde Felder unberührt) und Bestand.
//
// Aufruf (Node ≥ 22.18):
//   SHOP_URL=https://testshop.mein-weingut.at SHOP_KEY=ck_… SHOP_SECRET=cs_… \
//   SHOP_TESTPRODUKTE=<id>,<id> [SHOP_KEY_LESEN=ck_… SHOP_SECRET_LESEN=cs_…] [SHOP_VARIABEL=<id>] \
//   node scripts/shop-abnahme.mjs --schreiben
//
//   SHOP_TESTPRODUKTE  zwei einfache Produkte OHNE Artikelnummer, die verändert werden dürfen (SKU, s112_-Felder, Bestand)
//   SHOP_KEY_LESEN     Schlüssel nur mit Leserecht (prüft die Meldung „darf nicht schreiben“)
//   SHOP_VARIABEL      ein variables Produkt (prüft, dass der Typ erkannt wird)
//   SHOP_LOKAL         http://127.0.0.1:<port> – lokaler Testshop ohne öffentliche Adresse (leitet die Aufrufe um)
//   ohne --schreiben   nur lesende Prüfungen
//
// Ergebnis: Protokoll als Markdown-Tabelle auf der Standardausgabe; Exit-Code 1 bei einem Fehler.
import { wooVerbindungTesten, wooProdukteLaden, wooProduktLesen, wooSkuSchreiben, wooMetaSchreiben, wooBestandSchreiben } from '../src/lib/shop/woocommerce.ts'
import { vorschlaege, skuFuerFuellung } from '../src/lib/shop/zuordnung.ts'
import { weindatenMeta, weindatenHtml } from '../src/lib/shop/weindaten.ts'

const env = process.env
const schreiben = process.argv.includes('--schreiben')
const zugang = { url: env.SHOP_URL ?? '', key: env.SHOP_KEY ?? '', secret: env.SHOP_SECRET ?? '' }
if (!zugang.url || !zugang.key || !zugang.secret) {
  console.error('SHOP_URL, SHOP_KEY und SHOP_SECRET fehlen – Aufruf siehe Kopf der Datei.')
  process.exit(2)
}
const testProdukte = (env.SHOP_TESTPRODUKTE ?? '').split(',').map(s => Number(s.trim())).filter(n => Number.isSafeInteger(n) && n > 0)
if (schreiben && testProdukte.length < 2) {
  console.error('Mit --schreiben braucht es SHOP_TESTPRODUKTE=<id>,<id> (zwei einfache Produkte ohne Artikelnummer).')
  process.exit(2)
}

// Lokaler Testshop: gleiche Aufrufe, aber an die lokale Adresse; die Namensprüfung bekommt eine öffentliche Adresse.
const lokal = env.SHOP_LOKAL ? env.SHOP_LOKAL.replace(/\/+$/, '') : null
const umgebung = lokal
  ? {
      aufloesen: async () => ['93.184.216.34'],
      fetch: (adresse, init) => fetch(String(adresse).replace(/^https:\/\/[^/]+/, lokal), init),
    }
  : {}

/** Rohzugriff für die Gegenprobe (liest, was wirklich im Shop steht) */
async function roh(z, pfad) {
  const res = await (umgebung.fetch ?? fetch)(`${z.url.replace(/\/+$/, '')}/wp-json/wc/v3${pfad}`, {
    headers: { Authorization: `Basic ${Buffer.from(`${z.key}:${z.secret}`).toString('base64')}`, Accept: 'application/json' },
    redirect: 'manual', signal: AbortSignal.timeout(15_000),
  })
  return { status: res.status, json: await res.json().catch(() => null) }
}

const protokoll = []
let fehler = 0
async function pruefe(nr, was, fn) {
  try {
    const befund = await fn()
    protokoll.push(`| ${nr} | ${was} | ok | ${befund ?? ''} |`)
  } catch (e) {
    fehler++
    protokoll.push(`| ${nr} | ${was} | **FEHLER** | ${String(e?.message ?? e).replace(/\s+/g, ' ').replace(/\|/g, '/').slice(0, 300)} |`)
  }
}
function gleich(ist, soll, text) {
  if (JSON.stringify(ist) !== JSON.stringify(soll)) throw new Error(`${text}: erwartet ${JSON.stringify(soll)}, erhalten ${JSON.stringify(ist)}`)
}
const art = r => (r.ok ? 'ok' : r.art)
const meta = (produkt, key) => (produkt?.meta_data ?? []).filter(m => m.key === key)

// ── 1 Verbindung ─────────────────────────────────────────────────────────────────────────────────────────────────────
let anzahl = null
await pruefe('1.1', 'Verbindungstest mit gültigem Schlüssel', async () => {
  const r = await wooVerbindungTesten(zugang, umgebung)
  gleich(art(r), 'ok', r.ok ? '' : r.meldung)
  anzahl = r.daten.produkte
  if (anzahl === null) throw new Error('Kopf X-WP-Total fehlt')
  return `${anzahl} Produkte`
})
await pruefe('1.2', 'falscher Consumer Key → „Schlüssel abgelehnt“', async () => {
  gleich(art(await wooVerbindungTesten({ ...zugang, key: 'ck_0000000000000000000000000000000000000000' }, umgebung)), 'schluessel', 'Fehlerart')
})
await pruefe('1.3', 'falsches Consumer Secret → „Schlüssel abgelehnt“', async () => {
  gleich(art(await wooVerbindungTesten({ ...zugang, secret: 'cs_0000000000000000000000000000000000000000' }, umgebung)), 'schluessel', 'Fehlerart')
})
await pruefe('1.4', 'Adresse ohne WooCommerce (Unterordner) → „keine WooCommerce-Schnittstelle“', async () => {
  gleich(art(await wooVerbindungTesten({ ...zugang, url: `${zugang.url.replace(/\/+$/, '')}/gibt-es-nicht` }, umgebung)), 'kein_woocommerce', 'Fehlerart')
})

// ── 2 Produkte lesen, Vorschläge ─────────────────────────────────────────────────────────────────────────────────────
let produkte = []
await pruefe('2.1', 'alle Produkte seitenweise lesen', async () => {
  const r = await wooProdukteLaden(zugang, umgebung)
  gleich(art(r), 'ok', r.ok ? '' : r.meldung)
  produkte = r.daten.produkte
  if (anzahl !== null && anzahl <= 1000) gleich(produkte.length, anzahl, 'Anzahl gegen X-WP-Total')
  gleich(new Set(produkte.map(p => p.id)).size, produkte.length, 'keine doppelten Produkte')
  gleich(produkte.map(p => p.id), [...produkte.map(p => p.id)].sort((a, b) => a - b), 'aufsteigend nach ID')
  const typen = [...new Set(produkte.map(p => p.typ))].join(', ')
  const status = [...new Set(produkte.map(p => p.status))].join(', ')
  return `${produkte.length} Produkte auf ${Math.ceil(produkte.length / 100)} Seite(n); Typen: ${typen}; Status: ${status}`
})
await pruefe('2.2', 'Vorschläge aus Titel und Jahrgang (je Produkt eine erfundene Füllung)', async () => {
  // Aus jedem Produkttitel mit Jahrgang eine Füllung bauen – jede muss genau ihr Produkt vorgeschlagen bekommen
  const mitJahr = produkte.filter(p => /(?<!\d)(19|20)\d{2}(?!\d)/.test(p.name) && !p.sku).slice(0, 30)
  if (mitJahr.length === 0) return 'kein Produkt mit Jahrgang im Titel – nicht geprüft'
  const fuellungen = mitJahr.map((p, i) => ({
    id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    name: p.name.replace(/(?<!\d)(19|20)\d{2}(?!\d)/, '').trim(), jahrgang: Number(/(?<!\d)((?:19|20)\d{2})(?!\d)/.exec(p.name)[1]),
    rebsorte: null, zusatzbezeichnung: null, chargennummer: null,
  }))
  const v = vorschlaege(mitJahr, fuellungen, [])
  const falsch = v.filter(x => fuellungen.findIndex(f => f.id === x.fuellungId) !== mitJahr.findIndex(p => p.id === x.produktId))
  gleich(falsch.length, 0, 'falsche Vorschläge')
  return `${v.length} von ${mitJahr.length} Produkten eindeutig vorgeschlagen, kein falscher Vorschlag`
})
await pruefe('2.3', 'ein Produkt lesen; unbekannte ID → „Produkt gibt es nicht mehr“', async () => {
  if (produkte.length === 0) throw new Error('keine Produkte')
  const r = await wooProduktLesen(zugang, produkte[0].id, umgebung)
  gleich(art(r), 'ok', r.ok ? '' : r.meldung)
  gleich(r.daten, produkte[0], 'Einzelabruf = Listeneintrag')
  gleich(art(await wooProduktLesen(zugang, 999_999_999, umgebung)), 'produkt_fehlt', 'Fehlerart')
})
if (env.SHOP_VARIABEL) {
  await pruefe('2.4', 'variables Produkt wird als solches erkannt (Bestand wird dort nicht übertragen)', async () => {
    const r = await wooProduktLesen(zugang, Number(env.SHOP_VARIABEL), umgebung)
    gleich(art(r), 'ok', r.ok ? '' : r.meldung)
    gleich(r.daten.typ, 'variable', 'Typ')
  })
}

// ── 3–5 Schreiben: nur mit --schreiben und nur an den genannten Testprodukten ────────────────────────────────────────
if (schreiben) {
  const [a, b] = testProdukte
  const vorher = (await roh(zugang, `/products/${a}`)).json
  const sku = skuFuerFuellung({ id: '00000000-0000-4000-8000-000000000001', chargennummer: `ABNAHME-${Date.now()}` })

  if (env.SHOP_KEY_LESEN && env.SHOP_SECRET_LESEN) {
    const lesen = { url: zugang.url, key: env.SHOP_KEY_LESEN, secret: env.SHOP_SECRET_LESEN }
    await pruefe('3.0', 'Schlüssel nur mit Leserecht: lesen geht, schreiben → „darf nicht schreiben“', async () => {
      gleich(art(await wooVerbindungTesten(lesen, umgebung)), 'ok', 'Lesen')
      gleich(art(await wooSkuSchreiben(lesen, a, sku, umgebung)), 'schreibrecht', 'SKU')
      gleich(art(await wooMetaSchreiben(lesen, a, [{ key: 's112_stand', value: 'x' }], umgebung)), 'schreibrecht', 'Meta')
      gleich(art(await wooBestandSchreiben(lesen, a, 1, umgebung)), 'schreibrecht', 'Bestand')
      gleich((await roh(zugang, `/products/${a}`)).json?.sku ?? '', vorher?.sku ?? '', 'SKU unverändert')
    })
  }

  await pruefe('3.1', 'SKU schreiben', async () => {
    if (vorher?.sku) throw new Error(`Testprodukt ${a} hat schon die Artikelnummer „${vorher.sku}“ – bitte eines ohne wählen`)
    const r = await wooSkuSchreiben(zugang, a, sku, umgebung)
    gleich(art(r), 'ok', r.ok ? '' : r.meldung)
    gleich((await roh(zugang, `/products/${a}`)).json?.sku, sku, 'SKU im Shop')
    return sku
  })
  await pruefe('3.2', 'dieselbe SKU an einem zweiten Produkt → „schon vergeben“', async () => {
    gleich(art(await wooSkuSchreiben(zugang, b, sku, umgebung)), 'sku_vergeben', 'Fehlerart')
  })
  await pruefe('3.3', 'SKU an unbekanntem Produkt → „Produkt gibt es nicht mehr“', async () => {
    gleich(art(await wooSkuSchreiben(zugang, 999_999_999, 'S112-GIBT-ES-NICHT', umgebung)), 'produkt_fehlt', 'Fehlerart')
  })

  const daten = {
    jahrgang: 2025, rebsorte: 'Zierfandler', ried: 'Modler', herkunft: 'Thermenregion', qualitaet: 'Qualitätswein DAC',
    alkoholVol: 12.5, restzuckerGl: 1.2, saeureGl: 5.4, allergene: ['Sulfite'], energieKj: 301, energieKcal: 72,
    elabelUrl: 'https://software112.at/l/ABCDEFGH23',
  }
  await pruefe('4.1', 'Weindaten schreiben (14 Felder s112_…), Gegenprobe im Shop', async () => {
    const felder = weindatenMeta(daten, '2026-12-11')
    const r = await wooMetaSchreiben(zugang, a, felder, umgebung)
    gleich(art(r), 'ok', r.ok ? '' : r.meldung)
    const p = (await roh(zugang, `/products/${a}`)).json
    for (const f of felder) gleich(meta(p, f.key).map(m => m.value), [f.value], `Feld ${f.key}`)
    return `${felder.length} Felder, Block ${weindatenHtml(daten).length} Zeichen unverändert gespeichert`
  })
  await pruefe('4.2', 'zweite Übertragung ersetzt die Felder (keine Dubletten), fehlender Wert wird geleert', async () => {
    const felder = weindatenMeta({ ...daten, alkoholVol: 13, ried: null, elabelUrl: null }, '2026-12-12')
    gleich(art(await wooMetaSchreiben(zugang, a, felder, umgebung)), 'ok', 'Schreiben')
    const p = (await roh(zugang, `/products/${a}`)).json
    for (const f of felder) {
      const im = meta(p, f.key).map(m => m.value)
      // Ein geleertes Feld darf im Shop leer sein oder ganz fehlen – nie der alte Wert
      if (f.value === '') { if (im.some(v => v !== '')) throw new Error(`Feld ${f.key} nicht geleert: ${JSON.stringify(im)}`) }
      else gleich(im, [f.value], `Feld ${f.key}`)
    }
    return `leere Felder im Shop: ${meta(p, 's112_ried').length === 0 ? 'entfernt' : 'vorhanden mit leerem Wert'}`
  })
  await pruefe('4.3', 'Titel, Texte, Preis, Status, Kategorien und fremde Meta-Felder unberührt', async () => {
    const p = (await roh(zugang, `/products/${a}`)).json
    for (const k of ['name', 'slug', 'status', 'type', 'description', 'short_description', 'regular_price', 'sale_price', 'categories', 'images', 'attributes', 'manage_stock', 'stock_quantity']) {
      gleich(p?.[k], vorher?.[k], `Feld ${k}`)
    }
    const fremd = m => (m ?? []).filter(x => !String(x.key).startsWith('s112_')).map(x => [x.key, x.value])
    gleich(fremd(p?.meta_data), fremd(vorher?.meta_data), 'fremde Meta-Felder')
  })
  await pruefe('4.4', 'Feld ohne Präfix s112_ wird abgelehnt, bevor der Shop aufgerufen wird', async () => {
    gleich(art(await wooMetaSchreiben(zugang, a, [{ key: '_price', value: '1' }], umgebung)), 'antwort', 'Fehlerart')
    gleich((await roh(zugang, `/products/${a}`)).json?.regular_price, vorher?.regular_price, 'Preis')
  })

  await pruefe('5.1', 'Bestand schreiben: Lagerführung ein, Menge gesetzt', async () => {
    const r = await wooBestandSchreiben(zugang, a, 37, umgebung)
    gleich(art(r), 'ok', r.ok ? '' : r.meldung)
    const p = (await roh(zugang, `/products/${a}`)).json
    gleich([p?.manage_stock, p?.stock_quantity, p?.stock_status], [true, 37, 'instock'], 'Lagerführung, Menge, Status')
  })
  await pruefe('5.2', 'Bestand 0 → im Shop „nicht vorrätig“; danach wieder Menge → „vorrätig“', async () => {
    gleich(art(await wooBestandSchreiben(zugang, a, 0, umgebung)), 'ok', 'Schreiben 0')
    const p0 = (await roh(zugang, `/products/${a}`)).json
    gleich([p0?.stock_quantity, p0?.stock_status], [0, 'outofstock'], 'Menge, Status')
    gleich(art(await wooBestandSchreiben(zugang, a, 12, umgebung)), 'ok', 'Schreiben 12')
    const p1 = (await roh(zugang, `/products/${a}`)).json
    gleich([p1?.stock_quantity, p1?.stock_status], [12, 'instock'], 'Menge, Status')
  })
  await pruefe('5.3', 'Bestand an unbekanntem Produkt → „Produkt gibt es nicht mehr“; negative Menge wird nie gesendet', async () => {
    gleich(art(await wooBestandSchreiben(zugang, 999_999_999, 1, umgebung)), 'produkt_fehlt', 'Fehlerart')
    gleich(art(await wooBestandSchreiben(zugang, a, -1, umgebung)), 'antwort', 'negative Menge')
    gleich((await roh(zugang, `/products/${a}`)).json?.stock_quantity, 12, 'Menge unverändert')
  })
  await pruefe('5.4', 'Bestand ändert SKU, Weindaten und Preis nicht', async () => {
    const p = (await roh(zugang, `/products/${a}`)).json
    gleich([p?.sku, p?.regular_price, meta(p, 's112_rebsorte').map(m => m.value)], [sku, vorher?.regular_price, ['Zierfandler']], 'SKU, Preis, Rebsorte')
  })
}

console.log(`Abnahme Weinshop Stufe 1 – ${zugang.url}${lokal ? ` (lokal ${lokal})` : ''} – ${schreiben ? 'lesend und schreibend' : 'nur lesend'}\n`)
console.log('| Nr. | Prüfung | Ergebnis | Befund |\n| --- | --- | --- | --- |')
console.log(protokoll.join('\n'))
console.log(`\n${protokoll.length} Prüfungen, ${fehler} Fehler`)
process.exit(fehler ? 1 : 0)

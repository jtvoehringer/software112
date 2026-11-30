// Tests der Behördenmeldungen Gruppe „Kellerbuch“ (24.09.2026) – ohne Datenbank
//
// Aufruf (Node ≥ 22.6, keine zusätzliche Abhängigkeit):
//   node --experimental-strip-types --disable-warning=ExperimentalWarning --test scripts/tests/kellerbuch.test.mjs
//
// Die Ladefunktionen laufen gegen eine Attrappe des Supabase-Clients (Tabellen als Arrays,
// eq/in/gte/lte/is werden ausgewertet). Geprüft werden Parameter, Zeilen, Rundung, Saldo,
// Übertrag, Charge-Zuordnung über den Belegungszeitraum, Kellergemeinschaft, 403/404,
// Dateinamen und die fertigen CSV-Zellen (Profil EXCEL_AT).
// kellerbuch-hooks.mjs löst '@/…', Pfade ohne Endung und 'server-only' auf.

import { register } from 'node:module'
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

register('./kellerbuch-hooks.mjs', import.meta.url)

const csv = await import('../../src/lib/csv/index.ts')
const hilfen = await import('../../src/lib/behoerden/kellerbuch-hilfen.ts')
const typen = await import('../../src/lib/behoerden/typen.ts')
const { KATALOG_KELLERBUCH } = await import('../../src/lib/behoerden/katalog/kellerbuch.ts')
const { MELDUNGEN_KELLERBUCH: M } = await import('../../src/lib/behoerden/register/kellerbuch.ts')
const bewegungsbuch = await import('../../src/lib/behoerden/bewegungsbuch.ts')
const weinbuch = await import('../../src/lib/behoerden/weinbuch.ts')
const rueck = await import('../../src/lib/behoerden/rueckverfolgung.ts')
const blend = await import('../../src/lib/behoerden/blend.ts')
const aend = await import('../../src/lib/behoerden/aenderungsprotokoll.ts')
const mgExport = await import('../../src/lib/behoerden/mostgewicht_export.ts')

const { csvDatei, csvDateiname, PROFIL_EXCEL_AT } = csv
const T = '11111111-1111-4111-8111-111111111111'
const X = '99999999-9999-4999-8999-999999999999'
const G1 = 'a0000000-0000-4000-8000-000000000001'
const G2 = 'a0000000-0000-4000-8000-000000000002'
const G3 = 'a0000000-0000-4000-8000-000000000003'
const C1 = 'c0000000-0000-4000-8000-000000000001'
const C2 = 'c0000000-0000-4000-8000-000000000002'
const BETRIEB = { name: 'Weingut Test', betriebsnummer: '1234567' }

// ── Attrappe des Supabase-Clients ───────────────────────────────────────────

function attrappe(tabellen, rpc = {}) {
  const log = []
  function from(tabelle) {
    const filter = []
    let einzel = false
    const sortierung = []
    const b = {
      select() { return b }, range() { return b }, limit() { return b },
      order(k, o) { sortierung.push([k, o?.ascending !== false]); return b },
      ilike() { return b }, contains() { return b },
      eq(k, v) { filter.push(['eq', k, v]); return b },
      neq(k, v) { filter.push(['neq', k, v]); return b },
      in(k, v) { filter.push(['in', k, v]); return b },
      gte(k, v) { filter.push(['gte', k, v]); return b },
      lte(k, v) { filter.push(['lte', k, v]); return b },
      lt(k, v) { filter.push(['lt', k, v]); return b },
      is(k, v) { filter.push(['is', k, v]); return b },
      // KAN-127: or('a.gte.x,b.gte.y') wie PostgREST (eq, gte, lte)
      or(ausdruck) { filter.push(['or', ausdruck, null]); return b },
      not(k, op, v) { filter.push([op === 'is' ? 'nichtNull' : 'neq', k, v]); return b },
      maybeSingle() { einzel = true; return b },
      single() { einzel = true; return b },
      then(ok, fehler) {
        log.push({ tabelle, filter: [...filter] })
        let rows = (tabellen[tabelle] ?? []).slice()
        for (const [op, k, v] of filter) {
          rows = rows.filter(r => {
            // Felder eingebetteter Zeilen ('pressung.tenant_id') wie PostgREST mit !inner
            const wert = (zeile, pfad) => pfad.split('.').reduce((o, t) => (o == null ? undefined : o[t]), zeile)
            if (op === 'or') {
              return k.split(',').some(t => {
                const [feld, o2, ...rest] = t.split('.')
                const v2 = rest.join('.'), y = wert(r, feld)
                return o2 === 'eq' ? String(y) === v2 : o2 === 'gte' ? y != null && y >= v2 : o2 === 'lte' ? y != null && y <= v2 : false
              })
            }
            const x = wert(r, k)
            if (op === 'eq') return x === v
            if (op === 'neq') return x !== v
            if (op === 'in') return v.includes(x)
            if (op === 'gte') return x != null && x >= v
            if (op === 'lte') return x != null && x <= v
            if (op === 'lt') return x != null && x < v
            if (op === 'is') return v === null ? x == null : x === v
            if (op === 'nichtNull') return x != null
            return true
          })
        }
        rows.sort((r1, r2) => {
          for (const [k, auf] of sortierung) {
            const a = r1[k] ?? '', b2 = r2[k] ?? ''
            if (a < b2) return auf ? -1 : 1
            if (a > b2) return auf ? 1 : -1
          }
          return 0
        })
        return Promise.resolve({ data: einzel ? (rows[0] ?? null) : rows, error: null }).then(ok, fehler)
      },
    }
    return b
  }
  return { from, rpc: (name, args) => Promise.resolve({ data: rpc[name] ? rpc[name](args) : [], error: null }), log }
}

const gebindeRpc = (zeilen) => ({ lade_behaelter: ({ p_tenant_id }) => (p_tenant_id === T ? zeilen : []) })
const gebinde = (id, name, extra = {}) => ({
  id, tenant_id: T, name, typ: 'stahltank', volumen_liter: 5000, standort: 'Keller 1', aktiv: true, gemeinsam: false,
  stapler: false, notizen: null, import_quelle: null, eigentuemer_name: 'Weingut Test', fremd: false,
  eigen_liter: 0, fremd_liter: 0, fremd_betrieb: null, ...extra,
})

/** CSV in Zeilen/Zellen (ohne BOM; nur für Testdaten ohne Anführungszeichen) */
function zellen(text) {
  assert.ok(text.startsWith('\uFEFF'), 'BOM fehlt')
  assert.ok(text.endsWith('\r\n'), 'abschließendes CRLF fehlt')
  return text.slice(1, -2).split('\r\n').map(l => l.split(';'))
}

/** Meldung wie die Route ausführen: parameter → laden → csvDatei → Dateiname */
// KAN-478: Das „Bewegungsbuch je Gebinde“ ist keine Meldung mehr. Die Rechnung dahinter (ladeBewegungsbuch: Zu-/Abgänge,
// Storno-Gegenbuchungen, Saldo, Übertrag) bleibt Baustein für Belegungszeiträume, Bestandsmeldung und Chargen-Saldo –
// die Tests prüfen sie weiter über dieselbe Tabelle wie früher die CSV.
const INTERN = {
  bewegungsbuch: {
    parameter: sp => {
      const behaelterId = hilfen.uuidAus(sp, 'behaelter', 'Gebinde')
      if (typen.istParameterFehler(behaelterId)) return behaelterId
      const z = hilfen.zeitraumAus(sp)
      if (typen.istParameterFehler(z)) return z
      return { behaelterId, ...z, anzeige: { name: null } }
    },
    laden: async (ctx, p) => {
      const bb = await bewegungsbuch.ladeBewegungsbuch(ctx.supabase, ctx.tenantId, p)
      if (!bb) throw new typen.MeldungsFehler(404, 'Gebinde nicht gefunden.')
      p.anzeige.name = bb.behaelter.name
      return { zeilen: bewegungsbuch.bewegungsbuchZeilen(bb), warnungen: bb.warnungen }
    },
    spalten: bewegungsbuch.SPALTEN_BEWEGUNGSBUCH,
    dateiteile: (p, betrieb) => ['Bewegungsbuch', betrieb.betriebsnummer, p.anzeige.name, hilfen.zeitraumTeil(p)],
  },
}

async function ausfuehren(id, query, supabase, membership = { tenantId: T, role: 'tenant_admin', schreibmodule: [] }) {
  const m = M[id] ?? INTERN[id]
  const p = m.parameter(new URLSearchParams(query))
  if (typen.istParameterFehler(p)) return { parameterFehler: p.fehler }
  const e = await m.laden({ supabase, tenantId: T, membership, betrieb: BETRIEB }, p)
  const datei = csvDatei(e.zeilen, m.spalten, m.profil ?? PROFIL_EXCEL_AT)
  return { ...datei, warnungen: [...(e.warnungen ?? []), ...datei.warnungen], dateiname: csvDateiname(m.dateiteile(p, BETRIEB), '2026-09-24'), tabelle: zellen(datei.text) }
}

// ── Testdaten Bewegungsbuch/Kellerbehandlungen ──────────────────────────────

function kellerDaten() {
  return {
    weinausbau: [
      { id: C1, tenant_id: T, name: 'GV 2025', jahrgang: 2025, rebsorte: 'Grüner Veltliner', menge_liter: '889.5', aktiv: true, status: 'ausbau', ist_eroeffnungsbestand: false, anfangsbestand_liter: null, created_at: '2025-09-20T08:00:00+00:00', behaelter_id: G1, qualitaetsstufe: 'qualitaetswein', transaktions_nr: null },
      { id: C2, tenant_id: T, name: 'ZW Reserve', jahrgang: 2024, rebsorte: 'Zweigelt', menge_liter: '300', aktiv: true, status: 'ausbau', ist_eroeffnungsbestand: false, behaelter_id: null, qualitaetsstufe: null },
    ],
    pressung_behaelter: [
      { id: 'pb1', behaelter_id: G1, weinausbau_id: C1, menge_liter: '1000', notizen: null, pressung: { id: 'p1', datum: '2025-09-20', notizen: 'Handlese', tenant_id: T } },
      // fremder Betrieb im selben Gebinde (Mehrfach-Mitgliedschaft) – darf nicht mitzählen
      { id: 'pb2', behaelter_id: G1, weinausbau_id: 'fremd', menge_liter: '500', notizen: null, pressung: { id: 'p2', datum: '2025-09-21', notizen: null, tenant_id: X } },
    ],
    keller_umzuege: [],
    fuellungen: [
      { id: 'f1', tenant_id: T, weinausbau_id: C1, datum: '2026-03-01', name: 'GV Klassik', anzahl_flaschen: 134, flaschengroesse_ml: 750, menge_liter_gefuellt: '100.5', pruefnummer: 'N 1234/26', chargennummer: 'L-26-01', aktiv: true },
    ],
    verkauf_positionen: [
      { id: 'v1', tenant_id: T, weinausbau_id: C1, typ: 'tank', menge: '10', einheit: 'L', verkaufsposten: { datum: '2026-04-01', storniert: false, rechnungsnummer: 'RE-2026-0007', firma: { name: '=Gasthaus Linde' }, kontakt: null } },
      { id: 'v2', tenant_id: T, weinausbau_id: C1, typ: 'tank', menge: '99', einheit: 'L', verkaufsposten: { datum: '2026-04-02', storniert: true, rechnungsnummer: 'RE-2026-0008' } },
    ],
    zukauf_posten: [],
    verschneidung_quellen: [],
    verschneidungen: [],
    keller_behandlungen: [
      { id: 'k1', tenant_id: T, behaelter_id: G1, weinausbau_id: C1, datum: '2025-10-01', menge: '50', einheit: 'g', volumen_liter_ist: '1000', notizen: 'nach Gärende', typ_name_snapshot: 'Schwefelung', typ: { name: 'Schwefelung' }, weinausbau: { name: 'GV 2025' }, behaelter: { name: 'Tank 1' } },
      // ohne Charge: am 05.11.2025 lag nur GV 2025 im Gebinde → Zuordnung über den Belegungszeitraum
      { id: 'k2', tenant_id: T, behaelter_id: G1, weinausbau_id: null, datum: '2025-11-05', menge: '0.005', einheit: 'kg', volumen_liter_ist: null, notizen: null, typ_name_snapshot: 'Bentonit', typ: null, weinausbau: null, behaelter: { name: 'Tank 1' } },
      // ohne Charge, vor der ersten Befüllung → keine Charge
      { id: 'k3', tenant_id: T, behaelter_id: G1, weinausbau_id: null, datum: '2025-08-01', menge: null, einheit: '-', volumen_liter_ist: null, notizen: 'Reinigung', typ_name_snapshot: 'Reinigung', typ: { name: 'Reinigung' }, weinausbau: null, behaelter: { name: 'Tank 1' } },
    ],
  }
}

const gebindeKeller = [
  gebinde(G1, 'Tank 1', { fremd_liter: 200, fremd_betrieb: 'Weingut Partner', gemeinsam: true }),
  gebinde(G2, 'Barrique 7', { typ: 'barrique', volumen_liter: 225 }),
  gebinde(G3, 'Tank 9', { fremd: true, eigentuemer_name: 'Weingut Partner', aktiv: false }),
]

// ── Hilfen ────────────────────────────────────────────────────────────────

describe('Hilfen: Parameter und Zeitraum', () => {
  test('Zeitraum: gültig, ungültig, von nach bis', () => {
    assert.deepEqual(hilfen.zeitraumAus(new URLSearchParams('von=2026-01-01&bis=2026-12-31')), { von: '2026-01-01', bis: '2026-12-31' })
    assert.deepEqual(hilfen.zeitraumAus(new URLSearchParams('')), { von: null, bis: null })
    assert.ok(typen.istParameterFehler(hilfen.zeitraumAus(new URLSearchParams('von=2026-02-30'))))
    assert.ok(typen.istParameterFehler(hilfen.zeitraumAus(new URLSearchParams('von=1.1.2026'))))
    assert.ok(typen.istParameterFehler(hilfen.zeitraumAus(new URLSearchParams('von=2026-05-01&bis=2026-04-01'))))
    assert.equal(hilfen.zeitraumTeil({ von: '2026-01-01', bis: null }), 'ab_2026-01-01')
    assert.equal(hilfen.zeitraumTeil({ von: null, bis: null }), null)
  })
  test('Wiener Tagesbeginn als UTC (Winter- und Sommerzeit)', () => {
    assert.equal(hilfen.wienTagesbeginnUtc('2026-01-15'), '2026-01-14T23:00:00.000Z')
    assert.equal(hilfen.wienTagesbeginnUtc('2026-07-01'), '2026-06-30T22:00:00.000Z')
    assert.equal(hilfen.wienTagesbeginnUtc('2026-03-29'), '2026-03-28T23:00:00.000Z')
    assert.equal(hilfen.folgetag('2026-12-31'), '2027-01-01')
  })
  test('UUID-Parameter und Jahrgang', () => {
    assert.ok(typen.istParameterFehler(hilfen.uuidAus(new URLSearchParams(''), 'behaelter', 'Gebinde')))
    assert.ok(typen.istParameterFehler(hilfen.uuidAus(new URLSearchParams('behaelter=1;drop'), 'behaelter', 'Gebinde')))
    assert.equal(hilfen.uuidAus(new URLSearchParams(`behaelter=${G1.toUpperCase()}`), 'behaelter', 'Gebinde'), G1)
    assert.ok(typen.istParameterFehler(hilfen.jahrgangOptional(new URLSearchParams('jahrgang=20x5'))))
    assert.equal(hilfen.jahrgangOptional(new URLSearchParams('jahrgang=2025')), 2025)
  })
})

describe('Katalog und Register', () => {
  test('jede Katalog-id hat genau einen Register-Eintrag mit Spalten', () => {
    assert.deepEqual(Object.keys(M).sort(), Object.keys(KATALOG_KELLERBUCH).sort())
    for (const [id, m] of Object.entries(M)) {
      assert.equal(m.id, id)
      assert.equal(m.gruppe, 'kellerbuch')
      assert.ok(m.spalten.length > 0, id)
      assert.ok(m.druckPfad?.startsWith('/'), id)
    }
  })
  test('Zugriff: Pflichtmeldung Weinbuch-Sammlung, Controlling für Keller-Auswertungen', () => {
    assert.equal(M['weinbuch-sammlung'].zugriff, 'betriebsleitung')
    assert.equal(M['weinbuch-sammlung'].pflicht, true)
    assert.equal(M['keller-auswertungen'].zugriff, 'auswertungen')
    assert.equal(M.aenderungsprotokoll.zugriff, 'verwaltung')
    for (const id of ['keller-behandlungen', 'gebindeverzeichnis', 'weinbuch', 'rueckverfolgung', 'blend-protokoll']) assert.equal(M[id].zugriff, 'mitglied', id)
    // KAN-478: kein Bewegungsbuch je Gebinde mehr – weder Meldung noch Stelle noch Einstieg
    assert.equal(M.bewegungsbuch, undefined)
    const lies = p => readFileSync(new URL('../../' + p, import.meta.url), 'utf8')
    assert.ok(!lies('src/lib/behoerden/stellen.ts').includes('bewegungsbuch'))
    assert.ok(!lies('src/lib/behoerden/uebersicht.ts').includes('/bewegungen'))
    assert.ok(!lies('src/lib/behoerden/katalog/kellerbuch.ts').includes("druckPfad: '/kellerbuch/behaelter/"))
  })
})

// ── Bewegungsbuch ────────────────────────────────────────────────────────────

describe('bewegungsbuch', () => {
  test('nur „bis“: Bewegungen ohne Datum stehen am Anfang (Saldo geht auf)', () => {
    const b = (datum, menge) => ({ datum, art: 'zukauf', beschreibung: 'x', menge, chargeId: null, charge: null, gegenstelle: null, beleg: null })
    const mit = bewegungsbuch.mitSaldo([b('', 500), b('2026-03-01', 100), b('2026-08-01', -50)])
    const nurBis = bewegungsbuch.imZeitraumMitUebertrag(mit, { von: null, bis: '2026-06-30' })
    assert.deepEqual(nurBis.map(z => [z.datum, z.menge, z.saldo]), [['', 500, 500], ['2026-03-01', 100, 600]])
    const summe = nurBis.reduce((s, z) => s + z.menge, 0)
    assert.equal(summe, nurBis.at(-1).saldo)
    // mit „von“: undatierte Bewegung steckt im Übertrag
    const vonBis = bewegungsbuch.imZeitraumMitUebertrag(mit, { von: '2026-01-01', bis: '2026-06-30' })
    assert.deepEqual(vonBis.map(z => [z.art, z.saldo]), [['uebertrag', 500], ['zukauf', 600]])
  })

  test('Parameter: Gebinde Pflicht, Zeitraum geprüft', async () => {
    const sb = attrappe(kellerDaten(), gebindeRpc(gebindeKeller))
    assert.match((await ausfuehren('bewegungsbuch', '', sb)).parameterFehler, /Gebinde fehlt/)
    assert.match((await ausfuehren('bewegungsbuch', `behaelter=${G1}&von=2026-13-01`, sb)).parameterFehler, /von/)
  })

  test('KAN-145 B2b: stornierter Schwund – Buchung am Buchungstag (Vermerk), Gegenbuchung am Storno-Tag, Saldo stimmt je Stichtag', async () => {
    const d = kellerDaten()
    d.keller_umzuege = [{
      id: 'sw1', tenant_id: 'T-PLATZHALTER', datum: '2025-10-10', menge_liter: '20', brutto_liter: '20', schwund_liter: '20', zeilen_typ: null,
      umzug_typ: 'schwund', umzug_batch_id: null, von_weinausbau_id: C1, von_behaelter_id: G1, nach_behaelter_id: null, nach_weinausbau_id: null,
      transaktions_nr: 'SW-1', notizen: null, von_weinausbau: { name: 'GV 2025' }, nach_behaelter: null,
      storniert_am: '2025-10-15T09:30:00+00:00', storno_grund: 'Schwund doppelt erfasst', storniert_von_name: 'Karin',
    }]
    d.keller_umzuege[0].tenant_id = d.weinausbau[0].tenant_id
    const sb = attrappe(d, gebindeRpc(gebindeKeller))
    const r = await ausfuehren('bewegungsbuch', `behaelter=${G1}`, sb)
    const [kopf, ...z] = r.tabelle
    const iStorno = kopf.indexOf('Storno')
    const sw = z.filter(c => c[2] === 'Schwund')
    assert.equal(sw.length, 2, 'Buchung und Gegenbuchung')
    const [buchung, gegen] = sw
    assert.deepEqual([buchung[0], buchung[5], buchung[6], buchung[iStorno]], ['10.10.2025', '', '20,00', 'storniert am 15.10.2025'])
    assert.deepEqual([gegen[0], gegen[5], gegen[6], gegen[iStorno]], ['15.10.2025', '20,00', '', 'Gegenbuchung (Storno) zur Buchung vom 10.10.2025'])
    assert.match(gegen[4], /^Storno: Schwund/)
    assert.match(gegen[10], /Grund: Schwund doppelt erfasst · storniert von Karin/)
    // Saldo nach der Gegenbuchung = Saldo vor der Buchung
    const vor = z[z.indexOf(buchung) - 1]
    assert.equal(gegen[7], z[z.indexOf(gegen) - 1] === buchung ? vor[7] : gegen[7])
    assert.equal(r.zeilen, 8)
  })

  test('KAN-149 D1: stornierter Tankverkauf – Abgang am Verkaufstag, Gegenbuchung am Storno-Tag; Alt-Storno ohne Zeitpunkt entfällt', async () => {
    const d = kellerDaten()
    // v2 (Alt-Storno ohne storniert_am) bleibt ausgelassen; v3 neu mit Zeitpunkt, Grund und Benutzer
    d.verkauf_positionen.push({ id: 'v3', tenant_id: d.verkauf_positionen[0].tenant_id, weinausbau_id: C1, typ: 'tank', menge: '15', einheit: 'L',
      verkaufsposten: { datum: '2026-04-03', storniert: true, storniert_am: '2026-04-05T22:30:00+00:00', storno_grund: 'Kunde hat storniert',
        storniert_von_name: 'Karin', rechnungsnummer: 'RE-2026-0009', firma: { name: 'Vinothek Nord' }, kontakt: null } })
    const sb = attrappe(d, gebindeRpc(gebindeKeller))
    const r = await ausfuehren('bewegungsbuch', `behaelter=${G1}`, sb)
    const [kopf, ...z] = r.tabelle
    const iStorno = kopf.indexOf('Storno')
    const vk = z.filter(c => c[2] === 'Tankverkauf' && c[9] === 'RE-2026-0009')
    assert.equal(vk.length, 2, 'Buchung und Gegenbuchung')
    const [buchung, gegen] = vk
    assert.deepEqual([buchung[0], buchung[5], buchung[6], buchung[iStorno]], ['03.04.2026', '', '15,00', 'storniert am 06.04.2026'])
    assert.deepEqual([gegen[0], gegen[5], gegen[6], gegen[iStorno]], ['06.04.2026', '15,00', '', 'Gegenbuchung (Storno) zur Buchung vom 03.04.2026'])
    assert.match(gegen[10], /Grund: Kunde hat storniert · storniert von Karin/)
    assert.ok(!z.some(c => c[9] === 'RE-2026-0008'), 'Alt-Storno ohne Zeitpunkt weiter ausgelassen')
    assert.equal(r.zeilen, 8)
  })

  test('gesamter Zeitraum: Zu-/Abgänge, Saldo, fremder Betrieb und Storno ausgelassen', async () => {
    const sb = attrappe(kellerDaten(), gebindeRpc(gebindeKeller))
    const r = await ausfuehren('bewegungsbuch', `behaelter=${G1}`, sb)
    const [kopf, ...z] = r.tabelle
    assert.deepEqual(kopf, ['Datum', 'Gebinde', 'Art', 'Charge', 'Vorgang', 'Zugang (l)', 'Abgang (l)', 'Saldo (l)', 'Gegenstelle', 'Beleg', 'Hinweis', 'Storno'])
    assert.equal(r.zeilen, 6)   // Pressung, 3 Behandlungen, Abfüllung, Tankverkauf (Storno fehlt, fremde Pressung fehlt)
    const pressung = z.find(c => c[2] === 'Pressung')
    assert.deepEqual(pressung.slice(0, 8), ['20.09.2025', 'Tank 1', 'Pressung', 'GV 2025', 'Ernte / Pressung – Handlese', '1000,00', '', '1000,00'])
    const abf = z.find(c => c[2] === 'Abfüllung')
    assert.deepEqual([abf[5], abf[6], abf[7], abf[9]], ['', '100,50', '899,50', 'N 1234/26'])
    assert.equal(abf[4], 'Abfüllung: GV Klassik · Prüfnr. N 1234/26')
    const vk = z.find(c => c[2] === 'Tankverkauf')
    assert.deepEqual([vk[6], vk[7], vk[8], vk[9]], ['10,00', '889,50', "'=Gasthaus Linde", 'RE-2026-0007'])   // Formelschutz
    const beh = z.find(c => c[4] === 'Bentonit')
    assert.deepEqual([beh[0], beh[2], beh[5], beh[6], beh[7]], ['05.11.2025', 'Kellerbehandlung', '', '', '1000,00'])
    assert.ok(r.warnungen.some(w => w.includes('Weingut Partner') && w.includes('200,00 L')), r.warnungen.join(' | '))
  })

  test('Zeitraum ab 01.01.2026: Übertrag mit Saldo davor, Dateiname mit Gebinde und Zeitraum', async () => {
    const sb = attrappe(kellerDaten(), gebindeRpc(gebindeKeller))
    const r = await ausfuehren('bewegungsbuch', `behaelter=${G1}&von=2026-01-01`, sb)
    const [, ...z] = r.tabelle
    assert.equal(z.length, 3)
    assert.deepEqual(z[0].slice(0, 8), ['01.01.2026', 'Tank 1', 'Übertrag', '', 'Übertrag – Saldo vor dem 01.01.2026', '', '', '1000,00'])
    assert.deepEqual(z.map(c => c[7]), ['1000,00', '899,50', '889,50'])
    assert.equal(r.dateiname.utf8, 'Bewegungsbuch_1234567_Tank-1_ab_2026-01-01_2026-09-24.csv')
  })

  test('Leermeldung: Zeitraum ohne Bewegungen ergibt nur die Kopfzeile', async () => {
    const sb = attrappe(kellerDaten(), gebindeRpc(gebindeKeller))
    const r = await ausfuehren('bewegungsbuch', `behaelter=${G1}&von=2027-01-01&bis=2027-12-31`, sb)
    // Übertrag bleibt (Bestand zum Beginn) – ohne „von“ vor allen Bewegungen wäre die Datei leer
    assert.equal(r.zeilen, 1)
    const leer = await ausfuehren('bewegungsbuch', `behaelter=${G1}&bis=2020-12-31`, sb)
    assert.equal(leer.zeilen, 0)
    assert.equal(leer.tabelle.length, 1)
  })

  test('unbekanntes Gebinde → 404', async () => {
    const sb = attrappe(kellerDaten(), gebindeRpc(gebindeKeller))
    await assert.rejects(ausfuehren('bewegungsbuch', `behaelter=${C2}`, sb), e => e instanceof typen.MeldungsFehler && e.status === 404)
  })

  test('Belegungszeitraum: aktive Charge bleibt offen, eindeutige Zuordnung', () => {
    const bew = [
      { datum: '2025-09-20', art: 'pressung', menge: 1000, chargeId: 'A', charge: 'A' },
      { datum: '2025-12-01', art: 'umzug_aus', menge: -1000, chargeId: 'A', charge: 'A' },
      { datum: '2026-01-10', art: 'umzug_ein', menge: 500, chargeId: 'B', charge: 'B' },
    ]
    const b = bewegungsbuch.belegungszeitraeume(bew, [{ id: 'B', aktiv: true }])
    assert.deepEqual(b.map(x => [x.chargeId, x.von, x.bis]), [['A', '2025-09-20', '2025-12-01'], ['B', '2026-01-10', null]])
    assert.equal(bewegungsbuch.chargeAmTag(b, '2025-10-15').chargeId, 'A')
    assert.equal(bewegungsbuch.chargeAmTag(b, '2025-12-24'), null)
    assert.equal(bewegungsbuch.chargeAmTag(b, '2026-09-01').chargeId, 'B')
  })
})

// ── Kellerbehandlungen ───────────────────────────────────────────────────────

describe('keller-behandlungen', () => {
  // KAN-479 (BKI-Sitzung 16.11.2026): je Charge, das Gebinde wird nicht mehr ausgewiesen
  test('je Charge: nur ihre Behandlungen, Charge zuerst, kein Gebinde, Dosierung, Menge mit 3 Stellen', async () => {
    const daten = kellerDaten()
    daten.keller_behandlungen.push({ id: 'k4', tenant_id: T, behaelter_id: null, weinausbau_id: C1, datum: '2025-12-01', created_at: '2025-12-01T08:00:00Z', menge: '0.005', einheit: 'kg', volumen_liter_ist: null, notizen: null, typ_name_snapshot: 'Bentonit', typ: null, weinausbau: { name: 'GV 2025' } })
    const r = await ausfuehren('keller-behandlungen', `charge=${C1}`, attrappe(daten, gebindeRpc(gebindeKeller)))
    const [kopf, ...z] = r.tabelle
    assert.deepEqual(kopf, ['Charge', 'Datum', 'Behandlung / Verfahren', 'Menge', 'Einheit', 'Dosierung (g/hl)', 'Volumen Ist (l)', 'Notizen'])
    assert.ok(!kopf.some(k => /Gebinde|Zuordnung/.test(k)))
    assert.deepEqual(z.map(c => c.slice(0, 2)), [['GV 2025', '01.10.2025'], ['GV 2025', '01.12.2025']])
    assert.deepEqual(z[0].slice(2, 7), ['Schwefelung', '50,000', 'g', '5,0', '1000,00'])
    assert.deepEqual(z[1].slice(2, 5), ['Bentonit', '0,005', 'kg'])
    assert.deepEqual(r.warnungen, [], 'Einträge ohne Charge gehören nicht zur Charge – kein Hinweis')
    assert.equal(r.dateiname.utf8, 'Kellerbehandlungen_1234567_GV-2025_2026-09-24.csv')
  })
  test('ohne Charge → Parameterfehler; der alte Parameter „behaelter“ zählt nicht; fremde/unbekannte Charge → 404', async () => {
    const sb = () => attrappe(kellerDaten(), gebindeRpc(gebindeKeller))
    assert.match((await ausfuehren('keller-behandlungen', 'von=2025-10-01', sb())).parameterFehler, /Charge fehlt/)
    assert.match((await ausfuehren('keller-behandlungen', `behaelter=${G1}`, sb())).parameterFehler, /Charge fehlt/)
    await assert.rejects(ausfuehren('keller-behandlungen', 'charge=c0000000-0000-4000-8000-00000000dead', sb()), e => e.status === 404)
  })
  test('alle Chargen mit Zeitraum (Keller-Auswertungen, Zugriff Controlling): Gebindepflege ohne Charge nur als Hinweis', async () => {
    assert.equal(M['keller-behandlungen-alle'].zugriff, 'auswertungen')
    const r = await ausfuehren('keller-behandlungen-alle', 'von=2025-08-01&bis=2025-11-30', attrappe(kellerDaten(), gebindeRpc(gebindeKeller)))
    assert.equal(r.zeilen, 1)
    assert.deepEqual(r.tabelle[1].slice(0, 3), ['GV 2025', '01.10.2025', 'Schwefelung'])
    assert.deepEqual(r.warnungen, ['2 Einträge ohne Charge (Gebindepflege: Reinigen, Konservieren, Notiz) sind nicht enthalten – sie stehen am Gebinde.'])
    assert.equal(r.dateiname.utf8, 'Kellerbehandlungen_1234567_alle-Chargen_2025-08-01_bis_2025-11-30_2026-09-24.csv')
  })
  test('Verdrahtung: Meldung an der Chargen-Seite, CSV-Knopf mit Charge, Gebinde-Seite ohne Meldung, Auswertung mit Spalte Charge', () => {
    const lies = p => readFileSync(new URL('../../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
    assert.equal(M['keller-behandlungen'].druckPfad, '/kellerbuch/weinausbau/[id]/behandlungen')
    assert.ok(lies('src/app/(dashboard)/kellerbuch/weinausbau/[id]/behandlungen/page.tsx').startsWith('// behoerdenmeldung: keller-behandlungen\n'))
    assert.ok(!lies('src/app/(dashboard)/kellerbuch/behaelter/[id]/behandlungen/page.tsx').includes('// behoerdenmeldung:'))
    const k = lies('src/app/(dashboard)/kellerbuch/_behandlungen/Kellerbehandlungen.tsx')
    assert.ok(k.includes("{zeitraumOk && modus === 'charge' && chargeId && <CsvExportKnopf href={csvPfad('keller-behandlungen', { charge: chargeId, von, bis })} />}"))
    assert.ok(!k.includes('behaelter: behaelterId, von, bis'))
    assert.ok(lies('src/lib/behoerden/uebersicht.ts').includes("'/kellerbuch/weinausbau/[id]/behandlungen': { pfad: '/kellerbuch/weinausbau', label: 'Charge wählen' }"))
    const c = lies('src/app/(dashboard)/reports/(controlling)/keller/KellerAuswertungenClient.tsx')
    assert.ok(c.includes('href={`/kellerbuch/weinausbau/${b.chargeId}/behandlungen`}') && !c.includes('b.gebinde'))
    // die Ladefunktion kennt kein Gebinde mehr und sortiert Vorgänge desselben Tages fest (KAN-384)
    const l = lies('src/lib/behoerden/keller-behandlungen.ts')
    assert.ok(!/behaelter_id|behaelter:|gebinde|ladeBelegungen|chargeAmTag/.test(l))   // KAN-481: pressung_behaelter (Mostzeilen) ist kein Gebinde der Behandlung
    assert.ok(l.includes(".order('datum', { ascending: true }).order('created_at', { ascending: true }).order('id', { ascending: true })"))
  })
})

// ── Gebindeverzeichnis ───────────────────────────────────────────────────────

describe('gebindeverzeichnis', () => {
  test('Gebinde × Charge, leeres Gebinde, Kellergemeinschaft nur als Belegung', async () => {
    const sb = attrappe(kellerDaten(), gebindeRpc(gebindeKeller))
    const r = await ausfuehren('gebindeverzeichnis', '', sb)
    const [kopf, ...z] = r.tabelle
    assert.equal(kopf[0], 'Gebinde')
    // KAN-466: nach dem Gebinde die Spalten Tank und Kammer (leer bei eigenständigen Gebinden) – alle weiteren um zwei verschoben
    assert.deepEqual([kopf[1], kopf[2], kopf[3]], ['Geteilter Tank', 'Kammer', 'Typ'])   // KAN-468: Bezeichnung „Geteilter Tank“
    assert.equal(z.length, 3)
    const t1 = z.find(c => c[0] === 'Tank 1')
    assert.deepEqual([t1[1], t1[2]], ['', ''])
    // 889,50 eigen + 200 fremd = 1089,50 von 5000 l = 21,8 %
    assert.deepEqual([t1[3], t1[4], t1[6], t1[8], t1[10], t1[11], t1[13], t1[14], t1[15], t1[16], t1[17]],
      ['Stahltank', '5000,00', 'Ja', 'GV 2025', 'Grüner Veltliner', 'GV', '889,50', '1089,50', '21,8', '200,00', 'Weingut Partner'])
    const leer = z.find(c => c[0] === 'Barrique 7')
    assert.deepEqual([leer[3], leer[8], leer[13], leer[14]], ['Barrique', '', '', '0,00'])
    const fremd = z.find(c => c[0] === 'Tank 9')
    assert.deepEqual([fremd[6], fremd[7]], ['Nein', 'Weingut Partner'])
    assert.ok(r.warnungen.some(w => w.includes('Kellergemeinschaft')))
    assert.ok(r.warnungen.some(w => w.includes('keinem Gebinde zugeordnet')))
    const aktiv = await ausfuehren('gebindeverzeichnis', 'aktiv=1', attrappe(kellerDaten(), gebindeRpc(gebindeKeller)))
    assert.equal(aktiv.zeilen, 2)
    assert.equal(aktiv.dateiname.utf8, 'Gebindeverzeichnis_1234567_aktive_2026-09-24.csv')
  })
  test('KAN-466: Kammern eines Tanks stehen einzeln mit eigenem Nennvolumen, der Tank selbst ist keine Zeile', async () => {
    const TK = '00000000-0000-4000-8000-00000000a466'
    const kammer = (id, nr, vol) => gebinde(id, `A10/${nr}`, { volumen_liter: vol, tank_id: TK, kammer_nr: nr, tank_name: 'A10', tank_kammern: 3 })
    const liste = [kammer('00000000-0000-4000-8000-0000000a4661', 1, 3000), kammer('00000000-0000-4000-8000-0000000a4662', 2, 2000), kammer('00000000-0000-4000-8000-0000000a4663', 3, 2000)]
    const r = await ausfuehren('gebindeverzeichnis', '', attrappe(kellerDaten(), gebindeRpc(liste)))
    const [, ...z] = r.tabelle
    assert.deepEqual(z.map(c => [c[0], c[1], c[2], c[4]]), [['A10/1', 'A10', '1', '3000,00'], ['A10/2', 'A10', '2', '2000,00'], ['A10/3', 'A10', '3', '2000,00']])
    assert.ok(!z.some(c => c[0] === 'A10'), 'keine Zeile für den Tank')
  })
})

// ── Weinbuch ─────────────────────────────────────────────────────────────────

describe('weinbuch und weinbuch-sammlung', () => {
  test('eine Zeile je Ereignis, Details mit „ | “, Zeitpunkt in Wiener Zeit', () => {
    const wb = {
      wa: { id: C1, name: 'GV 2025', jahrgang: 2025, rebsorte: 'Grüner Veltliner', qualitaetsstufe: null, status: 'ausbau', menge_liter: 889.5, behaelter_id: G1, behaelter_name: 'Tank 1' },
      events: [
        { datum: '2025-09-20', typ: 'pressung', titel: 'Pressung', details: ['1.000 L Most', 'Weingärten: Ried Hochrain'] },
        { datum: '2026-02-28T23:30:00+00:00', typ: 'dac', titel: 'DAC-Antrag', details: ['Prüfnummer: N 1234/26'], badge: 'Genehmigt' },
      ],
    }
    const text = csv.csvText(weinbuch.weinbuchZeilen(wb), weinbuch.SPALTEN_WEINBUCH)
    const [kopf, a, b] = zellen(text)
    assert.deepEqual(kopf, ['Charge', 'Jahrgang', 'Rebsorte', 'BKI-Kürzel', 'Gebinde (aktuell)', 'Datum', 'Art', 'Ereignis', 'Details', 'Status', 'Prüfnummer der Charge (aktuell)', 'Quellgebinde', 'Prüfnummer (gültig am Datum)'])   // KAN-200, KAN-365: Spalten am Ende
    assert.deepEqual(a, ['GV 2025', '2025', 'Grüner Veltliner', 'GV', 'Tank 1', '20.09.2025', 'Pressung', 'Pressung', '1.000 L Most | Weingärten: Ried Hochrain', '', '', '', ''])
    assert.deepEqual(b.slice(5), ['01.03.2026', 'DAC / Prüfnummer', 'DAC-Antrag', 'Prüfnummer: N 1234/26', 'Genehmigt', '', '', ''])
  })
  // KAN-365 (UAT 27.10.2026): Quellgebinde als eigene Spalte; Prüfnummer, die am Datum der Zeile für den Tankbestand galt
  test('KAN-365: Quellgebinde und Prüfnummer (gültig am Datum) je Zeile', () => {
    const pn = (nr, ab, bis, status = 'genehmigt') => ({ antragId: nr, chargeId: C1, pruefnummer: nr, status, gueltigAb: ab, gueltigBis: bis, endeGrund: bis ? 'verschnitt' : null, quelleChargeId: null, quelleChargeName: null, quelleVorgang: null })
    const wb = {
      wa: { id: C1, name: 'GV 2025', jahrgang: 2025, rebsorte: 'Grüner Veltliner', qualitaetsstufe: null, status: 'ausbau', menge_liter: 500, behaelter_id: G1, behaelter_name: 'Tank 1', pruefnummer: 'N 2/26' },
      events: [
        { datum: '2026-01-10', typ: 'umzug', titel: 'Tank 3 → Tank 1', details: ['500 L'], quellgebinde: 'Tank 3' },
        { datum: '2026-03-01', typ: 'analyse', titel: 'Analyse', details: [] },
        { datum: '2026-04-01', typ: 'verschneidung', titel: 'Verschneidung – eingehend', details: ['Verschneidung von A (Fass 2) · 50 L'], quellgebinde: 'Fass 2, Fass 4' },
        { datum: '2026-05-31T22:30:00+00:00', typ: 'dac', titel: 'DAC-Antrag', details: [] },
      ],
      pnVerlauf: [pn('N 1/26', '2026-02-01', '2026-04-01'), pn('N 2/26', '2026-06-01', null), pn('N 9/26', '2026-01-01', null, 'eingereicht')],
    }
    const z = weinbuch.weinbuchZeilen(wb)
    assert.deepEqual(z.map(x => x.quellgebinde), ['Tank 3', null, 'Fass 2, Fass 4', null])
    // 10.01. noch keine (N 9/26 nur eingereicht), 01.03. N 1/26, 01.04. durch Verschnitt erloschen → leer,
    // DAC-Zeitpunkt 31.05. 22:30 UTC = 01.06. Wiener Zeit → N 2/26
    assert.deepEqual(z.map(x => x.pruefnummerAmDatum), [null, 'N 1/26', null, 'N 2/26'])
    const [, a] = zellen(csv.csvText(z, weinbuch.SPALTEN_WEINBUCH))
    assert.deepEqual(a.slice(-3), ['N 2/26', 'Tank 3', ''])
  })
  test('unbekannte Charge → 404; Sammlung mit Filter und Dateiname', async () => {
    const daten = kellerDaten()
    daten.weinausbau[0].behaelter = { name: 'Tank 1' }
    const sb = attrappe(daten, gebindeRpc(gebindeKeller))
    await assert.rejects(ausfuehren('weinbuch', `charge=${G2}`, sb), e => e instanceof typen.MeldungsFehler && e.status === 404)
    const w = await ausfuehren('weinbuch', `charge=${C1}`, sb)
    assert.deepEqual(w.tabelle.slice(1).map(c => c[6]), ['Pressung', 'Kellerbehandlung', 'Füllung', 'Fassverkauf', 'Fassverkauf'])   // k1 an der Charge; k2/k3 nicht, weil erfasste vorhanden; KAN-44: Fassverkäufe
    assert.equal(w.dateiname.utf8, 'Weinbuch_1234567_GV-2025_2026-09-24.csv')
    assert.match((await ausfuehren('weinbuch-sammlung', 'jahrgang=abc', sb)).parameterFehler, /Jahrgang/)
    const s = await ausfuehren('weinbuch-sammlung', 'jahrgang=2025&sorte=Grüner Veltliner', sb)
    assert.equal(s.zeilen, 5)   // ein Weinbuch (GV 2025) mit fünf Ereignissen (seit KAN-44 mit den zwei Fassverkäufen)
    assert.equal(s.dateiname.utf8, 'Weinbuch-Sammlung_1234567_2025_Grüner-Veltliner_2026-09-24.csv')
    assert.equal(s.dateiname.ascii, 'Weinbuch-Sammlung_1234567_2025_Gruener-Veltliner_2026-09-24.csv')
  })
  // KAN-385 (UAT 28.10.2026): die Sammlung lud alle Chargen des Betriebs nacheinander und kam nicht zustande
  test('KAN-385: mehr als WEINBUCH_SAMMLUNG_MAX Chargen → 400 „bitte enger filtern“ (CSV)', async () => {
    const daten = kellerDaten()
    const vorlage = daten.weinausbau[1]
    for (let i = 0; i < weinbuch.WEINBUCH_SAMMLUNG_MAX; i++) {
      daten.weinausbau.push({ ...vorlage, id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, name: `ZW ${i}` })
    }
    const sb = attrappe(daten, gebindeRpc(gebindeKeller))
    await assert.rejects(ausfuehren('weinbuch-sammlung', '', sb), e => e instanceof typen.MeldungsFehler && e.status === 400 && /32 Chargen .* höchstens 30 .* enger filtern/.test(e.message))
    // gefiltert unter der Grenze geht es weiter
    const s = await ausfuehren('weinbuch-sammlung', 'jahrgang=2025', sb)
    assert.equal(s.zeilen, 5)
  })
  test('KAN-385 Stufe 2: Sammlung mit vorab geladenen Daten = Einzel-Weinbuch; je Quelle eine Abfrage statt einer je Charge', async () => {
    const { buildWeinbuch } = await import('../../src/lib/wein/weinbuch.ts')
    const { ladeWeinbuchDaten } = await import('../../src/lib/wein/weinbuchDaten.ts')
    const daten = kellerDaten()
    daten.weinausbau[0].behaelter = { name: 'Tank 1' }
    const einzeln = await buildWeinbuch(attrappe(daten, gebindeRpc(gebindeKeller)), C1, T)
    const sb = attrappe(daten, gebindeRpc(gebindeKeller))
    const vorab = await ladeWeinbuchDaten(sb, T, [C1, C2])
    assert.deepEqual([...vorab.keys()].sort(), [C1, C2].sort())
    assert.deepEqual(await buildWeinbuch(sb, C1, T, { daten: vorab.get(C1) }), einzeln)
    assert.ok(einzeln.events.length >= 5)
    // Sammlung über zwei Chargen: Kellerbehandlungen, Analysen, Umzüge … je einmal (mit beiden Chargen), nicht je Charge
    const sb2 = attrappe(daten, gebindeRpc(gebindeKeller))
    await weinbuch.ladeWeinbuchSammlung(sb2, T, { jahrgang: null, sorte: null, bezeichnung: null })
    for (const t of ['keller_behandlungen', 'weinanalysen', 'dac_antrag', 'charge_umstufungen', 'kellerbuch_buchungen']) {
      const abfragen = sb2.log.filter(l => l.tabelle === t && l.filter.some(([op, k]) => op === 'in' && /weinausbau_id$/.test(k)))
      assert.equal(abfragen.length, 1, t)
      assert.deepEqual(abfragen[0].filter.find(([op]) => op === 'in')[2].slice().sort(), [C1, C2].sort(), t)
      assert.ok(!sb2.log.some(l => l.tabelle === t && l.filter.some(([op, k, v]) => op === 'eq' && k === 'weinausbau_id' && v === C1)), `${t}: keine Einzelabfrage`)
    }
    // unbekannte Charge → kein Eintrag, Weinbuch null wie bisher
    assert.equal(await buildWeinbuch(attrappe(daten), G2, T), null)
  })
  test('KAN-385: begrenztParallel – höchstens n gleichzeitig, Ergebnis in Eingabereihenfolge', async () => {
    let laufend = 0, hoechstens = 0
    const r = await weinbuch.begrenztParallel([5, 1, 4, 2, 3, 0, 6], 3, async x => {
      laufend++; hoechstens = Math.max(hoechstens, laufend)
      await new Promise(res => setTimeout(res, x))
      laufend--
      return x * 10
    })
    assert.deepEqual(r, [50, 10, 40, 20, 30, 0, 60])
    assert.equal(hoechstens, 3)
    assert.deepEqual(await weinbuch.begrenztParallel([], 5, async x => x), [])
  })
  test('KAN-385: Seite lädt Weinbücher erst mit „anzeigen“, Jahrgang ohne Angabe = neuester', () => {
    const seite = readFileSync(new URL('../../src/app/(dashboard)/reports/(pflicht)/weinbuecher-sammlung/page.tsx', import.meta.url), 'utf8')
    assert.match(seite, /sp\.jahrgang === undefined \? \(optionen\.jahrgaenge\[0\] \?\? null\)/)
    assert.match(seite, /const anzeigen = sp\.anzeigen === '1' && !zuViele/)
    assert.match(seite, /anzeigen && tenantId \? await ladeWeinbuchSammlung\(supabase, tenantId, filter, chargen\)/)
    const auswertung = readFileSync(new URL('../../src/app/(dashboard)/reports/ReportsClient.tsx', import.meta.url), 'utf8')
    assert.match(auswertung, /params\.set\('anzeigen', '1'\)/)
  })
  // KAN-128 (Merge-Voraussetzung der Migration A): der Trigger schreibt in jede Lese mit °KMW das
  // gerechnete °Oe – das Weinbuch darf es nicht roh („86.7 °Oe“) und nicht als Messwert zeigen
  // KAN-127: Lese-Ereignisse kommen aus den Lesezeilen der Charge (pressung_weingaerten), nicht mehr aus allen
  // Erntemeldungs-Einträgen der Weingärten im Jahrgang. Die Lesezeilen stehen in pressung_behaelter (Bewegungsgraph)
  // und werden über pressung_weingaerten (id) samt Pressung nachgeladen.
  function mitLesezeilen(daten, zeilen) {
    const pressung = { ...daten.pressung_behaelter[0].pressung, erstellt_am: '2025-09-20T10:00:00Z', jahrgang_id: 'j2025', lese_id: null, jahrgang: { jahrgang: 2025 }, lese: null, most_liter_gesamt: null, weinbezeichnung: null }
    const pw = zeilen.map((z, i) => ({
      id: `pw${i + 1}`, zukauf_posten_id: null, grundstueck_id: z.grundstueck ? `g${i + 1}` : null, ...z,
      pressung,
    }))
    daten.pressung_behaelter[0].pressung = { ...pressung, pressung_weingaerten: pw }
    daten.pressung_weingaerten = pw
    daten.weinjahrgaenge = [{ id: 'j2025', tenant_id: T, jahrgang: 2025 }]
    return daten
  }
  // KAN-128 (Merge-Voraussetzung der Migration A): der Trigger schreibt in jede Lese mit °KMW das
  // gerechnete °Oe – das Weinbuch darf es nicht roh („86.7 °Oe“) und nicht als Messwert zeigen.
  // KAN-131 (05.10.2026): beide Werte, °KMW zuerst, der umgerechnete Wert immer mit „≈“
  test('KAN-128/131: Mostgewicht der Lese – beide Werte mit Komma, der umgerechnete nie ohne „≈“', async () => {
    const daten = kellerDaten()
    daten.weinausbau[0].behaelter = { name: 'Tank 1' }
    const lese = (ernte_datum, kmw, oechsle, mostgewicht_einheit) => ({
      trauben_kg: '1200', rebsorte: null, ernte_datum, kmw, oechsle, mostgewicht_einheit, weingarten_id: 'w1',
      weingarten: { id: 'w1', name: 'Ried Hochrain' }, grundstueck: { gst_nr: '1234/5', katastralgemeinde: '04023', ama_feldnummer: null },
    })
    mitLesezeilen(daten, [
      lese('2025-09-16', 17.6, 86.7, 'kmw'),          // gemessen °KMW, °Oe vom Trigger gerechnet (Zahl wie aus PostgREST)
      lese('2025-09-17', '18.95', '93.8', 'kmw'),     // numerische Texte, 2 Stellen
      lese('2025-09-18', '17.09', '84.0', 'oechsle'), // gemessen °Oe, °KMW nach Variante B
      lese('2025-09-19', null, null, 'kmw'),          // ohne Mostgewicht
    ])
    const w = await ausfuehren('weinbuch', `charge=${C1}`, attrappe(daten, gebindeRpc(gebindeKeller)))
    const leseZeilen = w.tabelle.slice(1).filter(c => c[6] === 'Ernte / Lese')
    assert.deepEqual(leseZeilen.map(c => c[5]), ['16.09.2025', '17.09.2025', '18.09.2025', '19.09.2025'])
    const details = leseZeilen.map(c => c[8])
    assert.equal(details[0], 'Ried: Ried Hochrain | GST 1234/5 | 1.200 kg | 17,6 °KMW · ≈ 86,7 °Oe')
    assert.equal(details[1], 'Ried: Ried Hochrain | GST 1234/5 | 1.200 kg | 18,95 °KMW · ≈ 93,8 °Oe')
    assert.equal(details[2], 'Ried: Ried Hochrain | GST 1234/5 | 1.200 kg | ≈ 17,09 °KMW · 84,0 °Oe')
    assert.equal(details[3], 'Ried: Ried Hochrain | GST 1234/5 | 1.200 kg')
    for (const d of details) {
      assert.doesNotMatch(d, /\d\.\d+ °/, `Punkt statt Komma: ${d}`)
      // gemessen in °KMW: °Oe mit „≈“; gemessen in °Oe: der gerechnete °KMW-Wert trägt „≈“
      if (/°Oe/.test(d)) assert.match(d, /(\d+,\d+ °KMW · ≈ \d+,\d °Oe|≈ \d+,\d+ °KMW · \d+,\d °Oe)/, d)
    }
    // Erntemeldungs-Einträge anderer Weingärten erscheinen nicht mehr
    daten.ernte_parzellen = [{ jahrgang_id: 'j2025', weingarten_id: 'w9', ernte_datum: '2025-09-01', menge_kg: '1', weingarten: { name: 'Fremde Ried' }, grundstueck: null }]
    const w2 = await ausfuehren('weinbuch', `charge=${C1}`, attrappe(daten, gebindeRpc(gebindeKeller)))
    assert.ok(!w2.tabelle.some(c => /Fremde Ried/.test(c[8] ?? '')))
  })
  test('KAN-128: Lese aus der Pressungszeile mit derselben Mostgewicht-Regel, ohne Lesedatum mit Vermerk', async () => {
    const daten = kellerDaten()
    daten.weinausbau[0].behaelter = { name: 'Tank 1' }
    mitLesezeilen(daten, [
      { trauben_kg: '600', rebsorte: 'Grüner Veltliner', ernte_datum: '2025-09-18', kmw: 17.09, oechsle: 84, mostgewicht_einheit: 'oechsle', weingarten_id: 'w1', weingarten: { id: 'w1', name: 'Ried Hochrain' }, grundstueck: null },
      { trauben_kg: '400', rebsorte: 'Grüner Veltliner', ernte_datum: null, kmw: 18.2, oechsle: 89.9, mostgewicht_einheit: 'kmw', weingarten_id: 'w2', weingarten: { id: 'w2', name: 'Ried Au' }, grundstueck: null },
    ])
    const w = await ausfuehren('weinbuch', `charge=${C1}`, attrappe(daten, gebindeRpc(gebindeKeller)))
    const lesen = w.tabelle.slice(1).filter(c => c[6] === 'Ernte / Lese')
    assert.equal(lesen.length, 2)
    const [a, b] = [lesen.find(c => c[8].includes('Hochrain'))[8], lesen.find(c => c[8].includes('Ried Au'))]
    assert.match(a, /\| ≈ 17,09 °KMW · 84,0 °Oe \|/)
    assert.equal(b[5], '20.09.2025')                                       // ohne Lesedatum: Datum der Pressung
    assert.match(b[8], /\| 18,2 °KMW · ≈ 89,9 °Oe \|/)   // KAN-131: beide Werte
    assert.match(b[8], /Lesedatum nicht erfasst – Datum der Pressung/)
  })
  test('KAN-128/131: mostgewichtWeinbuchText()', () => {
    const t = mgExport.mostgewichtWeinbuchText
    assert.equal(t({ kmw: 17.4, oechsle: 85.7, einheit: 'kmw' }), '17,4 °KMW · ≈ 85,7 °Oe')
    assert.equal(t({ kmw: '18.95', oechsle: null, einheit: null }), '18,95 °KMW · ≈ 93,9 °Oe')   // vor Migration A: °Oe gerechnet
    assert.equal(t({ kmw: 17.09, oechsle: 84, einheit: 'oechsle' }), '≈ 17,09 °KMW · 84,0 °Oe')
    assert.equal(t({ kmw: null, oechsle: '83.5', einheit: null }), '≈ 17,0 °KMW · 83,5 °Oe')   // nur °Oe → gemessen in °Oe, Variante B (17,00)
    assert.equal(t({ kmw: null, oechsle: null, einheit: 'kmw' }), null)
    assert.equal(t(null), null)
  })
  test('Weinbuch-Fallback: Behandlungen ohne Charge nur im Belegungszeitraum', async () => {
    const daten = kellerDaten()
    daten.weinausbau[0].behaelter = { name: 'Tank 1' }
    daten.keller_behandlungen = daten.keller_behandlungen.filter(k => !k.weinausbau_id)   // nur k2 (Belegung GV 2025) und k3 (davor)
    const w = await ausfuehren('weinbuch', `charge=${C1}`, attrappe(daten, gebindeRpc(gebindeKeller)))
    // k2 in der Belegung von GV 2025; k3 (vor der Befüllung, keine Belegung) nicht still weglassen,
    // sondern mit Vermerk und Hinweis (Druck darf gegenüber früher nichts verlieren)
    assert.deepEqual(w.tabelle.slice(1).map(c => [c[5], c[7]]), [['01.08.2025', 'Reinigung'], ['20.09.2025', 'Pressung'], ['05.11.2025', 'Bentonit'], ['01.03.2026', 'GV Klassik'], ['01.04.2026', 'Fassverkauf'], ['02.04.2026', 'Fassverkauf']])
    // KAN-44 Teil 3: Fassverkäufe stehen im Weinbuch, der vor KAN-145 stornierte gekennzeichnet
    assert.deepEqual(w.tabelle.slice(5).map(c => c[9]), ['', 'storniert'])   // Spalte Status
    assert.match(w.tabelle[1][8], /Zuordnung zur Charge nicht eindeutig/)
    assert.doesNotMatch(w.tabelle[3][8], /nicht eindeutig/)
    assert.ok(w.warnungen.some(x => /^1 Kellerbehandlung ohne Charge ist keiner Charge eindeutig zuzuordnen/.test(x)))
  })
})

// ── Rückverfolgung ───────────────────────────────────────────────────────────

describe('rueckverfolgung', () => {
  const fuellung = { id: 'f1', name: 'Cuvée Rot', chargennummer: 'L-26-02', pruefnummer: '04023/26', datum: '2026-03-01', jahrgang: 2024, rebsorte: 'Cuvée', anzahl_flaschen: '1000', flaschengroesse_ml: 750 }
  const pw1 = { id: 'pw1', weingarten_id: 'w1', grundstueck_id: 'g1', trauben_kg: '600.4', rebsorte: 'Zweigelt', ernte_datum: '2024-09-29', kmw: '19.25', weingarten: { id: 'w1', name: 'Ried Hochrain' }, grundstueck: { gst_nr: '1234/5', katastralgemeinde: '04023' },
    ernte: { lfd_nr: 3, storniert_am: null, lese: { lfd_nr: 1, jahrgang: { jahrgang: 2024 } } } }   // KAN-477
  const pw2 = { id: 'pw2', weingarten_id: 'w2', grundstueck_id: null, trauben_kg: '400', rebsorte: 'Zweigelt', ernte_datum: '2024-09-30', kmw: null, weingarten: { id: 'w2', name: 'Ried Au' }, grundstueck: null,
    ernte: { lfd_nr: 4, storniert_am: '2024-10-02T08:00:00Z', lese: { lfd_nr: 1, jahrgang: { jahrgang: 2024 } } } }   // stornierte Ernte: keine Nummer
  const pressung = { id: 'pb1', menge_liter: '700', pressung: { id: 'p1', datum: '2024-09-30', tenant_id: T, pressung_weingaerten: [pw1, pw2] } }
  // Maßnahmen je Lese (KAN-75): Zeitfenster und Zuordnung liefert ladeChargeKette (Kette.lesen)
  const lesen = [
    { leseId: 'pw1', lese: pw1, pressungDatum: '2024-09-30', hinweise: [],
      fenster: { von: '2024-01-01', bis: '2024-09-29', jahrgang: 2024, bisAus: 'lesedatum' },
      massnahmen: [{ behandlung: { id: 'b1', datum: '2024-09-12', art: 'spritzung', psm: { name: 'Cuprozin' } }, nurWeingarten: false, grundstuecke: ['1234/5'], flaecheHa: 0.5 }] },
    { leseId: 'pw2', lese: pw2, pressungDatum: '2024-09-30', hinweise: ['Lese ohne Grundstück erfasst – Maßnahmen aller Grundstücke des Weingartens ab 01.01. des Jahrgangs aufgeführt.'],
      fenster: { von: '2024-01-01', bis: '2024-09-30', jahrgang: 2024, bisAus: 'lesedatum' },
      massnahmen: [
        { behandlung: { id: 'b2', datum: '2024-07-01', datum_bis: '2024-07-03', art: 'laubarbeit', psm: null }, nurWeingarten: false, grundstuecke: ['7/1', '7/2'], flaecheHa: null },
        { behandlung: { id: 'b3', datum: '2024-08-01', art: 'duengung', psm: null }, nurWeingarten: true, grundstuecke: [], flaecheHa: null },
      ] },
  ]
  const ketten = [
    { fuellung, zuordnung: 'fuellung_chargen', chargen: [
      { weinausbauId: 'c1', anteilLiter: 450, kette: { weinausbau: { name: 'ZW 2024', jahrgang: 2024 }, pressungen: [pressung], lesen, analysen: [], umzuege: [] } },
      { weinausbauId: 'c2', anteilLiter: 300, kette: { weinausbau: { name: 'BF Zukauf', jahrgang: 2024 }, pressungen: [], lesen: [], analysen: [], umzuege: [] } },
    ] },
    { fuellung: { id: 'f2', name: 'Alt-Füllung', jahrgang: 2019 }, zuordnung: 'keine', chargen: [] },
  ]

  test('Füllung × Ursprung: Anteile, GST/KG als Code, Maßnahmen je Lese mit Zeitfenster', () => {
    const [kopf, ...z] = zellen(csv.csvText(rueck.rueckverfolgungZeilen(ketten), rueck.SPALTEN_RUECKVERFOLGUNG))
    assert.equal(kopf.length, 34)   // KAN-131: °KMW, °Oe, gemessen in; KAN-488: Brix; KAN-89: BKI-Kürzel (Füllung, Lese); KAN-201: Prüfnummer (Tank); KAN-477: Ernte-Nr. am Ende
    assert.deepEqual(kopf.slice(23, 27), ['Mostgewicht (°KMW)', 'Mostgewicht (°Oe)', 'Brix (°Bx)', 'Mostgewicht gemessen in'])
    assert.deepEqual(kopf.slice(27), ['Behandlungen ab', 'Behandlungen bis', 'Behandlungen (Anzahl)', 'Behandlungen (Datum Mittel)', 'Hinweis Behandlungen', 'Prüfnummer (Tank)', 'Ernte-Nr.'])
    assert.equal(z.length, 4)
    const [a, b, c, d] = z
    assert.deepEqual(a.slice(0, 9), ['Cuvée Rot', 'L-26-02', '04023/26', '01.03.2026', '2024', 'Cuvée', '', '1000', '750'])   // KAN-89: „Cuvée“ ohne amtliches Kürzel
    assert.deepEqual(a.slice(9, 17), ['ZW 2024', '2024', '450,00', '60,0', 'Pressung', '30.09.2024', '700,00', 'Ried Hochrain'])
    assert.deepEqual(a.slice(17, 27), ['04023', '1234/5', 'Zweigelt', 'ZW', '600', '29.09.2024', '19,25', '95,5', '22,6', '°KMW'])   // °KMW verlustfrei (2 Stellen), °Oe gerechnet
    // Fensterbeginn immer 01.01. des Jahrgangs (Spalte „Behandlungen ab“), kein Hinweis dazu
    assert.deepEqual(a.slice(27), ['01.01.2024', '29.09.2024', '1', '12.09.2024 Cuprozin', '', '', '2024/1-03'])   // KAN-477: Ernte-Nr. am Ende
    assert.deepEqual([b[16], b[17], b[18]], ['Ried Au', '', ''])
    assert.deepEqual(b.slice(27), ['01.01.2024', '30.09.2024', '2', '01.07.2024–03.07.2024 Laubarbeit (GST 7/1, 7/2) | 01.08.2024 Düngung (am Weingarten erfasst)',
      'Lese ohne Grundstück erfasst – Maßnahmen aller Grundstücke des Weingartens ab 01.01. des Jahrgangs aufgeführt.', '', ''])
    assert.equal(c.at(-1), '', 'ohne Pressung keine Ernte-Nr.')
    assert.deepEqual([c[9], c[12], c[13], c[14]], ['BF Zukauf', '40,0', 'ohne Pressung (Zukauf, Eröffnungsbestand oder Verschnitt – siehe Blend-Protokoll)', ''])
    assert.deepEqual([d[0], d[9], d[13]], ['Alt-Füllung', '', 'keine Kellerbuch-Charge verknüpft – Rückverfolgung nur bis zur Abfüllung'])
  })
  test('Trefferliste (Listen-CSV im Browser) über den Baustein', () => {
    const [kopf, a] = zellen(csv.csvText([{ name: '@Sekt', bezeichnung: null, jahrgang: 2025, rebsorte: 'Grüner Veltliner', qualitaet: 'Sekt', chargennummer: '007', pruefnummer: null, flaschengroesse_ml: 750, bestand_flaschen: '12', aktiv: true }], rueck.SPALTEN_RUECKVERFOLGUNG_TREFFER))
    assert.equal(kopf[0], 'Produktname')
    assert.deepEqual(a, ["'@Sekt", '', '2025', 'Grüner Veltliner', 'GV', 'Sekt', '007', '', '750', '12', 'Ja'])
  })
  test('Parameter: ungültige Füllung → 400', async () => {
    assert.match((await ausfuehren('rueckverfolgung', 'fuellung_id=abc', attrappe({}))).parameterFehler, /Füllung/)
  })
})

// ── Blend-Protokoll ──────────────────────────────────────────────────────────

describe('blend-protokoll', () => {
  const kopf = { art: 'fuellung', id: 'f1', name: 'Cuvée Rot', jahrgang: 2024, rebsorte: null, qualitaet: null, pruefnummer: 'N 77/26', chargennummer: 'L-26-02', datum: '2026-03-01', anzahlFlaschen: 1000, flaschengroesseMl: 750, bezugLiter: 750 }
  const komp = [
    { key: 'a', typ: 'pressung', rebsorte: 'Zweigelt', jahrgang: 2024, weingarten_name: 'Ried Hochrain', gst_nr: '1234/5', katastralgemeinde: '04023', ernte_datum: '2024-09-29', kmw: 19.25, zukauf_von: null, anteil_pct: 66.7 },
    { key: 'b', typ: 'zukauf', rebsorte: 'Blaufränkisch', jahrgang: 2024, weingarten_name: null, gst_nr: null, katastralgemeinde: null, ernte_datum: '2024-10-02', kmw: null, zukauf_von: '+Weinhandel Huber', anteil_pct: 33.3 },
  ]
  test('eine Zeile je Herkunftsanteil, Menge anteilig aus der Bezugsmenge', () => {
    const [k, a, b] = zellen(csv.csvText(blend.blendZeilen(kopf, komp), blend.SPALTEN_BLEND))
    assert.equal(k.length, 21)   // KAN-131: °KMW, °Oe, gemessen in; KAN-488: Brix
    assert.deepEqual(k.slice(13, 17), ['Mostgewicht (°KMW)', 'Mostgewicht (°Oe)', 'Brix (°Bx)', 'Mostgewicht gemessen in'])
    assert.deepEqual(a, ['Füllung', 'Cuvée Rot', 'N 77/26', 'L-26-02', 'Ried Hochrain · GST 1234/5', 'Pressung', 'Zweigelt', 'ZW', '2024', 'Ried Hochrain', '04023', '1234/5', '29.09.2024', '19,25', '95,5', '22,6', '°KMW', '', '66,7', '750,00', '500,25'])
    assert.deepEqual([b[4], b[5], b[17], b[18], b[20]], ['Zukauf – +Weinhandel Huber', 'Zukauf', "'+Weinhandel Huber", '33,3', '249,75'])
  })
  test('Parameter: genau eine Füllung oder Charge', async () => {
    assert.match((await ausfuehren('blend-protokoll', '', attrappe({}))).parameterFehler, /genau eine/)
    assert.match((await ausfuehren('blend-protokoll', `fuellung=${C1}&charge=${C2}`, attrappe({}))).parameterFehler, /genau eine/)
    await assert.rejects(ausfuehren('blend-protokoll', `charge=${C2}`, attrappe({ weinausbau: [], dac_antrag: [] })), e => e.status === 404)
  })
})

// ── Keller-Auswertungen (Umzüge) ─────────────────────────────────────────────

describe('keller-auswertungen', () => {
  test('Umzüge im Zeitraum: Ziel aus dem Batch, Schwund, ohne 100er-Deckel', async () => {
    const umzuege = [
      { id: 'u1', tenant_id: T, datum: '2026-02-01', zeilen_typ: 'quelle', umzug_typ: 'umzug', umzug_batch_id: 'B1', menge_liter: '500', brutto_liter: '500', schwund_liter: '2.5', transaktions_nr: 'TXN-000123', notizen: null, von_behaelter_id: G1, nach_behaelter_id: null, von_weinausbau: { name: 'GV 2025' } },
      { id: 'u2', tenant_id: T, datum: '2026-02-01', zeilen_typ: 'ziel', umzug_typ: 'umzug', umzug_batch_id: 'B1', menge_liter: '497.5', nach_behaelter_id: G2, nach_behaelter: { name: 'Barrique 7' } },
      { id: 'u3', tenant_id: T, datum: '2026-03-01', zeilen_typ: null, umzug_typ: 'schwund', menge_liter: '3', brutto_liter: null, schwund_liter: '3', von_behaelter_id: G1, von_weinausbau: { name: 'GV 2025' } },
      { id: 'u4', tenant_id: T, datum: '2025-12-01', zeilen_typ: 'quelle', umzug_typ: 'filtration', menge_liter: '100', brutto_liter: '100', von_behaelter_id: G1 },
    ]
    for (let i = 0; i < 150; i++) umzuege.push({ id: `m${i}`, tenant_id: T, datum: '2026-05-05', zeilen_typ: 'quelle', umzug_typ: 'filtration', menge_liter: '1', brutto_liter: '1', von_behaelter_id: G2 })
    const sb = attrappe({ keller_umzuege: umzuege }, gebindeRpc(gebindeKeller))
    const r = await ausfuehren('keller-auswertungen', 'von=2026-01-01&bis=2026-12-31', sb)
    assert.equal(r.zeilen, 152)
    const [kopf, ...z] = r.tabelle
    assert.deepEqual(kopf, ['Datum', 'Art', 'Von Gebinde', 'Charge', 'Nach Gebinde', 'Brutto (l)', 'Schwund (l)', 'Transaktion', 'Notizen'])
    const um = z.find(c => c[7] === 'TXN-000123')
    assert.deepEqual(um, ['01.02.2026', 'Umzug', 'Tank 1', 'GV 2025', 'Barrique 7', '500,00', '2,50', 'TXN-000123', ''])
    const sw = z.find(c => c[1] === 'Schwund')
    assert.deepEqual(sw.slice(0, 7), ['01.03.2026', 'Schwund', 'Tank 1', 'GV 2025', '', '3,00', '3,00'])
    assert.equal(r.dateiname.utf8, 'Keller-Umzüge_1234567_2026-01-01_bis_2026-12-31_2026-09-24.csv')
  })

  test('umzug_typ „normal“ (Standard beim Umziehen) heißt „Umzug“, nicht „normal“', async () => {
    const sb = attrappe({ keller_umzuege: [{ id: 'n1', tenant_id: T, datum: '2026-02-02', zeilen_typ: 'quelle', umzug_typ: 'normal', menge_liter: '10', brutto_liter: '10', von_behaelter_id: G1 }] }, gebindeRpc(gebindeKeller))
    const r = await ausfuehren('keller-auswertungen', 'von=2026-01-01', sb)
    assert.equal(r.tabelle[1][1], 'Umzug')
  })
})

// ── Änderungsprotokoll ───────────────────────────────────────────────────────

describe('aenderungsprotokoll', () => {
  const U1 = 'b0000000-0000-4000-8000-000000000001'
  const U2 = 'b0000000-0000-4000-8000-000000000002'
  const daten = () => ({
    bestandsprotokoll: [
      { id: 7, tenant_id: T, tabelle: 'weinausbau', datensatz_id: C1, aktion: 'UPDATE', alt: { menge_liter: 900.5, aktiv: true }, neu: { menge_liter: 889.5, aktiv: false }, geaenderte_spalten: ['aktiv', 'menge_liter'], db_rolle: 'authenticated', benutzer_id: U1, erstellt_am: '2026-03-29T00:59:00+00:00' },
      // KAN-97: Statuswechsel per RPC mit Grund
      { id: 10, tenant_id: T, tabelle: 'dac_antrag', datensatz_id: 'd1', aktion: 'UPDATE', alt: { status: 'eingereicht' }, neu: { status: 'genehmigt' }, geaenderte_spalten: ['status'], db_rolle: 'authenticated', benutzer_id: U1, grund: 'Statuswechsel Eingereicht → Zugeteilt: Bescheid BAWB', erstellt_am: '2026-03-30T08:00:00Z' },
      { id: 8, tenant_id: T, tabelle: 'keller_behandlungen', datensatz_id: 'k9', aktion: 'DELETE', alt: { id: 'k9', tenant_id: T, datum: '2026-04-01', menge: 2, einheit: 'g', notizen: '=cmd', created_at: 'x' }, neu: null, geaenderte_spalten: null, db_rolle: 'authenticated', benutzer_id: U2, erstellt_am: '2026-04-01T10:00:00Z' },
      { id: 9, tenant_id: X, tabelle: 'weinausbau', datensatz_id: C2, aktion: 'DELETE', alt: {}, neu: null, db_rolle: 'service_role', benutzer_id: null, erstellt_am: '2026-04-02T10:00:00Z' },
    ],
    tenant_memberships: [{ tenant_id: T, user_id: U1, role: 'winzer' }],
  })

  test('nur Betriebs-Manager und Super-Admins (403 für Mitarbeiter)', async () => {
    await assert.rejects(ausfuehren('aenderungsprotokoll', '', attrappe(daten()), { tenantId: T, role: 'winzer', schreibmodule: [] }),
      e => e instanceof typen.MeldungsFehler && e.status === 403)
  })

  test('Zeilen: Zeitpunkt in Wien, alt → neu kompakt, Löschung, E-Mail nur für Mitglieder', async () => {
    const r = await aend.ladeAenderungsprotokoll(attrappe(daten()), T, { role: 'tenant_admin' }, { von: null, bis: null }, {
      emailsLaden: async ids => new Map(ids.map(id => [id, 'mitarbeiter@weingut.at'])),
    })
    const [kopf, a, c, b] = zellen(csv.csvText(r.zeilen, aend.SPALTEN_AENDERUNGSPROTOKOLL))
    assert.equal(r.zeilen.length, 3)   // fremder Mandant ausgefiltert
    assert.equal(kopf[8], 'Alt → Neu')
    assert.equal(kopf[9], 'Grund')
    assert.deepEqual(a.slice(0, 5), ['7', '29.03.2026 01:59', 'Charge', 'weinausbau', 'Änderung'])
    assert.deepEqual(a.slice(7), ['aktiv, menge_liter', 'aktiv: ja → nein | menge_liter: 900,5 → 889,5', '', 'App-Benutzer', 'Mitarbeiter', 'mitarbeiter@weingut.at', ''])   // Benutzer-ID nur ohne E-Mail
    assert.deepEqual(c.slice(2, 5), ['DAC-/Prüfnummernantrag', 'dac_antrag', 'Änderung'])
    assert.deepEqual(c.slice(8, 10), ['status: eingereicht → genehmigt', 'Statuswechsel Eingereicht → Zugeteilt: Bescheid BAWB'])
    assert.deepEqual(b.slice(1, 5), ['01.04.2026 12:00', 'Kellerbehandlung', 'keller_behandlungen', 'Löschung'])
    assert.equal(b[8], 'gelöscht: id=k9 | datum=01.04.2026 | menge=2 | einheit=g | notizen==cmd')
    assert.deepEqual(b.slice(11), ['', '', U2])
    assert.ok(r.warnungen.some(w => w.includes('nicht (mehr) Mitglied')))
  })

  test('Alt → Neu: Zeitpunkte in Wiener Zeit, Kalendertage als TT.MM.JJJJ', () => {
    assert.equal(aend.wertText('2026-09-24T22:30:00+00:00'), '25.09.2026 00:30')   // nicht der 24.09.
    assert.equal(aend.wertText('2026-01-15 23:30:00+00'), '16.01.2026 00:30')
    assert.equal(aend.wertText('2026-04-01'), '01.04.2026')
    assert.equal(aend.wertText('2026-04-01 Notiz'), '2026-04-01 Notiz')
    assert.equal(aend.aenderungText('UPDATE', { storniert_am: null }, { storniert_am: '2026-09-24T22:30:00+00:00' }, ['storniert_am']), 'storniert_am: leer → 25.09.2026 00:30')
  })

  test('Zeitraum als Wiener Kalendertage (timestamptz-Filter)', async () => {
    const sb = attrappe(daten())
    await aend.ladeAenderungsprotokoll(sb, T, { role: 'system_admin' }, { von: '2026-03-29', bis: '2026-03-31' }, { emailsLaden: async () => new Map() })
    const f = sb.log.find(l => l.tabelle === 'bestandsprotokoll').filter
    assert.deepEqual(f.filter(x => x[1] === 'erstellt_am'), [['gte', 'erstellt_am', '2026-03-28T23:00:00.000Z'], ['lt', 'erstellt_am', '2026-03-31T22:00:00.000Z']])
  })

  // KAN-350 (22.10.2026): nur die Bildschirmansicht schaltet auf „neueste zuerst“ – die CSV (Pflichtaufzeichnung) bleibt chronologisch
  test('KAN-350: CSV bleibt chronologisch (älteste zuerst), auch bei umgekehrt gespeicherten Zeilen', async () => {
    const d = daten()
    d.bestandsprotokoll.reverse()
    const r = await aend.ladeAenderungsprotokoll(attrappe(d), T, { role: 'tenant_admin' }, { von: null, bis: null }, { emailsLaden: async () => new Map() })
    assert.deepEqual(r.zeilen.map(z => z.id), [7, 10, 8])
    const zeiten = r.zeilen.map(z => z.zeitpunkt)
    assert.deepEqual(zeiten, [...zeiten].sort())
  })
})

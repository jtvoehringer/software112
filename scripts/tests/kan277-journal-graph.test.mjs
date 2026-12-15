// KAN-277 (15.12.2026): Mischungsrechnung aus dem Bewegungsjournal – Übersetzung der Journalzeilen in Ereignisse
// (src/lib/wein/journalGraph.ts), Bestandskorrektur im Rechenkern und Lader mit Vorgeschichte (Variante A).
//
// Aufruf:  node --experimental-strip-types --test scripts/tests/kan277-journal-graph.test.mjs

import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { journalEreignisse, wirksameZeilen, vorgaengerChargen, offeneGruppen, vorwaertsKanten } from '../../src/lib/wein/journalGraph.ts'
import { simuliere, zusammensetzung, zusammensetzungEntnahme } from '../../src/lib/wein/mischungsrechnung.ts'
import { hooksRegistrieren, laden, nurMitHooks, datenbank } from './buchung-attrappe.mjs'

hooksRegistrieren()

let lfd = 0
/** Journalzeile (Bestand „offen“) */
const z = (beleg, datum, code, charge, liter, x = {}) => ({
  id: `k${String(++lfd).padStart(4, '0')}`, beleg_nr: beleg, pos: lfd, datum, buchungsart_code: code, weinausbau_id: charge,
  fuellung_id: null, zukauf_posten_id: null, gegen_weinausbau_id: null, menge_liter: liter, quelle_tabelle: 'test', quelle_id: `q${lfd}`,
  gruppe_id: null, storno_von_id: null, erstellt_am: `${datum}T08:00:00+00:00`, rebsorte: null, jahrgang: null, ...x,
})
const umzug = (beleg, datum, von, nach, liter, id) => [
  z(beleg, datum, 'UMZUG', von, -liter, { quelle_tabelle: 'keller_umzuege', quelle_id: id, gruppe_id: id, gegen_weinausbau_id: nach }),
  z(beleg, datum, 'UMZUG', nach, liter, { quelle_tabelle: 'keller_umzuege', quelle_id: id, gruppe_id: id, gegen_weinausbau_id: von }),
]
const ernte = (beleg, datum, charge, liter, sorte) => z(beleg, datum, 'ERNTE', charge, liter, { rebsorte: sorte, jahrgang: 2025 })

/** Wurzeln ohne Datenbank: Rückfall auf die Angaben der Journalzeile */
const OHNE = { pressung: () => null, zukauf: () => null, eroeffnung: () => null }
const sorten = (ereignisse, charge, opt) => zusammensetzung(ereignisse, charge, opt).anteile.map(a => [a.rebsorte, a.anteil_pct])

describe('KAN-277 Journalzeilen → Ereignisse', () => {
  test('Ticket-Fall KAN-76 aus dem Journal: Umzug mit Schwund, Füllung davor, Verschnitt danach → 91,2 / 8,8 %', () => {
    const zeilen = [
      ernte(1, '2025-09-28', 'A', 5000, 'Riesling'),
      ernte(2, '2025-09-20', 'G', 3000, 'Grüner Veltliner'),
      z(3, '2026-06-20', 'FUELLUNG', 'A', -4500, { quelle_tabelle: 'fuellungen', quelle_id: 'F', fuellung_id: 'F' }),
      ...umzug(4, '2026-09-25', 'G', 'Z', 48, 'u1'),
      z(4, '2026-09-25', 'SCHWUND', 'G', -2, { quelle_tabelle: 'keller_umzuege', quelle_id: 'u1', gruppe_id: 'u1' }),
      z(5, '2026-09-25', 'VS_AB', 'Z', -48, { quelle_tabelle: 'verschneidung_quellen', quelle_id: 'vq1', gruppe_id: 'vs1', gegen_weinausbau_id: 'A', erstellt_am: '2026-09-25T09:00:00+00:00' }),
      z(5, '2026-09-25', 'VS_ZU', 'A', 48, { quelle_tabelle: 'verschneidung_quellen', quelle_id: 'vq1', gruppe_id: 'vs1', gegen_weinausbau_id: 'Z', erstellt_am: '2026-09-25T09:00:00+00:00' }),
    ]
    const e = journalEreignisse(zeilen, OHNE)
    assert.deepEqual(sorten(e, 'A'), [['Riesling', 91.2], ['Grüner Veltliner', 8.8]])
    assert.deepEqual(sorten(e, 'A', { stichtag: '2026-09-24' }), [['Riesling', 100]])
    assert.deepEqual(zusammensetzungEntnahme(e, 'fuellung:F').anteile.map(a => [a.rebsorte, a.anteil_pct]), [['Riesling', 100]])
    // IDs wie beim Lader aus den Tabellen – die Seite der Charge fragt den Bestand nach 'vs:<Verschnitt>' ab
    assert.ok(e.some(x => x.id === 'vs:vs1' && x.art === 'uebertrag' && x.grund === 'verschnitt'))
    assert.ok(e.some(x => x.id === 'ku:u1' && x.art === 'uebertrag' && x.grund === 'umzug'))
    assert.equal(simuliere(e).fehlmengen.size, 0)
  })

  test('Umzug n:m: Zeilen ohne Gegencharge gehören über die Gruppe zusammen', () => {
    const b = { quelle_tabelle: 'keller_umzuege', gruppe_id: 'batch1' }
    const zeilen = [
      ernte(1, '2025-09-28', 'A', 1000, 'Riesling'), ernte(2, '2025-09-20', 'G', 1000, 'Grüner Veltliner'),
      z(3, '2026-01-10', 'UMZUG', 'A', -1000, { ...b, quelle_id: 'q1' }),
      z(3, '2026-01-10', 'UMZUG', 'G', -990, { ...b, quelle_id: 'q2' }), z(3, '2026-01-10', 'SCHWUND', 'G', -10, { ...b, quelle_id: 'q2' }),
      z(3, '2026-01-10', 'UMZUG', 'C', 1990, { ...b, quelle_id: 'z1' }),
    ]
    assert.deepEqual(offeneGruppen(zeilen, new Set()), ['batch1'])
    assert.deepEqual(vorgaengerChargen(zeilen, new Set(['C'])).sort(), ['A', 'G'])
    const e = journalEreignisse(zeilen, OHNE)
    assert.ok(e.some(x => x.id === 'ub:batch1'))
    assert.deepEqual(sorten(e, 'C'), [['Riesling', 50.3], ['Grüner Veltliner', 49.7]])
  })

  test('Storno: Buchung und Gegenbuchung zählen beide nicht', () => {
    const [ab, zu] = umzug(3, '2026-02-01', 'G', 'A', 500, 'u9')
    const zeilen = [
      ernte(1, '2025-09-28', 'A', 1000, 'Riesling'), ernte(2, '2025-09-20', 'G', 1000, 'Grüner Veltliner'), ab, zu,
      { ...ab, id: 's1', beleg_nr: 4, menge_liter: 500, storno_von_id: ab.id }, { ...zu, id: 's2', beleg_nr: 4, menge_liter: -500, storno_von_id: zu.id },
    ]
    assert.equal(wirksameZeilen(zeilen).length, 2)
    assert.deepEqual(vorgaengerChargen(zeilen, new Set(['A'])), [])
    assert.deepEqual(sorten(journalEreignisse(zeilen, OHNE), 'A'), [['Riesling', 100]])
  })

  test('Produktion: Wein der Quellen, Zusatzvolumen verdünnt nur', () => {
    const p = { quelle_tabelle: 'produktionen', quelle_id: 'p1', gruppe_id: 'p1' }
    const zeilen = [
      ernte(1, '2025-09-28', 'A', 1000, 'Riesling'), ernte(2, '2025-09-20', 'G', 1000, 'Grüner Veltliner'),
      z(3, '2026-03-01', 'AB_VERAR', 'A', -300, { ...p, gegen_weinausbau_id: 'S' }), z(3, '2026-03-01', 'AB_VERAR', 'G', -100, { ...p, gegen_weinausbau_id: 'S' }),
      z(3, '2026-03-01', 'ZU_PROD', 'S', 300, { ...p, gegen_weinausbau_id: 'A' }), z(3, '2026-03-01', 'ZU_PROD', 'S', 100, { ...p, gegen_weinausbau_id: 'G' }),
      z(3, '2026-03-01', 'ZU_PROD', 'S', 200, p),
    ]
    assert.deepEqual(vorgaengerChargen(zeilen, new Set(['S'])).sort(), ['A', 'G'])
    const e = journalEreignisse(zeilen, OHNE)
    const u = e.find(x => x.id === 'pd:p1')
    assert.equal(u.grund, 'produktion')
    assert.deepEqual(u.ziele, [{ charge: 'S', liter: 600 }])
    const s = zusammensetzung(e, 'S')
    assert.equal(s.saldoLiter, 600)
    assert.deepEqual(s.anteile.map(a => [a.rebsorte, a.anteil_pct]), [['Riesling', 75], ['Grüner Veltliner', 25]])
    // eine Verarbeitung ohne Gegencharge (Traubensaft, Essig) ist ein Abgang, kein Übertrag
    assert.equal(journalEreignisse([z(9, '2026-03-02', 'AB_VERAR', 'A', -50)], OHNE)[0].art, 'abgang')
  })

  test('Lohnversektung: der Grundwein-Abgang gehört zur Sekt-Füllung', () => {
    const zeilen = [
      ernte(1, '2025-09-28', 'A', 1000, 'Welschriesling'),
      z(2, '2026-04-01', 'LNSKT', 'A', -600, { quelle_tabelle: 'fuellungen', quelle_id: 'SEKT', fuellung_id: 'SEKT' }),
    ]
    assert.deepEqual(zusammensetzungEntnahme(journalEreignisse(zeilen, OHNE), 'fuellung:SEKT').anteile.map(a => [a.rebsorte, a.liter]), [['Welschriesling', 600]])
  })

  test('Mehrmenge ohne Herkunft erhöht den Bestand bei gleicher Mischung; Umstufung ist keine Bewegung', () => {
    const zeilen = [
      ernte(1, '2025-09-28', 'A', 600, 'Riesling'), ernte(2, '2025-09-29', 'A', 400, 'Grüner Veltliner'),
      z(3, '2026-01-05', 'INV_PLUS', 'A', 50), z(4, '2026-01-06', 'ZU_BEH', 'A', 10),
      z(5, '2026-01-07', 'AB_ABW', 'A', -1060, { quelle_tabelle: 'weinausbau_merkmale' }), z(5, '2026-01-07', 'ZU_ABW', 'A', 1060, { quelle_tabelle: 'weinausbau_merkmale' }),
      z(6, '2026-01-08', 'INV_MIN', 'A', -60),
    ]
    const s = zusammensetzung(journalEreignisse(zeilen, OHNE), 'A', { gebuchterBestand: 1000 })
    assert.deepEqual(s.anteile.map(a => [a.rebsorte, a.anteil_pct, a.liter]), [['Riesling', 60, 600], ['Grüner Veltliner', 40, 400]])
    assert.deepEqual(s.warnungen, [])
    assert.ok(!s.anteile.some(a => a.typ === 'unbekannt'))
  })

  test('Übertrag der Journal-Eröffnung setzt den Bestand, die Mischung kommt aus der Vorgeschichte', () => {
    const vorher = [
      { art: 'zugang', id: 'pb:1', datum: '2025-09-28', erfasst: '2025-09-28T10:00:00+00:00', charge: 'A', herkunft: [
        { key: 'pressung:Pfaffenberg', liter: 700, info: { typ: 'pressung', rebsorte: 'Riesling', jahrgang: 2025, weingarten_name: 'Pfaffenberg', gst_nr: '512/1', katastralgemeinde: null, ernte_datum: null, kmw: null, zukauf_von: null } },
        { key: 'pressung:Sandgrube', liter: 300, info: { typ: 'pressung', rebsorte: 'Grüner Veltliner', jahrgang: 2025, weingarten_name: 'Sandgrube', gst_nr: '1305/1', katastralgemeinde: null, ernte_datum: null, kmw: null, zukauf_von: null } },
      ] },
    ]
    const eroeffnung = z(1, '2026-12-01', 'EROEFF', 'A', 800, { quelle_tabelle: 'journal_eroeffnen', quelle_id: 'A' })
    const leer = z(1, '2026-12-01', 'EROEFF', 'B', 200, { quelle_tabelle: 'journal_eroeffnen', quelle_id: 'B', rebsorte: 'Zweigelt', jahrgang: 2024 })
    const e = [...vorher, ...journalEreignisse([eroeffnung, leer, z(2, '2026-12-05', 'VK_FA_AT', 'A', -300)], OHNE)]
    const a = zusammensetzung(e, 'A')
    assert.equal(a.saldoLiter, 500)
    assert.deepEqual(a.anteile.map(x => [x.weingarten_name, x.anteil_pct, x.liter]), [['Pfaffenberg', 70, 350], ['Sandgrube', 30, 150]])
    // vor dem Journalbeginn gilt die Vorgeschichte unverändert
    assert.equal(zusammensetzung(e, 'A', { stichtag: '2026-11-30' }).saldoLiter, 1000)
    // ohne Vorgeschichte: Eröffnungsbestand mit Sorte und Jahrgang der Journalzeile
    assert.deepEqual(zusammensetzung(e, 'B').anteile.map(x => [x.typ, x.rebsorte, x.jahrgang, x.liter]), [['eroeffnungsbestand', 'Zweigelt', 2024, 200]])
  })

  test('Fehlt die Gegenseite eines Übertrags: Abgang bzw. Zugang unbekannter Herkunft', () => {
    const [ab, zu] = umzug(2, '2026-02-01', 'A', 'X', 100, 'u5')
    assert.deepEqual(journalEreignisse([ab], OHNE).map(e => [e.art, e.charge, e.liter]), [['abgang', 'A', 100]])
    const nurZiel = journalEreignisse([zu], OHNE)
    assert.equal(nurZiel[0].art, 'zugang')
    assert.equal(nurZiel[0].herkunft[0].info.typ, 'unbekannt')
  })
})

describe('KAN-277 Rückruf: Kanten vorwärts', () => {
  test('Umzug, Verschnitt, Produktion und Umzug n:m ergeben Kanten; Storno, Schwund und Verkauf nicht; Füllungen je Charge', () => {
    const b = { quelle_tabelle: 'keller_umzuege', gruppe_id: 'batch9' }
    const [ab, zu] = umzug(7, '2026-02-01', 'A', 'X', 10, 'uS')
    const zeilen = [
      ...umzug(1, '2026-01-05', 'A', 'B', 100, 'u1'),
      z(1, '2026-01-05', 'SCHWUND', 'A', -2, { quelle_tabelle: 'keller_umzuege', quelle_id: 'u1', gruppe_id: 'u1' }),
      z(2, '2026-01-06', 'VS_AB', 'B', -50, { gruppe_id: 'vs1', gegen_weinausbau_id: 'C' }), z(2, '2026-01-06', 'VS_ZU', 'C', 50, { gruppe_id: 'vs1', gegen_weinausbau_id: 'B' }),
      z(3, '2026-01-07', 'AB_VERAR', 'C', -30, { gruppe_id: 'p1', gegen_weinausbau_id: 'S' }), z(3, '2026-01-07', 'ZU_PROD', 'S', 30, { gruppe_id: 'p1', gegen_weinausbau_id: 'C' }),
      z(4, '2026-01-08', 'UMZUG', 'S', -10, b), z(4, '2026-01-08', 'UMZUG', 'B', -10, b), z(4, '2026-01-08', 'UMZUG', 'D', 20, b),
      z(5, '2026-01-09', 'AB_VERAR', 'D', -5), z(5, '2026-01-09', 'VK_FA_AT', 'D', -5),
      z(6, '2026-01-10', 'FUELLUNG', 'D', -7, { fuellung_id: 'F1' }), z(6, '2026-01-10', 'LNSKT', 'S', -3, { fuellung_id: 'F2' }),
      ab, zu, { ...ab, id: 's1', menge_liter: 10, storno_von_id: ab.id }, { ...zu, id: 's2', menge_liter: -10, storno_von_id: zu.id },
    ]
    const v = vorwaertsKanten(zeilen)
    assert.deepEqual(v.kanten.map(k => `${k.von}>${k.nach}`).sort(), ['A>B', 'B>C', 'B>D', 'C>S', 'S>D'])
    assert.deepEqual(v.fuellungen.map(f => `${f.charge}>${f.fuellungId}`).sort(), ['D>F1', 'S>F2'])
  })
})

// ── Lader gegen die Supabase-Attrappe ─────────────────────────────────────────────────────────────────────────

const T = 'tenant-1'
const A = 'charge-riesling', G = 'charge-gv', N = 'charge-neu'

function pressung(id, charge, liter, rebsorte, wg, gst, datum) {
  return {
    id: `pb-${id}`, menge_liter: liter, weinausbau_id: charge,
    pressung: {
      id, datum, erstellt_am: `${datum}T10:00:00+00:00`, tenant_id: T, jahrgang: { jahrgang: 2025 },
      pressung_weingaerten: [{ id: `pw-${id}`, trauben_kg: liter * 1.4, rebsorte, ernte_datum: datum, kmw: 18, zukauf_posten_id: null,
        weingarten: { name: wg }, grundstueck: { gst_nr: gst, katastralgemeinde: '12119' } }],
    },
  }
}
const jz = (zeile, x = {}) => ({ ...zeile, tenant_id: T, bestand: 'offen', ...x })

/** Betrieb mit Vorgeschichte (Pressungen 2025, Füllung im Juni) und Journal ab 01.12.2026 */
function db(journal, extra = {}) {
  return datenbank({
    tenant_einstellungen: [{ tenant_id: T, journal_ab: '2026-12-01' }],
    weinausbau: [
      { id: A, tenant_id: T, name: 'Riesling Ried Pfaffenberg', rebsorte: 'Riesling', jahrgang: 2025, menge_liter: 548, ist_eroeffnungsbestand: false, created_at: '2025-09-28T10:00:00+00:00' },
      { id: G, tenant_id: T, name: 'GV Sandgrube', rebsorte: 'Grüner Veltliner', jahrgang: 2025, menge_liter: 2952, ist_eroeffnungsbestand: false, created_at: '2025-09-20T10:00:00+00:00' },
      { id: N, tenant_id: T, name: 'Neuer Wein', rebsorte: 'Zweigelt', jahrgang: 2026, menge_liter: 800, ist_eroeffnungsbestand: false, created_at: '2026-12-10T10:00:00+00:00' },
    ],
    pressung_behaelter: [
      pressung('p-rr', A, 5000, 'Riesling', 'Pfaffenberg Riesling', '512/1', '2025-09-28'),
      pressung('p-gv', G, 3000, 'Grüner Veltliner', 'Sandgrube Grüner Veltliner', '1305/1', '2025-09-20'),
      { ...pressung('p-zw', N, 800, 'Zweigelt', 'Steinfeld Zweigelt', '77/2', '2026-12-10'), id: 'pb-neu' },
    ],
    zukauf_posten: [], keller_umzuege: [], verschneidungen: [], verschneidung_quellen: [], verkauf_positionen: [], produktionen: [], produktion_eingaenge: [],
    fuellung_chargen: [
      { id: 'fc-1', tenant_id: T, fuellung_id: 'F', weinausbau_id: A, anteil_liter: 4500,
        fuellung: { id: 'F', datum: '2026-06-20', erstellt_am: '2026-06-20T10:00:00+00:00', aktiv: true } },
    ],
    fuellungen: [{ id: 'F', tenant_id: T, datum: '2026-06-20', erstellt_am: '2026-06-20T10:00:00+00:00', weinausbau_id: A, aktiv: true, menge_liter_gefuellt: 4500 }],
    kellerbuch_buchungen: journal,
    ...extra,
  })
}

const EROEFFNET = '2026-12-01T07:00:00+00:00'
const eroeffnung = () => [
  jz(z(1, '2026-12-01', 'EROEFF', A, 500, { quelle_tabelle: 'journal_eroeffnen', quelle_id: A, erstellt_am: EROEFFNET })),
  jz(z(1, '2026-12-01', 'EROEFF', G, 3000, { quelle_tabelle: 'journal_eroeffnen', quelle_id: G, erstellt_am: EROEFFNET })),
]
const verschnitt = () => [
  jz(z(2, '2026-12-05', 'VS_AB', G, -48, { quelle_tabelle: 'verschneidung_quellen', quelle_id: 'vq1', gruppe_id: 'vs1', gegen_weinausbau_id: A })),
  jz(z(2, '2026-12-05', 'VS_ZU', A, 48, { quelle_tabelle: 'verschneidung_quellen', quelle_id: 'vq1', gruppe_id: 'vs1', gegen_weinausbau_id: G })),
]

describe('KAN-277 Lader', nurMitHooks, () => {
  test('Journal mit Vorgeschichte: Ried und Grundstück bleiben, Verschnitt nach der Eröffnung kommt aus dem Journal', async () => {
    const b = await laden('lib/wein/blendKomposition.ts')
    const d = db([...eroeffnung(), ...verschnitt()])
    const c = await b.ladeZusammensetzungCharge(d, T, A)
    assert.deepEqual(c.anteile.map(a => [a.weingarten_name, a.gst_nr, a.anteil_pct]),
      [['Pfaffenberg Riesling', '512/1', 91.2], ['Sandgrube Grüner Veltliner', '1305/1', 8.8]])
    assert.deepEqual(c.warnungen, [])
    assert.deepEqual(c.chargenIds.sort(), [G, A].sort())
    // vor dem Journalbeginn: Stand der Vorgeschichte
    assert.deepEqual((await b.ladeZusammensetzungCharge(d, T, A, '2026-11-30')).anteile.map(a => a.anteil_pct), [100])
    // die Füllung von vor dem Journalbeginn behält ihre Herkunft
    assert.deepEqual((await b.ladeZusammensetzungFuellung(d, T, 'F')).anteile.map(a => [a.weingarten_name, a.anteil_pct]), [['Pfaffenberg Riesling', 100]])
    // Rieden-Rückverfolgung: Lesezeilen beider Rieden
    const l = await b.ladeHerkunftLesezeilen(d, T, 'charge', A)
    assert.deepEqual(l.lesezeilen.map(x => x.zeile.id).sort(), ['pw-p-gv', 'pw-p-rr'])
  })

  test('Vorgeschichte zählt nicht doppelt: nach der Eröffnung erfasste Tabellenzeilen stehen nur im Journal', async () => {
    const b = await laden('lib/wein/blendKomposition.ts')
    const v = { id: 'vs1', tenant_id: T, datum: '2026-12-05', created_at: '2026-12-05T08:00:00+00:00', ziel_weinausbau_id: A,
      quellen: [{ id: 'vq1', quell_weinausbau_id: G, menge_liter: 48 }] }
    const d = db([...eroeffnung(), ...verschnitt()], { verschneidungen: [v], verschneidung_quellen: [{ id: 'vq1', quell_weinausbau_id: G, menge_liter: 48, verschneidung: v }] })
    const g = await b.ladeBewegungsgraph(d, T, [A])
    assert.equal(g.ereignisse.filter(e => e.id.startsWith('vs:')).length, 1)
    const c = await b.ladeZusammensetzungCharge(d, T, A)
    assert.equal(c.saldoLiter, 548)
    assert.deepEqual(c.anteile.map(a => a.anteil_pct), [91.2, 8.8])
  })

  test('Charge nach der Eröffnung: Lese aus dem Journal mit Ried aus der Mostzeile, ohne Abfrage der Vorgeschichte', async () => {
    const b = await laden('lib/wein/blendKomposition.ts')
    const d = db([...eroeffnung(), jz(z(3, '2026-12-10', 'ERNTE', N, 800, { quelle_tabelle: 'pressung_behaelter', quelle_id: 'pb-neu', gruppe_id: 'p-zw' }))])
    const c = await b.ladeZusammensetzungCharge(d, T, N)
    assert.deepEqual(c.anteile.map(a => [a.typ, a.weingarten_name, a.gst_nr, a.rebsorte, a.anteil_pct]), [['pressung', 'Steinfeld Zweigelt', '77/2', 'Zweigelt', 100]])
    assert.deepEqual(c.warnungen, [])
    assert.ok(!d.aufrufe.some(a => a.tabelle === 'keller_umzuege'), 'Bewegungstabellen werden für neue Chargen nicht gelesen')
  })

  test('rückbefülltes Journal (ohne Eröffnung): Reihenfolge am selben Tag aus den Tabellen, Buchungen danach aus dem Journal', async () => {
    const b = await laden('lib/wein/blendKomposition.ts')
    const RUECK = '2026-10-03T11:19:33+00:00'
    const r = { erstellt_am: RUECK }
    const v = { id: 'vsR', tenant_id: T, datum: '2026-08-05', created_at: '2026-08-05T11:00:00+00:00', ziel_weinausbau_id: A, storniert_am: null,
      quellen: [{ id: 'vqR', quell_weinausbau_id: G, menge_liter: 500 }] }
    const v2 = { id: 'vsN', tenant_id: T, datum: '2026-10-05', created_at: '2026-10-05T08:00:00+00:00', ziel_weinausbau_id: N, storniert_am: null,
      quellen: [{ id: 'vqN', quell_weinausbau_id: G, menge_liter: 100 }] }
    const journal = [
      jz(z(1, '2025-09-28', 'ERNTE', A, 5000, { ...r, quelle_tabelle: 'pressung_behaelter', quelle_id: 'pb-p-rr', gruppe_id: 'p-rr' })),
      jz(z(2, '2025-09-20', 'ERNTE', G, 3000, { ...r, quelle_tabelle: 'pressung_behaelter', quelle_id: 'pb-p-gv', gruppe_id: 'p-gv' })),
      // die Rückbefüllung nummeriert je Tabelle: der Umzug (12 Uhr) steht vor dem Verschnitt (11 Uhr)
      ...umzug(3, '2026-08-05', A, N, 600, 'uR').map(x => jz(x, r)),
      jz(z(4, '2026-08-05', 'VS_AB', G, -500, { ...r, quelle_tabelle: 'verschneidung_quellen', quelle_id: 'vqR', gruppe_id: 'vsR', gegen_weinausbau_id: A })),
      jz(z(4, '2026-08-05', 'VS_ZU', A, 500, { ...r, quelle_tabelle: 'verschneidung_quellen', quelle_id: 'vqR', gruppe_id: 'vsR', gegen_weinausbau_id: G })),
      // nach der Rückbefüllung gebucht
      jz(z(5, '2026-10-05', 'VS_AB', G, -100, { quelle_tabelle: 'verschneidung_quellen', quelle_id: 'vqN', gruppe_id: 'vsN', gegen_weinausbau_id: N })),
      jz(z(5, '2026-10-05', 'VS_ZU', N, 100, { quelle_tabelle: 'verschneidung_quellen', quelle_id: 'vqN', gruppe_id: 'vsN', gegen_weinausbau_id: G })),
    ]
    const d = db(journal, {
      fuellung_chargen: [], fuellungen: [],
      pressung_behaelter: [
        pressung('p-rr', A, 5000, 'Riesling', 'Pfaffenberg Riesling', '512/1', '2025-09-28'),
        pressung('p-gv', G, 3000, 'Grüner Veltliner', 'Sandgrube Grüner Veltliner', '1305/1', '2025-09-20'),
      ],
      keller_umzuege: [{ id: 'uR', tenant_id: T, datum: '2026-08-05', erstellt_am: '2026-08-05T12:00:00+00:00', menge_liter: 600, brutto_liter: 600, schwund_liter: 0,
        umzug_typ: 'umzug', zeilen_typ: null, umzug_batch_id: null, von_weinausbau_id: A, nach_weinausbau_id: N, storniert_am: null }],
      verschneidungen: [v, v2],
      verschneidung_quellen: [{ id: 'vqR', quell_weinausbau_id: G, menge_liter: 500, verschneidung: v }, { id: 'vqN', quell_weinausbau_id: G, menge_liter: 100, verschneidung: v2 }],
    })
    d.tabellen.tenant_einstellungen[0].journal_ab = '2024-01-01'
    d.tabellen.weinausbau.find(c => c.id === N).created_at = '2026-08-05T12:00:00+00:00'
    const g = await b.ladeBewegungsgraph(d, T, [N])
    assert.deepEqual(g.ereignisse.map(e => e.id).filter(i => /^(vs|ku|pb):/.test(i)).sort(), ['ku:uR', 'pb:pb-p-gv', 'pb:pb-p-rr', 'vs:vsN', 'vs:vsR'])
    // Stand vor der Buchung nach der Rückbefüllung: wie aus den Tabellen (Verschnitt vor dem Umzug)
    const alt = await b.ladeBewegungsgraphTabellen(d, T, [N])
    const vorher = zusammensetzung(g.ereignisse, N, { stichtag: '2026-10-04' }).anteile.map(a => [a.rebsorte, a.anteil_pct])
    assert.deepEqual(vorher, [['Riesling', 90.9], ['Grüner Veltliner', 9.1]])
    assert.deepEqual(vorher, zusammensetzung(alt.ereignisse, N, { stichtag: '2026-10-04' }).anteile.map(a => [a.rebsorte, a.anteil_pct]))
    const c = await b.ladeZusammensetzungCharge(d, T, N)
    assert.equal(c.saldoLiter, 700)
    assert.deepEqual(c.anteile.map(a => [a.rebsorte, a.anteil_pct]), [['Riesling', 77.9], ['Grüner Veltliner', 22.1]])
  })

  test('fremder Betrieb bleibt außen vor; ohne Journal rechnet der Lader aus den Tabellen', async () => {
    const b = await laden('lib/wein/blendKomposition.ts')
    const fremd = db([...eroeffnung(), ...verschnitt().map(x => ({ ...x, tenant_id: 'anderer-betrieb' }))])
    assert.deepEqual((await b.ladeZusammensetzungCharge(fremd, T, A)).anteile.map(a => a.anteil_pct), [100])
    const ohne = db([])
    ohne.tabellen.tenant_einstellungen[0].journal_ab = null
    const c = await b.ladeZusammensetzungCharge(ohne, T, A)
    assert.deepEqual(c.anteile.map(a => a.anteil_pct), [100])
    assert.ok(!ohne.aufrufe.some(a => a.tabelle === 'kellerbuch_buchungen'))
  })

  test('Lesefehler im Journal wird gemeldet, nicht als leere Herkunft gezeigt', async () => {
    const b = await laden('lib/wein/blendKomposition.ts')
    const d = datenbank({ tenant_einstellungen: [{ tenant_id: T, journal_ab: '2026-12-01' }], weinausbau: [], kellerbuch_buchungen: [] },
      { vorher: e => (e.tabelle === 'kellerbuch_buchungen' ? { error: { message: 'kaputt' } } : undefined) })
    await assert.rejects(() => b.ladeZusammensetzungCharge(d, T, A), /Bewegungsjournal konnte nicht geladen werden/)
  })
})

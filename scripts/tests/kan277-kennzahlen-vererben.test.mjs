// KAN-277 PR 3 (15.12.2026, Entscheidung Jörgen): Behandlungskennzahlen werden über Umzug, Verschnitt und Produktion
// vererbt – nach Litern gewichtet (Annahme B3 in src/lib/kellerbuch/behandlungskennzahlen.ts). Reine Rechnung
// (kennzahlenVererbt) und Lader (ladeBehandlungskennzahlen) gegen die Supabase-Attrappe.
//
// Aufruf:  npm run -s test:csv

import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { hooksRegistrieren, laden, nurMitHooks, hooksMoeglich, datenbank } from './buchung-attrappe.mjs'

hooksRegistrieren()
const kz = hooksMoeglich ? await laden('lib/kellerbuch/behandlungskennzahlen.ts') : null

let n = 0
const zucker = (charge, datum, kg, liter, x = {}) => ({ id: `b${++n}`, weinausbauId: charge, datum, typName: 'Zuckerung', menge: null, einheit: null, volumenLiter: liter, stoffArt: 'zucker', stoffEinheit: 'kg', stoffMenge: kg, ...x })
const zugang = (charge, datum, liter) => ({ art: 'zugang', id: `z${++n}`, datum, erfasst: `${datum}T08:00:00+00:00`, charge, herkunft: [{ key: `h${n}`, liter, info: {} }] })
const uebertrag = (datum, quellen, ziele, x = {}) => ({ art: 'uebertrag', id: `u${++n}`, datum, erfasst: `${datum}T08:00:00+00:00`, grund: 'umzug', quellen, ziele, ...x })

describe('KAN-277 Behandlungskennzahlen vererben (rein)', nurMitHooks, () => {
  test('ohne Bewegung zwischen Chargen wie bisher: Summe der eigenen Behandlungen bis zum Datum', () => {
    const b = [zucker('A', '2025-10-01', 20, 1000), zucker('A', '2025-10-05', 10, 1000)]
    const e = [zugang('A', '2025-09-20', 1000)]
    const neu = kz.kennzahlenVererbt(b, e), alt = kz.kennzahlenIndex(b)
    for (const bis of ['2025-09-30', '2025-10-01', '2025-10-04', '2025-10-05', null]) assert.deepEqual(neu('A', bis), alt('A', bis), String(bis))
    assert.equal(neu('A', null).anreicherung, 3)
    assert.equal(neu('unbekannt', null).anreicherung, null)
    assert.equal(neu(null, null).anreicherung, null)
  })

  test('Umzug in eine neue Charge: die Kennzahl geht mit; Schwund beim Umzug konzentriert nicht', () => {
    const b = [zucker('A', '2025-10-01', 20, 1000)]
    const e = [zugang('A', '2025-09-20', 1000), uebertrag('2025-11-01', [{ charge: 'A', liter: 1000 }], [{ charge: 'B', liter: 980 }])]
    const k = kz.kennzahlenVererbt(b, e)
    assert.equal(k('B', '2025-10-31').anreicherung, null)
    assert.equal(k('B', '2025-11-01').anreicherung, 2)
    assert.equal(k('A', null).anreicherung, 2, 'die Quelle behält ihren Wert')
  })

  test('Verschnitt: nach Litern gewichtet (Beispiel aus dem Plan: 1.000 l mit 2,0 kg/hl in 3.000 l ohne → 0,5 kg/hl)', () => {
    const b = [zucker('A', '2025-10-01', 20, 1000), { ...zucker('G', '2025-10-02', 0, 3000), typName: 'Weinsäure-Säuerung', stoffArt: 'saeuerungsmittel', stoffMenge: 3 }]
    const e = [zugang('A', '2025-09-20', 1000), zugang('G', '2025-09-21', 3000),
      uebertrag('2025-11-01', [{ charge: 'A', liter: 1000 }], [{ charge: 'G', liter: 1000 }], { grund: 'verschnitt' })]
    const k = kz.kennzahlenVererbt(b, e)('G', null)
    assert.equal(k.anreicherung, 0.5)
    assert.equal(k.saeuerung, 0.75, '1 g/l auf 3.000 l, verdünnt mit 1.000 l ohne Säuerung')
    assert.equal(k.suessung, null)
  })

  test('Produktion: Zusatzvolumen verdünnt; Behandlung der Ziel-Charge danach zählt voll dazu', () => {
    const b = [zucker('A', '2025-10-01', 20, 1000), zucker('S', '2025-12-01', 6, 600, { typName: 'Dosage' })]
    const e = [zugang('A', '2025-09-20', 1000), uebertrag('2025-11-01', [{ charge: 'A', liter: 300 }], [{ charge: 'S', liter: 600 }], { grund: 'produktion' })]
    const k = kz.kennzahlenVererbt(b, e)('S', null)
    assert.equal(k.anreicherung, 1)
    assert.equal(k.suessung, 10)
  })

  test('Zugang ohne Behandlung verdünnt, Abgang und Bestandskorrektur ändern nichts; Reihenfolge am selben Tag nach Erfassung', () => {
    const b = [zucker('A', '2025-10-01', 20, 1000, { erfasst: '2025-10-01T09:00:00+00:00' })]
    const e = [
      zugang('A', '2025-09-20', 1000),
      // Umzug am Tag der Behandlung, aber davor erfasst: B erbt nichts
      { ...uebertrag('2025-10-01', [{ charge: 'A', liter: 100 }], [{ charge: 'B', liter: 100 }]), erfasst: '2025-10-01T08:00:00+00:00' },
      // danach erfasst: C erbt
      { ...uebertrag('2025-10-01', [{ charge: 'A', liter: 100 }], [{ charge: 'C', liter: 100 }]), erfasst: '2025-10-01T10:00:00+00:00' },
      { art: 'abgang', id: 'ab1', datum: '2025-10-02', erfasst: '2025-10-02T08:00:00+00:00', charge: 'A', liter: 300, grund: 'fuellung' },
      { art: 'korrektur', id: 'k1', datum: '2025-10-03', erfasst: '2025-10-03T08:00:00+00:00', charge: 'A', liter: 500, modus: 'soll' },
      zugang('A', '2025-10-04', 500),
    ]
    const k = kz.kennzahlenVererbt(b, e)
    assert.equal(k('B', null).anreicherung, null)
    assert.equal(k('C', null).anreicherung, 2)
    assert.equal(k('A', '2025-10-03').anreicherung, 2)
    assert.equal(k('A', '2025-10-04').anreicherung, 1, '500 l mit 2,0 + 500 l neu')
  })
})

// ── Lader ─────────────────────────────────────────────────────────────────────────────────────────────────

const T = 't1'
function daten() {
  const charge = (id, liter) => ({ id, tenant_id: T, name: id, rebsorte: 'Riesling', jahrgang: 2025, menge_liter: liter, ist_eroeffnungsbestand: false, created_at: '2025-09-20T08:00:00+00:00' })
  return {
    tenant_einstellungen: [{ tenant_id: T, journal_ab: null }],
    weinausbau: [charge('A', 0), charge('B', 980), charge('G', 3000)],
    keller_behandlungen: [
      { id: 'kb1', tenant_id: T, datum: '2025-10-01', created_at: '2025-10-01T09:00:00+00:00', weinausbau_id: 'A', menge: 2, einheit: 'kg/hl', volumen_liter_ist: 1000, storniert_am: null, typ_name_snapshot: 'Anreicherung', typ: { name: 'Anreicherung' } },
      { id: 'kb2', tenant_id: T, datum: '2025-10-02', created_at: '2025-10-02T09:00:00+00:00', weinausbau_id: 'G', menge: 1, einheit: null, volumen_liter_ist: 3000, storniert_am: null, typ_name_snapshot: 'Schwefelung', typ: { name: 'Schwefelung' } },
    ],
    kellermittel_buchungen: [],
    pressung_behaelter: [], zukauf_posten: [], verschneidungen: [], verschneidung_quellen: [], fuellung_chargen: [], fuellungen: [], verkauf_positionen: [], produktionen: [], produktion_eingaenge: [],
    keller_umzuege: [{ id: 'u1', tenant_id: T, datum: '2025-11-01', erstellt_am: '2025-11-01T08:00:00+00:00', menge_liter: 980, brutto_liter: 1000, schwund_liter: 20,
      umzug_typ: 'umzug', zeilen_typ: null, umzug_batch_id: null, von_weinausbau_id: 'A', nach_weinausbau_id: 'B', storniert_am: null }],
  }
}

describe('KAN-277 Behandlungskennzahlen vererben (Lader)', nurMitHooks, () => {
  test('Umzug aus den Bewegungstabellen: die neue Charge erbt ab dem Tag des Umzugs', async () => {
    const l = await laden('lib/behoerden/kennzahlen-laden.ts')
    const db = datenbank(daten())
    const { kennzahl } = await l.ladeBehandlungskennzahlen(db, T, null)
    assert.equal(kennzahl('A', null).anreicherung, 2)
    assert.equal(kennzahl('B', '2025-10-31').anreicherung, null)
    assert.equal(kennzahl('B', '2025-11-01').anreicherung, 2)
    assert.equal(kennzahl('G', null).anreicherung, null)
    // Stichtag vor dem Umzug: Bewegungen danach zählen nicht
    const vorher = await l.ladeBehandlungskennzahlen(datenbank(daten()), T, '2025-10-31')
    assert.equal(vorher.kennzahl('B', null).anreicherung, null)
  })

  test('ohne Behandlung mit Kennzahl wird der Bewegungsgraph nicht geladen', async () => {
    const l = await laden('lib/behoerden/kennzahlen-laden.ts')
    const d = daten()
    d.keller_behandlungen = d.keller_behandlungen.filter(b => b.id === 'kb2')
    const db = datenbank(d)
    const { kennzahl } = await l.ladeBehandlungskennzahlen(db, T, null)
    assert.equal(kennzahl('B', null).anreicherung, null)
    assert.ok(!db.aufrufe.some(a => a.tabelle === 'keller_umzuege' || a.tabelle === 'tenant_einstellungen'))
  })

  test('Lesefehler im Bewegungsgraphen wird gemeldet, nicht als „keine Vererbung“ gezeigt', async () => {
    const l = await laden('lib/behoerden/kennzahlen-laden.ts')
    const db = datenbank(daten(), { vorher: e => (e.tabelle === 'keller_umzuege' ? { error: { message: 'kaputt' } } : null) })
    await assert.rejects(() => l.ladeBehandlungskennzahlen(db, T, null), /Umzüge konnte nicht geladen werden/)
  })
})

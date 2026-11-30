// KAN-488 Teil 3 (30.11.2026): Brix in Meldungen, KI-Liste, Hilfetexten und Datenabgleich.
// Entscheidung Jörgen 30.11.2026 (Frage 5 = B): Meldungen bekommen eine eigene Spalte „Brix (°Bx)“ nach °Oe –
// der Messwert, wenn in Brix gemessen wurde, sonst aus °Oe umgerechnet (°Oe ÷ 4,25); „gemessen in“ kennt „°Bx“.
// Die AMA-Erntemeldung (Mittelwerte je Sorte) rechnet Brix aus dem °Oe des Mittels, nie aus Brix-Werten.
//
// Aufruf:  npm run -s test:csv  (Node ≥ 22.15 wegen module.registerHooks)

import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { hooksRegistrieren, laden, nurMitHooks, hooksMoeglich } from './buchung-attrappe.mjs'

hooksRegistrieren()
const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const quelle = rel => readFileSync(path.join(WURZEL, rel), 'utf8').replace(/\r\n/g, '\n')
const mg = hooksMoeglich ? await laden('lib/behoerden/mostgewicht_export.ts') : null
const csv = hooksMoeglich ? await laden('lib/csv/index.ts') : null
const ernte = hooksMoeglich ? await laden('lib/behoerden/erntemeldung.ts') : null
const tv = hooksMoeglich ? await laden('lib/behoerden/traubenverkauf.ts') : null

const zellen = text => text.replace(/^﻿/, '').split('\r\n').filter(Boolean).map(z => z.split(';'))

describe('KAN-488 Brix-Spalte der Meldungen', nurMitHooks, () => {
  test('Brix gemessen: Messwert in der Brix-Spalte, „gemessen in“ °Bx, °KMW und °Oe daraus', () => {
    // 20 °Bx = 85,0 °Oe = 17,28 °KMW (Abnahmebeispiel des Tickets)
    const [kopf, a, b] = zellen(csv.csvText([
      { kmw: 17.28, oechsle: 85, einheit: 'brix' },                 // wie die App liest: ohne Brix-Spalte, exakt aus °Oe
      { kmw: 17.68, oechsle: 87.1, einheit: 'brix', brix: 20.5 },   // mit Brix-Spalte
    ], mg.mostgewichtCsvSpalten(z => z, 2)))
    assert.deepEqual(kopf, ['Mostgewicht (°KMW)', 'Mostgewicht (°Oe)', 'Brix (°Bx)', 'Mostgewicht gemessen in'])
    assert.deepEqual(a, ['17,28', '85,0', '20,0', '°Bx'])
    assert.deepEqual(b, ['17,68', '87,1', '20,5', '°Bx'])
  })

  test('nicht in Brix gemessen: Brix aus °Oe umgerechnet (÷ 4,25, 1 Stelle), Einheit bleibt', () => {
    const e = g => mg.mostgewichtFuerExport(g, 2)
    assert.deepEqual([e({ kmw: 17.4, oechsle: 85.7, einheit: 'kmw' }).brix, e({ kmw: 17.4, oechsle: 85.7, einheit: 'kmw' }).einheit], [20.2, 'kmw'])
    assert.deepEqual([e({ kmw: 17, oechsle: 83.5, einheit: 'oechsle' }).brix, e({ kmw: 17, oechsle: 83.5, einheit: 'oechsle' }).einheit], [19.6, 'oechsle'])
    assert.equal(e({ kmw: 18.95, oechsle: null, einheit: null }).brix, 22.1)   // °Oe gerechnet (93,9) → 22,1
    assert.deepEqual(e(null), { kmw: null, oechsle: null, brix: null, einheit: null, stufenHinweis: null })
    assert.equal(mg.gemessenInText('brix'), '°Bx')
  })

  test('1 Stelle (Transportbescheinigung, Traubenverkauf-Liste): °KMW abgerundet, Brix unverändert', () => {
    const [, a] = zellen(csv.csvText([{ kmw: 17.28, oechsle: 85, einheit: 'brix' }], mg.mostgewichtCsvSpalten(z => z, 1)))
    assert.deepEqual(a, ['17,2', '85,0', '20,0', '°Bx'])
  })

  test('Stufenhinweis: Brix-Messung passt zum gespeicherten °KMW → keiner; Widerspruch → Hinweis mit °Bx', () => {
    assert.equal(mg.mostgewichtFuerExport({ kmw: 17.28, oechsle: 85, einheit: 'brix' }, 1).stufenHinweis, null)
    // 19,6 °Bx = 83,3 °Oe = 16,96 °KMW (Qualitätswein), gespeichert aber 17,00 °KMW (Kabinett)
    const h = mg.mostgewichtFuerExport({ kmw: 17, oechsle: 83.3, einheit: 'brix', brix: 19.6 }, 2).stufenHinweis
    assert.match(h, /gemessen in °Bx: exportiert 19,6 °Bx ergibt rechnerisch Qualitätswein/)
    assert.match(h, /17,0 °KMW Kabinett/)
  })

  test('brixZuOechsle: Brix zu einem Mittelwert, null-sicher', () => {
    assert.equal(mg.brixZuOechsle(87.8), 20.7)
    assert.equal(mg.brixZuOechsle(85), 20)
    assert.equal(mg.brixZuOechsle(null), null)
    assert.equal(mg.brixZuOechsle(undefined), null)
    assert.equal(mg.brixZuOechsle(-1), null)
  })

  test('Spaltenlisten: Brix nach °Oe in Lesedaten, Erntemeldung und Traubenverkauf-Liste', () => {
    for (const [name, spalten] of [['Lesedaten', ernte.SPALTEN_LESEDATEN], ['Erntemeldung', ernte.SPALTEN_ERNTEMELDUNG], ['Traubenverkauf', tv.SPALTEN_TRAUBENVERKAUF_LISTE]]) {
      const koepfe = spalten.map(s => s.kopf)
      const i = koepfe.indexOf('Mostgewicht (°Oe)')
      assert.ok(i > 0, name)
      assert.equal(koepfe[i + 1], 'Brix (°Bx)', name)
      assert.equal(koepfe.filter(k => k === 'Brix (°Bx)').length, 1, name)
    }
    // Erntemeldung weiter ohne „gemessen in“ (Mittelwerte, KAN-364)
    assert.ok(!ernte.SPALTEN_ERNTEMELDUNG.some(s => s.kopf === 'Mostgewicht gemessen in'))
    // Brix des Mittels aus dem °Oe des Mittels
    const brix = ernte.SPALTEN_ERNTEMELDUNG.find(s => s.kopf === 'Brix (°Bx)')
    assert.equal(brix.wert({ oechsle: 94.2 }), 22.2)
    assert.equal(brix.wert({ oechsle: null }), null)
  })
})

describe('KAN-488 Ausnahmen und Texte', () => {
  test('BKI-EDV-Liste und TB-Formblatt bekommen keine Brix-Spalte', () => {
    const tvQuelle = quelle('src/lib/behoerden/traubenverkauf.ts')
    // genau eine Brix-Spalte in der Datei: die interne Liste, nicht die EDV-Liste
    assert.equal(tvQuelle.split('kopf: BRIX_KOPF').length - 1, 1)
    assert.match(tvQuelle, /SPALTEN_TRAUBENVERKAUF_LISTE[\s\S]*kopf: BRIX_KOPF/)
  })

  test('KI-Liste beschreibt Brix: Spalte nur bei Einheit brix, sonst aus °Oe', () => {
    const ki = quelle('src/app/api/ki-abfrage/route.ts')
    assert.match(ki, /'kmw' \| 'oechsle' \| 'brix'/)
    assert.match(ki, /NUR gefüllt bei mostgewicht_einheit = 'brix'/)
    assert.match(ki, /round\(oechsle \/ 4\.25, 1\)/)
  })

  test('Handbuch und FAQ nennen Brix samt Umrechnung', () => {
    const hb = quelle('src/app/(dashboard)/hilfe/handbuch/page.tsx')
    assert.match(hb, /in °KMW, °Oe oder °Bx \(Brix\)/)
    assert.match(hb, /20 °Bx = 85,0 °Oe = 17,28 °KMW/)
    assert.match(hb, /in °Oe oder in °Bx \(Brix\) misst/)
    const faq = quelle('src/app/(dashboard)/hilfe/faq/page.tsx')
    assert.match(faq, /°Oe = 4,25 × Brix/)
  })

  test('Datenabgleich prüft Brix-Zeilen gegen die Datenbank-Rechnung', () => {
    const sql = quelle('scripts/daten-abgleich.sql')
    assert.match(sql, /'brix_passt_nicht'/)
    assert.match(sql, /m\.oechsle is distinct from round\(m\.brix \* 4\.25, 1\)/)
    for (const t of ['weinausbau', 'zukauf_posten', 'pressungen', 'traubenverkauf', 'reifemessungen']) {
      assert.match(sql, new RegExp(`from public\\.${t} where mostgewicht_einheit = 'brix'`), t)
    }
  })
})

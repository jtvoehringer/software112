// KAN-488 Teil 3 (30.11.2026): Brix in Meldungen, KI-Liste, Hilfetexten und Datenabgleich.
// Entscheidung Jörgen 30.11.2026 (Frage 5 = B): Meldungen bekommen eine eigene Spalte „Brix (°Bx)“ nach °Oe –
// der Messwert, wenn in Brix gemessen wurde, sonst aus °KMW umgerechnet (°KMW ÷ 0,85, Variante D); „gemessen in“
// kennt „°Bx“. Die AMA-Erntemeldung (Mittelwerte je Sorte) rechnet Brix aus dem °KMW des Mittels, nie aus Brix-Werten.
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
const formular = hooksMoeglich ? await laden('lib/behoerden/erntemeldungFormular.ts') : null

const zellen = text => text.replace(/^﻿/, '').split('\r\n').filter(Boolean).map(z => z.split(';'))

describe('KAN-488 Brix-Spalte der Meldungen', nurMitHooks, () => {
  test('Brix gemessen: Messwert in der Brix-Spalte, „gemessen in“ °Bx, °KMW und °Oe daraus', () => {
    // 20 °Bx = 17,00 °KMW = 83,5 °Oe (Abnahmebeispiel des Tickets)
    const [kopf, a, b] = zellen(csv.csvText([
      { kmw: 17, oechsle: 83.5, einheit: 'brix' },                  // wie die App liest: ohne Brix-Spalte, exakt aus °KMW
      { kmw: 17.42, oechsle: 85.8, einheit: 'brix', brix: 20.5 },   // mit Brix-Spalte
    ], mg.mostgewichtCsvSpalten(z => z, 2)))
    assert.deepEqual(kopf, ['Mostgewicht (°KMW)', 'Mostgewicht (°Oe)', 'Brix (°Bx)', 'Mostgewicht gemessen in'])
    assert.deepEqual(a, ['17,00', '83,5', '20,0', '°Bx'])
    assert.deepEqual(b, ['17,42', '85,8', '20,5', '°Bx'])
  })

  test('nicht in Brix gemessen: Brix aus °KMW umgerechnet (÷ 0,85, 1 Stelle), Einheit bleibt', () => {
    const e = g => mg.mostgewichtFuerExport(g, 2)
    assert.deepEqual([e({ kmw: 17.4, oechsle: 85.7, einheit: 'kmw' }).brix, e({ kmw: 17.4, oechsle: 85.7, einheit: 'kmw' }).einheit], [20.5, 'kmw'])
    assert.deepEqual([e({ kmw: 17, oechsle: 83.5, einheit: 'oechsle' }).brix, e({ kmw: 17, oechsle: 83.5, einheit: 'oechsle' }).einheit], [20, 'oechsle'])
    assert.equal(e({ kmw: 18.95, oechsle: null, einheit: null }).brix, 22.3)
    assert.equal(e({ kmw: null, oechsle: 84, einheit: 'oechsle' }).brix, 20.1)   // °KMW gerechnet (17,09) → 20,1
    assert.deepEqual(e(null), { kmw: null, oechsle: null, brix: null, einheit: null, stufenHinweis: null })
    assert.equal(mg.gemessenInText('brix'), '°Bx')
  })

  test('1 Stelle (Transportbescheinigung, Traubenverkauf-Liste): °KMW abgerundet, Brix aus dem vollen °KMW', () => {
    const [, a] = zellen(csv.csvText([{ kmw: 17.42, oechsle: 85.8, einheit: 'brix' }], mg.mostgewichtCsvSpalten(z => z, 1)))
    assert.deepEqual(a, ['17,4', '85,8', '20,5', '°Bx'])
  })

  test('Stufenhinweis: Brix-Messung passt zum gespeicherten °KMW → keiner; Widerspruch → Hinweis mit °Bx', () => {
    assert.equal(mg.mostgewichtFuerExport({ kmw: 17, oechsle: 83.5, einheit: 'brix' }, 1).stufenHinweis, null)
    // 19,9 °Bx = 16,91 °KMW (Qualitätswein), gespeichert aber 17,00 °KMW (Kabinett)
    const h = mg.mostgewichtFuerExport({ kmw: 17, oechsle: 83.5, einheit: 'brix', brix: 19.9 }, 2).stufenHinweis
    assert.match(h, /gemessen in °Bx: exportiert 19,9 °Bx ergibt rechnerisch Qualitätswein/)
    assert.match(h, /17,0 °KMW Kabinett/)
  })

  test('brixZuKmw: Brix zu einem Mittelwert, null-sicher', () => {
    assert.equal(mg.brixZuKmw(17.8), 20.9)
    assert.equal(mg.brixZuKmw(17), 20)
    assert.equal(mg.brixZuKmw(null), null)
    assert.equal(mg.brixZuKmw(undefined), null)
    assert.equal(mg.brixZuKmw(-1), null)
  })

  test('Spaltenlisten: Brix nach °Oe in Lesedaten, Erntemeldung und Traubenverkauf-Liste', () => {
    // „Erntemeldung-Formular“ ist die Liste, die die CSV der Erntemeldung tatsächlich ausgibt (Register, KAN-472) – Abnahme 01.12.2026
    for (const [name, spalten] of [['Lesedaten', ernte.SPALTEN_LESEDATEN], ['Erntemeldung', ernte.SPALTEN_ERNTEMELDUNG], ['Erntemeldung-Formular', formular.SPALTEN_ERNTE_FORMULAR], ['Traubenverkauf', tv.SPALTEN_TRAUBENVERKAUF_LISTE]]) {
      const koepfe = spalten.map(s => s.kopf)
      const i = koepfe.indexOf('Mostgewicht (°Oe)')
      assert.ok(i > 0, name)
      assert.equal(koepfe[i + 1], 'Brix (°Bx)', name)
      assert.equal(koepfe.filter(k => k === 'Brix (°Bx)').length, 1, name)
    }
    // Erntemeldung weiter ohne „gemessen in“ (Mittelwerte, KAN-364)
    assert.ok(!ernte.SPALTEN_ERNTEMELDUNG.some(s => s.kopf === 'Mostgewicht gemessen in'))
    // Brix des Mittels aus dem °KMW des Mittels
    const brix = ernte.SPALTEN_ERNTEMELDUNG.find(s => s.kopf === 'Brix (°Bx)')
    assert.equal(brix.wert({ kmw: 19, oechsle: 94.2 }), 22.4)
    assert.equal(brix.wert({ kmw: null, oechsle: null }), null)
    const brixFormular = formular.SPALTEN_ERNTE_FORMULAR.find(s => s.kopf === 'Brix (°Bx)')
    assert.equal(brixFormular.wert({ kmw: 17, oechsle: 83.5 }), 20)
    assert.equal(brixFormular.wert({ kmw: null, oechsle: null }), null)
    assert.match(quelle('src/lib/behoerden/register/ernte.ts'), /erntemeldung: definiereMeldung\([\s\S]*?spalten: SPALTEN_ERNTE_FORMULAR,/)
  })
})

describe('KAN-488 Ausnahmen und Texte', () => {
  test('BKI-EDV-Liste und TB-Formblatt bekommen keine Brix-Spalte', () => {
    const tvQuelle = quelle('src/lib/behoerden/traubenverkauf.ts')
    // genau eine Brix-Spalte in der Datei: die interne Liste, nicht die EDV-Liste
    assert.equal(tvQuelle.split('kopf: BRIX_KOPF').length - 1, 1)
    assert.match(tvQuelle, /SPALTEN_TRAUBENVERKAUF_LISTE[\s\S]*kopf: BRIX_KOPF/)
  })

  test('KI-Liste beschreibt Brix: Spalte nur bei Einheit brix, sonst aus °KMW', () => {
    const ki = quelle('src/app/api/ki-abfrage/route.ts')
    assert.match(ki, /'kmw' \| 'oechsle' \| 'brix'/)
    assert.match(ki, /NUR gefüllt bei mostgewicht_einheit = 'brix'/)
    assert.match(ki, /round\(<°KMW-Spalte> \/ 0\.85, 1\)/)
    assert.doesNotMatch(ki, /4[.,]25/)
  })

  test('Handbuch und FAQ nennen Brix samt Umrechnung', () => {
    const hb = quelle('src/app/(dashboard)/hilfe/handbuch/page.tsx')
    assert.match(hb, /in °KMW, °Oe oder °Bx \(Brix\)/)
    assert.match(hb, /°KMW = 0,85 × Brix umgerechnet \(20 °Bx = 17,00 °KMW = 83,5 °Oe/)
    assert.match(hb, /0–70 °Bx/)
    assert.match(hb, /in °Oe oder in °Bx \(Brix\) misst/)
    const faq = quelle('src/app/(dashboard)/hilfe/faq/page.tsx')
    assert.match(faq, /°KMW = 0,85 × Brix/)
    for (const [n, t] of [['Handbuch', hb], ['FAQ', faq]]) assert.doesNotMatch(t, /4,25 × Brix/, n)
  })

  test('Datenabgleich prüft Brix-Zeilen gegen die Datenbank-Rechnung', () => {
    const sql = quelle('scripts/daten-abgleich.sql')
    assert.match(sql, /'brix_passt_nicht'/)
    assert.match(sql, /m\.kmw is distinct from trunc\(m\.brix \* 0\.85, 2\)/)
    for (const t of ['weinausbau', 'zukauf_posten', 'pressungen', 'traubenverkauf', 'reifemessungen']) {
      assert.match(sql, new RegExp(`from public\\.${t} where mostgewicht_einheit = 'brix'`), t)
    }
  })
})

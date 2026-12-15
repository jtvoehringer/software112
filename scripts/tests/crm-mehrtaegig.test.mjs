// Befund Jörgen (15.12.2026, Musterhof): Der mehrtägige Termin „Anuga Indien“ stand in der Wochenansicht in der
// Zeile „urlaub“ – die Zeile der mehrtägigen Balken hieß fest so, und jeder Balken, der kein Urlaub war, hieß
// im Tooltip „Abwesenheit“.
//
// Aufruf:  npm run -s test:csv   (alle scripts/tests/*.test.mjs)

import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mehrtaegigBalken, mehrtaegigZeile } from '../../src/lib/crm/mehrtaegig.ts'

describe('CRM-Kalender: mehrtägige Termine sind kein Urlaub', () => {
  test('Zeile heißt nur „urlaub“, wenn dort ausschließlich Urlaub steht', () => {
    assert.equal(mehrtaegigZeile([{ art: 'messe' }]), 'mehrtägig')
    assert.equal(mehrtaegigZeile([{ art: 'urlaub' }, { art: 'messe' }]), 'mehrtägig')
    assert.equal(mehrtaegigZeile([{ art: 'urlaub' }, { art: 'urlaub' }]), 'urlaub')
    assert.equal(mehrtaegigZeile([{ art: 'abwesenheit' }]), 'abwesend')
    assert.equal(mehrtaegigZeile([{ art: undefined }]), 'mehrtägig')   // Privat-Block, Outlook-Termin
  })

  test('Balken: nur Urlaub und Abwesenheit tragen den Vorsatz, ein Termin hat seine eigene Farbe', () => {
    assert.deepEqual(mehrtaegigBalken('urlaub'), { farbe: '#D9A441', vorsatz: 'Urlaub' })
    assert.deepEqual(mehrtaegigBalken('abwesenheit'), { farbe: '#99999D', vorsatz: 'Abwesenheit' })
    for (const art of ['messe', 'besuch', 'outlook', undefined, null]) {
      const b = mehrtaegigBalken(art)
      assert.equal(b.vorsatz, null, String(art))
      assert.notEqual(b.farbe, '#D9A441'); assert.notEqual(b.farbe, '#99999D')
    }
  })

  test('die Wochenansicht verwendet beides und beschriftet die Zeile nicht mehr fest', () => {
    const k = readFileSync(new URL('../../src/app/(dashboard)/crm/CRMUebersichtClient.tsx', import.meta.url), 'utf8')
    assert.match(k, /\{mehrtaegigZeile\(multiDayGanztags\)\}/)
    assert.match(k, /backgroundColor: balken\.farbe/)
    assert.doesNotMatch(k, />urlaub<\/span>/)
    assert.doesNotMatch(k, /'Urlaub' : 'Abwesenheit'/)
  })
})

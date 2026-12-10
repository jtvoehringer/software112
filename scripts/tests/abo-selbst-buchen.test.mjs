// Regressionstest 10.12.2026: Nach dem Stripe-Livegang ließ sich auf /abo kein Paket wählen –
// die Selbstregistrierung legt seit KAN-139 keinen Stripe-Kunden an, die Knöpfe setzten aber einen
// voraus. Regel paketSelbstBuchbar (src/lib/abo/regeln.ts) und Verdrahtung in /abo.
//
// Aufruf:  node --experimental-strip-types --test scripts/tests/abo-selbst-buchen.test.mjs

import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { register } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

register('./ernte.aufloesung.mjs', import.meta.url)
const { paketSelbstBuchbar } = await import('../../src/lib/abo/regeln.ts')

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const lies = (p) => readFileSync(path.join(ROOT, p), 'utf8')

describe('paketSelbstBuchbar', () => {
  test('Selbstregistrierung ohne Stripe-Kunden (incomplete) darf ein Paket wählen', () => {
    assert.equal(paketSelbstBuchbar({ hatKunde: false, stripeStatus: 'incomplete' }), true)
  })
  test('nach Kündigung ohne Kunden ebenfalls', () => {
    assert.equal(paketSelbstBuchbar({ hatKunde: false, stripeStatus: 'canceled' }), true)
  })
  test('mit Stripe-Kunden immer', () => {
    assert.equal(paketSelbstBuchbar({ hatKunde: true, stripeStatus: null }), true)
    assert.equal(paketSelbstBuchbar({ hatKunde: true, stripeStatus: 'incomplete' }), true)
  })
  test('von uns eingerichteter Betrieb ohne Status und ohne Kunden: kein Selbst-Checkout', () => {
    assert.equal(paketSelbstBuchbar({ hatKunde: false, stripeStatus: null }), false)
    assert.equal(paketSelbstBuchbar({ hatKunde: false, stripeStatus: undefined }), false)
    assert.equal(paketSelbstBuchbar({ hatKunde: false, stripeStatus: '  ' }), false)
  })
})

describe('/abo verdrahtet die Regel', () => {
  test('Seite berechnet selbstBuchbar über paketSelbstBuchbar und reicht es weiter', () => {
    const seite = lies('src/app/abo/page.tsx')
    assert.match(seite, /paketSelbstBuchbar\(\{ hatKunde: !!t\?\.stripe_customer_id, stripeStatus \}\)/)
    assert.match(seite, /selbstBuchbar=\{selbstBuchbar\}/)
  })
  test('Knöpfe hängen nicht mehr am Stripe-Kunden', () => {
    const client = lies('src/app/abo/AboClient.tsx')
    assert.doesNotMatch(client, /hasCustomer/)
    assert.equal((client.match(/\) : selbstBuchbar \? \(/g) ?? []).length, 2)
  })
})

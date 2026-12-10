// Marke „Hohenstein Partner Solutions“ (10.12.2026): Die Dachmarke im Fuß der Anwendung, auf der Seite
// Barrierefreiheit und in den Neuerungen heißt „Hohenstein Partner Solutions“; der rechtliche Anbieter auf Impressum,
// Datenschutz und AGB bleibt bis zur Eintragung der Umbenennung im Firmenbuch „Hohenstein Consulting OG“ und steht
// nur noch an einer Stelle (src/lib/marke.ts).
// Regression: im Fuß stand „software:112 ist ein Produkt von hohenstein consulting solutions“ samt altem Bildlogo.
//
// Aufruf:  npm run -s test:csv

import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const wurzel = new URL('../../', import.meta.url).pathname
const quelle = (p) => readFileSync(join(wurzel, p), 'utf8')
const m = await import('../../src/lib/marke.ts')

function dateien(dir) {
  return readdirSync(join(wurzel, dir)).flatMap((n) => {
    const p = join(dir, n)
    return statSync(join(wurzel, p)).isDirectory() ? dateien(p) : /\.(tsx?|css)$/.test(n) ? [p] : []
  })
}

describe('Marke Hohenstein Partner Solutions', () => {
  test('Marke und Satz im Fuß', () => {
    assert.equal(m.MARKE, 'Hohenstein Partner Solutions')
    assert.equal(m.PRODUKT_VON, 'software:112 ist ein Produkt von Hohenstein Partner Solutions')
  })
  test('rechtlicher Anbieter bis zur Firmenbuch-Eintragung unverändert', () => {
    assert.equal(m.ANBIETER.name, 'Hohenstein Consulting OG')
    assert.equal(m.ANBIETER.firmenbuch, 'FN 582923 s')
    assert.equal(m.ANBIETER_VOLL, 'Hohenstein Consulting OG (Umbenennung in Hohenstein Partner OG beantragt)')
  })
  test('Regression: keine „consulting solutions“ und kein Firmenname außerhalb von lib/marke.ts', () => {
    for (const d of dateien('src')) {
      if (d.endsWith(join('lib', 'marke.ts'))) continue
      const s = quelle(d)
      assert.doesNotMatch(s, /consulting solutions/i, d)
      assert.doesNotMatch(s, /Hohenstein Consulting OG/, d)
      assert.doesNotMatch(s, /hohenstein-logo\.png/, d)
    }
  })
  test('Fuß der Anwendung zeigt Logo aus CD 2.0 und Satz aus lib/marke.ts', () => {
    const a = quelle('src/components/layout/AppShell.tsx')
    assert.match(a, /src=\{MARKE_LOGO\}/)
    assert.equal(m.MARKE_LOGO, '/logos/hohenstein-partner-farbe.svg')
    assert.ok(existsSync(join(wurzel, 'public', m.MARKE_LOGO)), m.MARKE_LOGO)
    assert.match(a, /\{PRODUKT_VON\}/)
    for (const p of ['src/app/impressum/page.tsx', 'src/app/datenschutz/page.tsx', 'src/app/agb/page.tsx'])
      assert.match(quelle(p), /\{ANBIETER_VOLL\}/, p)
  })
})

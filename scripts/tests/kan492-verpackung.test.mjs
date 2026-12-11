// KAN-492 Teil 2 (11.12.2026) – Verpackung im Export je Packstoff (ARA): Rechenkern, Stand für die Meldung,
// Vermerk „gemeldet am“ am Exportauftrag. Die Liste mit Tarif-Richtwert folgt in Teil 3.
//
// Aufruf:  npm run -s test:csv   (alle scripts/tests/*.test.mjs)

import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { hooksRegistrieren, laden, nurMitHooks } from './buchung-attrappe.mjs'

hooksRegistrieren()
const quelle = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const v = () => laden('lib/export/verpackung.ts')

const KARTON = { karton_6_g: 320, karton_12_g: 560 }
const KORK = { id: 'f1', name: 'Rotgipfler', jahrgang: 2025, glas_g: 480, verschluss_material: 'kork', verschluss_g: 5, etikett_g: 2 }
const ALU = { id: 'f2', name: 'Zierfandler', jahrgang: 2024, glas_g: 420, verschluss_material: 'aluminium', verschluss_g: 4.5, etikett_g: 1.5 }
const NULLEN = { glas: 0, karton: 0, kork: 0, aluminium: 0, kunststoff: 0, etikett: 0 }

describe('KAN-492: Verpackung einer Exportposition', nurMitHooks, () => {
  test('Flaschen mit 6er-Karton: kg je Packstoff, Kartons aufgerundet', async () => {
    const { positionsVerpackung } = await v()
    const p = positionsVerpackung({ menge: 100, einheit: 'Fl', flaschen_je_karton: 6, fuellung: KORK }, KARTON)
    assert.equal(p.flaschen, 100)
    assert.equal(p.kartons, 17)   // 100 ÷ 6 = 16,67 → 17 Kartons
    assert.deepEqual(p.kg, { ...NULLEN, glas: 48, kork: 0.5, etikett: 0.2, karton: 5.44 })
    assert.deepEqual(p.fehlt, [])
  })

  test('Kisten: Menge = Kartons, Flaschen = Menge × Flaschen je Karton; 12er-Karton', async () => {
    const { positionsVerpackung } = await v()
    const p = positionsVerpackung({ menge: 10, einheit: 'Kiste', flaschen_je_karton: 12, fuellung: ALU }, KARTON)
    assert.equal(p.flaschen, 120)
    assert.equal(p.kartons, 10)
    assert.deepEqual(p.kg, { ...NULLEN, glas: 50.4, aluminium: 0.54, etikett: 0.18, karton: 5.6 })
  })

  test('Glasstopfen zählt zum Glas', async () => {
    const { positionsVerpackung } = await v()
    const p = positionsVerpackung({ menge: 10, einheit: 'Fl', flaschen_je_karton: 6, fuellung: { ...KORK, verschluss_material: 'glas', verschluss_g: 20 } }, KARTON)
    assert.equal(p.kg.glas, 5)   // 10 × (480 + 20) g
    assert.equal(p.kg.kork, 0)
  })

  test('lose Ware (HL): keine Verpackung, nichts fehlt', async () => {
    const { positionsVerpackung } = await v()
    const p = positionsVerpackung({ menge: 5, einheit: 'HL', fuellung: null }, KARTON)
    assert.deepEqual(p, { flaschen: null, kartons: null, kg: NULLEN, fehlt: [] })
  })

  test('kein Schätzwert: fehlende Angaben bleiben offen (null) und werden benannt', async () => {
    const { positionsVerpackung } = await v()
    // ohne Glasgewicht
    let p = positionsVerpackung({ menge: 6, einheit: 'Fl', flaschen_je_karton: 6, fuellung: { ...KORK, glas_g: null } }, KARTON)
    assert.equal(p.kg.glas, null)
    assert.equal(p.kg.kork, 0.03)
    assert.deepEqual(p.fehlt, ['glas'])
    // ohne Verschluss: alle Verschluss-Packstoffe und das Glas (möglicher Glasstopfen) offen
    p = positionsVerpackung({ menge: 6, einheit: 'Fl', flaschen_je_karton: 6, fuellung: { ...KORK, verschluss_material: null, verschluss_g: null } }, KARTON)
    assert.deepEqual([p.kg.glas, p.kg.kork, p.kg.aluminium, p.kg.kunststoff], [null, null, null, null])
    assert.equal(p.kg.etikett, 0.012)
    assert.deepEqual(p.fehlt, ['verschluss'])
    // ohne Füllung: nur der Karton ist bekannt
    p = positionsVerpackung({ menge: 6, einheit: 'Fl', flaschen_je_karton: 6, fuellung: null }, KARTON)
    assert.deepEqual(p.kg, { glas: null, karton: 0.32, kork: null, aluminium: null, kunststoff: null, etikett: null })
    assert.deepEqual(p.fehlt, ['fuellung'])
    // ohne Menge, Kiste ohne Flaschen je Karton
    assert.deepEqual(positionsVerpackung({ menge: 0, einheit: 'Fl', fuellung: KORK }, KARTON).fehlt, ['menge'])
    assert.deepEqual(positionsVerpackung({ menge: 3, einheit: 'Kiste', fuellung: KORK }, KARTON).fehlt, ['kiste'])
  })

  test('Karton: ohne Flaschen je Karton, andere Größe und fehlendes Gewicht bleiben offen', async () => {
    const { positionsVerpackung } = await v()
    let p = positionsVerpackung({ menge: 12, einheit: 'Fl', fuellung: KORK }, KARTON)
    assert.equal(p.kg.karton, null)
    assert.equal(p.kartons, null)
    assert.deepEqual(p.fehlt, ['karton_unbekannt'])
    assert.equal(p.kg.glas, 5.76)   // die Flasche selbst ist trotzdem gerechnet
    p = positionsVerpackung({ menge: 3, einheit: 'Kiste', flaschen_je_karton: 3, fuellung: KORK }, KARTON)
    assert.equal(p.kg.karton, null)
    assert.equal(p.kartons, 3)
    assert.deepEqual(p.fehlt, ['karton_groesse'])
    p = positionsVerpackung({ menge: 12, einheit: 'Fl', flaschen_je_karton: 12, fuellung: KORK }, { karton_6_g: 320, karton_12_g: null })
    assert.equal(p.kg.karton, null)
    assert.deepEqual(p.fehlt, ['karton_gewicht'])
  })

  test('Zahlen als Text aus der Datenbank (numeric) werden gelesen', async () => {
    const { positionsVerpackung } = await v()
    const p = positionsVerpackung({ menge: '12', einheit: 'Fl', flaschen_je_karton: '6', fuellung: { glas_g: '480.0', verschluss_material: 'kunststoff', verschluss_g: '6', etikett_g: '2.5' } }, { karton_6_g: '320', karton_12_g: '560' })
    assert.deepEqual(p.kg, { ...NULLEN, glas: 5.76, kunststoff: 0.072, etikett: 0.03, karton: 0.64 })
  })
})

describe('KAN-492: Verpackung einer Sendung', nurMitHooks, () => {
  test('Summen je Packstoff aus den gerundeten Positionswerten, Gesamt, Flaschen und Kartons', async () => {
    const { sendungsVerpackung } = await v()
    const s = sendungsVerpackung([
      { menge: 100, einheit: 'Fl', flaschen_je_karton: 6, fuellung: KORK },
      { menge: 10, einheit: 'Kiste', flaschen_je_karton: 12, fuellung: ALU },
      { menge: 2, einheit: 'HL', fuellung: null },
    ], KARTON)
    assert.deepEqual(s.kg, { glas: 98.4, karton: 11.04, kork: 0.5, aluminium: 0.54, kunststoff: 0, etikett: 0.38 })
    assert.equal(s.gesamtKg, 110.86)
    assert.equal(s.flaschen, 220)
    assert.equal(s.kartons, 27)
    assert.equal(s.vollstaendig, true)
    assert.deepEqual(s.hinweise, [])
  })

  test('eine offene Angabe macht den Packstoff und das Gesamt offen; die Füllung wird genannt', async () => {
    const { sendungsVerpackung } = await v()
    const s = sendungsVerpackung([
      { menge: 100, einheit: 'Fl', flaschen_je_karton: 6, fuellung: KORK },
      { menge: 6, einheit: 'Fl', flaschen_je_karton: 6, fuellung: { ...ALU, etikett_g: null } },
      { menge: 6, einheit: 'Fl', flaschen_je_karton: 6, fuellung: { ...ALU, etikett_g: null } },
    ], KARTON)
    assert.equal(s.kg.etikett, null)
    assert.equal(s.kg.glas, 53.04)
    assert.equal(s.gesamtKg, null)
    assert.equal(s.vollstaendig, false)
    assert.deepEqual(s.ohneAngaben, [{ id: 'f2', name: 'Zierfandler 2024' }])   // je Füllung einmal
    assert.match(s.hinweise[0], /Bei „Zierfandler 2024“ fehlen Angaben zur Verpackung/)
  })

  test('Hinweise für Karton und fehlende Füllung; leere Sendung ist nicht vollständig', async () => {
    const { sendungsVerpackung } = await v()
    const s = sendungsVerpackung([
      { menge: 4, einheit: 'Kiste', flaschen_je_karton: 3, fuellung: KORK },
      { menge: 6, einheit: 'Fl', flaschen_je_karton: 6, fuellung: null },
      { menge: 6, einheit: 'Fl', fuellung: KORK },
    ], { karton_6_g: null, karton_12_g: null })
    const text = s.hinweise.join(' ')
    assert.match(text, /keine Füllung/)
    assert.match(text, /nur für 6er- und 12er-Kartons/)
    assert.match(text, /fehlt das Gewicht des Kartons/)
    assert.match(text, /fehlen die Flaschen je Karton/)
    assert.equal(sendungsVerpackung([], KARTON).vollstaendig, false)
    assert.equal(sendungsVerpackung([], KARTON).gesamtKg, null)
  })
})

describe('KAN-492: Stand für die Meldung und Datum „gemeldet am“', nurMitHooks, () => {
  test('zählt ab „Versendet“ mit Nachweis in EU und Drittland', async () => {
    const { araStand } = await v()
    assert.deepEqual(araStand({ status: 'versendet', gebiet: 'eu', nachweise: 1 }), { zaehlt: true, grund: null })
    assert.deepEqual(araStand({ status: 'abgeschlossen', gebiet: 'drittland', nachweise: 2 }), { zaehlt: true, grund: null })
  })

  test('zählt nicht: storniert, Inland, ohne Land, vor „Versendet“, ohne Nachweis', async () => {
    const { araStand } = await v()
    assert.match(araStand({ status: 'versendet', gebiet: 'eu', nachweise: 1, storniert_am: '2026-12-01T10:00:00Z' }).grund, /storniert/)
    assert.match(araStand({ status: 'versendet', gebiet: 'inland', nachweise: 1 }).grund, /Inland/)
    assert.match(araStand({ status: 'versendet', gebiet: null, nachweise: 1 }).grund, /Zielland fehlt/)
    assert.match(araStand({ status: 'bestaetigt', gebiet: 'eu', nachweise: 1 }).grund, /ab „Versendet“/)
    assert.match(araStand({ status: 'abgeschlossen', gebiet: 'eu', nachweise: 0 }).grund, /Nachweis/)
    for (const a of [{ status: 'entwurf', gebiet: 'eu' }, { status: 'versendet', gebiet: 'eu' }]) assert.equal(araStand(a).zaehlt, false)
  })

  test('Datum: gültig, nicht in der Zukunft', async () => {
    const { araGemeldetFehler } = await v()
    assert.equal(araGemeldetFehler('2026-12-11', '2026-12-11'), null)
    assert.equal(araGemeldetFehler('2026-01-31', '2026-12-11'), null)
    assert.match(araGemeldetFehler('2026-12-12', '2026-12-11'), /Zukunft/)
    for (const d of ['', null, '11.12.2026', '2026-13-01', '2026-12-1']) assert.match(araGemeldetFehler(d, '2026-12-11'), /gültiges Datum/)
  })

  test('kg-Anzeige: drei Stellen mit Komma, offen als Strich', async () => {
    const { packstoffKgText } = await v()
    assert.equal(packstoffKgText(1234.5), '1.234,500')
    assert.equal(packstoffKgText(0.03), '0,030')
    assert.equal(packstoffKgText(null), '–')
  })
})

describe('KAN-492: Verdrahtung am Exportauftrag', () => {
  test('Server Action: Schreibrecht, Prüfung des Stands vor dem Setzen, Zeilenprüfung, storniert gesperrt', () => {
    const a = quelle('src/app/(dashboard)/weinexport/[id]/actions.ts')
    const rumpf = a.slice(a.indexOf('export async function araGemeldetSetzen'))
    assert.match(rumpf, /const tenantId = await exportSchreibrecht\(\)/)
    assert.match(rumpf, /araGemeldetFehler\(datum, heuteWien\(\)\)/)
    assert.match(rumpf, /if \(!stand\.zaehlt\) return \{ error:/)
    assert.match(rumpf, /\.update\(\{ ara_gemeldet_am: datum \}\)\s*\.eq\('id', id\)\.eq\('tenant_id', tenantId\)\.is\('storniert_am', null\)\s*\.select\('id'\)/)
    assert.match(rumpf, /return \{ error: NICHT_GESPEICHERT \}/)
    // Zurücknehmen (null) prüft den Stand nicht – ein Vermerk muss sich immer entfernen lassen
    assert.match(rumpf, /if \(datum !== null\) \{/)
  })

  test('Seite: Block nur für EU und Drittland, dieselbe Regel (araStand) wie die Server Action', () => {
    const p = quelle('src/app/(dashboard)/weinexport/[id]/page.tsx')
    assert.match(p, /const zeigeVerpackung = \(gebiet === 'eu' \|\| gebiet === 'drittland'\)/)
    assert.match(p, /araStand\(\{ status: a\.status, storniert_am: a\.storniert_am, gebiet, nachweise: nachweise\.length \}\)/)
    assert.match(p, /<ExportVerpackungPanel /)
    const l = quelle('src/lib/export/verpackungLaden.ts')
    assert.match(l, /fuellungen\(id,name,jahrgang,glas_g,verschluss_material,verschluss_g,etikett_g\)/)
    assert.match(l, /\.select\('ara_lizenz, karton_6_g, karton_12_g'\)\s*\.eq\('tenant_id', tenantId\)/)
  })

  test('Panel: kein Schätzwert („offen“), Link zum Nachtragen an der Füllung, Rückfrage beim Zurücknehmen', () => {
    const c = quelle('src/app/(dashboard)/weinexport/[id]/ExportVerpackungPanel.tsx')
    assert.match(c, />offen</)
    assert.match(c, /\/weinhandel\/fuellungen\/\$\{o\.id\}\/edit#verpackung/)
    assert.match(c, /await rueckfrage\(\{ titel: 'Vermerk „gemeldet“ zurücknehmen\?'/)
    assert.match(quelle('src/components/wein/VerpackungFelder.tsx'), /id="verpackung"/)
  })
})

// KAN-492 Teil 3 (11.12.2026) – Liste „ARA – exportierte Verpackungsmengen“: Tarif-Richtwert, Zeilen und Summen,
// Katalog/Register/Druckseite.
//
// Aufruf:  npm run -s test:csv   (alle scripts/tests/*.test.mjs)

import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { hooksRegistrieren, laden, nurMitHooks } from './buchung-attrappe.mjs'

hooksRegistrieren()
const quelle = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const tarife = () => laden('lib/export/araTarife.ts')
const liste = () => laden('lib/behoerden/araVerpackung.ts')

const KARTON = { karton_6_g: 320, karton_12_g: 560 }
const KORK = { id: 'f1', name: 'Rotgipfler', jahrgang: 2025, glas_g: 480, verschluss_material: 'kork', verschluss_g: 5, etikett_g: 2 }
const P = { von: '2026-01-01', bis: '2026-12-31', nurOffen: false }
const auftrag = (extra) => ({ id: 'a1', referenz: 'EX-2026-0001', datum: '2026-03-01', lieferdatum: null, versanddatum: '2026-03-10', status: 'versendet', aktiv: true,
  storniert_am: null, destination_land: 'DE', kunde_uid: 'DE123456789', ausfuhr_mrn: null, ara_gemeldet_am: null, firmen: { name: 'Weinhandel Nord' }, kontakte: null, ...extra })
const POS = new Map([['a1', [{ menge: 100, einheit: 'Fl', flaschen_je_karton: 6, fuellungen: KORK }]]])

describe('KAN-492: ARA-Tarife und Richtwert', nurMitHooks, () => {
  test('Tarife laut Tarifblatt 2026/2027 und Zuordnung der Packstoffe', async () => {
    const { ARA_TARIFE, ARA_TARIFGRUPPE, araTarifJahre } = await tarife()
    assert.deepEqual(araTarifJahre(), [2025, 2026, 2027])
    assert.deepEqual(ARA_TARIFE[2025], { glas: 0.102, karton: 0.07, kork: 0.02, aluminium: 0.48, kunststoff: 0.99, etikett: 0.07 })
    assert.deepEqual(ARA_TARIFE[2026], { glas: 0.108, karton: 0.07, kork: 0.02, aluminium: 0.48, kunststoff: 1.04, etikett: 0.07 })
    assert.deepEqual(ARA_TARIFE[2027], ARA_TARIFE[2026])
    // Entscheidung Jörgen 11.12.2026: Kork = Holz, Karton = Papier gewerblich
    assert.equal(ARA_TARIFGRUPPE.kork.nr, '1.04.5')
    assert.equal(ARA_TARIFGRUPPE.karton.nr, '2.01.0')
    assert.equal(ARA_TARIFGRUPPE.glas.nr, '1.02.0')
    assert.equal(ARA_TARIFGRUPPE.etikett.nr, '2.01.0')   // Entscheidung Jörgen 12.12.2026: Etikett = Papier gewerblich
  })

  test('Richtwert: Summe der je Packstoff auf Cent gerundeten Beträge', async () => {
    const { araRichtwert } = await tarife()
    const kg = { glas: 48, karton: 5.44, kork: 0.5, aluminium: 0, kunststoff: 0, etikett: 0.2 }
    // 48 × 0,108 = 5,184 → 5,18 · 5,44 × 0,07 = 0,3808 → 0,38 · 0,5 × 0,02 = 0,01 · 0,2 × 0,07 = 0,014 → 0,01
    assert.equal(araRichtwert(kg, 2026), 5.58)
    assert.equal(araRichtwert(kg, 2025), 5.3)   // 4,896 → 4,90 · 0,38 · 0,01 · 0,01
  })

  test('kein Richtwert ohne Tarif des Jahres oder mit offener Menge', async () => {
    const { araRichtwert } = await tarife()
    const kg = { glas: 48, karton: 5.44, kork: 0.5, aluminium: 0, kunststoff: 0, etikett: 0.2 }
    assert.equal(araRichtwert(kg, 2024), null)
    assert.equal(araRichtwert(kg, 2028), null)
    assert.equal(araRichtwert({ ...kg, karton: null }, 2026), null)
  })
})

describe('KAN-492: Zeilen der ARA-Liste', nurMitHooks, () => {
  test('versendeter EU-Auftrag mit Nachweis: Mengen, Richtwert, Kunde, Land', async () => {
    const { araZeilen, araSummen } = await liste()
    const w = []
    const z = araZeilen([auftrag()], POS, new Map([['a1', 1]]), KARTON, P, w)
    assert.equal(z.length, 1)
    assert.deepEqual(w, [])
    assert.equal(z[0].referenz, 'EX-2026-0001')
    assert.equal(z[0].datum, '2026-03-10')
    assert.equal(z[0].kunde, 'Weinhandel Nord')
    assert.equal(z[0].land, 'DE')
    assert.equal(z[0].gebiet, 'eu')
    assert.equal(z[0].status, 'Versendet')
    assert.equal(z[0].flaschen, 100)
    assert.equal(z[0].kartons, 17)
    assert.deepEqual(z[0].kg, { glas: 48, karton: 5.44, kork: 0.5, aluminium: 0, kunststoff: 0, etikett: 0.2 })
    assert.equal(z[0].gesamtKg, 54.14)
    assert.equal(z[0].richtwertEur, 5.58)
    assert.equal(z[0].vollstaendig, true)
    assert.deepEqual(araSummen(z), { kg: z[0].kg, gesamtKg: 54.14, richtwertEur: 5.58, flaschen: 100, kartons: 17 })
  })

  test('ohne Nachweis nicht enthalten, aber als Hinweis genannt', async () => {
    const { araZeilen } = await liste()
    const w = []
    assert.deepEqual(araZeilen([auftrag()], POS, new Map(), KARTON, P, w), [])
    assert.match(w[0], /Nicht enthalten, weil der Ausfuhr- bzw\. Gelangensnachweis fehlt: EX-2026-0001\./)
  })

  test('nicht enthalten: Inland, Entwurf, storniert, deaktiviert, außerhalb des Zeitraums – ohne Hinweis', async () => {
    const { araZeilen } = await liste()
    const n = new Map([['a1', 1]])
    for (const extra of [{ destination_land: 'AT' }, { status: 'bestaetigt' }, { storniert_am: '2026-04-01T08:00:00Z' }, { aktiv: false }, { versanddatum: '2025-12-31' }, { versanddatum: '2027-01-01' }]) {
      const w = []
      assert.deepEqual(araZeilen([auftrag(extra)], POS, n, KARTON, P, w), [], JSON.stringify(extra))
      assert.deepEqual(w, [], JSON.stringify(extra))
    }
  })

  test('Datum: Versanddatum, ersatzweise Lieferdatum, dann Auftragsdatum; Tarif nach diesem Jahr', async () => {
    const { araZeilen, araDatum } = await liste()
    assert.equal(araDatum({ versanddatum: null, lieferdatum: '2026-05-02', datum: '2026-04-01' }), '2026-05-02')
    assert.equal(araDatum({ versanddatum: null, lieferdatum: null, datum: '2026-04-01' }), '2026-04-01')
    assert.equal(araDatum({}), null)
    const z = araZeilen([auftrag({ versanddatum: '2025-06-01' })], POS, new Map([['a1', 1]]), KARTON, { von: '2025-01-01', bis: '2025-12-31', nurOffen: false }, [])
    assert.equal(z[0].richtwertEur, 5.3)
  })

  test('„nur noch nicht gemeldete“ blendet Aufträge mit Vermerk aus', async () => {
    const { araZeilen } = await liste()
    const n = new Map([['a1', 1]])
    const gemeldet = auftrag({ ara_gemeldet_am: '2026-06-30' })
    assert.equal(araZeilen([gemeldet], POS, n, KARTON, P, []).length, 1)
    assert.equal(araZeilen([gemeldet], POS, n, KARTON, P, [])[0].gemeldetAm, '2026-06-30')
    assert.equal(araZeilen([gemeldet], POS, n, KARTON, { ...P, nurOffen: true }, []).length, 0)
    assert.equal(araZeilen([auftrag()], POS, n, KARTON, { ...P, nurOffen: true }, []).length, 1)
  })

  test('unvollständige Mengen: offen statt Schätzwert, kein Richtwert, Hinweis; Summen bleiben offen', async () => {
    const { araZeilen, araSummen } = await liste()
    const w = []
    const pos = new Map([
      ['a1', [{ menge: 100, einheit: 'Fl', flaschen_je_karton: 6, fuellungen: KORK }]],
      ['a2', [{ menge: 60, einheit: 'Fl', flaschen_je_karton: 6, fuellungen: { ...KORK, glas_g: null } }]],
    ])
    const z = araZeilen([auftrag(), auftrag({ id: 'a2', referenz: 'EX-2026-0002', versanddatum: '2026-04-01', destination_land: 'US', kunde_uid: null })],
      pos, new Map([['a1', 1], ['a2', 2]]), KARTON, P, w)
    assert.deepEqual(z.map(x => x.referenz), ['EX-2026-0001', 'EX-2026-0002'])   // nach Datum sortiert
    assert.equal(z[1].gebiet, 'drittland')
    assert.equal(z[1].kg.glas, null)
    assert.equal(z[1].gesamtKg, null)
    assert.equal(z[1].richtwertEur, null)
    assert.equal(z[1].vollstaendig, false)
    assert.match(w[0], /Mengen unvollständig bei EX-2026-0002/)
    const s = araSummen(z)
    assert.equal(s.kg.glas, null)
    assert.equal(s.kg.kork, 0.8)
    assert.equal(s.gesamtKg, null)
    assert.equal(s.richtwertEur, null)
    assert.equal(s.flaschen, 160)
  })

  test('leere Liste: Summen offen', async () => {
    const { araSummen } = await liste()
    const s = araSummen([])
    assert.equal(s.gesamtKg, null)
    assert.equal(s.richtwertEur, null)
    assert.equal(s.flaschen, 0)
  })
})

describe('KAN-492: Katalog, Register, Druckseite der ARA-Liste', () => {
  test('Katalog und Register: Modul Export, Zeitraum von/bis, Filter nur=offen', () => {
    const k = quelle('src/lib/behoerden/katalog/verkehr.ts')
    assert.match(k, /'ara-verpackung': \{\n    titel: 'ARA – exportierte Verpackungsmengen',/)
    assert.match(k, /modul: 'modul_export',\n    rechtsgrundlage: 'Verpackungsverordnung 2014[^']*',\n    druckPfad: '\/weinexport\/ara-verpackung',/)
    const r = quelle('src/lib/behoerden/register/verkehr.ts')
    const teil = r.slice(r.indexOf("'ara-verpackung': definiereMeldung"))
    assert.match(teil, /if \(!istDatum\(von\) \|\| !istDatum\(bis\)\) return parameterFehler\(/)
    assert.match(teil, /nurOffen: sp\.get\('nur'\) === 'offen'/)
    assert.match(teil, /spalten: SPALTEN_ARA_VERPACKUNG,/)
    assert.match(quelle('src/lib/behoerden/stellen.ts'), /'ara-verpackung': 'ara',/)
  })

  test('Ladefunktion: eigener Betrieb, ohne stornierte, alle() mit Reihenfolge, Positionen in Blöcken', () => {
    const l = quelle('src/lib/behoerden/araVerpackung.ts')
    assert.match(l, /\.eq\('tenant_id', tenantId\)\.is\('storniert_am', null\)\.in\('status', \['versendet', 'abgeschlossen'\]\)\s*\.order\('id'\)/)
    assert.match(l, /inBloecken<R>\(imZeitraum\.map\(a => String\(a\.id\)\)/)
    assert.match(l, /if \(auftragRes\.error\) throw new AktionsFehler/)
    assert.match(l, /if \(posRes\.error\) throw new AktionsFehler/)
  })

  test('CSV-Spalten: kg je Packstoff mit drei Stellen, Richtwert als Betrag, Meldevermerk als Datum', async () => {
    const l = quelle('src/lib/behoerden/araVerpackung.ts')
    for (const kopf of ['Glas (kg)', 'Karton (kg)', 'Kork (kg)', 'Aluminium (kg)', 'Kunststoff (kg)', 'Papier Etiketten (kg)']) assert.ok(l.includes(`kgSpalte('${kopf}'`), kopf)
    assert.match(l, /kopf: 'Richtwert nach ARA-Tarif \(€\)', typ: 'betrag'/)
    assert.match(l, /kopf: 'Gemeldet am', typ: 'datum'/)
    assert.match(l, /typ: 'dezimal', stellen: PACKSTOFF_STELLEN/)
  })

  test('Druckseite: Marker, dieselbe Ladefunktion, CSV-Knopf mit denselben Parametern, Hinweis zum Richtwert', () => {
    const s = quelle('src/app/(dashboard)/weinexport/ara-verpackung/page.tsx')
    assert.ok(s.startsWith('// behoerdenmeldung: ara-verpackung\n'))
    assert.match(s, /ladeAraVerpackung\(supabase, tenantId, \{ von, bis, nurOffen \}\)/)
    assert.match(s, /csvPfad\('ara-verpackung', \{ von, bis, nur: nurOffen \? 'offen' : null \}\)/)
    assert.match(s, /den Betrag der Rückverrechnung bestimmt die ARA/)
    assert.match(s, /if \(!einst\?\.modul_export\) redirect\('\/dashboard'\)/)
    assert.match(quelle('src/app/(dashboard)/weinexport/page.tsx'), /href="\/weinexport\/ara-verpackung"/)
  })
})

// KAN-128 Teil A, S3/S4 (26.09.2026): Mostgewicht-Eingabe, Formular und bevorzugte Einheit
//
// Aufruf:  node --experimental-strip-types --disable-warning=ExperimentalWarning --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test scripts/tests/mostgewicht-eingabe.test.mjs
//          (Node ≥ 22.6, ohne Datenbank; läuft auch über npm run test:csv)
//
// (1) mostgewichtAusGespeichert(): gespeicherte Werte ohne Neuberechnung
// (2) mostgewichtAusFormular(): versteckte Felder der Komponente → beide Werte (Server Action)
// (3) mostgewichtSpalten(): Löschen = beide Spalten NULL
// (4) Zustand der Eingabe-Komponente (lib/wein/mostgewichtEingabe.ts): gekoppelte Felder,
//     Öffnen und Speichern ohne Änderung, Stufenwechsel beim Überschreiben eines ≈-Werts,
//     Grenzfall-Hinweis (±0,5 °Oe seit KAN-134), Leeren = gelöscht
// (5) Verdrahtung (Quelltext): Einstellungen-Action, Mandantenverwaltung und Onboarding (KAN-134),
//     Layout-Cache, AppShell, Komponente, Handbuch
//
// Auflösung der endungslosen Importe ('./mostgewicht', '../weinqualitaet'): ernte.aufloesung.mjs.

import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { register } from 'node:module'

register('./ernte.aufloesung.mjs', import.meta.url)

const { ausMessung, format, formatOechsle, GRENZ_BAND_OECHSLE } = await import('../../src/lib/wein/mostgewicht.ts')
const { mostgewichtAusGespeichert, mostgewichtAusFormular, mostgewichtSpalten } = await import('../../src/lib/wein/mostgewichtFormular.ts')
const E = await import('../../src/lib/wein/mostgewichtEingabe.ts')
const { eingabeStart, eingabeAendern, eingabeStufe, stufenwechsel, grenzfall, versteckteWerte, feldReihenfolge, feldText } = E

const quelle = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')

/** Formular, wie es die Komponente absendet (versteckte Felder) */
function formular(z, name = 'mg', altesFeld) {
  const fd = new FormData()
  const v = versteckteWerte(z)
  fd.set(`${name}_wert`, v.wert)
  fd.set(`${name}_einheit`, v.einheit)
  if (altesFeld) fd.set(altesFeld, v.kmw)
  return fd
}

/** Öffnen → ohne Änderung speichern → Werte, die die Action schreibt */
function oeffnenUndSpeichern(gespeichert, bevorzugt) {
  const r = mostgewichtAusFormular(formular(eingabeStart(gespeichert, bevorzugt)), 'mg')
  assert.equal(r.ok, true, JSON.stringify(gespeichert))
  return r.wert
}

function raster(von, bis, stellen) {
  const f = 10 ** stellen
  const werte = []
  for (let i = Math.round(von * f); i <= Math.round(bis * f); i++) werte.push(i / f)
  return werte
}

// ── (1) gespeicherte Werte ──────────────────────────────────────────────────

describe('mostgewichtAusGespeichert()', () => {
  test('beide Werte wie gespeichert, auch als Text aus der Datenbank', () => {
    assert.deepEqual(mostgewichtAusGespeichert({ kmw: 17.4, oechsle: 85.7, einheit: 'kmw' }), { kmw: 17.4, oechsle: 85.7, einheit: 'kmw' })
    assert.deepEqual(mostgewichtAusGespeichert({ kmw: '17.09', oechsle: '84.0', einheit: 'oechsle' }), { kmw: 17.09, oechsle: 84, einheit: 'oechsle' })
  })

  test('nichts neu rechnen: abweichender gespeicherter °Oe bleibt (Musterhof-Demo round(KMW × 4,8))', () => {
    assert.deepEqual(mostgewichtAusGespeichert({ kmw: 17, oechsle: 81.6, einheit: 'kmw' }), { kmw: 17, oechsle: 81.6, einheit: 'kmw' })
  })

  test('fehlender Wert aus dem Messwert, Einheit ohne Angabe: °KMW (Zeilen vor Migration A)', () => {
    assert.deepEqual(mostgewichtAusGespeichert({ kmw: 17.4 }), { kmw: 17.4, oechsle: 85.7, einheit: 'kmw' })
    assert.deepEqual(mostgewichtAusGespeichert({ kmw: 17.4, oechsle: null, einheit: null }), { kmw: 17.4, oechsle: 85.7, einheit: 'kmw' })
    assert.deepEqual(mostgewichtAusGespeichert({ oechsle: 84 }), { kmw: 17.09, oechsle: 84, einheit: 'oechsle' })
  })

  test('Einheit ohne Wert fällt auf die andere zurück (wie der Trigger)', () => {
    assert.deepEqual(mostgewichtAusGespeichert({ kmw: 17, oechsle: null, einheit: 'oechsle' }), { kmw: 17, oechsle: 83.5, einheit: 'kmw' })
    assert.deepEqual(mostgewichtAusGespeichert({ kmw: null, oechsle: 94.2, einheit: 'kmw' }), { kmw: 19, oechsle: 94.2, einheit: 'oechsle' })
  })

  test('ohne Mostgewicht → null', () => {
    for (const g of [null, undefined, {}, { kmw: null, oechsle: null, einheit: 'kmw' }, { kmw: '', oechsle: ' ' }, { kmw: 'abc' }]) {
      assert.equal(mostgewichtAusGespeichert(g), null, JSON.stringify(g))
    }
  })

  test('Altbestand außerhalb des Eingabebereichs wird trotzdem angezeigt', () => {
    const m = mostgewichtAusGespeichert({ kmw: 65 })
    assert.equal(m.kmw, 65)
    assert.equal(m.einheit, 'kmw')
    assert.ok(m.oechsle > 350)
  })
})

// ── (2) Formular → Server Action ────────────────────────────────────────────

describe('mostgewichtAusFormular()', () => {
  const fd = (felder) => { const f = new FormData(); for (const [k, v] of Object.entries(felder)) f.set(k, v); return f }

  test('°Oe gemessen: 84 → 84,0 °Oe, 17,09 °KMW, Einheit oechsle (Akzeptanzkriterium)', () => {
    const r = mostgewichtAusFormular(fd({ mg_wert: '84', mg_einheit: 'oechsle' }), 'mg')
    assert.deepEqual(r, { ok: true, wert: { kmw: 17.09, oechsle: 84, einheit: 'oechsle' }, uebermittelt: true })
    assert.equal(format(r.wert, 'oechsle'), '84,0 °Oe · ≈ 17,09 °KMW')
  })

  test('83,5 °Oe eingebbar (= 17,00 °KMW), 83,55 abgelehnt', () => {
    assert.deepEqual(mostgewichtAusFormular(fd({ mg_wert: '83,5', mg_einheit: 'oechsle' }), 'mg').wert, { kmw: 17, oechsle: 83.5, einheit: 'oechsle' })
    const r = mostgewichtAusFormular(fd({ mg_wert: '83,55', mg_einheit: 'oechsle' }), 'mg')
    assert.equal(r.ok, false)
    assert.match(r.fehler, /höchstens einer Nachkommastelle/)
  })

  test('°KMW gemessen: 17,4 → 85,7 °Oe', () => {
    assert.deepEqual(mostgewichtAusFormular(fd({ mg_wert: '17,4', mg_einheit: 'kmw' }), 'mg').wert, { kmw: 17.4, oechsle: 85.7, einheit: 'kmw' })
  })

  test('leer = gelöscht, fehlendes Feld = nicht übermittelt', () => {
    assert.deepEqual(mostgewichtAusFormular(fd({ mg_wert: '  ', mg_einheit: 'oechsle' }), 'mg'), { ok: true, wert: null, uebermittelt: true })
    assert.deepEqual(mostgewichtAusFormular(fd({ mg_wert: '', mg_einheit: 'x' }), 'mg'), { ok: true, wert: null, uebermittelt: true })
    assert.deepEqual(mostgewichtAusFormular(fd({ anderes: '1' }), 'mg'), { ok: true, wert: null, uebermittelt: false })
  })

  test('altes Feld als °KMW, solange das Formular noch nicht umgestellt ist', () => {
    assert.deepEqual(mostgewichtAusFormular(fd({ klosterneuburger: '17,4' }), 'mg', { altesFeld: 'klosterneuburger' }).wert, { kmw: 17.4, oechsle: 85.7, einheit: 'kmw' })
    assert.deepEqual(mostgewichtAusFormular(fd({ klosterneuburger: '' }), 'mg', { altesFeld: 'klosterneuburger' }), { ok: true, wert: null, uebermittelt: true })
    // neue Felder haben Vorrang vor dem alten
    const r = mostgewichtAusFormular(fd({ mg_wert: '84', mg_einheit: 'oechsle', klosterneuburger: '17.09' }), 'mg', { altesFeld: 'klosterneuburger' })
    assert.equal(r.wert.einheit, 'oechsle')
  })

  test('ungültig: Einheit fehlt, Bereich, Text, Datei – Fehler mit Bezeichnung', () => {
    const faelle = [
      [{ mg_wert: '84' }, /°KMW, °Oe oder °Bx/],
      [{ mg_wert: '84', mg_einheit: 'babo' }, /°KMW, °Oe oder °Bx/],
      [{ mg_wert: '61', mg_einheit: 'kmw' }, /zwischen 0 und 60 °KMW/],
      [{ mg_wert: '350,1', mg_einheit: 'oechsle' }, /zwischen 0 und 350 °Oe/],
      [{ mg_wert: '-3', mg_einheit: 'kmw' }, /nicht negativ/],
      [{ mg_wert: '17,4 KMW', mg_einheit: 'kmw' }, /als Zahl/],
      [{ mg_wert: '17,456', mg_einheit: 'kmw' }, /höchstens 2 Nachkommastellen/],
    ]
    for (const [felder, muster] of faelle) {
      const r = mostgewichtAusFormular(fd(felder), 'mg', { bezeichnung: 'GST 123/4' })
      assert.equal(r.ok, false, JSON.stringify(felder))
      assert.match(r.fehler, /^GST 123\/4: /)
      assert.match(r.fehler, muster, JSON.stringify(felder))
    }
    const f = new FormData()
    f.set('mg_wert', new Blob(['84']), 'x.txt')
    f.set('mg_einheit', 'oechsle')
    assert.equal(mostgewichtAusFormular(f, 'mg').ok, false)
  })
})

// ── (3) Spalten ─────────────────────────────────────────────────────────────

describe('mostgewichtSpalten()', () => {
  test('beide Werte und die Einheit, °KMW-Spalte je Tabelle', () => {
    assert.deepEqual(mostgewichtSpalten(ausMessung(84, 'oechsle'), 'klosterneuburger'), { klosterneuburger: 17.09, oechsle: 84, mostgewicht_einheit: 'oechsle' })
    assert.deepEqual(mostgewichtSpalten(ausMessung(17.4, 'kmw'), 'kmw_grad'), { kmw_grad: 17.4, oechsle: 85.7, mostgewicht_einheit: 'kmw' })
  })

  test('Löschen: beide Spalten NULL in einem Schreibvorgang, Einheit kmw (NOT NULL)', () => {
    assert.deepEqual(mostgewichtSpalten(null, 'kmw'), { kmw: null, oechsle: null, mostgewicht_einheit: 'kmw' })
  })
})

// ── (4) Eingabe-Komponente ──────────────────────────────────────────────────

describe('Eingabe: Start ohne Neuberechnung', () => {
  test('gespeicherter Messwert wie gespeichert, das andere Feld mit voller Genauigkeit', () => {
    const z = eingabeStart({ kmw: 16.99, oechsle: 83.5, einheit: 'kmw' }, 'oechsle')
    assert.equal(z.gemessen, 'kmw')
    assert.deepEqual(z.text, { kmw: '16,99', oechsle: '83,5', brix: '20,0' })   // Brix umgerechnet (KAN-488)
    assert.equal(z.bearbeitet, false)
    assert.deepEqual(eingabeStart({ kmw: 17.09, oechsle: 84, einheit: 'oechsle' }, 'kmw').text, { kmw: '17,09', oechsle: '84', brix: '20,1' })
    assert.deepEqual(eingabeStart({ kmw: 17.4, oechsle: 85.7, einheit: 'kmw' }, 'kmw').text, { kmw: '17,4', oechsle: '85,7', brix: '20,5' })
    assert.deepEqual(eingabeStart({ kmw: 17, oechsle: 83.5, einheit: 'kmw' }, 'kmw').text, { kmw: '17,0', oechsle: '83,5', brix: '20,0' })
    // abweichender gespeicherter °Oe wird gezeigt, nicht neu gerechnet
    assert.equal(eingabeStart({ kmw: 17, oechsle: 81.6, einheit: 'kmw' }, 'kmw').text.oechsle, '81,6')
  })

  test('ohne Wert: leere Felder, gemessen = bevorzugte Einheit, Reihenfolge bevorzugt zuerst', () => {
    const z = eingabeStart(null, 'oechsle')
    assert.deepEqual(z.text, { kmw: '', oechsle: '', brix: '' })
    assert.equal(z.gemessen, 'oechsle')
    assert.equal(z.wert, null)
    assert.deepEqual(versteckteWerte(z), { wert: '', einheit: 'oechsle', kmw: '' })
    assert.deepEqual(feldReihenfolge('oechsle'), ['oechsle', 'kmw', 'brix'])
    assert.deepEqual(feldReihenfolge('kmw'), ['kmw', 'oechsle', 'brix'])
    assert.deepEqual(feldReihenfolge('brix'), ['brix', 'kmw', 'oechsle'])
  })

  test('Öffnen und Speichern ohne Änderung ändert nichts (73 °Oe, 94,2 °Oe, 14,9 °KMW)', () => {
    for (const [wert, einheit] of [[73, 'oechsle'], [94.2, 'oechsle'], [14.9, 'kmw'], [83.5, 'oechsle'], [16.99, 'kmw']]) {
      const gespeichert = ausMessung(wert, einheit)
      for (const bevorzugt of ['kmw', 'oechsle']) {
        assert.deepEqual(oeffnenUndSpeichern(gespeichert, bevorzugt), gespeichert, `${wert} ${einheit}, bevorzugt ${bevorzugt}`)
      }
    }
    assert.equal(ausMessung(73, 'oechsle').kmw, 14.99)
  })

  test('Öffnen und Speichern ohne Änderung: ganzes Raster 50,0–250,0 °Oe und 10,00–40,00 °KMW', () => {
    for (const oe of raster(50, 250, 1)) {
      const g = ausMessung(oe, 'oechsle')
      assert.deepEqual(oeffnenUndSpeichern(g, 'kmw'), g, `${oe} °Oe`)
    }
    for (const k of raster(10, 40, 2)) {
      const g = ausMessung(k, 'kmw')
      assert.deepEqual(oeffnenUndSpeichern(g, 'oechsle'), g, `${k} °KMW`)
    }
  })

  test('altes Feld trägt beim Öffnen den gespeicherten °KMW', () => {
    const z = eingabeStart({ kmw: 17.09, oechsle: 84, einheit: 'oechsle' }, 'kmw')
    assert.equal(formular(z, 'mg', 'klosterneuburger').get('klosterneuburger'), '17.09')
  })
})

describe('Eingabe: gekoppelte Felder', () => {
  test('°Oe eingeben → °KMW umgerechnet, °Oe gemessen', () => {
    const z = eingabeAendern(eingabeStart(null, 'oechsle'), 'oechsle', '84')
    assert.deepEqual(z.wert, { kmw: 17.09, oechsle: 84, einheit: 'oechsle' })
    assert.deepEqual(z.text, { oechsle: '84', kmw: '17,09', brix: '20,1' })
    assert.equal(z.gemessen, 'oechsle')
    assert.deepEqual(versteckteWerte(z), { wert: '84', einheit: 'oechsle', kmw: '17.09' })
  })

  test('°KMW eingeben → ≈ °Oe mit einer Stelle', () => {
    const z = eingabeAendern(eingabeStart(null, 'kmw'), 'kmw', '17,4')
    assert.deepEqual(z.text, { kmw: '17,4', oechsle: '85,7', brix: '20,5' })
    assert.equal(feldText('oechsle', ausMessung(17.4, 'kmw')), '85,7')
    assert.equal(feldText('oechsle', ausMessung(17.8, 'kmw')), '87,8')
  })

  test('das zuletzt bearbeitete Feld ist gemessen – auch der überschriebene ≈-Wert', () => {
    let z = eingabeStart({ kmw: 17.4, oechsle: 85.7, einheit: 'kmw' }, 'kmw')
    z = eingabeAendern(z, 'oechsle', '86')
    assert.equal(z.gemessen, 'oechsle')
    assert.deepEqual(versteckteWerte(z), { wert: '86', einheit: 'oechsle', kmw: String(ausMessung(86, 'oechsle').kmw) })
    z = eingabeAendern(z, 'kmw', '17,5')
    assert.equal(z.gemessen, 'kmw')
    assert.equal(z.text.oechsle, feldText('oechsle', ausMessung(17.5, 'kmw')))
  })

  test('Leeren = gelöscht: beide Felder leer, Action setzt beide Spalten NULL (auch über das ≈-Feld)', () => {
    for (const feld of ['oechsle', 'kmw', 'brix']) {
      const z = eingabeAendern(eingabeStart({ kmw: 17.09, oechsle: 84, einheit: 'oechsle' }, 'kmw'), feld, '')
      assert.deepEqual(z.text, { kmw: '', oechsle: '', brix: '' })
      assert.equal(z.wert, null)
      assert.equal(z.fehler, null)
      const r = mostgewichtAusFormular(formular(z, 'mg', 'klosterneuburger'), 'mg')
      assert.deepEqual(r, { ok: true, wert: null, uebermittelt: true })
      assert.deepEqual(mostgewichtSpalten(r.wert, 'klosterneuburger'), { klosterneuburger: null, oechsle: null, mostgewicht_einheit: 'kmw' })
    }
  })

  test('ungültige Eingabe: Fehler, anderes Feld leer, die Action lehnt den Rohwert ab', () => {
    const z = eingabeAendern(eingabeStart(null, 'oechsle'), 'oechsle', '83,55')
    assert.equal(z.wert, null)
    assert.match(z.fehler, /höchstens einer Nachkommastelle/)
    assert.equal(z.text.kmw, '')
    assert.deepEqual(versteckteWerte(z), { wert: '83,55', einheit: 'oechsle', kmw: '' })
    assert.equal(mostgewichtAusFormular(formular(z), 'mg').ok, false)
    // Zwischenstand beim Tippen ist gültig
    assert.equal(eingabeAendern(eingabeStart(null, 'oechsle'), 'oechsle', '83,').wert.oechsle, 83)
  })
})

describe('Eingabe: Stufenwechsel und Grenzfall', () => {
  test('Überschriebenes ≈ 83,5 °Oe (aus 16,99 °KMW) zeigt Qualitätswein → Kabinett', () => {
    const start = eingabeStart({ kmw: 16.99, oechsle: 83.5, einheit: 'kmw' }, 'kmw')
    assert.equal(eingabeStufe(start), 'qualitaetswein')
    assert.equal(start.text.oechsle, '83,5')
    assert.equal(stufenwechsel(start), null)
    // Feld leeren und neu tippen, wie im Browser
    let z = start
    for (const t of ['', '8', '83', '83,', '83,5']) z = eingabeAendern(z, 'oechsle', t)
    assert.deepEqual(z.wert, { kmw: 17, oechsle: 83.5, einheit: 'oechsle' })
    assert.equal(eingabeStufe(z), 'kabinett')
    const w = stufenwechsel(z)
    assert.equal(w.von, 'qualitaetswein')
    assert.equal(w.nach, 'kabinett')
    assert.deepEqual(w.vorher, { kmw: 16.99, oechsle: 83.5, einheit: 'kmw' })
  })

  test('kein Stufenwechsel ohne Einheitenwechsel oder bei gleicher Stufe', () => {
    let z = eingabeStart({ kmw: 16.99, oechsle: 83.5, einheit: 'kmw' }, 'kmw')
    z = eingabeAendern(z, 'kmw', '17,0')           // Messwert selbst geändert
    assert.equal(stufenwechsel(z), null)
    z = eingabeStart({ kmw: 17.4, oechsle: 85.7, einheit: 'kmw' }, 'kmw')
    z = eingabeAendern(z, 'oechsle', '86')          // ≈-Wert überschrieben, Kabinett bleibt
    assert.equal(stufenwechsel(z), null)
    z = eingabeAendern(eingabeStart(null, 'kmw'), 'oechsle', '83,5')  // neu, ohne vorherigen Wert
    assert.equal(stufenwechsel(z), null)
  })

  test('Stufenwechsel bleibt beim Weitertippen im neuen Feld sichtbar', () => {
    let z = eingabeStart({ kmw: 18.99, oechsle: 94.1, einheit: 'kmw' }, 'kmw')
    assert.equal(eingabeStufe(z), 'kabinett')
    z = eingabeAendern(z, 'oechsle', '94,')
    z = eingabeAendern(z, 'oechsle', '94,2')
    assert.deepEqual(stufenwechsel(z), { von: 'kabinett', nach: 'spaetlese', vorher: { kmw: 18.99, oechsle: 94.1, einheit: 'kmw' } })
  })

  test('Grenzfall ±0,5 °Oe an den Stufenschwellen (KAN-134), Mostwäger-Hinweis ab Prädikatswein', () => {
    assert.deepEqual(grenzfall(ausMessung(83.5, 'oechsle')), { schwelleKmw: 17, schwelleOechsle: 83.5, stufe: 'kabinett', praedikatswein: false, bkiTabelle: true })
    assert.deepEqual(grenzfall(ausMessung(94.2, 'oechsle')), { schwelleKmw: 19, schwelleOechsle: 94.2, stufe: 'spaetlese', praedikatswein: true, bkiTabelle: true })
    assert.deepEqual(grenzfall(ausMessung(105, 'oechsle')), { schwelleKmw: 21, schwelleOechsle: 105, stufe: 'auslese', praedikatswein: true, bkiTabelle: true })
    assert.equal(grenzfall(ausMessung(156, 'oechsle')).stufe, 'trockenbeerenauslese')
    // Beispiele aus KAN-134: 83,0–84,0 °Oe um Kabinett, 16,9 °KMW (83,0 °Oe) ja, 16,8 (82,5) und 17,2 (84,6) nein
    for (const w of [83.0, 83.3, 83.5, 83.8, 84.0]) assert.equal(grenzfall(ausMessung(w, 'oechsle'))?.schwelleKmw, 17, `${w} °Oe`)
    assert.equal(grenzfall(ausMessung(82.9, 'oechsle')), null)
    assert.equal(grenzfall(ausMessung(84.1, 'oechsle')), null)
    assert.equal(grenzfall(ausMessung(16.9, 'kmw')).schwelleKmw, 17)
    assert.equal(grenzfall(ausMessung(16.8, 'kmw')), null)
    assert.equal(grenzfall(ausMessung(17.2, 'kmw')), null)
    assert.equal(grenzfall(ausMessung(16.79, 'kmw')), null)
    assert.equal(grenzfall(ausMessung(18.5, 'kmw')), null)
    assert.equal(grenzfall(null), null)
    assert.deepEqual([...E.STUFEN_SCHWELLEN_KMW], [14, 15, 17, 19, 21, 25, 30])
  })

  test('Grenzfall beim Tippen und beim Öffnen gespeicherter Werte', () => {
    let z = eingabeStart(null, 'oechsle')
    for (const t of ['8', '83', '83,']) z = eingabeAendern(z, 'oechsle', t)
    assert.equal(grenzfall(z.wert).schwelleKmw, 17)                   // „83,“ = 83,0 °Oe
    z = eingabeAendern(z, 'oechsle', '82,9')
    assert.equal(grenzfall(z.wert), null)
    // gespeichert in °KMW: der gespeicherte ≈-°Oe-Wert zählt nicht, nur die Formel aus °KMW
    assert.equal(grenzfall(eingabeStart({ kmw: 16.9, oechsle: 83.0, einheit: 'kmw' }, 'kmw').wert).schwelleKmw, 17)
    assert.equal(grenzfall(eingabeStart({ kmw: 16.8, oechsle: 82.5, einheit: 'kmw' }, 'kmw').wert), null)
    // gespeichert in °Oe: der Messwert
    assert.equal(grenzfall(eingabeStart({ kmw: 17.09, oechsle: 84.0, einheit: 'oechsle' }, 'kmw').wert).schwelleKmw, 17)
  })

  test('Grenzfall: Verweis auf die BKI-Tabelle nur für Schwellen darin (11,5–22,0 °KMW), bei 25/30 °KMW nur Formel', () => {
    assert.deepEqual(E.BKI_TABELLE_KMW, { von: 11.5, bis: 22 })
    const tabelle = E.STUFEN_SCHWELLEN_KMW.filter(s => grenzfall(ausMessung(s, 'kmw')).bkiTabelle)
    assert.deepEqual(tabelle, [14, 15, 17, 19, 21])
    // Beerenauslese und Trockenbeerenauslese: kein Tabellenverweis, aber Mostwäger-Bestätigung
    // 24,95 °KMW = 127,0 °Oe (Schwelle 127,3), 29,95 °KMW = 155,7 °Oe (Schwelle 156,0) – mit ±0,5 °Oe
    // liegt ein °KMW-Wert hier nur noch rund ±0,1 °KMW an der Schwelle
    for (const [m, s] of [[ausMessung(127.3, 'oechsle'), 25], [ausMessung(24.95, 'kmw'), 25], [ausMessung(156, 'oechsle'), 30], [ausMessung(29.95, 'kmw'), 30]]) {
      const g = grenzfall(m)
      assert.equal(g.schwelleKmw, s)
      assert.equal(g.bkiTabelle, false)
      assert.equal(g.praedikatswein, true)
    }
    assert.equal(grenzfall(ausMessung(67.9, 'oechsle')).bkiTabelle, true)     // Landwein 14 °KMW
    // Komponente: Tabellenverweis nur mit bkiTabelle, sonst die Formel
    const k = quelle('src/components/wein/MostgewichtEingabe.tsx')
    assert.match(k, /\{grenz\.bkiTabelle \? \(/)
    assert.match(k, /nach der Umrechnungsformel °Oe = °KMW × \(4,54 \+ 0,022 × °KMW\)/)
    assert.match(k, /grenz\.praedikatswein && <> Bei Prädikatswein zählt die Bestätigung der Mostwäger/)
  })

  test('Hinweistext und Handbuch nennen ±0,5 °Oe (KAN-134)', () => {
    assert.equal(formatOechsle(GRENZ_BAND_OECHSLE), '0,5')
    const k = quelle('src/components/wein/MostgewichtEingabe.tsx')
    assert.match(k, /höchstens \{formatOechsle\(GRENZ_BAND_OECHSLE\)\} °Oe entfernt/)
    assert.doesNotMatch(k, /GRENZ_BAND_KMW|°KMW entfernt|±0,2 °KMW/)
    const h = quelle('src/app/(dashboard)/hilfe/handbuch/page.tsx')
    const lese = h.slice(h.indexOf("titel: 'Lese erfassen'"), h.indexOf("titel: 'Lese erfassen'") + 3000)
    assert.match(lese, /höchstens 0,5 °Oe von einer Stufengrenze entfernt/)
    assert.match(lese, /BKI-Anreicherungstabelle/)
    assert.match(lese, /bei Prädikatswein zählt die Bestätigung der Mostwäger/)
    assert.doesNotMatch(h, /0,2 °KMW/)
  })

  test('Handbuch: BKI-Tabelle nur bis Auslese, Beerenauslese und TBA mit der Formel (wie der Hinweis)', () => {
    const { STUFEN_SCHWELLEN_KMW, BKI_TABELLE_KMW } = E
    const inTabelle = STUFEN_SCHWELLEN_KMW.filter(s => s >= BKI_TABELLE_KMW.von && s <= BKI_TABELLE_KMW.bis)
    const ausserhalb = STUFEN_SCHWELLEN_KMW.filter(s => !inTabelle.includes(s))
    assert.deepEqual([Math.max(...inTabelle), ausserhalb], [21, [25, 30]])
    // Grenzfall an der Beerenauslese-Schwelle (25 °KMW ≙ 127,3 °Oe): ohne Tabellenverweis
    const g = grenzfall(ausMessung(127.0, 'oechsle'))
    assert.equal(g.schwelleKmw, 25)
    assert.equal(g.bkiTabelle, false)
    const h = quelle('src/app/(dashboard)/hilfe/handbuch/page.tsx')
    const i = h.indexOf("titel: 'Lese erfassen'")
    const lese = h.slice(i, h.indexOf("' },", i))
    assert.ok(lese.includes(`bis Auslese (${Math.max(...inTabelle)} °KMW) mit Verweis auf die BKI-Anreicherungstabelle`), 'Tabellenbereich fehlt')
    assert.ok(lese.includes(`bei Beerenauslese und Trockenbeerenauslese (${ausserhalb.join(' bzw. ')} °KMW, nicht in der Tabelle) mit der Umrechnungsformel`), 'Formel-Fall fehlt')
    // Keine pauschale Ankündigung des Tabellenverweises mehr
    assert.doesNotMatch(lese, /Grenzfall-Hinweis mit Verweis auf die BKI-Anreicherungstabelle/)
  })
})

describe('Sammelerfassung: Grundstückszeile zu- und wieder aufklappen (Review 26.09.2026 III)', () => {
  const { ZEILE_OHNE_MOSTGEWICHT, zeileMostgewichtAendern } = E

  /** Tippen wie im Browser: Komponente (eingabeAendern) → onChange → Zeilenwerte */
  function tippen(z, zeile, einheit, texte) {
    for (const t of texte) {
      z = eingabeAendern(z, einheit, t)
      zeile = zeileMostgewichtAendern(zeile, z)
    }
    return { z, zeile }
  }

  test('17,4 → 17,456 (Fehler) → 17,45: der Fehler verschwindet, der gültige Wert zählt', () => {
    let { z, zeile } = tippen(eingabeStart(null, 'kmw'), ZEILE_OHNE_MOSTGEWICHT, 'kmw', ['1', '17', '17,', '17,4'])
    assert.deepEqual(zeile.wert, { kmw: 17.4, oechsle: 85.7, einheit: 'kmw' })
    assert.equal(zeile.fehler, null)
    ;({ z, zeile } = tippen(z, zeile, 'kmw', ['17,45', '17,456']))
    assert.match(zeile.fehler, /höchstens 2 Nachkommastellen/)
    assert.deepEqual(zeile.wert, ausMessung(17.45, 'kmw'))      // zuletzt gültiger Wert bleibt
    ;({ z, zeile } = tippen(z, zeile, 'kmw', ['17,45']))
    assert.equal(zeile.fehler, null)
    assert.deepEqual(zeile.wert, ausMessung(17.45, 'kmw'))
    ;({ z, zeile } = tippen(z, zeile, 'kmw', ['']))                                   // Leeren = gelöscht, kein Fehler
    assert.deepEqual([zeile.wert, zeile.fehler], [null, null])
  })

  test('Wiedereinblenden beginnt mit dem aktuellen Eingabezustand – gültig wie ungültig', () => {
    // gültig: gleiche Felder, Speichern ohne Änderung ergibt denselben Wert
    let { zeile } = tippen(eingabeStart(null, 'oechsle'), ZEILE_OHNE_MOSTGEWICHT, 'oechsle', ['8', '84'])
    let wieder = zeile.zustand                                  // anfangsZustand der neu eingeblendeten Komponente
    assert.deepEqual(wieder.text, { oechsle: '84', kmw: '17,09', brix: '20,1' })
    assert.deepEqual(mostgewichtAusFormular(formular(wieder), 'mg').wert, zeile.wert)
    // ungültig: Text und Fehler stehen wieder da (kein unsichtbarer, veralteter Fehler beim Absenden)
    ;({ zeile } = tippen(wieder, zeile, 'oechsle', ['84,05']))
    wieder = zeile.zustand
    assert.equal(wieder.text.oechsle, '84,05')
    assert.equal(wieder.fehler, zeile.fehler)
    assert.match(zeile.fehler, /höchstens einer Nachkommastelle/)
    assert.deepEqual(zeile.wert, { kmw: 17.09, oechsle: 84, einheit: 'oechsle' })   // zuletzt gültiger Wert
    // nach dem Aufklappen korrigiert: Fehler weg, neuer Wert
    ;({ zeile } = tippen(wieder, zeile, 'oechsle', ['84,5']))
    assert.equal(zeile.fehler, null)
    assert.deepEqual(zeile.wert, ausMessung(84.5, 'oechsle'))
    // Stufenwechsel-Vergleich überlebt das Zuklappen (vorher im Zustand)
    const s = tippen(eingabeStart({ kmw: 16.99, oechsle: 83.5, einheit: 'kmw' }, 'kmw'), ZEILE_OHNE_MOSTGEWICHT, 'oechsle', ['83,5'])
    assert.deepEqual(stufenwechsel(s.zeile.zustand), { von: 'qualitaetswein', nach: 'kabinett', vorher: { kmw: 16.99, oechsle: 83.5, einheit: 'kmw' } })
  })

  test('Komponente: anfangsZustand hat Vorrang vor startwert, onChange meldet den Zustand', () => {
    const k = quelle('src/components/wein/MostgewichtEingabe.tsx')
    assert.match(k, /useState<EingabeZustand>\(\(\) => anfangsZustand \?\? eingabeStart\(startwert, zuerst\)\)/)
    assert.match(k, /onChange\?\.\(neu\.wert, \{ fehler: neu\.fehler, zustand: neu \}\)/)
  })
})

// ── (5) Verdrahtung ─────────────────────────────────────────────────────────

describe('Verdrahtung (Quelltext)', () => {
  test('Einstellungen: eigene Action mit requireOwnTenant, Wertprüfung und Cache-Invalidierung', () => {
    const a = quelle('src/app/(dashboard)/betrieb/einstellungen/actions.ts')
    const fn = a.slice(a.indexOf('export async function saveKellerwirtschaftOwn'), a.indexOf('// ── bawb.at'))
    assert.match(fn, /await requireOwnTenant\(\)/)
    assert.match(fn, /istMostgewichtEinheit\(einheit\)/)
    assert.match(fn, /createSupabaseAdminClient\(\)/)
    assert.match(fn, /mostgewicht_einheit:\s*einheit/)
    assert.match(fn, /tenantKopfInvalidieren\(auth\.tenantId\)/)
    // requireOwnTenant: Seitenbetrieb und Schreibsperre vor canAdmin
    const r = a.slice(a.indexOf('async function requireOwnTenant'), a.indexOf('// ── Branding'))
    assert.ok(r.indexOf('seitenBetriebFehler') < r.indexOf('canAdmin'))
    assert.ok(r.indexOf('schreibSperreFehler') < r.indexOf('canAdmin'))
    const c = quelle('src/app/(dashboard)/betrieb/einstellungen/EinstellungenClient.tsx')
    assert.match(c, /saveKellerwirtschaftOwn\(fd\)/)
    assert.match(c, /name="mostgewicht_einheit"/)
  })

  test('Mandantenverwaltung (KAN-134): eigene Action nur für Super-Admin, .update() per Service-Role, Cache-Invalidierung', () => {
    const a = quelle('src/app/(dashboard)/admin/mandanten/[id]/actions.ts')
    const start = a.indexOf('export async function saveKellerwirtschaftAdmin')
    assert.ok(start > 0)
    const fn = a.slice(start, a.indexOf('\n}', start))
    assert.match(fn, /^export async function saveKellerwirtschaftAdmin\(tenantId: string, formData: FormData\) \{\r?\n  await assertSystemAdmin\(tenantId\)/)
    assert.match(fn, /istMostgewichtEinheit\(einheit\)/)
    assert.match(fn, /createSupabaseAdminClient\(\)/)
    assert.match(fn, /from\('tenant_einstellungen'\) as any\)\s*\.update\(\{ mostgewicht_einheit: einheit,/)
    assert.match(fn, /\.eq\('tenant_id', tenantId\)/)
    assert.doesNotMatch(fn, /\.upsert\(/)
    assert.match(fn, /count === 0/)
    assert.match(fn, /tenantKopfInvalidieren\(tenantId\)/)
    // Seite lädt den Wert, Tab Betrieb schreibt ihn, Checkliste zeigt ihn
    assert.match(quelle('src/app/(dashboard)/admin/mandanten/[id]/page.tsx'), /mostgewicht_einheit: s\?\.mostgewicht_einheit === 'oechsle' \|\| s\?\.mostgewicht_einheit === 'brix' \? s\.mostgewicht_einheit : 'kmw'/)
    const c = quelle('src/app/(dashboard)/admin/mandanten/[id]/MandantDetailClient.tsx')
    assert.match(c, /await saveKellerwirtschaftAdmin\(tenant\.id, fd\)/)
    assert.match(c, /name="mostgewicht_einheit"/)
    assert.match(c, /defaultChecked=\{settings\.mostgewicht_einheit === o\.value\}/)
    assert.match(c, /<BetriebTab tenant=\{tenant\} settings=\{settings\} \/>\s*<KellerwirtschaftAbschnitt tenant=\{tenant\} settings=\{settings\} \/>/)
    assert.match(c, /label=\{`Mostgewicht-Einheit: \$\{settings\.mostgewicht_einheit === 'oechsle'/)
    assert.match(c, /Tab Betrieb, Abschnitt „Kellerwirtschaft“/)
    assert.doesNotMatch(c, /lib\/auth\/roles/)   // server-only
  })

  test('Onboarding (KAN-134): Schritt „Mostgewicht-Einheit festlegen“ in „Betrieb konfigurieren“ mit Link', () => {
    const o = quelle('src/app/(dashboard)/admin/onboarding/page.tsx')
    const gruppe = o.slice(o.indexOf("gruppe: 'Betrieb konfigurieren'"), o.indexOf("gruppe: 'Grunddaten erfassen'"))
    assert.match(gruppe, /titel: 'Mostgewicht-Einheit festlegen'[^\n]*link: '\/admin\/mandanten'/)
    assert.match(gruppe, /Abschnitt „Kellerwirtschaft“/)
    assert.equal(o.match(/id: 'kw1'/g)?.length, 1)
  })

  test('Layout-Cache liest die Einheit, AppShell stellt sie bereit', () => {
    assert.match(quelle('src/lib/tenant/kopf.ts'), /KOPF_SPALTEN = '[^']*\bmostgewicht_einheit\b/)
    assert.match(quelle('src/app/(dashboard)/layout.tsx'), /mostgewichtEinheit=\{mostgewichtEinheit\}/)
    assert.match(quelle('src/components/layout/AppShell.tsx'), /<MostgewichtEinheitProvider einheit=\{mostgewichtEinheit\}>/)
  })

  test('Komponente: versteckte Felder <name>_wert, <name>_einheit und das alte Feld', () => {
    const k = quelle('src/components/wein/MostgewichtEingabe.tsx')
    assert.match(k, /name=\{`\$\{name\}_wert`\}/)
    assert.match(k, /name=\{`\$\{name\}_einheit`\}/)
    assert.match(k, /name=\{altesFeld\} value=\{versteckt\.kmw\}/)
    assert.match(k, /setCustomValidity/)
    assert.doesNotMatch(k, /lib\/auth\/roles/)   // server-only
  })
})

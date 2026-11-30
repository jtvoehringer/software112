// KAN-488 Teil 2 (30.11.2026): Brix in Eingabe, Anzeige und Einstellung.
// Die Eingabe hat drei gekoppelte Felder (°KMW, °Oe, °Bx), das zuletzt bearbeitete ist der Messwert. Die Anzeige
// bleibt bei zwei Werten: Brix zuerst, wenn in Brix gemessen wurde oder der Betrieb Brix bevorzugt, daneben °KMW.
// Geschrieben werden weiter °KMW, °Oe und die Einheit – die Brix-Spalte füllt der Abgleich-Trigger aus dem °Oe
// (Migration kan488b_brix_abgleich, DB-Test 99_brix).
//
// Aufruf:  npm run -s test:csv
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { register } from 'node:module'

// '@/'- und endungslose Importe der Quelldateien auflösen (wie mostgewicht-eingabe.test.mjs)
register('./ernte.aufloesung.mjs', import.meta.url)

const {
  EINHEIT_ZEICHEN, MOSTGEWICHT_EINHEITEN, anzeigeEinheiten, ausBrix, ausMessung, brixVon, format, imGrenzbereich, istMostgewichtEinheit,
  parseEingabe, wertText,
} = await import('../../src/lib/wein/mostgewicht.ts')
const {
  eingabeAendern, eingabeStart, eingabeStufe, feldReihenfolge, feldText, stufenwechsel, versteckteWerte,
} = await import('../../src/lib/wein/mostgewichtEingabe.ts')
const {
  messwertText, mostgewichtAusFormular, mostgewichtAusGespeichert, mostgewichtAusWert, mostgewichtSpalten,
} = await import('../../src/lib/wein/mostgewichtFormular.ts')
const { mostgewichtNeu, mostgewichtVon, mostgewichtZusammenfuehren, umzugRuecknahme, verschnittRuecknahme } = await import('../../src/lib/kellerbuch/mostgewichtKette.ts')

const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const quelle = p => readFileSync(path.join(WURZEL, p), 'utf8').replace(/\r\n/g, '\n')
function migration(name) {
  const dir = path.join(WURZEL, 'supabase', 'migrations')
  const datei = readdirSync(dir).find(d => d.endsWith(`_${name}.sql`))
  if (datei) return quelle(path.join('supabase', 'migrations', datei))
  const entwurf = path.join('supabase', 'entwurf', `${name}.sql`)
  assert.ok(existsSync(path.join(WURZEL, entwurf)), `Migration ${name} fehlt in supabase/migrations`)
  return quelle(entwurf)
}
function fd(felder) {
  const f = new FormData()
  for (const [k, v] of Object.entries(felder)) f.set(k, v)
  return f
}

describe('KAN-488 Teil 2: Brix ist die dritte Einheit des Rechenkerns', () => {
  test('Einheit bekannt, Zeichen °Bx; ausMessung und parseEingabe rechnen wie ausBrix/parseBrix', () => {
    assert.deepEqual([...MOSTGEWICHT_EINHEITEN], ['kmw', 'oechsle', 'brix'])
    assert.equal(EINHEIT_ZEICHEN.brix, '°Bx')
    assert.equal(istMostgewichtEinheit('brix'), true)
    assert.equal(istMostgewichtEinheit('babo'), false)
    assert.deepEqual(ausMessung(20, 'brix'), { kmw: 17.28, oechsle: 85, einheit: 'brix', brix: 20 })
    assert.deepEqual(ausMessung(20.14, 'brix'), { kmw: 17.36, oechsle: 85.4, einheit: 'brix', brix: 20.1 })
    assert.equal(ausMessung(null, 'brix'), null)
    assert.throws(() => ausMessung(80.1, 'brix'), RangeError)
    assert.deepEqual(parseEingabe('20,5', 'brix'), { ok: true, wert: 20.5 })
    assert.match(parseEingabe('20,55', 'brix').fehler, /höchstens einer Nachkommastelle/)
    assert.match(parseEingabe('81', 'brix').fehler, /zwischen 0 und 80 °Bx/)
    // °KMW- und °Oe-Messungen tragen keinen Brix-Messwert
    assert.equal('brix' in ausMessung(17.4, 'kmw'), false)
    assert.equal('brix' in ausMessung(84, 'oechsle'), false)
  })
  test('brixVon: Messwert, sonst aus °Oe umgerechnet – auch ohne mitgeführten Messwert exakt', () => {
    assert.equal(brixVon(ausMessung(20.5, 'brix')), 20.5)
    assert.equal(brixVon({ kmw: 17.28, oechsle: 85, einheit: 'brix' }), 20)       // nur °KMW, °Oe, Einheit geladen
    assert.equal(brixVon(ausMessung(17.4, 'kmw')), 20.2)                          // 85,7 °Oe ÷ 4,25
    for (let t = 0; t <= 800; t++) {
      const m = ausMessung(t / 10, 'brix')
      assert.equal(brixVon({ kmw: m.kmw, oechsle: m.oechsle, einheit: 'brix' }), t / 10, String(t / 10))
    }
  })
  test('die Stufe und der Grenzfall hängen an °KMW bzw. °Oe wie bei einer Öchsle-Messung', () => {
    // 19,6 °Bx = 83,3 °Oe = 16,96 °KMW; 19,7 °Bx = 83,7 °Oe = 17,04 °KMW (Kabinett ab 17)
    assert.equal(ausMessung(19.6, 'brix').kmw, ausMessung(ausBrix(19.6).oechsle, 'oechsle').kmw)
    assert.equal(imGrenzbereich(ausMessung(19.6, 'brix'), [17]), 17)
    assert.equal(imGrenzbereich(ausMessung(19.7, 'brix'), [17]), 17)
    assert.equal(imGrenzbereich(ausMessung(20, 'brix'), [17]), null)              // 85,0 °Oe: 1,5 °Oe über der Schwelle
  })
})

describe('KAN-488 Teil 2: Anzeige – weiterhin zwei Werte', () => {
  const inBrix = ausMessung(20, 'brix')
  const inKmw = ausMessung(17.4, 'kmw')
  const inOe = ausMessung(84, 'oechsle')
  test('Brix zuerst, wenn in Brix gemessen oder vom Betrieb bevorzugt; der zweite Wert ist dann °KMW', () => {
    for (const bev of [undefined, null, 'kmw', 'oechsle', 'brix']) assert.deepEqual(anzeigeEinheiten(inBrix, bev), ['brix', 'kmw'], String(bev))
    assert.deepEqual(anzeigeEinheiten(inKmw, 'brix'), ['brix', 'kmw'])
    assert.deepEqual(anzeigeEinheiten(inOe, 'brix'), ['brix', 'kmw'])
    assert.equal(format(inBrix), '20,0 °Bx · ≈ 17,28 °KMW')
    assert.equal(format(inBrix, 'kmw'), '20,0 °Bx · ≈ 17,28 °KMW')
    assert.equal(format(inBrix, 'oechsle', { kmwStellen: 1 }), '20,0 °Bx · ≈ 17,2 °KMW')
    assert.equal(format(inKmw, 'brix'), '≈ 20,2 °Bx · 17,4 °KMW')
    assert.equal(format(inOe, 'brix'), '≈ 19,8 °Bx · ≈ 17,09 °KMW')
  })
  test('ohne Brix bleibt alles wie bisher', () => {
    assert.deepEqual(anzeigeEinheiten(inKmw), ['kmw', 'oechsle'])
    assert.deepEqual(anzeigeEinheiten(inKmw, 'oechsle'), ['oechsle', 'kmw'])
    assert.deepEqual(anzeigeEinheiten(inOe), ['oechsle', 'kmw'])
    assert.equal(format(inKmw), '17,4 °KMW · ≈ 85,7 °Oe')
    assert.equal(format(inOe), '84,0 °Oe · ≈ 17,09 °KMW')
    assert.equal(format(inOe, 'kmw'), '≈ 17,09 °KMW · 84,0 °Oe')
    assert.equal(format(null, 'brix'), '')
  })
  test('wertText je Einheit', () => {
    assert.equal(wertText(inBrix, 'brix'), '20,0 °Bx')
    assert.equal(wertText(inBrix, 'oechsle'), '85,0 °Oe')
    assert.equal(wertText(inBrix, 'kmw'), '17,28 °KMW')
    assert.equal(wertText(inBrix, 'kmw', 1), '17,2 °KMW')
  })
  test('MostgewichtAnzeige nimmt die Einheiten aus anzeigeEinheiten()', () => {
    const c = quelle('src/components/wein/MostgewichtAnzeige.tsx')
    assert.match(c, /anzeigeEinheiten\(m, zuerst\)\s*\.slice\(0, nurBevorzugt \? 1 : 2\)/)
    assert.match(c, /wertText\(m, einheit, kmwStellen\)/)
    assert.match(c, /umgerechnet: einheit !== m\.einheit/)
  })
})

describe('KAN-488 Teil 2: Eingabe mit drei gekoppelten Feldern', () => {
  test('Brix eingeben → °Oe und °KMW umgerechnet, Brix gemessen', () => {
    const z = eingabeAendern(eingabeStart(null, 'kmw'), 'brix', '20')
    assert.deepEqual(z.wert, { kmw: 17.28, oechsle: 85, einheit: 'brix', brix: 20 })
    assert.deepEqual(z.text, { kmw: '17,28', oechsle: '85,0', brix: '20' })
    assert.equal(z.gemessen, 'brix')
    assert.equal(eingabeStufe(z), eingabeStufe(eingabeAendern(eingabeStart(null, 'kmw'), 'kmw', '17,28')))
    assert.deepEqual(versteckteWerte(z), { wert: '20', einheit: 'brix', kmw: '17.28' })
    // die Action liest genau das und rechnet selbst
    const r = mostgewichtAusFormular(fd({ mg_wert: '20', mg_einheit: 'brix' }), 'mg')
    assert.deepEqual(r, { ok: true, wert: { kmw: 17.28, oechsle: 85, einheit: 'brix', brix: 20 }, uebermittelt: true })
  })
  test('ungültige Brix-Eingabe: Fehler am Feld, die anderen Felder leer', () => {
    const z = eingabeAendern(eingabeStart(null, 'brix'), 'brix', '80,1')
    assert.equal(z.wert, null)
    assert.match(z.fehler, /zwischen 0 und 80 °Bx/)
    assert.deepEqual(z.text, { kmw: '', oechsle: '', brix: '80,1' })
    assert.match(mostgewichtAusFormular(fd({ mg_wert: '80,1', mg_einheit: 'brix' }), 'mg', { bezeichnung: 'GST 7' }).fehler, /^GST 7: .*80 °Bx/)
  })
  test('Öffnen ohne Neuberechnung: gespeicherte Brix-Messung, auch wenn nur °KMW, °Oe und Einheit geladen sind', () => {
    for (const g of [{ kmw: 17.36, oechsle: 85.4, einheit: 'brix', brix: 20.1 }, { kmw: '17.36', oechsle: '85.4', einheit: 'brix' }]) {
      const z = eingabeStart(g, 'kmw')
      assert.equal(z.gemessen, 'brix')
      assert.deepEqual(z.text, { kmw: '17,36', oechsle: '85,4', brix: '20,1' })
      // Speichern ohne Änderung ergibt dieselben Spalten
      const v = versteckteWerte(z)
      const wieder = mostgewichtAusFormular(fd({ mg_wert: v.wert, mg_einheit: v.einheit }), 'mg').wert
      assert.deepEqual(mostgewichtSpalten(wieder, 'kmw'), { kmw: 17.36, oechsle: 85.4, mostgewicht_einheit: 'brix' })
    }
    assert.equal(feldText('brix', ausMessung(20, 'brix')), '20')          // gemessen: ohne „,0“
    assert.equal(feldText('brix', ausMessung(17.4, 'kmw')), '20,2')       // umgerechnet: eine Stelle
    assert.equal(feldText('brix', ausMessung(85, 'oechsle')), '20,0')
  })
  test('ein ≈-Brix überschreiben macht Brix zum Messwert – mit Stufenwechsel, wenn sich °KMW dadurch ändert', () => {
    // 17,00 °KMW ≈ 83,5 °Oe ≈ 19,6 °Bx; gemessene 19,6 °Bx = 83,3 °Oe = 16,96 °KMW: Kabinett → Qualitätswein
    const start = eingabeStart({ kmw: 17, oechsle: 83.5, einheit: 'kmw' }, 'kmw')
    assert.equal(start.text.brix, '19,6')
    const z = eingabeAendern(start, 'brix', '19,6')
    assert.equal(z.wert.kmw, 16.96)
    const w = stufenwechsel(z)
    assert.ok(w, 'Stufenwechsel erwartet')
    assert.notEqual(w.von, w.nach)
    assert.equal(w.vorher.einheit, 'kmw')
  })
  test('Reihenfolge der Felder: bevorzugte Einheit zuerst', () => {
    assert.deepEqual(feldReihenfolge('brix'), ['brix', 'kmw', 'oechsle'])
    assert.deepEqual(feldReihenfolge('kmw'), ['kmw', 'oechsle', 'brix'])
    const c = quelle('src/components/wein/MostgewichtEingabe.tsx')
    assert.match(c, /const refs = \{ kmw: kmwRef, oechsle: oeRef, brix: bxRef \}/)
    assert.match(c, /bxRef\.current\?\.setCustomValidity\(zustand\.gemessen === 'brix' && zustand\.fehler \? zustand\.fehler : ''\)/)
    assert.match(c, /brix: '20,5'/)
  })
})

describe('KAN-488 Teil 2: Schreiben und Lesen', () => {
  test('JSON-Wege (Sammelerfassung, Verkauf): Messwert und Einheit', () => {
    const r = mostgewichtAusWert('20,5', 'brix')
    assert.deepEqual(r, { ok: true, wert: { kmw: 17.68, oechsle: 87.1, einheit: 'brix', brix: 20.5 } })
    assert.equal(messwertText(r.wert), '20.5')
    assert.deepEqual(mostgewichtAusWert(messwertText(r.wert), 'brix'), r)
    assert.equal(messwertText({ kmw: 17.28, oechsle: 85, einheit: 'brix' }), '20')
  })
  test('mostgewichtSpalten schreibt °KMW, °Oe und die Einheit – die Brix-Spalte gehört dem Trigger', () => {
    assert.deepEqual(mostgewichtSpalten(ausMessung(20, 'brix'), 'kmw_grad'), { kmw_grad: 17.28, oechsle: 85, mostgewicht_einheit: 'brix' })
    assert.deepEqual(mostgewichtSpalten(null, 'kmw'), { kmw: null, oechsle: null, mostgewicht_einheit: 'kmw' })
    const sql = migration('kan488b_brix_abgleich')
    assert.ok(sql.includes("IF TG_OP = 'UPDATE' AND v_einheit = 'brix' AND v_sp_bx IS NOT NULL AND NOT v_bx_neu AND v_oe_neu AND v_oe IS NOT NULL THEN\n    v_bx := public.s112_brix_aus_oechsle(v_oe);"))
    assert.doesNotMatch(sql, /SECURITY DEFINER/)
    assert.doesNotMatch(sql.replace(/^\s*--.*$/gm, ''), /\b(ALTER TABLE|CREATE TRIGGER|UPDATE public\.)/, 'nur die Funktion, keine Daten')
  })
  test('mostgewichtAusGespeichert: Einheit brix bleibt, Altwerte außerhalb des Bereichs fallen auf °Oe/°KMW zurück', () => {
    assert.deepEqual(mostgewichtAusGespeichert({ kmw: 17.28, oechsle: 85, einheit: 'brix' }), { kmw: 17.28, oechsle: 85, einheit: 'brix', brix: 20 })
    assert.deepEqual(mostgewichtAusGespeichert({ brix: 20, einheit: 'brix' }), { kmw: 17.28, oechsle: 85, einheit: 'brix', brix: 20 })
    assert.equal(mostgewichtAusGespeichert({ kmw: 59.78, oechsle: 350, einheit: 'brix' }).einheit, 'kmw')   // 82,4 °Bx gibt es nicht
    assert.equal(mostgewichtAusGespeichert({ kmw: 17, einheit: 'brix' }).einheit, 'kmw')
    assert.equal(mostgewichtAusGespeichert({ einheit: 'brix' }), null)
  })
  test('Kellerkette: eine in Brix gemessene Charge bleibt beim Umzug in Brix, Mischungen sind °KMW', () => {
    const bx = { kmw: 17.28, oechsle: 85, mostgewicht_einheit: 'brix' }
    assert.deepEqual(mostgewichtVon(bx), bx)
    assert.deepEqual(mostgewichtNeu([{ liter: 500, charge: bx }]).spalten, bx)
    const gemischt = mostgewichtNeu([{ liter: 500, charge: bx }, { liter: 500, charge: { kmw: 19, oechsle: 94.2, mostgewicht_einheit: 'kmw' } }])
    assert.equal(gemischt.spalten.mostgewicht_einheit, 'kmw')
    assert.equal(gemischt.spalten.kmw, 18.14)
    const z = mostgewichtZusammenfuehren(bx, 500, [{ liter: 500, charge: { kmw: 19, oechsle: 94.2, mostgewicht_einheit: 'kmw' } }])
    assert.equal(z.vorher.mostgewicht_einheit, 'brix')
    // Storno gibt die Brix-Messung aus der Momentaufnahme zurück
    assert.deepEqual(umzugRuecknahme(
      { kmw_vorher: 17.28, oechsle_vorher: 85, mostgewicht_einheit_vorher: 'brix', kmw_nachher: 18.14, oechsle_nachher: 89.6, mostgewicht_einheit_nachher: 'kmw' },
      { kmw: 18.14, oechsle: 89.6, mostgewicht_einheit: 'kmw' }), bx)
    assert.deepEqual(verschnittRuecknahme({ ziel_kmw_vorher: 17.28, ziel_oechsle_vorher: 85, ziel_mostgewicht_einheit_vorher: 'brix' }), bx)
  })
})

describe('KAN-488 Teil 2: bevorzugte Einheit Brix', () => {
  test('Mein Betrieb und Mandantenverwaltung bieten °Bx an, die Actions nehmen sie an', () => {
    for (const p of ['src/app/(dashboard)/betrieb/einstellungen/EinstellungenClient.tsx', 'src/app/(dashboard)/admin/mandanten/[id]/MandantDetailClient.tsx']) {
      assert.match(quelle(p), /\{ value: 'brix',\s+label: '°Bx \(Brix\)'/, p)
    }
    for (const p of ['src/app/(dashboard)/betrieb/einstellungen/actions.ts', 'src/app/(dashboard)/admin/mandanten/[id]/actions.ts']) {
      const s = quelle(p)
      assert.match(s, /if \(!istMostgewichtEinheit\(einheit\)\)/, p)
      assert.match(s, /Bitte wähle °KMW, °Oe oder °Bx als bevorzugte Einheit\./, p)
    }
    for (const p of ['src/app/(dashboard)/betrieb/einstellungen/page.tsx', 'src/app/(dashboard)/admin/mandanten/[id]/page.tsx']) {
      assert.match(quelle(p), /s\?\.mostgewicht_einheit === 'brix' \? s\.mostgewicht_einheit : 'kmw'/, p)
    }
  })
  test('der Betriebskopf reicht Brix an Formulare und Listen weiter; Unbekanntes bleibt °KMW', () => {
    const k = quelle('src/lib/tenant/kopf.ts')
    assert.match(k, /const e = kopf\.einstellungen\?\.mostgewicht_einheit\n\s+return e === 'oechsle' \|\| e === 'brix' \? e : 'kmw'/)
    assert.match(quelle('src/app/(dashboard)/admin/onboarding/page.tsx'), /°KMW \(Standard\), °Oe \(Öchsle\) oder °Bx \(Brix\)/)
  })
})

// KAN-492 Teil 1 (11.12.2026) – Verpackung je Packstoff an der Füllung (Glas, Verschluss, Etikett), Kartongewichte
// und ARA-Lizenz in den Betriebseinstellungen, Meldevermerk am Exportauftrag. Grundlage für die exportierten
// Verpackungsmengen (ARA-Rückverrechnung); Rechenkern und Liste folgen in Teil 2 und 3.
//
// Aufruf:  npm run -s test:csv   (alle scripts/tests/*.test.mjs)

import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { hooksRegistrieren, laden, nurMitHooks } from './buchung-attrappe.mjs'

hooksRegistrieren()
const quelle = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const v = () => laden('lib/handel/verpackung.ts')

/** Migration: Entwurf, nach dem Einspielen die Datei mit Remote-Version */
function migration(name) {
  const entwurf = `supabase/entwurf/${name}.sql`
  if (existsSync(new URL(`../../${entwurf}`, import.meta.url))) return quelle(entwurf)
  const datei = readdirSync(new URL('../../supabase/migrations/', import.meta.url)).find(d => d.endsWith(`_${name}.sql`))
  assert.ok(datei, `Migration ${name} weder als Entwurf noch in supabase/migrations`)
  return quelle(`supabase/migrations/${datei}`)
}

describe('KAN-492: Verpackungsangaben der Füllung lesen und prüfen', nurMitHooks, () => {
  test('alles leer → alle vier Spalten null, kein Fehler', async () => {
    const { verpackungLesen } = await v()
    assert.deepEqual(verpackungLesen({}, null), { werte: { glas_g: null, verschluss_material: null, verschluss_g: null, etikett_g: null }, fehler: null })
    assert.deepEqual(verpackungLesen({ glas_g: '', verschluss_material: '', verschluss_g: ' ', etikett_g: null }, 500).fehler, null)
  })
  test('Abnahmefall: Naturkork 5 g, Etikett 2 g, Glas 490 g bei 500 g Leergewicht', async () => {
    const { verpackungLesen } = await v()
    assert.deepEqual(verpackungLesen({ glas_g: '490', verschluss_material: 'kork', verschluss_g: '5', etikett_g: '2' }, 500),
      { werte: { glas_g: 490, verschluss_material: 'kork', verschluss_g: 5, etikett_g: 2 }, fehler: null })
  })
  test('Dezimalkomma und Dezimalpunkt werden gelesen', async () => {
    const { verpackungLesen } = await v()
    const e = verpackungLesen({ verschluss_material: 'aluminium', verschluss_g: '4,5', etikett_g: '1.8' }, null)
    assert.deepEqual([e.werte.verschluss_g, e.werte.etikett_g], [4.5, 1.8])
  })
  test('Summe über dem Leergewicht wird abgelehnt – genau das Leergewicht ist erlaubt', async () => {
    const { verpackungLesen } = await v()
    assert.match(verpackungLesen({ glas_g: '495', verschluss_material: 'kork', verschluss_g: '5', etikett_g: '2' }, 500).fehler, /wiegen zusammen 502 g – mehr als das Leergewicht der Flasche \(500 g\)/)
    assert.equal(verpackungLesen({ glas_g: '493', verschluss_material: 'kork', verschluss_g: '5', etikett_g: '2' }, 500).fehler, null)
    // ohne Leergewicht gibt es keine Obergrenze der Summe
    assert.equal(verpackungLesen({ glas_g: '900' }, null).fehler, null)
  })
  test('Verschluss: Material und Gewicht nur gemeinsam, Material aus der Liste', async () => {
    const { verpackungLesen, VERSCHLUSS_MATERIALIEN, VERSCHLUSS_NAME } = await v()
    assert.match(verpackungLesen({ verschluss_material: 'kork' }, null).fehler, /Material und Gewicht gemeinsam/)
    assert.match(verpackungLesen({ verschluss_g: '5' }, null).fehler, /Material und Gewicht gemeinsam/)
    assert.match(verpackungLesen({ verschluss_material: 'holz', verschluss_g: '5' }, null).fehler, /gültiges Material/)
    assert.deepEqual([...VERSCHLUSS_MATERIALIEN], ['kork', 'aluminium', 'kunststoff', 'glas'])
    for (const m of VERSCHLUSS_MATERIALIEN) assert.ok(VERSCHLUSS_NAME[m], m)
  })
  test('Grenzen wie die CHECKs: Glas bis 5.000 g, Verschluss und Etikett bis 500 g, nie 0 oder negativ', async () => {
    const { verpackungLesen } = await v()
    assert.match(verpackungLesen({ glas_g: '0' }, null).fehler, /Glasgewicht.*über 0 und höchstens 5\.000 g/)
    assert.match(verpackungLesen({ glas_g: '5001' }, null).fehler, /höchstens 5\.000 g/)
    assert.equal(verpackungLesen({ glas_g: '5000' }, null).fehler, null)
    assert.match(verpackungLesen({ verschluss_material: 'kork', verschluss_g: '501' }, null).fehler, /Verschlusses.*höchstens 500 g/)
    assert.match(verpackungLesen({ etikett_g: '500,1' }, null).fehler, /Etiketten.*höchstens 500 g/)
    assert.match(verpackungLesen({ etikett_g: '-2' }, null).fehler, /keine gültige Zahl/)
    assert.match(verpackungLesen({ glas_g: 'schwer' }, null).fehler, /keine gültige Zahl/)
  })
  test('Vorschlag für das Glas: Leergewicht − Verschluss − Etikett, ohne Leergewicht keiner', async () => {
    const { glasVorschlag, grammText } = await v()
    assert.equal(glasVorschlag('500', '5', '2'), 493)
    assert.equal(glasVorschlag('500', '5,5', ''), 494.5)
    assert.equal(glasVorschlag('500', '', ''), 500)
    assert.equal(glasVorschlag('', '5', '2'), null)
    assert.equal(glasVorschlag('5', '5', '2'), null)
    assert.equal(glasVorschlag('500', 'x', '2'), null)
    // binär wäre 455,3 − 5,1 − 0,2 = 449,99999999999994
    assert.equal(glasVorschlag('455,3', '5,1', '0,2'), 450)
    assert.equal(grammText(494.5), '494,5')
    assert.equal(grammText(493), '493')
  })
  test('Betrieb: Kartongewicht und Lizenzart', async () => {
    const { kartonGewichtLesen, istAraLizenz, ARA_LIZENZEN, ARA_LIZENZ_NAME } = await v()
    assert.deepEqual(kartonGewichtLesen('', '6er'), { wert: null, fehler: null })
    assert.deepEqual(kartonGewichtLesen('300', '6er'), { wert: 300, fehler: null })
    assert.deepEqual(kartonGewichtLesen('312,5', '6er'), { wert: 312.5, fehler: null })
    assert.match(kartonGewichtLesen('0', 'Das Gewicht des 6er-Kartons').fehler, /6er-Kartons muss über 0 und höchstens 5\.000 g/)
    assert.match(kartonGewichtLesen('5001', 'Das Gewicht des 12er-Kartons').fehler, /12er-Kartons/)
    assert.deepEqual([...ARA_LIZENZEN], ['eigen', 'lieferant'])
    assert.ok(istAraLizenz('eigen') && istAraLizenz('lieferant') && !istAraLizenz('') && !istAraLizenz('keine'))
    for (const l of ARA_LIZENZEN) assert.ok(ARA_LIZENZ_NAME[l], l)
  })
})

describe('KAN-492: Verdrahtung in Formularen, Actions und Migrationen', () => {
  test('Füllung anlegen und ändern lesen die Felder über verpackungLesen; Ändern nur, wenn das Formular sie schickt', () => {
    const a = quelle('src/app/(dashboard)/weinhandel/actions.ts')
    assert.equal(a.split('verpackungLesen({').length - 1, 2)
    assert.match(a, /\.\.\.verpackung\.werte,\s+\/\/ KAN-492/)
    assert.match(a, /const mitVerpackung = formData\.has\('glas_g'\)/)
    // Summe gegen das Leergewicht, das nach dem Speichern gilt
    assert.match(a, /mitLeergewicht \? leergewichtNeu : zahlWert\(alt\.leergewicht_g\)/)
    assert.match(a, /\.select\('weinausbau_id, datum, pruefnummer, dac_antrag_id, storniert_am, leergewicht_g'\)/)
    assert.match(a, /\.\.\.\(verpackung\?\.werte \?\? \{\}\),/)
    for (const s of ['glas_g', 'verschluss_material', 'verschluss_g', 'etikett_g']) assert.match(a, new RegExp(`${s}: '`), `Feldname für die Sperrmeldung: ${s}`)
  })
  test('beide Füllungsformulare zeigen die Felder; die Namen entsprechen den Spalten', () => {
    assert.match(quelle('src/app/(dashboard)/weinhandel/fuellungen/neu/FuellungFormClient.tsx'), /<VerpackungFelder inputCls=\{inputCls\} labelCls=\{labelCls\} \/>/)
    assert.match(quelle('src/app/(dashboard)/weinhandel/fuellungen/[id]/edit/page.tsx'),
      /vorgabe=\{\{ glas_g: f\.glas_g, verschluss_material: f\.verschluss_material, verschluss_g: f\.verschluss_g, etikett_g: f\.etikett_g \}\}/)
    const k = quelle('src/components/wein/VerpackungFelder.tsx')
    for (const s of ['glas_g', 'verschluss_material', 'verschluss_g', 'etikett_g']) assert.match(k, new RegExp(`name="${s}"`), s)
    assert.match(k, /namedItem\('leergewicht_g'\)/)
  })
  test('Betriebseinstellungen: prüfen, per Service-Role speichern, laden und anzeigen', () => {
    const a = quelle('src/app/(dashboard)/betrieb/einstellungen/actions.ts')
    assert.match(a, /if \(araLizenzRoh && !istAraLizenz\(araLizenzRoh\)\) return \{ error:/)
    assert.match(a, /ara_lizenz:\s+araLizenzRoh \|\| null,\n\s+karton_6_g:\s+karton6\.wert,\n\s+karton_12_g:\s+karton12\.wert,/)
    const p = quelle('src/app/(dashboard)/betrieb/einstellungen/page.tsx')
    assert.match(p, /export_flaschen_je_karton, ara_lizenz, karton_6_g, karton_12_g,/)
    const c = quelle('src/app/(dashboard)/betrieb/einstellungen/EinstellungenClient.tsx')
    for (const s of ['ara_lizenz', 'karton_6_g', 'karton_12_g']) assert.match(c, new RegExp(`name="${s}"`), s)
  })
  test('Migration A: Spalten mit CHECKs, Positivliste, RPC, Grund-Pflicht und Protokoll', () => {
    const m = migration('kan492a_verpackung_fuellung')
    for (const c of ['fuellungen_glas_chk', 'fuellungen_verschluss_material_chk', 'fuellungen_verschluss_chk', 'fuellungen_etikett_chk',
      'fuellungen_verschluss_paar_chk', 'fuellungen_verpackung_summe_chk']) assert.ok(m.includes(`CONSTRAINT ${c}`), c)
    assert.match(m, /verschluss_material IN \('kork', 'aluminium', 'kunststoff', 'glas'\)/)
    assert.match(m, /'name,vk_preis_brutto,einstandspreis,mwst_pct,zolltarifnummer,notizen,aktiv,leergewicht_g,glas_g,verschluss_material,verschluss_g,etikett_g,aktualisiert_am,/)
    // RPC, Grund-Pflicht (Funktion und Trigger) und Protokoll kennen alle vier Spalten
    assert.equal(m.split("'leergewicht_g', 'glas_g', 'verschluss_material', 'verschluss_g', 'etikett_g'").length - 1, 3)
    assert.match(m, /zolltarifnummer, notizen, aktiv, leergewicht_g,\n\s+glas_g, verschluss_material, verschluss_g, etikett_g ON public\.fuellungen\n\s+FOR EACH ROW EXECUTE FUNCTION public\.s112_fuellung_grund_pflicht\(\)/)
    assert.match(m, /REVOKE EXECUTE ON FUNCTION public\.s112_fuellung_aendern\(uuid, uuid, jsonb, text\) FROM PUBLIC, anon;/)
    assert.match(m, /PERFORM public\.pruefe_tenant_zugriff\(p_tenant_id, ARRAY\['system_admin', 'tenant_admin', 'winzer'\]\);\n\s+PERFORM public\.s112_pruefe_abo_schreibsperre\(p_tenant_id\);/)
    assert.match(m, /HINT = 'verpackung_summe'/)
  })
  test('die Grenzen der App sind die der Datenbank', async () => {
    const m = migration('kan492a_verpackung_fuellung')
    const b = migration('kan492b_ara_einstellungen')
    const { GLAS_MAX_G, VERSCHLUSS_MAX_G, ETIKETT_MAX_G, KARTON_MAX_G } = await v()
    assert.ok(m.includes(`glas_g > 0 AND glas_g <= ${GLAS_MAX_G}`))
    assert.ok(m.includes(`verschluss_g > 0 AND verschluss_g <= ${VERSCHLUSS_MAX_G}`))
    assert.ok(m.includes(`etikett_g > 0 AND etikett_g <= ${ETIKETT_MAX_G}`))
    assert.ok(b.includes(`karton_6_g > 0 AND karton_6_g <= ${KARTON_MAX_G}`))
    assert.ok(b.includes(`karton_12_g > 0 AND karton_12_g <= ${KARTON_MAX_G}`))
  })
  test('Migration B: Betriebsangaben mit Leserecht, Meldevermerk in Positivliste und Protokoll', () => {
    const b = migration('kan492b_ara_einstellungen')
    assert.match(b, /ara_lizenz IN \('eigen', 'lieferant'\)/)
    assert.match(b, /GRANT SELECT \(ara_lizenz, karton_6_g, karton_12_g\) ON public\.tenant_einstellungen TO authenticated, anon;/)
    assert.match(b, /ALTER TABLE public\.exportauftraege ADD COLUMN ara_gemeldet_am date;/)
    assert.match(b, /c_alt \|\| ',ara_gemeldet_am'''/)
    assert.match(b, /'notizen', 'ara_gemeldet_am'\);/)
  })
  test('schema.json und der Datenbank-Test kennen die neuen Spalten', () => {
    const schema = JSON.parse(quelle('scripts/schema.json'))
    for (const s of ['glas_g', 'verschluss_material', 'verschluss_g', 'etikett_g']) assert.ok(schema.fuellungen.includes(s), s)
    for (const s of ['ara_lizenz', 'karton_6_g', 'karton_12_g']) assert.ok(schema.tenant_einstellungen.includes(s), s)
    assert.ok(schema.exportauftraege.includes('ara_gemeldet_am'))
    const t = quelle('scripts/db-tests/99_verpackung.sql')
    for (const n of ['direkt_ohne_grund', 'rpc_summe_zu_gross', 'rpc_material_ohne_gewicht', 'check_summe', 'check_paar', 'gemeldet_setzen', 'betrieb_direkt_gesperrt']) assert.ok(t.includes(`'${n}'`), n)
  })
})

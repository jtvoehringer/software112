// KAN-490 (07.12.2026): CRM – Ländervorwahl aus der Nummer, Segmente je Art, Kontakt an der Firma zuordnen.
// Befunde Jörgen (Gebeshuber): „+66818702865“ blieb mit Vorwahl +43 gespeichert; die Flagge der Auswahl erschien
// unter Windows als „AT“; an der Firma ließ sich kein Kontakt zuordnen. Entscheidungen: Kontakte ohne Firmenkunde,
// Produzent, Weinhauer, Export, neu Winzer und LEH; Firmen neu LEH und Hotel; Weinhauer wird überall Winzer.
//
// Aufruf:  npm run -s test:csv
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { register } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// '@/'- und endungslose Importe der Quelldateien auflösen
register('./ernte.aufloesung.mjs', import.meta.url)

const { telefonFelder, zerlegeTelefon } = await import('../../src/lib/crm/telefon.ts')
const {
  SEGMENTE, SEGMENTE_KONTAKT, SEGMENTE_FIRMA, SEGMENTE_GEMEINSAM, DIAL_CODES, kundeBeiLead, segmentAuswahl, segmentErlaubt, segmentWaehlbar, segmentLabel,
} = await import('../../src/lib/crm/types.ts')
const { SEGMENT_MAP, SEGMENT_WERTE } = await import('../../src/lib/crm/importPruefung.ts')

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

describe('KAN-490: Vorwahl aus der Nummer', () => {
  test('eine mitgetippte Landesvorwahl gilt – nicht die Auswahl daneben (Befund: +66 mit Vorwahl +43)', () => {
    assert.deepEqual(telefonFelder('+66818702865', '+43'), { nummer: '818702865', vorwahl: '+66' })
    assert.deepEqual(telefonFelder('0066 81 870 2865', '+43'), { nummer: '81 870 2865', vorwahl: '+66' })
    assert.deepEqual(telefonFelder('+49 (36041) 428 95', '+43'), { nummer: '36041 428 95', vorwahl: '+49' })
    assert.deepEqual(telefonFelder('+43 (0)664 123 45 67', '+49'), { nummer: '664 123 45 67', vorwahl: '+43' })
    assert.deepEqual(telefonFelder(' +420 777 123 456 ', undefined), { nummer: '777 123 456', vorwahl: '+420' })   // +420 vor +42x
  })
  test('ohne „+“/„00“ bleibt die Nummer wie eingegeben, die Auswahl gilt', () => {
    assert.deepEqual(telefonFelder('664 1234567', '+43'), { nummer: '664 1234567', vorwahl: '+43' })
    assert.deepEqual(telefonFelder('0664/1234567', '+49'), { nummer: '0664/1234567', vorwahl: '+49' })
    assert.deepEqual(telefonFelder('818702865', '+66'), { nummer: '818702865', vorwahl: '+66' })
  })
  test('leer = null; fehlende oder unbrauchbare Vorwahl = +43', () => {
    assert.deepEqual(telefonFelder('', '+66'), { nummer: null, vorwahl: '+66' })
    assert.deepEqual(telefonFelder(null, null), { nummer: null, vorwahl: '+43' })
    assert.deepEqual(telefonFelder('   ', 'AT'), { nummer: null, vorwahl: '+43' })
    assert.deepEqual(telefonFelder(undefined, '+43; DROP'), { nummer: null, vorwahl: '+43' })
  })
  test('unbekannte Vorwahl oder nur die Vorwahl: unverändert – lieber so als falsch zerlegt', () => {
    assert.deepEqual(telefonFelder('+999 123 456', '+43'), { nummer: '+999 123 456', vorwahl: '+43' })
    assert.deepEqual(telefonFelder('+66', '+43'), { nummer: '+66', vorwahl: '+43' })
  })
  test('zweimal angewendet ändert sich nichts mehr (Formular beim Verlassen des Feldes, dann die Action)', () => {
    for (const roh of ['+66818702865', '0049 30 123456', '664 1234567', '+43 (0)1 5121875']) {
      const a = telefonFelder(roh, '+43')
      assert.deepEqual(telefonFelder(a.nummer, a.vorwahl), a, roh)
    }
  })
  test('der Import zerlegt unverändert (zerlegeTelefon)', () => {
    assert.deepEqual(zerlegeTelefon('02236 / 61541', 'AT'), { vorwahl: '+43', nummer: '2236 61541' })
    assert.deepEqual(zerlegeTelefon('+66 81 870 2865'), { vorwahl: '+66', nummer: '81 870 2865' })
  })
  test('alle vier Formular-Schreibwege und die Leads rechnen serverseitig', () => {
    const a = quelle('src/app/(dashboard)/crm/actions.ts')
    assert.equal(a.split("...telefonPaar(formData, 'telefon'),").length - 1, 4, 'Kontakt und Firma, je Anlegen und Ändern')
    assert.equal(a.split("...telefonPaar(formData, 'mobil'),").length - 1, 4)
    assert.doesNotMatch(a, /formData\.get\('(telefon|mobil)_vorwahl'\) as string\) \|\| '\+43'/, 'kein Schreibweg übernimmt die Auswahl ungeprüft')
    assert.equal(a.split("...telefonWerte('telefon',").length - 1, 3, 'Visitenkarte, Firma aus Lead, Kontakt aus Lead')
  })
  test('Formulare: ein gemeinsames Telefonfeld; unbekannte gespeicherte Vorwahl bleibt wählbar', () => {
    for (const p of ['src/app/(dashboard)/crm/kontakte/KontakteClient.tsx', 'src/app/(dashboard)/crm/firmen/FirmenClient.tsx']) {
      const s = quelle(p)
      assert.equal(s.split('<TelefonEingabe name="telefon"').length - 1, 1, p)
      assert.equal(s.split('<TelefonEingabe name="mobil"').length - 1, 1, p)
      assert.doesNotMatch(s, /name="(telefon|mobil)_vorwahl"/, p)
    }
    const c = quelle('src/components/crm/TelefonEingabe.tsx')
    assert.match(c, /\{!bekannt && <option value=\{vw\}>\{vw\}<\/option>\}/)
    assert.match(c, /onBlur=\{\(\) => \{\s+const t = telefonFelder\(nr, vw\)/)
    assert.match(c, /className="flaggen /)
  })
})

describe('KAN-490: Flaggen auch unter Windows', () => {
  test('Schrift selbst gehostet, nur für Flaggen, ohne Anmeldung abrufbar', () => {
    assert.ok(existsSync(path.join(WURZEL, 'public/fonts/TwemojiCountryFlags.woff2')))
    assert.ok(existsSync(path.join(WURZEL, 'public/fonts/TwemojiCountryFlags.LICENSE.txt')), 'Lizenzhinweis (CC-BY 4.0) liegt bei der Schrift')
    const css = quelle('src/app/globals.css')
    assert.match(css, /@font-face \{\s+font-family: 'Twemoji Country Flags';\s+unicode-range: U\+1F1E6-1F1FF,/)
    assert.match(css, /src: url\('\/fonts\/TwemojiCountryFlags\.woff2'\) format\('woff2'\);/)
    assert.match(css, /\.flaggen, \.flaggen option \{\s+font-family: 'Twemoji Country Flags',/)
    // sonst leitet der Proxy /fonts/… auf den Login um und die Flaggen fehlen (so beim ersten Versuch)
    assert.match(quelle('src/proxy.ts'), /\(\?:svg\|png\|jpg\|jpeg\|gif\|webp\|woff2\)\$/)
  })
  test('jede Vorwahl der Auswahl hat eine Flagge und ein ISO-Kürzel', () => {
    for (const d of DIAL_CODES) {
      assert.match(d.code, /^\+\d{1,4}$/, d.iso)
      assert.match(d.flag, /^[\u{1F1E6}-\u{1F1FF}/]+$/u, d.iso)
    }
    assert.equal(DIAL_CODES.find(d => d.code === '+66')?.iso, 'TH')
  })
})

describe('KAN-490: Segmente je Art', () => {
  const werte = l => l.map(s => s.value)
  test('Kontakte: ohne Firmenkunde, Produzent, Weinhauer, Export; neu Winzer, LEH und Hotel', () => {
    const k = werte(SEGMENTE_KONTAKT)
    for (const w of ['firmenkunde', 'produzent', 'weinhauer', 'export']) assert.ok(!k.includes(w), w)
    for (const w of ['privat', 'winzer', 'leh', 'hotel', 'gastronomie', 'handel', 'sonstige']) assert.ok(k.includes(w), w)
  })
  test('Firmen: neu LEH und Hotel, Winzer statt Weinhauer, kein Privat; Firmenkunde, Produzent, Export bleiben', () => {
    const f = werte(SEGMENTE_FIRMA)
    for (const w of ['leh', 'hotel', 'winzer', 'firmenkunde', 'produzent', 'export']) assert.ok(f.includes(w), w)
    for (const w of ['privat', 'weinhauer']) assert.ok(!f.includes(w), w)
  })
  test('Beschriftungen; alte Werte bleiben für die Anzeige des Bestands erhalten', () => {
    assert.equal(segmentLabel('winzer'), 'Winzer')
    assert.equal(segmentLabel('leh'), 'LEH')
    assert.equal(segmentLabel('hotel'), 'Hotel')
    assert.equal(segmentLabel('firmenkunde'), 'Firmenkunde')
    assert.equal(segmentLabel('weinhauer'), 'Weinhauer')
    assert.equal(new Set(werte(SEGMENTE)).size, SEGMENTE.length, 'kein Wert doppelt')
  })
  test('ein Datensatz mit nicht mehr wählbarem Wert zeigt und behält ihn (1.402 Kontakte „Firmenkunde“)', () => {
    const a = segmentAuswahl('kontakt', 'firmenkunde')
    assert.deepEqual(a[0], { value: 'firmenkunde', label: 'Firmenkunde (nicht mehr wählbar)' })
    assert.equal(a.length, SEGMENTE_KONTAKT.length + 1)
    assert.equal(segmentAuswahl('kontakt', 'privat').length, SEGMENTE_KONTAKT.length)
    assert.equal(segmentAuswahl('kontakt', null).length, SEGMENTE_KONTAKT.length)
    assert.equal(segmentAuswahl('kontakt', 'gibtsnicht').length, SEGMENTE_KONTAKT.length)
    assert.equal(segmentAuswahl('firma', 'weinhauer')[0].value, 'weinhauer')
  })
  test('speichern: wählbar oder der bisherige Wert – sonst abgelehnt', () => {
    assert.equal(segmentWaehlbar('kontakt', 'winzer'), true)
    assert.equal(segmentWaehlbar('kontakt', 'firmenkunde'), false)
    assert.equal(segmentWaehlbar('firma', 'hotel'), true)
    assert.equal(segmentWaehlbar('firma', 'privat'), false)
    assert.equal(segmentErlaubt('kontakt', 'firmenkunde', 'firmenkunde'), true, 'bleibt beim Bearbeiten stehen')
    assert.equal(segmentErlaubt('kontakt', 'firmenkunde', 'privat'), false, 'kein Wechsel auf einen entfernten Wert')
    assert.equal(segmentErlaubt('kontakt', 'firmenkunde'), false, 'nicht bei der Anlage')
    assert.equal(segmentErlaubt('kontakt', 'gibtsnicht', 'gibtsnicht'), false)
    for (const w of [null, undefined, '', 5]) assert.equal(segmentErlaubt('firma', w, null), false, String(w))
    const a = quelle('src/app/(dashboard)/crm/actions.ts')
    assert.equal(a.split("segmentFehler('kontakt', formData.get('segment')").length - 1, 2, 'Kontakt anlegen und ändern')
    assert.equal(a.split("segmentFehler('firma', formData.get('segment')").length - 1, 2, 'Firma anlegen und ändern')
  })
  test('Formulare nehmen die Liste ihrer Art', () => {
    assert.match(quelle('src/app/(dashboard)/crm/kontakte/KontakteClient.tsx'), /segmentAuswahl\('kontakt', initial\?\.segment\)/)
    assert.match(quelle('src/app/(dashboard)/crm/firmen/FirmenClient.tsx'), /segmentAuswahl\('firma', initial\?\.segment\)/)
    assert.match(quelle('src/app/(dashboard)/nachrichten/LeadDialog.tsx'), /SEGMENTE_KONTAKT\.map/)
    assert.match(quelle('src/app/(dashboard)/crm/kontakte/[id]/KontaktDetailClient.tsx'), /SEGMENTE_FIRMA\.map/)
    assert.match(quelle('src/app/(dashboard)/admin/import/ImportPruefDialog.tsx'), /typ === 'kontakte' \? SEGMENTE_KONTAKT : SEGMENTE_FIRMA/)
  })
  test('Visitenkarten-Scan: Kontakt und Firma bekommen dasselbe Segment (Beispiel Hotel)', () => {
    const g = werte(SEGMENTE_GEMEINSAM)
    for (const w of g) assert.ok(segmentWaehlbar('kontakt', w) && segmentWaehlbar('firma', w), w)
    assert.ok(g.includes('hotel') && g.includes('gastronomie') && !g.includes('privat') && !g.includes('firmenkunde'))
    const a = quelle('src/app/(dashboard)/crm/actions.ts')
    const fn = a.slice(a.indexOf('export async function createLeadFromVisitkarte('), a.indexOf('// ── E-Mail → Lead'))
    assert.match(fn, /if \(!segmentWaehlbar\('kontakt', seg\) \|\| \(mitFirma && !segmentWaehlbar\('firma', seg\)\)\) \{/)
    assert.match(fn, /is_lead: true, segment: seg,/, 'Firma')
    assert.match(fn, /newsletter_bestaetigt: false, is_lead: true,\n\s+segment: seg,/, 'Kontakt')
    assert.doesNotMatch(fn, /segment: 'privat'/, 'kein fest verdrahtetes „Privat“ mehr')
    const p = quelle('src/app/(dashboard)/crm/kontakte/visitkarte/page.tsx')
    assert.match(p, /createLeadFromVisitkarte\(kontakt, segment\)/)
    assert.match(p, /\(kontakt\.firma \? SEGMENTE_GEMEINSAM : SEGMENTE_KONTAKT\)\.map/)
    assert.match(p, /<button onClick=\{speichern\} disabled=\{!segment\}/)
  })
  test('Import: „Weinhauer“, „Winzer“, „Weingut“ → Winzer; LEH und Hotel erkannt; Werte = Enum', () => {
    for (const w of ['weinhauer', 'winzer', 'weingut']) assert.equal(SEGMENT_MAP[w], 'winzer', w)
    assert.equal(SEGMENT_MAP.leh, 'leh')
    assert.equal(SEGMENT_MAP.lebensmitteleinzelhandel, 'leh')
    assert.equal(SEGMENT_MAP.hotel, 'hotel')
    assert.deepEqual([...SEGMENT_WERTE].sort(), SEGMENTE.map(s => s.value).sort())
  })
  test('Migration: nur neue Werte des Typs, keine Datenänderung', () => {
    const sql = migration('kan490a_segmente')
    for (const w of ['winzer', 'leh', 'hotel']) assert.ok(sql.includes(`ALTER TYPE public.kundensegment ADD VALUE IF NOT EXISTS '${w}';`), w)
    assert.doesNotMatch(sql.replace(/^\s*--.*$/gm, ''), /\b(UPDATE|DELETE|INSERT|DROP)\b/i)
  })
})

describe('KAN-490 Teil 3: ein Lead ist noch kein Kunde', () => {
  const a = quelle('src/app/(dashboard)/crm/actions.ts')
  test('Regel: Lead → „Kunde“ aus; kein Lead → wie angekreuzt', () => {
    assert.equal(kundeBeiLead(true, true), false)
    assert.equal(kundeBeiLead(true, false), false)
    assert.equal(kundeBeiLead(false, true), true)
    assert.equal(kundeBeiLead(false, false), false)
  })
  test('neue Leads ohne „Kunde“/„Lieferant“: Visitenkarte (Befund: Lead als Kunde angelegt), Lead aus E-Mail, Lead-Import, Umwandeln', () => {
    assert.equal(a.split('ist_kunde: false, ist_lieferant: false,').length - 1, 2, 'Visitenkarte und Lead aus E-Mail')
    assert.equal(a.split("ist_kunde:     kundeBeiLead(formData.get('is_lead') === 'true', formData.get('ist_kunde') !== 'false'),").length - 1, 2, 'Formular: anlegen und ändern')
    assert.match(a, /ist_kunde:\s+!k\.is_lead,/, 'Kontakt in Firma umwandeln')
    assert.ok(quelle('src/app/api/import/route.ts').includes('...(leadImport ? { ist_kunde: false } : {}),'))
  })
  test('die Kundensuche im Verkauf findet Leads weiterhin – sonst würde ein Lead nie Kunde', () => {
    assert.ok(quelle('src/app/api/crm/suche/route.ts').includes("if (rolle === 'kunde') query = query.or('ist_kunde.is.null,ist_kunde.eq.true,is_lead.eq.true')"))
  })
  test('der erste Verkauf macht den Lead zum Kunden und setzt „Kunde“', () => {
    const v = quelle('src/app/(dashboard)/weinhandel/verkauf/actions.ts')
    const i = v.indexOf('.update({ is_lead: false, ist_kunde: true })')
    assert.ok(i > 0)
    const stelle = v.slice(v.lastIndexOf('if (firmaId) {', i), i + 400)
    assert.ok(stelle.includes("supabase.from('firmen')"), 'an der Firma')
    assert.match(stelle, /\.eq\('id', firmaId\)\s+\.eq\('tenant_id', tenantId\)\s+\.eq\('is_lead', true\)/, 'nur solange noch Lead, nur im eigenen Betrieb')
  })
  test('Schnellanlage im Verkauf: Firma als Lead ohne „Kunde“', () => {
    const s = quelle('src/lib/crm/schnellAnlage.ts')
    assert.match(s, /ist_kunde: 'false',\s+ist_lieferant: String\(istLieferant\),\s+is_lead: String\(istKunde\),/)
  })
  test('Formular: bei Lead ist „Kunde“ nicht ankreuzbar; „Aktiv“ stellen kreuzt „Kunde“ an', () => {
    const f = quelle('src/app/(dashboard)/crm/firmen/FirmenClient.tsx')
    assert.ok(f.includes('name="ist_kunde" value={String(istKunde && !isLead)}'))
    assert.ok(f.includes('checked={istKunde && !isLead} disabled={isLead}'))
    assert.ok(f.includes('if (!lead && !istLieferant) setIstKunde(true)'))
  })
})

describe('KAN-490: Kontakt an der Firma zuordnen', () => {
  const a = quelle('src/app/(dashboard)/crm/actions.ts')
  const fn = name => { const i = a.indexOf(`export async function ${name}(`); return a.slice(i, a.indexOf('\nexport async function ', i + 10)) }
  test('die Firmenseite bietet „Kontakt zuordnen“ und „Neuer Kontakt“ – nur mit Schreibrecht', () => {
    const d = quelle('src/app/(dashboard)/crm/firmen/[id]/FirmaDetailClient.tsx')
    assert.match(d, /\{writeOk && <FirmaKontakteZuordnen firmaId=\{firma\.id\} firmaName=\{firma\.name\} \/>\}/)
    const c = quelle('src/app/(dashboard)/crm/firmen/[id]/FirmaKontakteZuordnen.tsx')
    assert.match(c, /href=\{`\/crm\/kontakte\?neu_firma=\$\{firmaId\}`\}/)
    assert.match(c, /if \(k\.firma_id && k\.firma_id !== firmaId\) \{\s+const ja = await rueckfrage\(/, 'Umhängen nur nach Rückfrage')
    assert.doesNotMatch(c, /\bconfirm\(/)
  })
  test('Suche: nur der eigene Betrieb, nur aktive, nicht anonymisierte Kontakte, höchstens 20, Suchtext entschärft', () => {
    const s = fn('sucheKontakteZumZuordnen')
    assert.match(s, /const tenantId = await getTenantId\(\)/, 'Betrieb der Seite, Schreibsperre, Schreibrecht CRM')
    assert.match(s, /\.eq\('tenant_id', tenantId\)\.eq\('aktiv', true\)\.is\('anonymisiert_am', null\)/)
    assert.match(s, /if \(!UUID\.test\(firmaId\)\) return/, 'die Firmen-ID geht nur geprüft in den Filter')
    assert.match(s, /for \(const f of suchFilter\(KONTAKT_SUCHSPALTEN, q\)\) abfrage = abfrage\.or\(f\)/)
    assert.match(s, /\.order\('nachname'\)\.order\('id'\)\.limit\(20\)/)
    assert.match(s, /if \(error\) return \{ error: dbFehlerText\(error/)
  })
  test('Zuordnen: Firma und Kontakt im eigenen Betrieb, andere Firma nur mit „ersetzen“, 0 Zeilen = Fehler', () => {
    const s = fn('kontaktFirmaZuordnen')
    assert.match(s, /from\('firmen'\) as any\)\.select\('id, name, aktiv'\)\.eq\('id', firmaId\)\.eq\('tenant_id', tenantId\)/)
    assert.match(s, /from\('kontakte'\) as any\)\.select\('id, firma_id, anonymisiert_am'\)\.eq\('id', kontaktId\)\.eq\('tenant_id', tenantId\)/)
    assert.match(s, /if \(bisher && !ersetzen\) return \{ error:/)
    assert.match(s, /\.eq\('id', kontaktId\)\.eq\('tenant_id', tenantId\)\.select\('id'\)/)
    assert.match(s, /return \{ error: NICHT_GESPEICHERT \}/)
    assert.match(s, /aktiv === false\) return \{ error:/)
  })
  test('„Neuer Kontakt“ von der Firma: Formular offen, Firma vorbelegt, danach zurück zur Firma', () => {
    assert.match(quelle('src/app/(dashboard)/crm/kontakte/page.tsx'), /neuFuerFirma=\{typeof sp\.neu_firma === 'string' && firmen\.some\(f => f\.id === sp\.neu_firma\) \? sp\.neu_firma : null\}/)
    const k = quelle('src/app/(dashboard)/crm/kontakte/KontakteClient.tsx')
    assert.match(k, /useState\(Boolean\(neuFuerFirma\) && writeOk\)/)
    assert.match(k, /defaultValue=\{v\('firma_id'\) \|\| defaultFirmaId \|\| ''\}/)
    assert.match(k, /defaultSegment=\{neuFuerFirma \? segmentDerFirma\(firmen \?\? \[\], neuFuerFirma\) :/, 'Segment der Firma vorbelegt')
    assert.match(k, /if \(neuFuerFirma\) router\.push\(`\/crm\/firmen\/\$\{neuFuerFirma\}`\)/)
  })
})

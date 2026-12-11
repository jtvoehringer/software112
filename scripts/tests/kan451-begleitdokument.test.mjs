// KAN-451 Teil B (11.12.2026): Begleitdokument nach Art. 10 und Anhang V der Delegierten VO (EU) 2018/273.
// Entscheidungen Jörgen 11.12.2026: ohne MVV-Code bzw. ARC ein gekennzeichneter Entwurf (1A), Vermerk für kleine
// Weinerzeuger im festen Wortlaut des § 45 Abs. 2 SchwStG und nur bei „freier Verkehr“ (2A), altes Muster an neuen
// Aufträgen nicht mehr wählbar (3A). Nichts wird geschätzt: Kategorie und Behandlungscode bleiben zum Eintragen frei.
//
// Aufruf:  npm run -s test:csv
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  BEHANDLUNGSCODES, ENTWURF_VERMERK, KLEINERZEUGER_VERMERK, ausfuhrvermerk, begleitdokumentFehlt, bezugsnummer, hinweiseZusammen, istEntwurf,
  kleinerzeugerVermerk, knText, transportmittel, weinbauzone,
} from '../../src/lib/export/begleitdokument.ts'
import {
  EXPORT_DOKUMENTE, EXPORT_STANDARD_DOKUMENTE, EXPORT_WAEHLBARE_DOKUMENTE, BEGLEITDOKUMENT_HINWEIS, dokumentDruckPfad, dokumentHinweis, hatDruckansicht,
} from '../../src/lib/export/dokumente.ts'

const WURZEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const quelle = p => readFileSync(path.join(WURZEL, p), 'utf8').replace(/\r\n/g, '\n')
const ID = '11111111-2222-4333-8444-555555555555'

describe('KAN-451: Bezugsnummer und Entwurf (Entscheidung 1A)', () => {
  test('MVV-Code geht vor ARC; die Referenz des Auftrags ist keine Bezugsnummer', () => {
    assert.deepEqual(bezugsnummer({ mvv_code: ' AT-MVV-1 ', emcs_arc_nummer: '26AT000' }), { art: 'MVV-Code', nummer: 'AT-MVV-1' })
    assert.deepEqual(bezugsnummer({ mvv_code: '', emcs_arc_nummer: '26ATXYZ' }), { art: 'ARC', nummer: '26ATXYZ' })
    assert.equal(bezugsnummer({ mvv_code: null, emcs_arc_nummer: '   ', referenz: 'EX-2026-0001' }), null)
    assert.equal(bezugsnummer({}), null)
  })
  test('ohne Bezugsnummer ist das Dokument ein Entwurf – der Vermerk sagt, dass es nicht gültig ist', () => {
    assert.equal(istEntwurf({ mvv_code: null, emcs_arc_nummer: null }), true)
    assert.equal(istEntwurf({ mvv_code: 'X' }), false)
    assert.equal(istEntwurf({ emcs_arc_nummer: 'X' }), false)
    assert.equal(ENTWURF_VERMERK, 'Entwurf – ohne MVV-Code bzw. ARC kein gültiges Begleitdokument')
  })
  test('die Seite druckt den Entwurf-Vermerk mit (nicht print:hidden), die „fehlt noch“-Liste nur am Bildschirm', () => {
    const s = quelle('src/app/(dashboard)/weinexport/[id]/begleitdokument/page.tsx')
    const vermerk = s.slice(s.indexOf('{k.entwurf && ('), s.indexOf('{dok.storniert && ('))
    assert.match(vermerk, /\{k\.entwurf\}/)
    assert.doesNotMatch(vermerk, /print:hidden/)
    assert.match(s, /role="status" className="[^"]*print:hidden"/)
    const l = quelle('src/lib/behoerden/begleitdokument.ts')
    assert.match(l, /entwurf: nr \? null : ENTWURF_VERMERK,/)
  })
})

describe('KAN-451: Vermerk für kleine Weinerzeuger (Entscheidung 2A)', () => {
  test('fester Wortlaut des § 45 Abs. 2 Schaumweinsteuergesetz', () => {
    assert.equal(KLEINERZEUGER_VERMERK, 'Wein des steuerrechtlich freien Verkehrs – Kleiner Weinerzeuger gemäß Art. 40 der Richtlinie 2008/118/EG des Rates vom 16. Dezember 2008')
  })
  test('nur Betrieb = kleiner Weinerzeuger UND Verfahren „freier Verkehr“', () => {
    assert.equal(kleinerzeugerVermerk({ kleinerWeinerzeuger: true, verfahren: 'freier_verkehr' }), KLEINERZEUGER_VERMERK)
    assert.equal(kleinerzeugerVermerk({ kleinerWeinerzeuger: true, verfahren: 'aussetzung' }), null)
    assert.equal(kleinerzeugerVermerk({ kleinerWeinerzeuger: true, verfahren: null }), null)       // Verfahren nicht gewählt: kein Vermerk
    assert.equal(kleinerzeugerVermerk({ kleinerWeinerzeuger: false, verfahren: 'freier_verkehr' }), null)
    assert.equal(kleinerzeugerVermerk({ kleinerWeinerzeuger: 'true', verfahren: 'freier_verkehr' }), null)   // nur der echte Wahrheitswert
    assert.equal(kleinerzeugerVermerk({ kleinerWeinerzeuger: undefined, verfahren: 'freier_verkehr' }), null)
  })
})

describe('KAN-451: Ausfuhrvermerk (Anhang V Abschnitt D)', () => {
  test('nur bei Drittland; mit MRN und Datum vollständig', () => {
    assert.equal(ausfuhrvermerk({ gebiet: 'eu', mrn: '26AT1234567890ABC1', datum: '2026-12-01' }), null)
    assert.equal(ausfuhrvermerk({ gebiet: 'inland', mrn: 'X', datum: '2026-12-01' }), null)
    assert.equal(ausfuhrvermerk({ gebiet: null, mrn: 'X', datum: '2026-12-01' }), null)
    assert.deepEqual(ausfuhrvermerk({ gebiet: 'drittland', mrn: ' 26AT1234567890ABC1 ', datum: '2026-12-01' }),
      { text: 'Ausgeführt: Ausfuhranmeldung Nr. 26AT1234567890ABC1 vom 01.12.2026', vollstaendig: true })
  })
  test('fehlt MRN oder Datum, bleiben Lücken zum Eintragen – nichts wird erfunden', () => {
    const ohne = ausfuhrvermerk({ gebiet: 'drittland', mrn: null, datum: null })
    assert.equal(ohne.vollstaendig, false)
    assert.match(ohne.text, /^Ausgeführt: Ausfuhranmeldung Nr\. …+ vom …+$/)
    assert.equal(ausfuhrvermerk({ gebiet: 'drittland', mrn: 'M1', datum: 'kein Datum' }).vollstaendig, false)
  })
  test('das Datum kommt aus dem Text, nicht aus einer Zeitzone (31.12. bleibt 31.12.)', () => {
    assert.match(ausfuhrvermerk({ gebiet: 'drittland', mrn: 'M1', datum: '2026-12-31' }).text, /vom 31\.12\.2026$/)
    assert.match(ausfuhrvermerk({ gebiet: 'drittland', mrn: 'M1', datum: '2027-01-01T00:00:00+00:00' }).text, /vom 01\.01\.2027$/)
  })
})

describe('KAN-451: Angaben je Position', () => {
  test('Weinbauzone B nur für Ursprung Österreich (leer = Österreich wie im Auftrag)', () => {
    assert.equal(weinbauzone('AT'), 'B')
    assert.equal(weinbauzone('at'), 'B')
    assert.equal(weinbauzone(null), 'B')
    assert.equal(weinbauzone('IT'), null)
  })
  test('Behandlungscodes 0 bis 12 vollständig und fortlaufend', () => {
    assert.deepEqual(BEHANDLUNGSCODES.map(c => c.code), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    assert.ok(BEHANDLUNGSCODES.every(c => c.text.length > 3))
  })
  test('KN-Code in Gruppen, Transportmittel in der Schreibweise des Anhangs', () => {
    assert.equal(knText('22042138'), '2204 21 38')
    assert.equal(knText('2204.21.38'), '2204 21 38')
    assert.equal(knText('2204.21'), '2204 21')
    assert.equal(knText(null), '')
    assert.equal(transportmittel('LKW'), 'Lastkraftwagen')
    assert.equal(transportmittel('bahn'), 'Waggon')
    assert.equal(transportmittel('Spedition Muster'), 'Spedition Muster')
    assert.equal(transportmittel(''), null)
  })
  test('Kategorie und Behandlungscode leitet der Lader nicht ab (kein Feld dafür in den Zeilen)', () => {
    const l = quelle('src/lib/behoerden/begleitdokument.ts')
    const typ = l.slice(l.indexOf('export type BegleitdokumentZeile'), l.indexOf('export const SPALTEN_BEGLEITDOKUMENT'))
    assert.doesNotMatch(typ, /kategorie|behandlung/i)
  })
})

describe('KAN-451: Hinweisliste „fehlt noch“', () => {
  const voll = {
    mvv_code: 'M', emcs_arc_nummer: null, versanddatum: '2026-12-15', transport_art: 'lkw', gebiet: 'eu',
    versenderName: 'Weingut', versenderAnschrift: 'Weg 1, 2352 Ort', empfaengerName: 'Importeur', empfaengerAnschrift: 'Str. 2, 10115 Berlin',
  }
  test('vollständiger EU-Auftrag: nur der Hinweis auf die Angaben von Hand', () => {
    const f = begleitdokumentFehlt(voll)
    assert.equal(f.length, 1)
    assert.match(f[0], /Kategorie des Weinbauerzeugnisses und Behandlungscode je Position von Hand eintragen/)
  })
  test('Entwurf steht an erster Stelle; fehlende Anschrift, Transportart, Versanddatum und Ausfuhrangaben werden genannt', () => {
    const f = begleitdokumentFehlt({ ...voll, mvv_code: null, versanddatum: null, transport_art: '', empfaengerAnschrift: null, versenderAnschrift: null, gebiet: 'drittland' })
    assert.match(f[0], /^MVV-Code bzw\. ARC fehlt – ohne Bezugsnummer ist das Dokument ein Entwurf/)
    assert.ok(f.some(t => /Anschrift des Betriebs fehlt/.test(t)))
    assert.ok(f.some(t => /Anschrift des Empfängers fehlt/.test(t)))
    assert.ok(f.some(t => /Transportart fehlt/.test(t)))
    assert.ok(f.some(t => /Versanddatum \(Beginn der Beförderung\) fehlt/.test(t)))
    assert.ok(f.some(t => /Ausfuhranmeldung fehlt/.test(t)))
  })
  test('Drittland mit MRN und Datum: kein Hinweis zum Ausfuhrvermerk', () => {
    const f = begleitdokumentFehlt({ ...voll, gebiet: 'drittland', ausfuhr_mrn: 'M1', ausfuhr_anmeldung_datum: '2026-12-16' })
    assert.ok(!f.some(t => /Ausfuhranmeldung/.test(t)))
  })
})

describe('KAN-451: Dokumentart und Verdrahtung (Entscheidung 3A)', () => {
  test('neue Art „begleitdokument“: wählbar, druckbar, kein Standard; altes Muster nicht mehr wählbar, aber druckbar', () => {
    assert.deepEqual(EXPORT_DOKUMENTE.find(d => d.art === 'begleitdokument'),
      { art: 'begleitdokument', label: 'Begleitdokument (VO (EU) 2018/273)', druck: true, standard: false, waehlbar: true })
    assert.ok(EXPORT_WAEHLBARE_DOKUMENTE.includes('begleitdokument'))
    assert.ok(!EXPORT_STANDARD_DOKUMENTE.includes('begleitdokument'))
    assert.ok(!EXPORT_WAEHLBARE_DOKUMENTE.includes('v1v2'))
    assert.equal(hatDruckansicht('v1v2'), true)
    assert.ok(EXPORT_DOKUMENTE.every(d => d.art.length <= 30), 'dokument_art ist varchar(30)')
    assert.equal(EXPORT_DOKUMENTE.findIndex(d => d.art === 'begleitdokument'), 0)
  })
  test('Druckpfad: eigene Seite für das Begleitdokument, Dokument-Route für alle anderen', () => {
    assert.equal(dokumentDruckPfad(ID, 'begleitdokument'), `/weinexport/${ID}/begleitdokument`)
    assert.equal(dokumentDruckPfad(ID, 'eur1'), `/api/weinexport/${ID}/dokument/eur1`)
    assert.equal(dokumentDruckPfad(ID, 'v1v2'), `/api/weinexport/${ID}/dokument/v1v2`)
    const c = quelle('src/app/(dashboard)/weinexport/[id]/WeinexportDetailClient.tsx')
    assert.ok(c.includes('href={dokumentDruckPfad(auftrag.id, dok.dokument_art)}'))
    assert.match(quelle('src/app/api/weinexport/[id]/dokument/[art]/route.ts'),
      /case 'begleitdokument':\n\s+return NextResponse\.redirect\(new URL\(dokumentDruckPfad\(String\(a\.id\), art\), req\.url\), 307\)/)
  })
  test('Hinweis in der Checkliste nennt die Bedingung der Gültigkeit', () => {
    assert.equal(dokumentHinweis('begleitdokument'), BEGLEITDOKUMENT_HINWEIS)
    assert.match(BEGLEITDOKUMENT_HINWEIS, /Gültig nur mit MVV-Code bzw\. ARC/)
  })
  test('Seite, Katalog, Register und Übersicht: Druck und CSV aus derselben Ladefunktion, nur mit Modul Weinexport', () => {
    const s = quelle('src/app/(dashboard)/weinexport/[id]/begleitdokument/page.tsx')
    assert.ok(s.startsWith('// behoerdenmeldung: begleitdokument\n'))
    assert.match(s, /csvPfad\('begleitdokument', \{ id, referenz: k\.referenz \}\)/)
    assert.match(s, /const dok = await ladeBegleitdokument\(supabase, tenantId, \{ id \}\)/)
    assert.match(s, /if \(!einst\?\.modul_export\) redirect\('\/dashboard'\)/)
    const l = quelle('src/lib/behoerden/begleitdokument.ts')
    assert.match(l, /const erg = await ladeExportauftrag\(supabase, tenantId, p\)/)
    assert.equal((l.match(/\.eq\('tenant_id', tenantId\)/g) ?? []).length, 3, 'Betrieb, Firma und Kontakt je mit tenant_id')
    assert.match(l, /if \(betriebRes\.error\) throw new AktionsFehler\(/)
    assert.match(l, /if \(empfaengerRes\.error\) throw new AktionsFehler\(/)
    const k = quelle('src/lib/behoerden/katalog/verkehr.ts')
    assert.match(k, /begleitdokument: \{[^}]*modul: 'modul_export',[^}]*druckPfad: '\/weinexport\/\[id\]\/begleitdokument',/)
    const r = quelle('src/lib/behoerden/register/verkehr.ts')
    assert.match(r, /begleitdokument: definiereMeldung\(KATALOG_VERKEHR\.begleitdokument, \{/)
    assert.match(r, /spalten: SPALTEN_BEGLEITDOKUMENT,/)
    assert.match(quelle('src/lib/behoerden/uebersicht.ts'), /'\/weinexport\/\[id\]\/begleitdokument': \{ pfad: '\/weinexport', label: 'Auftrag wählen' \},/)
  })
  test('Hilfe erklärt Entwurf, Vermerk und was von Hand einzutragen ist', () => {
    const h = quelle('src/app/(dashboard)/hilfe/handbuch/page.tsx')
    assert.match(h, /titel: 'Begleitdokument nach VO \(EU\) 2018\/273'/)
    assert.match(h, /Entwurf – ohne MVV-Code bzw\. ARC kein gültiges Begleitdokument/)
    assert.match(h, /software:112 vergibt keinen MVV-Code/)
    const f = quelle('src/app/(dashboard)/hilfe/faq/page.tsx')
    assert.match(f, /Warum steht auf meinem Begleitdokument „Entwurf“\?/)
    assert.match(f, /Wann druckt das Begleitdokument den Vermerk „Kleiner Weinerzeuger“\?/)
  })
})

describe('KAN-451: Hinweisliste ohne doppelte Lücke', () => {
  test('Versanddatum steht nur einmal, der genauere Hinweis des Dokuments bleibt', () => {
    const f = hinweiseZusammen(['Versanddatum (Beginn der Beförderung) fehlt.'], ['Versanddatum fehlt.', 'EORI-Nummer fehlt.'])
    assert.deepEqual(f, ['Versanddatum (Beginn der Beförderung) fehlt.', 'EORI-Nummer fehlt.'])
  })
  test('ohne Hinweis des Dokuments bleibt der des Auftrags, gleiche Texte nur einmal', () => {
    assert.deepEqual(hinweiseZusammen(['A fehlt.'], ['Versanddatum fehlt.', 'A fehlt.']), ['A fehlt.', 'Versanddatum fehlt.'])
  })
})

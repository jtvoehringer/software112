// Private CRM-Termine in Outlook (14.12.2026): Ein Termin mit „Privater Termin (nur für mich sichtbar)“ und
// „In Outlook anlegen“ entstand in Outlook als normaler Termin – Kollegen mit Kalenderfreigabe und die
// Frei/Belegt-Anzeige konnten den Betreff sehen. Er wird jetzt mit Vertraulichkeit „private“ angelegt.
//
// Aufruf:  npm run -s test:csv   (alle scripts/tests/*.test.mjs)

import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { kalenderTerminKoerper, freiBelegtZeilen, terminAusAktivitaet, kalenderTerminSuchPfad, S112_AKTIVITAET_EIGENSCHAFT } from '../../src/lib/m365/kalenderTermin.ts'

const quelle = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const termin = { betreff: 'Arzt', datum: '2026-12-15', ganztags: false, von: '10:00', bis: '11:00', teilnehmer: [] }

describe('Outlook-Termin aus dem CRM: privat bleibt privat', () => {
  test('privater Termin trägt sensitivity „private“', () => {
    assert.equal(kalenderTerminKoerper({ ...termin, privat: true }).sensitivity, 'private')
  })

  test('ohne Kennzeichen bzw. mit false bleibt der Termin normal', () => {
    assert.equal(kalenderTerminKoerper(termin).sensitivity, 'normal')
    assert.equal(kalenderTerminKoerper({ ...termin, privat: false }).sensitivity, 'normal')
  })

  test('der übrige Körper ist unverändert (Zeiten, Ganztags-Ende exklusiv, Teilnehmer)', () => {
    const k = kalenderTerminKoerper({ ...termin, privat: true, teilnehmer: [{ email: 'a@b.at', name: 'A' }] })
    assert.equal(k.subject, 'Arzt')
    assert.equal(k.start.dateTime, '2026-12-15T10:00:00')
    assert.equal(k.end.dateTime, '2026-12-15T11:00:00')
    assert.deepEqual(k.attendees, [{ emailAddress: { address: 'a@b.at', name: 'A' }, type: 'required' }])
    const g = kalenderTerminKoerper({ ...termin, ganztags: true, bisDatum: '2026-12-31' })
    assert.equal(g.start.dateTime, '2026-12-15T00:00:00')
    assert.equal(g.end.dateTime, '2027-01-01T00:00:00')
  })

  test('privat kommt aus der Datenbank, nicht aus dem Formular', () => {
    const r = quelle('src/app/api/crm/outlook-termin/route.ts')
    assert.match(r, /terminAusAktivitaet\(akt, teilnehmer\)/)
    assert.doesNotMatch(r, /body\.privat|body\.betreff/)
    assert.equal(terminAusAktivitaet({ betreff: 'Arzt', datum: '2026-12-15', ganztags: true, ist_privat: true }).privat, true)
    assert.equal(terminAusAktivitaet({ betreff: 'Messe', datum: '2026-12-15', ganztags: true, ist_privat: null }).privat, false)
  })

})

// Rückmeldung Hannes (15.12.2026): private Termine tragen überall ein Schloss; andere sehen sie in der
// Terminplanung als „privat“ ohne Details.
describe('Private Termine: Schloss und Sicht der anderen', () => {
  const z = (o) => ({ start: { dateTime: '2026-12-15T10:00:00.0000000' }, end: { dateTime: '2026-12-15T11:30:00.0000000' }, status: 'busy', ...o })

  test('Frei/Belegt: privater Termin eines Kollegen ist „privat“ und nie mit Betreff', () => {
    const [p, n, ohne] = freiBelegtZeilen([z({ isPrivate: true, subject: 'Arzt' }), z({ isPrivate: false, subject: 'Messe' }), z({})])
    assert.deepEqual(p, { von: '10:00', bis: '11:30', status: 'busy', betreff: null, privat: true })
    assert.deepEqual(n, { von: '10:00', bis: '11:30', status: 'busy', betreff: 'Messe', privat: false })
    assert.deepEqual(ohne, { von: '10:00', bis: '11:30', status: 'busy', betreff: null, privat: false })
  })

  test('Frei/Belegt: freie Zeiten bleiben weg', () => {
    assert.deepEqual(freiBelegtZeilen([z({ status: 'free' })]), [])
  })

  test('Outlook-Spiegelung liest die Vertraulichkeit und kennzeichnet private Termine', () => {
    // seit 17.12.2026 in kalenderSpiegel.ts (eigener und gemeinsamer Kalender), die Route nutzt es für beide
    const r = quelle('src/lib/m365/kalenderSpiegel.ts')
    assert.match(r, /\$select=[^`]*sensitivity/)
    assert.match(r, /ist_privat:\s+e\.sensitivity === 'private'/)
    assert.match(quelle('src/app/api/crm/outlook-kalender/route.ts'), /spiegelEintraege\(eigene\.events\)/)
  })

  test('Schloss an jeder Stelle, die einen privaten Termin zeigt', () => {
    const k = quelle('src/app/(dashboard)/crm/CRMUebersichtClient.tsx')
    assert.ok((k.match(/ist_privat && <PrivatSchloss/g) ?? []).length >= 3, 'Kalender: Chip, Zeitraster, Detail')
    assert.match(k, /b\.privat \? <> \(<PrivatSchloss/)
    for (const p of [
      'src/app/(dashboard)/crm/kontakte/[id]/KontaktDetailClient.tsx',
      'src/app/(dashboard)/crm/firmen/[id]/FirmaDetailClient.tsx',
      'src/app/(dashboard)/dashboard/_widgets/karten.tsx',
      'src/app/(dashboard)/dashboard/_shared/VerkaufCrmSicht.tsx',
    ]) assert.match(quelle(p), /<PrivatSchloss/, p)
    assert.equal((quelle('src/app/(dashboard)/dashboard/_shared/VerkaufCrmSicht.tsx').match(/ist_privat && <PrivatSchloss/g) ?? []).length, 2)
    // Firmenseite reichte das Kennzeichen nicht an die Liste weiter – „Privat“ erschien dort nie
    assert.match(quelle('src/app/(dashboard)/crm/firmen/[id]/page.tsx'), /ist_privat: a\.ist_privat \?\? null/)
    assert.match(quelle('src/app/(dashboard)/dashboard/_shared/data.ts'), /privat: a\.ist_privat === true/)
    assert.match(quelle('src/components/PrivatSchloss.tsx'), /aria-label="Privater Termin"/)
  })

  test('fremde private CRM-Termine bleiben ein Block „Privat“ ohne Inhalt (KAN-17)', () => {
    const s = quelle('src/app/(dashboard)/crm/page.tsx')
    assert.match(s, /s112_privat_bloecke/)
    assert.match(s, /typ: 'privat',[\s\S]{0,400}ist_privat: true/)
  })
})

// Jörgen (15.12.2026): ein schon angelegter Termin soll nachträglich privat gekennzeichnet und nach Outlook
// gespiegelt werden können. Der Outlook-Termin trägt dafür die Kennung der Aktivität.
describe('Bestehende Termine: nachträglich privat und nach Outlook', () => {
  const ID = '0b0e3a52-7a3e-4a1e-9a55-1f2f3a4b5c6d'

  test('Outlook-Termin trägt die Kennung der Aktivität; die Eigenschaft ist fest', () => {
    assert.equal(S112_AKTIVITAET_EIGENSCHAFT, 'String {b313424c-da40-4578-a0b1-11fac1686e55} Name S112AktivitaetId')
    assert.deepEqual(kalenderTerminKoerper(termin, ID).singleValueExtendedProperties, [{ id: S112_AKTIVITAET_EIGENSCHAFT, value: ID }])
    assert.equal(kalenderTerminKoerper(termin).singleValueExtendedProperties, undefined)
  })

  test('Suche nach dem gespiegelten Termin: Filter auf Eigenschaft und Kennung, URL-kodiert', () => {
    const pfad = kalenderTerminSuchPfad(ID)
    assert.ok(pfad.startsWith('/me/events?$filter='))
    assert.equal(decodeURIComponent(pfad.split('$filter=')[1].split('&')[0]),
      `singleValueExtendedProperties/Any(ep: ep/id eq '${S112_AKTIVITAET_EIGENSCHAFT}' and ep/value eq '${ID}')`)
    // Microsoft verlangt Doppelpunkt, Schrägstrich und Leerzeichen kodiert; Hochkommas bleiben
    assert.doesNotMatch(pfad.split('$filter=')[1].split('&')[0], /[ :\/{}]/)
    assert.match(pfad, /&\$top=1$/)
  })

  test('keine fremden Zeichen im Filter: nur eine UUID wird angenommen', () => {
    assert.throws(() => kalenderTerminSuchPfad("x' or 1 eq 1 or '"), TypeError)
    assert.throws(() => kalenderTerminSuchPfad(''), TypeError)
  })

  test('Ändern lässt die Teilnehmer in Ruhe (sonst zöge Outlook Einladungen zurück) und setzt privat', () => {
    const k = kalenderTerminKoerper({ ...termin, privat: true, teilnehmer: [{ email: 'a@b.at' }] }, ID, true)
    assert.equal(k.attendees, undefined)
    assert.equal(k.sensitivity, 'private')
    assert.equal(JSON.parse(JSON.stringify(k)).attendees, undefined)
    assert.equal(kalenderTerminKoerper({ ...termin, privat: false }, ID, true).sensitivity, 'normal')   // privat aufheben
  })

  test('Aktivität → Termin: Uhrzeit, ganztägig, mehrtägig', () => {
    assert.deepEqual(terminAusAktivitaet({ art: 'termin', betreff: 'Messe', datum: '2026-12-15', ganztags: false, uhrzeit_von: '10:00:00', uhrzeit_bis: '11:30:00', beschreibung: 'x', ist_privat: false }),
      { betreff: 'Messe', datum: '2026-12-15', bisDatum: null, ganztags: false, von: '10:00', bis: '11:30', beschreibung: 'x', teilnehmer: [], privat: false })
    const g = terminAusAktivitaet({ art: 'termin', betreff: null, datum: '2026-12-15', bis_datum: '2026-12-17', ganztags: true, uhrzeit_von: null })
    assert.equal(g.ganztags, true); assert.equal(g.von, null); assert.equal(g.bisDatum, '2026-12-17'); assert.equal(g.betreff, 'termin')
    assert.equal(terminAusAktivitaet({ betreff: 'A', datum: '2026-12-15', ganztags: false, uhrzeit_von: null }).ganztags, true)
  })

  test('Route: erst suchen, dann ändern – neu anlegen nur mit „anlegen“', () => {
    const r = quelle('src/app/api/crm/outlook-termin/route.ts')
    const suchen = r.indexOf('kalenderTerminFinden('), aendern = r.indexOf('kalenderTerminAendern('), keine = r.indexOf("if (!body.anlegen)"), anlegen = r.indexOf('kalenderTerminAnlegen(r.v.token')
    assert.ok(suchen > 0 && suchen < aendern && aendern < keine && keine < anlegen)
    assert.match(r, /\.eq\('id', aktivitaetId\)\.eq\('tenant_id', r\.v\.tenantId\)/)
    assert.match(r, /if \(aktErr\) return/)
  })

  test('privat ändert nur, wer den Termin angelegt hat – und nur, wenn das Formular das Feld führt', () => {
    const a = quelle('src/app/(dashboard)/crm/actions.ts')
    assert.match(a, /if \(formData\.has\('privat_feld'\)\) \{[\s\S]{0,300}vorher\.erstellt_von !== user\.id\) throw new AktionsFehler/)
    const k = quelle('src/app/(dashboard)/crm/CRMUebersichtClient.tsx')
    assert.match(k, /viewAkt\.erstellt_von === userId && \([\s\S]{0,200}name="privat_feld"/)
    for (const p of ['src/app/(dashboard)/crm/kontakte/[id]/KontaktDetailClient.tsx', 'src/app/(dashboard)/crm/firmen/[id]/FirmaDetailClient.tsx'])
      assert.doesNotMatch(quelle(p), /privat_feld/, 'Detailseiten führen das Feld nicht – privat bleibt dort unverändert')
  })

  test('Kalender gleicht Outlook nach Anlegen, Bearbeiten und Verschieben ab', () => {
    const k = quelle('src/app/(dashboard)/crm/CRMUebersichtClient.tsx')
    assert.match(k, /outlookAbgleich\(neuId, true, eingeladen\)/)
    assert.match(k, /outlookAbgleich\(aktId, spiegeln\)/)
    assert.equal((k.match(/void outlookAbgleich\(id, false\)/g) ?? []).length, 2)
    assert.match(k, /if \(!res\.ok\) return \{ ok: false/)
  })

  test('Bearbeiten-Formular führt die Uhrzeit (Speichern machte den Termin sonst ganztägig)', () => {
    const k = quelle('src/app/(dashboard)/crm/CRMUebersichtClient.tsx')
    const form = k.slice(k.indexOf('Aktivität bearbeiten'), k.indexOf('Pipeline-Eintrag bearbeiten'))
    assert.match(form, /type="time" name="uhrzeit_von" defaultValue=\{viewAkt\.ganztags \? '' :/)
    assert.match(form, /type="time" name="uhrzeit_bis"/)
  })
})

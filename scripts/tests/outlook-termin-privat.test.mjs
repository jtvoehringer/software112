// Private CRM-Termine in Outlook (14.12.2026): Ein Termin mit „Privater Termin (nur für mich sichtbar)“ und
// „In Outlook anlegen“ entstand in Outlook als normaler Termin – Kollegen mit Kalenderfreigabe und die
// Frei/Belegt-Anzeige konnten den Betreff sehen. Er wird jetzt mit Vertraulichkeit „private“ angelegt.
//
// Aufruf:  npm run -s test:csv   (alle scripts/tests/*.test.mjs)

import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { kalenderTerminKoerper, freiBelegtZeilen } from '../../src/lib/m365/kalenderTermin.ts'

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

  test('Formular, Route und Graph-Aufruf reichen das Kennzeichen durch', () => {
    assert.match(quelle('src/app/(dashboard)/crm/CRMUebersichtClient.tsx'), /privat: fd\.get\('ist_privat'\) === 'true'/)
    assert.match(quelle('src/app/api/crm/outlook-termin/route.ts'), /privat: body\.privat === true/)
    assert.match(quelle('src/lib/m365/graph.ts'), /graphPost\(accessToken, '\/me\/events', body\)/)
    assert.match(quelle('src/lib/m365/graph.ts'), /const body = kalenderTerminKoerper\(t\)/)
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
    const r = quelle('src/app/api/crm/outlook-kalender/route.ts')
    assert.match(r, /\$select=[^`]*sensitivity/)
    assert.match(r, /ist_privat:\s+e\.sensitivity === 'private'/)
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

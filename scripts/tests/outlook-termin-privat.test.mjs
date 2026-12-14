// Private CRM-Termine in Outlook (14.12.2026): Ein Termin mit „Privater Termin (nur für mich sichtbar)“ und
// „In Outlook anlegen“ entstand in Outlook als normaler Termin – Kollegen mit Kalenderfreigabe und die
// Frei/Belegt-Anzeige konnten den Betreff sehen. Er wird jetzt mit Vertraulichkeit „private“ angelegt.
//
// Aufruf:  npm run -s test:csv   (alle scripts/tests/*.test.mjs)

import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { kalenderTerminKoerper } from '../../src/lib/m365/kalenderTermin.ts'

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

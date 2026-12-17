// Kalender des gemeinsamen Postfachs (office@ …) im CRM-Kalender (Jörgen, 17.12.2026):
// Bisher wurde nur der eigene Kalender (/me) gespiegelt.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { geteiltesPostfach, hatGeteilteKalender, kalenderAnsichtUrl, ohneEigene, spiegelEintraege } from '../../src/lib/m365/kalenderSpiegel.ts'

const lies = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const termin = (o = {}) => ({ id: 'A1', subject: 'Verkostung', start: { dateTime: '2026-12-18T09:00:00.0000000' }, end: { dateTime: '2026-12-18T10:30:00.0000000' }, isAllDay: false, webLink: 'https://outlook.example/a1', sensitivity: 'normal', iCalUId: 'UID-1', ...o })

test('gemeinsames Postfach: nur gültige Adresse, nicht die eigene', () => {
  assert.equal(geteiltesPostfach(' Office@Beispiel.at ', 'k@beispiel.at'), 'office@beispiel.at')
  assert.equal(geteiltesPostfach('k@beispiel.at', 'K@Beispiel.at'), null)
  for (const m of [null, undefined, '', 'office', 'a@b', 'x/../me@beispiel.at', 'a b@beispiel.at', 'a@beispiel.at?x=1']) assert.equal(geteiltesPostfach(m, 'k@beispiel.at'), null)
})

test('Leserecht auf geteilte Kalender nur mit .Shared im Scope der Verbindung', () => {
  assert.equal(hatGeteilteKalender('offline_access Calendars.Read Calendars.ReadWrite'), false)
  assert.equal(hatGeteilteKalender('Calendars.Read Calendars.Read.Shared Mail.ReadWrite.Shared'), true)
  assert.equal(hatGeteilteKalender('calendars.readwrite.shared'), true)
  assert.equal(hatGeteilteKalender('Mail.ReadWrite.Shared Mail.Send.Shared'), false)
  assert.equal(hatGeteilteKalender(null), false)
})

test('Kalenderansicht: /me bzw. /users/<Postfach>, Adresse kodiert', () => {
  assert.match(kalenderAnsichtUrl(null, '2026-12-01', '2026-12-31'), /^https:\/\/graph\.microsoft\.com\/v1\.0\/me\/calendarView\?startDateTime=2026-12-01T00%3A00%3A00&endDateTime=2026-12-31T23%3A59%3A59&/)
  const u = kalenderAnsichtUrl('office@beispiel.at', '2026-12-01', '2026-12-31')
  assert.match(u, /\/v1\.0\/users\/office%40beispiel\.at\/calendarView\?/)
  assert.match(u, /iCalUId/)
})

test('Einträge: Kennung je Quelle, Postfach am Eintrag, privat, ganztägig mit Enddatum', () => {
  const [eigen] = spiegelEintraege([termin()])
  assert.equal(eigen.id, 'o_A1'); assert.equal(eigen.postfach, undefined)
  assert.equal(eigen.uhrzeit_von, '09:00:00'); assert.equal(eigen.uhrzeit_bis, '10:30:00')
  const [geteilt] = spiegelEintraege([termin({ sensitivity: 'private' })], 'office@beispiel.at')
  assert.equal(geteilt.id, 'og_A1'); assert.equal(geteilt.postfach, 'office@beispiel.at'); assert.equal(geteilt.ist_privat, true)
  const [messe] = spiegelEintraege([termin({ isAllDay: true, start: { dateTime: '2026-12-30T00:00:00' }, end: { dateTime: '2027-01-02T00:00:00' } })])
  assert.equal(messe.bis_datum, '2027-01-01'); assert.equal(messe.uhrzeit_von, null)
  assert.deepEqual(spiegelEintraege([termin({ isCancelled: true }), termin({ start: {} })]), [])
  assert.equal(spiegelEintraege([termin({ subject: '' })])[0].titel, '(kein Betreff)')
})

test('Termin, der in beiden Kalendern steht, erscheint nur einmal', () => {
  const eigene = [termin({ id: 'E1' })]
  const geteilt = [termin({ id: 'G1' }), termin({ id: 'G2', iCalUId: 'UID-2' }), termin({ id: 'G3', iCalUId: undefined }),
    termin({ id: 'G4', start: { dateTime: '2026-12-25T09:00:00.0000000' } })]   // selbe Serie, anderer Tag
  assert.deepEqual(ohneEigene(geteilt, eigene).map(e => e.id), ['G2', 'G3', 'G4'])
})

test('Route und Scope: gemeinsamer Kalender hängt am Schalter, sein Fehler hält eigene Termine nicht zurück', () => {
  const g = lies('src/lib/m365/graph.ts')
  assert.match(g, /export const M365_SCOPE_KALENDER = `\$\{M365_SCOPE\} Calendars\.ReadWrite Calendars\.Read\.Shared`/)
  assert.doesNotMatch(g.match(/export const M365_SCOPE = '([^']+)'/)[1], /Calendars\.Read\.Shared/)
  const r = lies('src/app/api/crm/outlook-kalender/route.ts')
  assert.match(r, /geteiltesPostfach\(c\.monitored_email, c\.email_address\)/)
  assert.match(r, /hatGeteilteKalender\(c\.m365_scope\)/)
  assert.match(r, /ohneEigene\(geteilt\.events, eigene\.events\), postfach/)
  assert.match(r, /\{ eintraege, \.\.\.\(postfachHinweis \? \{ postfachHinweis \} : \{\}\) \}/)
  assert.match(lies('src/app/(dashboard)/crm/CRMUebersichtClient.tsx'), /setPostfachHinweis\(/)
})

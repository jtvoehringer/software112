// Outlook-Verbindung ohne Adresse (15.12.2026, Weingut Gebeshuber): Ohne Zustimmung für
// User.Read scheiterte /me, die Verbindung wurde ohne Adresse gespeichert und die Person
// fehlte in der Kollegenliste des Kalenders. Die Adresse kommt jetzt ersatzweise aus dem
// ID-Token der Anmeldung.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { kontoAusIdToken, kontoDerVerbindung, M365_SCOPE_OPENID } from '../../src/lib/m365/idToken.ts'

const b64url = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const token = (claims) => `${b64url({ alg: 'RS256' })}.${b64url(claims)}.signatur`
const lies = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')

test('ID-Token: Adresse aus email, sonst preferred_username, Name mit Umlaut', () => {
  assert.deepEqual(kontoAusIdToken(token({ email: 'office@beispiel.at', name: 'Jörg Müller' })), { adresse: 'office@beispiel.at', name: 'Jörg Müller' })
  assert.equal(kontoAusIdToken(token({ preferred_username: 'k@beispiel.at' })).adresse, 'k@beispiel.at')
  assert.equal(kontoAusIdToken(token({ preferred_username: '+43123456', upn: 'u@beispiel.at' })).adresse, 'u@beispiel.at')
})

test('ID-Token: Unlesbares liefert leere Werte statt eines Fehlers', () => {
  for (const t of [undefined, null, 42, '', 'a.b', 'a.###.c', `x.${Buffer.from('[1]').toString('base64url')}.y`, token({ email: 'keine adresse' })]) {
    assert.deepEqual(kontoAusIdToken(t), { adresse: '', name: '' })
  }
})

test('Verbindung: Graph-Profil zuerst, ohne Profil das ID-Token', () => {
  const t = token({ email: 'token@beispiel.at', name: 'Aus Token' })
  assert.deepEqual(kontoDerVerbindung({ mail: 'graph@beispiel.at', displayName: 'Aus Graph' }, t), { adresse: 'graph@beispiel.at', name: 'Aus Graph' })
  assert.deepEqual(kontoDerVerbindung({ userPrincipalName: 'upn@beispiel.at' }, undefined), { adresse: 'upn@beispiel.at', name: 'upn@beispiel.at' })
  assert.deepEqual(kontoDerVerbindung({}, t), { adresse: 'token@beispiel.at', name: 'Aus Token' })
  assert.deepEqual(kontoDerVerbindung({}, undefined), { adresse: '', name: '' })
})

test('Benutzeranmeldung fordert die OpenID-Scopes an, die Betriebsverbindung nicht', () => {
  assert.equal(M365_SCOPE_OPENID, 'openid profile email')
  const g = lies('src/lib/m365/graph.ts')
  assert.match(g, /export function m365BenutzerScope[\s\S]{0,120}\$\{m365ScopeFuer\(tenantCfg\)\} \$\{M365_SCOPE_OPENID\}/)
  assert.doesNotMatch(g.match(/export const M365_SCOPE = '([^']+)'/)[1], /openid|User\.Read/)
  for (const p of ['src/app/api/auth/m365/user/route.ts', 'src/app/api/auth/m365/user/callback/route.ts']) {
    const s = lies(p)
    assert.match(s, /m365BenutzerScope\(c\)/)
    assert.doesNotMatch(s, /m365ScopeFuer/)
  }
  assert.match(lies('src/app/api/auth/m365/user/callback/route.ts'), /kontoDerVerbindung\(me, tokens\.id_token\)/)
})

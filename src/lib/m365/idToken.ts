// Adresse und Name eines Microsoft-Kontos aus dem ID-Token der Anmeldung.
// Der /me-Aufruf von Graph braucht User.Read – fehlt diese Zustimmung, blieb die
// Adresse der Verbindung leer und die Person war für Kollegen im Kalender
// unsichtbar („Keine Kollegin/kein Kollege hat bisher ein Outlook-Konto verbunden“).
// Das ID-Token kommt mit den OpenID-Scopes (openid profile email), die jede
// Entra-App ohne weitere Freigabe bekommt, direkt vom Token-Endpunkt (TLS) –
// eine Signaturprüfung ist für diesen Zweck nicht nötig.
// Ohne Importe, damit node:test die Datei direkt laden kann.

/** Zusatz zum Scope der Benutzeranmeldung, damit Microsoft ein ID-Token liefert */
export const M365_SCOPE_OPENID = 'openid profile email'

function text(v: unknown): string {
  return typeof v === 'string' ? v.trim() : ''
}

/** Liest E-Mail-Adresse und Anzeigename aus einem ID-Token; unlesbar → leere Werte */
export function kontoAusIdToken(idToken: unknown): { adresse: string; name: string } {
  const leer = { adresse: '', name: '' }
  if (typeof idToken !== 'string') return leer
  const teile = idToken.split('.')
  if (teile.length !== 3) return leer
  try {
    const b64 = teile[1].replace(/-/g, '+').replace(/_/g, '/')
    const bytes = Uint8Array.from(atob(b64), z => z.charCodeAt(0))
    const claims = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>
    if (!claims || typeof claims !== 'object') return leer
    const kandidaten = [text(claims.email), text(claims.preferred_username), text(claims.upn)]
    const adresse = kandidaten.find(k => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(k)) ?? ''
    return { adresse, name: text(claims.name) }
  } catch {
    return leer
  }
}

/** Adresse und Name der Verbindung: Graph-Profil zuerst, sonst das ID-Token */
export function kontoDerVerbindung(me: Record<string, unknown> | null | undefined, idToken: unknown): { adresse: string; name: string } {
  const ausToken = kontoAusIdToken(idToken)
  const adresse = text(me?.mail) || text(me?.userPrincipalName) || ausToken.adresse
  const name = text(me?.displayName) || ausToken.name || adresse
  return { adresse, name }
}

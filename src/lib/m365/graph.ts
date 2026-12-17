import { decryptPass, encryptPass } from '@/lib/email/crypto'
import { ereignisMelden } from '@/lib/system/ereignis'
import { M365TokenFehler, neuVerbindenVermerk, refreshScope, tokenFehler, istNeuVerbinden, NEU_VERBINDEN_TEXT } from './tokenFehler'
import { AktionsFehler } from '@/lib/fehler'
import { M365_ZEITZONE, kalenderTerminKoerper, kalenderTerminSuchPfad, freiBelegtZeilen, type KalenderTermin } from './kalenderTermin'
import { M365_SCOPE_OPENID } from './idToken'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = Record<string, any>

const GRAPH_BASE = 'https://graph.microsoft.com/v1.0'

// Delegierte Berechtigungen (18.9.2026: geteilte Mailbox lieferte 403
// ErrorAccessDenied trotz Vollzugriff): für /users/<geteilte Mailbox>/… braucht
// Graph zusätzlich die *.Shared-Scopes - Mail.ReadWrite allein gilt nur für
// das eigene Postfach (/me). Die App-Registrierung in Entra muss diese
// Berechtigungen ebenfalls führen, danach „Trennen & neu verbinden“.
export const M365_SCOPE = 'offline_access Mail.ReadWrite Mail.ReadWrite.Shared Mail.Send Mail.Send.Shared Calendars.Read'
// Erweiterung (22.9.2026): Termine aus dem CRM in Outlook anlegen (Einladung an Kollegen).
// Wird nur angefordert, wenn tenant_einstellungen.m365_kalender_schreiben gesetzt ist –
// die Entra-App muss Calendars.ReadWrite führen, sonst scheitert die Anmeldung.
// Seit 17.12.2026 gehört Calendars.Read.Shared dazu: der Kalender des gemeinsamen Postfachs
// (office@ …) wird in den CRM-Kalender gespiegelt. Beide Berechtigungen hängen am selben
// Schalter – er darf erst gesetzt werden, wenn Entra beide führt.
export const M365_SCOPE_KALENDER = `${M365_SCOPE} Calendars.ReadWrite Calendars.Read.Shared`

/** Scope für einen Betrieb: erweitert, wenn der Kalender-Schreibschalter gesetzt ist */
export function m365ScopeFuer(tenantCfg: R | null | undefined): string {
  return tenantCfg?.m365_kalender_schreiben ? M365_SCOPE_KALENDER : M365_SCOPE
}

/**
 * Scope der persönlichen Anmeldung eines Benutzers: zusätzlich die OpenID-Scopes, damit
 * Microsoft ein ID-Token mit Adresse und Name liefert (siehe idToken.ts). Nur hier – die
 * Betriebsverbindung erneuert ihr Token mit M365_SCOPE und darf nichts Neues anfordern.
 */
export function m365BenutzerScope(tenantCfg: R | null | undefined): string {
  return `${m365ScopeFuer(tenantCfg)} ${M365_SCOPE_OPENID}`
}

/** Hat die Benutzer-Verbindung das Schreibrecht auf den Kalender erhalten? */
export function hatKalenderSchreibrecht(userCfg: R | null | undefined): boolean {
  return typeof userCfg?.m365_scope === 'string' && userCfg.m365_scope.includes('Calendars.ReadWrite')
}

export function m365AuthUrl(tenantId: string, clientId: string, redirectUri: string, state: string, scope: string = M365_SCOPE): string {
  const params = new URLSearchParams({
    client_id:     clientId,
    response_type: 'code',
    redirect_uri:  redirectUri,
    scope,
    state,
    response_mode: 'query',
  })
  return `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/authorize?${params}`
}

export async function exchangeCodeForTokens(
  tenantId: string, clientId: string, clientSecret: string,
  code: string, redirectUri: string, scope: string = M365_SCOPE
): Promise<{ access_token: string; refresh_token: string; expires_in: number; scope?: string; id_token?: string }> {
  const res = await fetch(`https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId, client_secret: clientSecret,
      code, redirect_uri: redirectUri, grant_type: 'authorization_code',
      scope,
    }),
  })
  if (!res.ok) throw new AktionsFehler(`Token-Austausch fehlgeschlagen: ${await res.text()}`)
  return res.json()
}

export async function refreshAccessToken(
  tenantId: string, clientId: string, clientSecret: string, refreshToken: string, scope: string = M365_SCOPE
): Promise<{ access_token: string; refresh_token?: string; expires_in: number; scope?: string }> {
  const res = await fetch(`https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId, client_secret: clientSecret,
      refresh_token: refreshToken, grant_type: 'refresh_token',
      scope,
    }),
  })
  // KAN-125: eingestufter Fehler (neu verbinden / App / vorübergehend) statt rohem JSON
  if (!res.ok) throw tokenFehler(res.status, await res.text())
  return res.json()
}

export async function graphGet(accessToken: string, path: string): Promise<R> {
  const res = await fetch(`${GRAPH_BASE}${path}`, {
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
  })
  if (!res.ok) throw new AktionsFehler(`Graph GET ${path} fehlgeschlagen: ${res.status}`)
  return res.json()
}

export async function graphPost(accessToken: string, path: string, body: unknown): Promise<R | null> {
  const res = await fetch(`${GRAPH_BASE}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new AktionsFehler(`Graph POST ${path} fehlgeschlagen: ${res.status} ${await res.text()}`)
  return (res.status === 202 || res.status === 204) ? null : res.json()
}

// Gültigen Access-Token aus DB laden (ggf. refreshen)
export async function getValidAccessToken(cfg: R, admin: R): Promise<string> {
  if (!cfg.m365_access_token_enc || !cfg.m365_refresh_token_enc)
    throw new AktionsFehler('M365 nicht verbunden – bitte OAuth2-Verbindung in den Admin-Einstellungen herstellen')

  const expiresAt = cfg.m365_token_expires_at ? new Date(cfg.m365_token_expires_at) : new Date(0)
  const needsRefresh = expiresAt.getTime() - Date.now() < 5 * 60 * 1000  // 5 min Puffer

  if (!needsRefresh) return decryptPass(cfg.m365_access_token_enc)

  // Token erneuern
  const clientSecret = decryptPass(cfg.m365_client_secret_enc)
  const refreshToken = decryptPass(cfg.m365_refresh_token_enc)
  let tokens: Awaited<ReturnType<typeof refreshAccessToken>>
  try {
    tokens = await refreshAccessToken(cfg.m365_tenant_id, cfg.m365_client_id, clientSecret, refreshToken)
  } catch (e) {
    // KAN-125: Fehler der Betriebs-Verbindung (Webhook, Versand) sichtbar machen statt still zu scheitern
    if (e instanceof M365TokenFehler && e.art !== 'voruebergehend') {
      void ereignisMelden({ art: 'server', quelle: 'm365/betrieb', meldung: `Betriebs-Verbindung: ${e.message}`, tenantId: cfg.tenant_id ?? null })
    }
    throw e
  }

  // In DB speichern
  { const { error: e } = await (admin.from('tenant_einstellungen') as any).update({
    m365_access_token_enc:  encryptPass(tokens.access_token),
    ...(tokens.refresh_token ? { m365_refresh_token_enc: encryptPass(tokens.refresh_token) } : {}),
    m365_token_expires_at:  new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
  }).eq('tenant_id', cfg.tenant_id)
    if (e) void ereignisMelden({ art: 'db', quelle: 'm365/tenant_einstellungen', meldung: e.message }) }

  return tokens.access_token
}


// Per-User Token: App-Credentials aus tenantCfg, User-Token aus userCfg
//
// tenantId/userId als eigene Parameter (statt aus userCfg.id): jeder bisherige Aufrufer
// selektiert user_email_connections OHNE 'id' in der select()-Liste (nur die m365_/imap_-
// Felder), d.h. userCfg.id war hier bereits vorher immer undefined und das .eq('id', ...)
// beim Update hat still KEINE Zeile getroffen - der aktualisierte Token wurde also nie
// gespeichert. Zusätzlich fehlte hier die für diese App sonst überall verbindliche
// tenant_id-Filterung (RLS allein reicht nicht, siehe check-tenant-isolation.js). Da jeder
// Aufrufer tenantId (aus getCurrentMembership()) und die User-Id ohnehin schon zur Hand hat
// (beides wird für die vorausgehende user_email_connections-Abfrage gebraucht), ist das
// Durchreichen hier der korrekte, minimal-invasive Fix für beide Probleme gleichzeitig.
//
// KAN-135: `admin` muss der Service-Role-Client sein – Benutzer haben auf
// user_email_connections weder UPDATE noch SELECT auf die Token-Spalten. tenantId
// kommt aus der Mitgliedschaft, userId aus getUser() (bzw. der Zeile beim Cron).
export async function getValidUserAccessToken(
  userCfg: R, tenantCfg: R, admin: R, tenantId: string, userId: string
): Promise<string> {
  if (!userCfg.m365_access_token_enc) {
    // KAN-125: markierte Verbindung – nicht bei Microsoft nachfragen
    if (istNeuVerbinden(userCfg.email_spiegel_info)) throw new M365TokenFehler('neu_verbinden', null, NEU_VERBINDEN_TEXT)
    throw new AktionsFehler('Mailbox nicht verbunden')
  }

  const expiresAt = userCfg.m365_token_expires_at ? new Date(userCfg.m365_token_expires_at) : new Date(0)
  const needsRefresh = expiresAt.getTime() - Date.now() < 5 * 60 * 1000

  if (!needsRefresh) return decryptPass(userCfg.m365_access_token_enc)

  // Token erneuern: App-Credentials aus tenant_einstellungen
  const clientSecret  = decryptPass(tenantCfg.m365_client_secret_enc)
  const refreshToken  = decryptPass(userCfg.m365_refresh_token_enc)
  // 'common' für multi-tenant: funktioniert für alle Microsoft-Tenants
  // Refresh mit genau dem Scope, den die Verbindung erhalten hat (Altverbindungen: Basis-Scope) –
  // ein größerer Scope als konsentiert würde den Refresh und damit das ganze Postfach blockieren.
  // KAN-125: den gespeicherten Scope hier selbst laden (die meisten Aufrufer selektieren ihn nicht) und immer
  // mit offline_access anfordern (sonst kein neuer Refresh-Token).
  let gespeichert: unknown = userCfg.m365_scope
  if (gespeichert === undefined) {
    const { data: sc, error: scErr } = await admin.from('user_email_connections')
      .select('m365_scope').eq('tenant_id', tenantId).eq('user_id', userId).maybeSingle()
    if (scErr) throw new AktionsFehler(`Daten konnten nicht geladen werden: ${scErr.message}`)
    gespeichert = (sc as R | null)?.m365_scope ?? null
  }
  let tokens: Awaited<ReturnType<typeof refreshAccessToken>>
  try {
    tokens = await refreshAccessToken('common', tenantCfg.m365_client_id, clientSecret, refreshToken, refreshScope(gespeichert, M365_SCOPE))
  } catch (e) {
    if (e instanceof M365TokenFehler && e.art === 'neu_verbinden') {
      // Tokens sind wertlos: entfernen und vermerken – Spiegelung und Seiten fragen Microsoft nicht mehr (KAN-125)
      const { error: me } = await admin.from('user_email_connections').update({
        m365_access_token_enc: null, m365_refresh_token_enc: null, m365_token_expires_at: null,
        email_spiegel_info: neuVerbindenVermerk(e.code, new Date()),
        aktualisiert_am: new Date().toISOString(),
      }).eq('tenant_id', tenantId).eq('user_id', userId)
      void ereignisMelden({
        art: 'server', quelle: 'm365/benutzer',
        meldung: me ? `Neu verbinden nötig, Markierung gescheitert: ${me.message}` : `Postfach-Verbindung muss neu hergestellt werden${e.code ? ` (${e.code})` : ''}`,
        tenantId, userId,
      })
    } else if (e instanceof M365TokenFehler && e.art === 'app') {
      void ereignisMelden({ art: 'server', quelle: 'm365/benutzer', meldung: e.message, tenantId, userId })
    }
    throw e
  }

  // Neuen Token in user_email_connections speichern - eindeutig über (tenant_id, user_id)
  // identifiziert (der Primärschlüssel 'id' steht hier wie erläutert nicht zur Verfügung).
  { const { error: e } = await (admin.from('user_email_connections') as any).update({
    m365_access_token_enc:  encryptPass(tokens.access_token),
    ...(tokens.refresh_token ? { m365_refresh_token_enc: encryptPass(tokens.refresh_token) } : {}),
    m365_token_expires_at:  new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
    // KAN-125: tatsächlich erteilter Scope – künftige Refreshes fordern genau diesen an
    ...(tokens.scope ? { m365_scope: tokens.scope } : {}),
    aktualisiert_am:        new Date().toISOString(),
  }).eq('tenant_id', tenantId).eq('user_id', userId)
    if (e) void ereignisMelden({ art: 'db', quelle: 'm365/user_email_connections', meldung: e.message }) }

  return tokens.access_token
}

// Basis-URL für Graph-Mailbox-Aufrufe (Nachrichten-Modul).
//
// Vorher wurde userCfg.monitored_email allein als globaler Schalter benutzt:
// war eine geteilte Mailbox hinterlegt, zeigten ALLE Ansichten (Ordner, Liste,
// Detail, Löschen) ausschließlich diese - die eigene Mailbox war dann gar
// nicht mehr erreichbar. Jetzt bestimmt der pro Request mitgegebene 'mailbox'-
// Parameter ('own' = Standard, 'shared'), welche Mailbox angefragt wird, damit
// beide additiv nebeneinander angezeigt werden können (s. NachrichtenClient.tsx
// activeMailbox). Fällt auf 'own' zurück, falls 'shared' angefragt wird, aber
// keine geteilte Mailbox hinterlegt ist.
export function getMailboxBase(userCfg: R, mailbox: 'own' | 'shared' = 'own'): string {
  const monitoredEmail = userCfg?.monitored_email as string | undefined
  if (mailbox === 'shared' && monitoredEmail) {
    return `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(monitoredEmail)}`
  }
  return 'https://graph.microsoft.com/v1.0/me'
}

// ── Kalender: Termin anlegen (mit Einladung) und Frei/Belegt der Kollegen ───────
// Termin entsteht im Kalender des angemeldeten Benutzers; Kollegen stehen als
// Teilnehmer drauf und bekommen die Einladung von Outlook zugestellt – so landet
// der Termin ohne Zugriff auf fremde Kalender bei allen Beteiligten.

export { M365_ZEITZONE, kalenderTerminKoerper, type KalenderTermin }

export async function kalenderTerminAnlegen(accessToken: string, t: KalenderTermin, aktivitaetId?: string | null): Promise<{ id: string; webLink: string | null }> {
  const res = await graphPost(accessToken, '/me/events', kalenderTerminKoerper(t, aktivitaetId))
  return { id: (res?.id as string) ?? '', webLink: (res?.webLink as string) ?? null }
}

/** Den zu einer CRM-Aktivität gespiegelten Termin im Kalender des Benutzers suchen (null = noch nicht gespiegelt) */
export async function kalenderTerminFinden(accessToken: string, aktivitaetId: string): Promise<{ id: string; webLink: string | null } | null> {
  const res = await graphGet(accessToken, kalenderTerminSuchPfad(aktivitaetId))
  const e = ((res?.value ?? []) as R[])[0]
  return e?.id ? { id: e.id as string, webLink: (e.webLink as string) ?? null } : null
}

/** Bestehenden Outlook-Termin an die CRM-Aktivität angleichen (Betreff, Zeit, Beschreibung, Vertraulichkeit) – Teilnehmer bleiben */
export async function kalenderTerminAendern(accessToken: string, eventId: string, t: KalenderTermin, aktivitaetId: string): Promise<void> {
  const pfad = `/me/events/${encodeURIComponent(eventId)}`
  const res = await fetch(`${GRAPH_BASE}${pfad}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(kalenderTerminKoerper(t, aktivitaetId, true)),
  })
  if (!res.ok) throw new AktionsFehler(`Graph PATCH /me/events fehlgeschlagen: ${res.status} ${(await res.text()).slice(0, 300)}`)
}

export type FreiBelegt = { email: string; verfuegbar: boolean; belegt: { von: string; bis: string; status: string; betreff?: string | null; privat?: boolean }[]; fehler?: string }

/** Frei/Belegt-Zeiten (getSchedule) für bis zu 20 Adressen in einem Zeitraum – braucht nur Calendars.Read */
export async function kalenderFreiBelegt(accessToken: string, emails: string[], start: string, end: string): Promise<FreiBelegt[]> {
  if (emails.length === 0) return []
  const res = await fetch(`${GRAPH_BASE}/me/calendar/getSchedule`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json', Prefer: `outlook.timezone="${M365_ZEITZONE}"` },
    body: JSON.stringify({
      schedules: emails.slice(0, 20),
      startTime: { dateTime: start, timeZone: M365_ZEITZONE },
      endTime:   { dateTime: end,   timeZone: M365_ZEITZONE },
      availabilityViewInterval: 30,
    }),
  })
  if (!res.ok) throw new AktionsFehler(`Graph getSchedule fehlgeschlagen: ${res.status} ${(await res.text()).slice(0, 300)}`)
  const data = await res.json() as R
  return ((data.value ?? []) as R[]).map(s => ({
    email: s.scheduleId as string,
    verfuegbar: !s.error,
    fehler: s.error?.message as string | undefined,
    belegt: freiBelegtZeilen((s.scheduleItems ?? []) as R[]),
  }))
}

export { encryptPass, decryptPass }

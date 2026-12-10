import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { NextRequest, NextResponse } from 'next/server'
import { exchangeCodeForTokens, encryptPass } from '@/lib/m365/graph'
import { pruefeState, loescheNonceCookie, NONCE_COOKIE } from '@/lib/m365/state'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { schreibSperre } from '@/lib/auth/sperren'
import type { UserRole } from '@/lib/auth/roles'
import { AktionsFehler } from '@/lib/fehler'
import { rueckwegUrsprung, rueckwegCookieDomain } from '@/lib/app/adresse'
import { m365RueckwegZiel } from '@/lib/m365/rueckweg'

export const dynamic = 'force-dynamic'
type R = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

// zwei-faktor-ausnahme: OAuth-Rückkehr von Microsoft – signierter State + Einmal-Cookie + Abgleich mit dem Sitzungs-User; den State stellt nur /api/auth/m365 aus, das aal2 prüft
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl
  const code  = searchParams.get('code')
  const state = searchParams.get('state') ?? ''
  const error = searchParams.get('error')

  // State prüfen (Signatur, Ablauf, Einmal-Wert aus dem Cookie) und mit der angemeldeten
  // Sitzung abgleichen – sonst könnte ein fremdes Postfach untergeschoben werden (Befund S1)
  // KAN-221: Microsoft kehrt unter der Basis immer auf die Hauptdomain zurück – Cookie gilt für die Basis, der
  // Rückweg führt auf die Adresse des Betriebs aus dem State
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host')
  const cookieDomain = rueckwegCookieDomain(host)
  const geprueft = pruefeState(state, req.cookies.get(NONCE_COOKIE)?.value, 'betrieb')
  if (!geprueft) return loescheNonceCookie(NextResponse.redirect(new URL('/admin/mandanten?m365_error=invalid_state', req.url)), cookieDomain)
  const tenantId = geprueft.tenantId
  const zurueck = `/admin/mandanten/${tenantId}`
  const admin = createSupabaseAdminClient()
  const ziel = await m365RueckwegZiel(req, admin, tenantId)
  const fertig = (pfad: string) => loescheNonceCookie(NextResponse.redirect(ziel(pfad)), cookieDomain)
  const { data: { user: sitzung } } = await (await createSupabaseServerClient()).auth.getUser()
  if (!sitzung || sitzung.id !== geprueft.userId)
    return fertig(`${zurueck}?m365_error=session_mismatch`)

  if (error) return fertig(`${zurueck}?m365_error=${encodeURIComponent(error)}`)
  if (!code) return fertig(`${zurueck}?m365_error=no_code`)

  // KAN-5: Nur-Lesen-Modus des Betriebs aus dem State (nicht des gerade aktiven) – die Tokens
  // landen per Service-Role in tenant_einstellungen, die Datenbank-Sperre greift hier nicht
  const { data: mitglied, error: mitgliedErr } = await (admin.from('tenant_memberships') as any)
    .select('role').eq('tenant_id', tenantId).eq('user_id', sitzung.id).eq('aktiv', true).maybeSingle()
  // KAN-252: ohne Rolle würde die Schreibsperre mit role: null geprüft
  if (mitgliedErr) return fertig(`${zurueck}?m365_error=db_fehler`)
  if (await schreibSperre({ tenantId, role: ((mitglied as R | null)?.role ?? null) as UserRole | null }))
    return fertig(`${zurueck}?m365_error=nur_lesen`)

  const { data: cfg, error: cfgErr } = await (admin.from('tenant_einstellungen') as any)
    .select('m365_tenant_id, m365_client_id, m365_client_secret_enc')
    .eq('tenant_id', tenantId).maybeSingle()
  if (cfgErr) return fertig(`${zurueck}?m365_error=db_fehler`)
  const c = cfg as R | null
  if (!c) return fertig(`${zurueck}?m365_error=tenant_not_found`)

  try {
    const { decryptPass } = await import('@/lib/email/crypto')
    const clientSecret  = decryptPass(c.m365_client_secret_enc)
    // dieselbe Ableitung wie beim Start (/api/auth/m365) – Microsoft verlangt die identische URI
    const redirectUri   = `${rueckwegUrsprung(host, req.headers.get('x-forwarded-proto'))}/api/auth/m365/callback`
    const tokens        = await exchangeCodeForTokens(c.m365_tenant_id, c.m365_client_id, clientSecret, code, redirectUri)

    // Mailbox-E-Mail via Graph ermitteln
    const meRes = await fetch('https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    })
    const me = await meRes.json() as R
    const userEmail = me.mail ?? me.userPrincipalName ?? ''

    // KAN-246: Ergebnis prüfen – vorher meldete die Seite „verbunden“, auch wenn die Tokens nicht gespeichert wurden
    const { data: gespeichert, error: speicherFehler } = await (admin.from('tenant_einstellungen') as any).update({
      m365_modul_aktiv:       true,
      m365_access_token_enc:  encryptPass(tokens.access_token),
      m365_refresh_token_enc: encryptPass(tokens.refresh_token),
      m365_token_expires_at:  new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
      m365_user_email:        userEmail,
    }).eq('tenant_id', tenantId).select('tenant_id')
    if (speicherFehler || !((gespeichert ?? []) as unknown[]).length) {
      throw new AktionsFehler(`Die Verbindung konnte nicht gespeichert werden${speicherFehler ? `: ${speicherFehler.message}` : ' (keine Einstellungen für den Betrieb)'}`)
    }

    return fertig(`${zurueck}?m365_ok=1`)
  } catch (err) {
    return fertig(`${zurueck}?m365_error=${encodeURIComponent(String(err))}`)
  }
}

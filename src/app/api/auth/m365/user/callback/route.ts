import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { NextRequest, NextResponse } from 'next/server'
import { exchangeCodeForTokens, encryptPass, m365BenutzerScope } from '@/lib/m365/graph'
import { kontoDerVerbindung } from '@/lib/m365/idToken'
import { ereignisMelden } from '@/lib/system/ereignis'
import { pruefeState, loescheNonceCookie, NONCE_COOKIE } from '@/lib/m365/state'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { rueckwegUrsprung, rueckwegCookieDomain } from '@/lib/app/adresse'
import { m365RueckwegZiel } from '@/lib/m365/rueckweg'

export const dynamic = 'force-dynamic'
type R = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

// zwei-faktor-ausnahme: OAuth-Rückkehr von Microsoft – signierter State + Einmal-Cookie + Abgleich mit dem Sitzungs-User; den State stellt nur /api/auth/m365/user aus, das aal2 prüft
// schreibsperre-ausnahme: persönliche Postfach-Verbindung (user_email_connections, keine Betriebsdaten) – auch im Nur-Lesen-Modus erlaubt, DB-Ausnahme ebenso (KAN-5)
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl
  const code  = searchParams.get('code')
  const state = searchParams.get('state') ?? ''
  const error = searchParams.get('error')

  // State prüfen (Signatur, Ablauf, Einmal-Wert aus dem Cookie) und mit der angemeldeten
  // Sitzung abgleichen – sonst könnte ein fremdes Postfach einem Konto untergeschoben
  // werden (Sicherheits-Welle 1, Befund S1)
  // KAN-221: Microsoft kehrt unter der Basis immer auf die Hauptdomain zurück – Cookie gilt für die Basis, der
  // Rückweg führt auf die Adresse des Betriebs aus dem State
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host')
  const cookieDomain = rueckwegCookieDomain(host)
  const geprueft = pruefeState(state, req.cookies.get(NONCE_COOKIE)?.value, 'benutzer')
  if (!geprueft) {
    console.error('[m365/user/callback] Ungültiger oder abgelaufener State')
    return loescheNonceCookie(NextResponse.redirect(new URL('/nachrichten?fehler=invalid_state', req.url)), cookieDomain)
  }
  const { tenantId, userId } = geprueft
  const admin = createSupabaseAdminClient()
  const ziel = await m365RueckwegZiel(req, admin, tenantId)
  const fertig = (pfad: string) => loescheNonceCookie(NextResponse.redirect(ziel(pfad)), cookieDomain)
  const { data: { user: sitzung } } = await (await createSupabaseServerClient()).auth.getUser()
  if (!sitzung || sitzung.id !== userId)
    return fertig('/nachrichten?fehler=session_mismatch')

  if (error) return fertig(`/nachrichten?fehler=${encodeURIComponent(error)}`)
  if (!code) return fertig('/nachrichten?fehler=no_code')

  const { data: cfg, error: cfgErr } = await (admin.from('tenant_einstellungen') as any)
    .select('m365_tenant_id, m365_client_id, m365_client_secret_enc, m365_kalender_schreiben')
    .eq('tenant_id', tenantId).maybeSingle()
  if (cfgErr) return fertig('/nachrichten?fehler=db_fehler')
  const c = cfg as R | null
  if (!c) return fertig('/nachrichten?fehler=tenant_not_found')

  try {
    const { decryptPass } = await import('@/lib/email/crypto')
    const clientSecret = decryptPass(c.m365_client_secret_enc)
    // dieselbe Ableitung wie beim Start (/api/auth/m365/user) – Microsoft verlangt die identische URI
    const redirectUri = `${rueckwegUrsprung(host, req.headers.get('x-forwarded-proto'))}/api/auth/m365/user/callback`

    const scope  = m365BenutzerScope(c)
    const tokens = await exchangeCodeForTokens('common', c.m365_client_id, clientSecret, code, redirectUri, scope)

    // Mailbox-E-Mail ermitteln
    const meRes = await fetch('https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName,displayName', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    })
    // KAN-125: gescheiterter /me-Aufruf (fehlende Zustimmung für User.Read) – keine Fehlerantwort als Adresse lesen
    const me = (meRes.ok ? await meRes.json() : {}) as R
    // Ohne User.Read bleibt /me leer – dann Adresse und Name aus dem ID-Token der Anmeldung
    const konto = kontoDerVerbindung(me, tokens.id_token)
    const emailAddress = konto.adresse
    const anzeigename  = konto.name

    // Per-User Verbindung speichern (UPSERT)
    { const { error: e } = await (admin.from('user_email_connections') as any).upsert({
      tenant_id:              tenantId,
      user_id:                userId,
      email_address:          emailAddress,
      anzeigename,
      m365_aktiv:             true,
      m365_access_token_enc:  encryptPass(tokens.access_token),
      m365_refresh_token_enc: encryptPass(tokens.refresh_token),
      m365_token_expires_at:  new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
      // tatsächlich erteilter Scope (Microsoft liefert ihn zurück; sonst der angeforderte)
      m365_scope:             (tokens.scope as string | undefined) || scope,
      aktualisiert_am:        new Date().toISOString(),
    }, { onConflict: 'tenant_id,user_id' })
      if (e) void ereignisMelden({ art: 'db', quelle: 'callback/user_email_connections', meldung: e.message }) }
    // KAN-125: Vermerk „Neu verbinden nötig“ zurücksetzen (der Upsert schreibt nur die übergebenen Spalten)
    { const { error: e } = await (admin.from('user_email_connections') as unknown as R)
      .update({ email_spiegel_info: null })
      .eq('tenant_id', tenantId).eq('user_id', userId).like('email_spiegel_info', 'Neu verbinden nötig%')
      if (e) void ereignisMelden({ art: 'db', quelle: 'callback/user_email_connections', meldung: e.message }) }

    return fertig('/nachrichten?verbunden=1')
  } catch (err) {
    console.error('[m365/user/callback] Fehler:', String(err))
    return fertig(`/nachrichten?fehler=${encodeURIComponent(String(err))}`)
  }
}

import { createSupabaseServerClient } from '@/lib/supabase/server'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { NextRequest, NextResponse } from 'next/server'
import { getValidUserAccessToken } from '@/lib/m365/graph'
import { M365TokenFehler, NEU_VERBINDEN_TEXT, istNeuVerbinden } from '@/lib/m365/tokenFehler'
import { geteiltesPostfach, hatGeteilteKalender, kalenderAnsichtUrl, ohneEigene, spiegelEintraege } from '@/lib/m365/kalenderSpiegel'
import { getCurrentMembership } from '@/lib/auth/roles'
import { pruefeZweiFaktor } from '@/lib/api/zweiFaktor'
import { leseKonflikt } from '@/lib/api/lesebereich'

export const dynamic = 'force-dynamic'
type R = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

// Spiegelt die Outlook-Kalendertermine des angemeldeten Users (per-User M365-Verbindung,
// siehe user_email_connections) und den Kalender seines gemeinsamen Postfachs in den CRM-Kalender. Liefert bewusst IMMER eine leere Liste
// (statt eines Fehlers) zurück, wenn keine aktive M365-Verbindung besteht oder der Abruf
// fehlschlägt – das Feature soll das CRM nie blockieren, sondern nur optional ergänzen.
export async function GET(req: NextRequest) {
  const zweiFaktor = await pruefeZweiFaktor()
  if (zweiFaktor) return zweiFaktor
  try {
    const von = req.nextUrl.searchParams.get('von')
    const bis = req.nextUrl.searchParams.get('bis')
    if (!von || !bis) return NextResponse.json({ eintraege: [] })

    const supabase = await createSupabaseServerClient()
    const admin    = createSupabaseAdminClient()

    const membership = await getCurrentMembership()
    const leseSperre = leseKonflikt(membership, 'crm')   // KAN-455: Lesebereich je Profil
    if (leseSperre) return leseSperre
    const tenantId = membership?.tenantId
    if (!tenantId) return NextResponse.json({ eintraege: [] })

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ eintraege: [] })

    const [{ data: cfg, error: cfgErr }, { data: tenantCfg, error: tenantCfgErr }] = await Promise.all([
      (admin.from('user_email_connections') as any)
        .select('m365_aktiv, m365_access_token_enc, m365_refresh_token_enc, m365_token_expires_at, m365_scope, email_spiegel_info, email_address, monitored_email')
        .eq('tenant_id', tenantId).eq('user_id', user.id).maybeSingle(),
      (admin.from('tenant_einstellungen') as any)
        .select('m365_tenant_id, m365_client_id, m365_client_secret_enc')
        .eq('tenant_id', tenantId).maybeSingle(),
    ])
    { const ladeFehler = [cfgErr, tenantCfgErr].find(Boolean)
      if (ladeFehler) return NextResponse.json({ error: `Daten konnten nicht geladen werden: ${ladeFehler.message}` }, { status: 500 }) }
    const c = cfg as R | null

    // KAN-125: Verbindung muss neu hergestellt werden → Hinweis statt stiller Leere
    if (c?.m365_aktiv && !c?.m365_access_token_enc && istNeuVerbinden(c.email_spiegel_info)) {
      return NextResponse.json({ eintraege: [], fehler: NEU_VERBINDEN_TEXT, neuVerbinden: true })
    }
    // Kein aktiv verbundenes M365-Konto → einfach keine Outlook-Termine anzeigen (kein Fehler)
    if (!c?.m365_aktiv || !c?.m365_access_token_enc) return NextResponse.json({ eintraege: [] })

    // Ab hier IST eine Verbindung vorhanden – ein Fehler ist also ein echtes Problem
    // (z.B. Token-Refresh-Race bei Microsoft), kein erwarteter "nicht verbunden"-Fall.
    // Wird geloggt (Vercel Function Logs) UND mit "fehler"-Feld an den Client zurückgegeben,
    // damit der Client die zuletzt erfolgreich geladenen Termine NICHT überschreibt/löscht.
    let token: string
    try {
      token = await getValidUserAccessToken(c, tenantCfg as R, admin, tenantId, user.id)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      console.error(`[outlook-kalender] Token-Fehler für user=${user.id} tenant=${tenantId}:`, msg)
      // KAN-125: eingestufte Token-Fehler sind schon lesbar (kein rohes JSON mehr)
      if (err instanceof M365TokenFehler) return NextResponse.json({ eintraege: [], fehler: msg, neuVerbinden: err.art === 'neu_verbinden' })
      return NextResponse.json({ eintraege: [], fehler: `Token: ${msg}` })
    }

    // WICHTIG: Graph liefert bei calendarView maximal $top Einträge PRO SEITE und verweist
    // bei mehr Daten via "@odata.nextLink" auf die nächste Seite. Ohne Pagination fallen bei
    // vielen (z. B. täglich wiederkehrenden) Terminen alle späteren im Zeitraum weg.
    // Sicherheitsgrenze: max. 10 Seiten (= 2500 Termine) je Kalender.
    const MAX_SEITEN = 10
    async function ladeKalender(postfach: string | null): Promise<{ events: R[] } | { status: number }> {
      const events: R[] = []
      let url: string | undefined = kalenderAnsichtUrl(postfach, von!, bis!)
      let seiten = 0
      while (url && seiten < MAX_SEITEN) {
        const res: Response = await fetch(url, {
          headers: {
            Authorization: `Bearer ${token}`,
            Prefer: 'outlook.timezone="W. Europe Standard Time"',
          },
        })
        if (!res.ok) {
          const body = await res.text().catch(() => '')
          console.error(`[outlook-kalender] Graph-Fehler für user=${user!.id} tenant=${tenantId} geteilt=${!!postfach}: HTTP ${res.status} ${body.slice(0, 500)}`)
          return { status: res.status }
        }
        const data = await res.json() as R
        events.push(...((data.value ?? []) as R[]))
        url = data['@odata.nextLink'] as string | undefined
        seiten++
      }
      if (url) {
        // Sicherheitsgrenze erreicht – loggen, statt still unvollständige Daten zu liefern.
        console.warn(`[outlook-kalender] Seitenlimit (${MAX_SEITEN}) erreicht für user=${user!.id} tenant=${tenantId} – Ergebnis evtl. unvollständig (${events.length} Termine geladen)`)
      }
      return { events }
    }

    const eigene = await ladeKalender(null)
    if ('status' in eigene) return NextResponse.json({ eintraege: [], fehler: `Graph HTTP ${eigene.status}` })
    const eintraege = spiegelEintraege(eigene.events)

    // Kalender des gemeinsamen Postfachs (office@ …): nur mit Calendars.Read.Shared in der
    // Verbindung. Scheitert er, bleiben die eigenen Termine stehen – der Hinweis kommt getrennt
    // (ein "fehler" würde im Client auch die eigenen Termine zurückhalten).
    const postfach = geteiltesPostfach(c.monitored_email, c.email_address)
    let postfachHinweis: string | undefined
    if (postfach) {
      if (!hatGeteilteKalender(c.m365_scope)) {
        postfachHinweis = `Der Kalender von ${postfach} wird noch nicht gespiegelt: Outlook unter Nachrichten › Einstellungen trennen und neu verbinden (Berechtigung Calendars.Read.Shared).`
      } else {
        const geteilt = await ladeKalender(postfach)
        if ('status' in geteilt) {
          postfachHinweis = geteilt.status === 403 || geteilt.status === 404
            ? `Kein Zugriff auf den Kalender von ${postfach}: In Exchange fehlt der Vollzugriff auf das Postfach.`
            : `Der Kalender von ${postfach} konnte nicht geladen werden (Graph HTTP ${geteilt.status}).`
        } else {
          eintraege.push(...spiegelEintraege(ohneEigene(geteilt.events, eigene.events), postfach))
        }
      }
    }

    return NextResponse.json({ eintraege, ...(postfachHinweis ? { postfachHinweis } : {}) })
  } catch (err) {
    // Best-effort: Outlook-Spiegelung darf den CRM-Kalender nie zum Absturz bringen.
    // Trotzdem loggen (statt lautlos zu verschlucken) – sonst ist ein Fehler wie ein
    // fehlgeschlagener Token-Refresh im Nachhinein nie nachvollziehbar.
    console.error('[outlook-kalender] Unerwarteter Fehler:', err instanceof Error ? err.message : err)
    return NextResponse.json({ eintraege: [], fehler: 'unerwarteter Fehler (siehe Server-Logs)' })
  }
}

import 'server-only'
import { NextResponse } from 'next/server'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { getValidUserAccessToken, getMailboxBase } from '@/lib/m365/graph'
import { M365TokenFehler } from '@/lib/m365/tokenFehler'
import { fehlerText } from '@/lib/fehler'

type R = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

export type PostfachZugang = { token: string; base: string }

/**
 * Zugang zum Microsoft-365-Postfach des Benutzers für die Routen unter /api/nachrichten (Ordner verwalten,
 * Sammelaktionen): Verbindung und App-Daten per Service-Role laden (KAN-135: Geheimnis-Spalten), Token erneuern,
 * Basis-URL der eigenen bzw. der geteilten Mailbox bilden. Die Berechtigungsprüfungen (Zwei-Faktor, Lesebereich,
 * Schreibsperre) macht die Route VOR diesem Aufruf; tenantId kommt aus der Mitgliedschaft, userId aus getUser().
 *
 * Liefert { antwort } mit der fertigen Fehlerantwort, wenn kein Zugang möglich ist.
 */
export async function postfachZugang(tenantId: string, userId: string, mailbox: 'own' | 'shared'): Promise<PostfachZugang | { antwort: NextResponse }> {
  const admin = createSupabaseAdminClient()
  const [{ data: uc, error: ucErr }, { data: tc, error: tcErr }] = await Promise.all([
    (admin.from('user_email_connections') as any).select('m365_aktiv, m365_access_token_enc, m365_refresh_token_enc, m365_token_expires_at, monitored_email, email_spiegel_info').eq('tenant_id', tenantId).eq('user_id', userId).maybeSingle(),
    (admin.from('tenant_einstellungen') as any).select('m365_tenant_id, m365_client_id, m365_client_secret_enc').eq('tenant_id', tenantId).maybeSingle(),
  ])
  const ladeFehler = [ucErr, tcErr].find(Boolean)
  if (ladeFehler) return { antwort: NextResponse.json({ fehler: `Daten konnten nicht geladen werden: ${ladeFehler.message}` }, { status: 500 }) }
  const verbindung = uc as R | null
  if (!verbindung?.m365_aktiv) return { antwort: NextResponse.json({ fehler: 'Mailbox nicht verbunden' }, { status: 400 }) }
  if (mailbox === 'shared' && !verbindung.monitored_email) return { antwort: NextResponse.json({ fehler: 'Es ist keine weitere Mailbox hinterlegt.' }, { status: 400 }) }
  try {
    const token = await getValidUserAccessToken(verbindung, tc as R, admin, tenantId, userId)
    return { token, base: getMailboxBase(verbindung, mailbox) }
  } catch (e) {
    // KAN-125: eingestufte Token-Fehler lesbar, „neu verbinden“ mit eigenem Kennzeichen
    if (e instanceof M365TokenFehler) return { antwort: NextResponse.json({ fehler: e.message, neuVerbinden: e.art === 'neu_verbinden' }, { status: e.art === 'neu_verbinden' ? 409 : 502 }) }
    return { antwort: NextResponse.json({ fehler: fehlerText(e) }, { status: 500 }) }
  }
}

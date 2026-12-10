// ── KAN-221 (10.12.2026): Rückweg nach der Microsoft-Anmeldung ──────────────────────────────────────────────────
// Die Umleitungs-URI liegt unter der Basis immer auf der Hauptdomain (rueckwegUrsprung – Entra kennt keine
// Wildcards). Gestartet wurde aber auf der Subdomain des Betriebs: Nach der Rückkehr geht es deshalb auf die Adresse
// des Betriebs aus dem signierten State zurück – auf der Hauptdomain gälte sonst der Betrieb aus dem Cookie.
// Außerhalb der Basis (localhost, Preview, Funktion aus) bleibt es beim Host der Anfrage.

import 'server-only'
import type { NextRequest } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { hostUnterBasis, subdomainUrl } from '@/lib/tenant/subdomain'
import { ereignisMelden } from '@/lib/system/ereignis'

/** Liefert eine Funktion Pfad → absolute Zieladresse für die Weiterleitungen des Rückwegs */
export async function m365RueckwegZiel(req: NextRequest, admin: SupabaseClient, tenantId: string | null): Promise<(pfad: string) => URL> {
  const hier = (pfad: string) => new URL(pfad, req.url)
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host')
  if (!tenantId || !hostUnterBasis(host)) return hier
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (admin.from('tenants') as any).select('subdomain').eq('id', tenantId).maybeSingle()
  if (error) {
    // Ohne Subdomain bleibt der Rückweg auf dem Host der Anfrage – die Verbindung selbst ist davon unabhängig
    void ereignisMelden({ art: 'db', quelle: 'm365/rueckweg', meldung: error.message })
    return hier
  }
  const sub = ((data as { subdomain?: string | null } | null)?.subdomain ?? null) || null
  return (pfad: string) => new URL(subdomainUrl(sub, pfad) ?? pfad, req.url)
}

import { createSupabaseServerClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'
import { getCurrentMembership } from '@/lib/auth/roles'
import { pruefeZweiFaktor } from '@/lib/api/zweiFaktor'
import { schreibSperreKonflikt } from '@/lib/auth/sperren'
import { leseKonflikt } from '@/lib/api/lesebereich'
import { seitenBetriebKonflikt } from '@/lib/auth/seitenBetrieb'
import { fehlerText } from '@/lib/fehler'
import { postfachZugang } from '@/lib/nachrichten/zugang'
import { idsAus, istOrdnerZiel } from '@/lib/nachrichten/ordner'
import { verschiebeNachrichten } from '@/lib/nachrichten/graph'
export const dynamic = 'force-dynamic'
// Sammelaktion: bis zu 200 Nachrichten, gedrosselt auf drei gleichzeitige Graph-Anfragen
export const maxDuration = 60
type R = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

// Eine oder mehrere Nachrichten ({ id } bzw. { ids: [...] }, seit 11.12.2026) in einen beliebigen Ordner verschieben (nicht nur "Gelöschte
// Elemente" wie delete/route.ts) - nutzt denselben Graph-'move'-Endpunkt, der
// die Nachricht direkt im echten Postfach verschiebt und dadurch automatisch
// in Outlook (Desktop/Web/Mobile) nachgezogen wird, ohne Sonderlogik in
// software:112.
export async function POST(req: NextRequest) {
  const zweiFaktor = await pruefeZweiFaktor()
  if (zweiFaktor) return zweiFaktor
  try {
    const body = await req.json().catch(() => ({})) as R
    const auswahl = idsAus(body)
    if ('fehler' in auswahl) return NextResponse.json({ fehler: auswahl.fehler }, { status: 400 })
    const destinationId = body.destinationId as unknown
    const mailbox       = body.mailbox === 'shared' ? 'shared' : 'own'
    if (!destinationId) return NextResponse.json({ fehler: 'Kein Zielordner' }, { status: 400 })
    if (!istOrdnerZiel(destinationId)) return NextResponse.json({ fehler: 'Ungültiger Zielordner.' }, { status: 400 })

    const supabase = await createSupabaseServerClient()
    const membership = await getCurrentMembership()
    const leseSperre = leseKonflikt(membership, 'crm')   // KAN-455: Lesebereich je Profil
    if (leseSperre) return leseSperre
    const tenantId = membership?.tenantId
    if (!tenantId) return NextResponse.json({ fehler: 'Kein Betrieb' }, { status: 401 })
    const konflikt = await seitenBetriebKonflikt(tenantId)   // KAN-30: Seite aus einem anderen Betrieb?
    if (konflikt) return konflikt
    const gesperrt = await schreibSperreKonflikt(membership)   // KAN-5: Nur-Lesen-Modus bei gesperrtem Abo
    if (gesperrt) return gesperrt

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ fehler: 'Nicht angemeldet' }, { status: 401 })
    const z = await postfachZugang(tenantId, user.id, mailbox)
    if ('antwort' in z) return z.antwort

    const r = await verschiebeNachrichten(z.base, z.token, auswahl.ids, destinationId)
    // Nichts verschoben = Fehler; teilweise verschoben = 200 mit der Liste der fehlgeschlagenen IDs (der Client
    // nimmt nur die erledigten aus der Liste und meldet den Rest)
    if (r.erledigt.length === 0) return NextResponse.json({ fehler: r.fehler ?? 'Verschieben fehlgeschlagen', fehlgeschlagen: r.fehlgeschlagen }, { status: 502 })
    return NextResponse.json({ ok: r.fehlgeschlagen.length === 0, erledigt: r.erledigt, fehlgeschlagen: r.fehlgeschlagen, fehler: r.fehler })
  } catch (err) { return NextResponse.json({ fehler: fehlerText(err) }, { status: 500 }) }
}

import { createSupabaseServerClient } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'
import { getCurrentMembership } from '@/lib/auth/roles'
import { pruefeZweiFaktor } from '@/lib/api/zweiFaktor'
import { schreibSperreKonflikt } from '@/lib/auth/sperren'
import { leseKonflikt } from '@/lib/api/lesebereich'
import { seitenBetriebKonflikt } from '@/lib/auth/seitenBetrieb'
import { fehlerText } from '@/lib/fehler'
import { postfachZugang } from '@/lib/nachrichten/zugang'
import { idsAus } from '@/lib/nachrichten/ordner'
import { verschiebeNachrichten } from '@/lib/nachrichten/graph'
export const dynamic = 'force-dynamic'
// Sammelaktion: bis zu 200 Nachrichten, gedrosselt auf drei gleichzeitige Graph-Anfragen
export const maxDuration = 60
type R = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

// Eine oder mehrere Nachrichten löschen = nach „Gelöschte Elemente“ verschieben (nie endgültig löschen).
// Einzeln wie bisher mit ?id=…&mailbox=…; mehrere (seit 11.12.2026) als JSON { ids: [...], mailbox }.
export async function DELETE(req: NextRequest) {
  const zweiFaktor = await pruefeZweiFaktor()
  if (zweiFaktor) return zweiFaktor
  try {
    const body = await req.json().catch(() => ({})) as R
    const auswahl = idsAus(Array.isArray(body.ids) ? body : { id: req.nextUrl.searchParams.get('id') })
    if ('fehler' in auswahl) return NextResponse.json({ fehler: auswahl.fehler }, { status: 400 })
    const mailbox = (body.mailbox ?? req.nextUrl.searchParams.get('mailbox')) === 'shared' ? 'shared' : 'own'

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

    // In "Gelöschte Elemente" verschieben (nicht endgültig löschen)
    const r = await verschiebeNachrichten(z.base, z.token, auswahl.ids, 'deleteditems')
    if (r.erledigt.length === 0) return NextResponse.json({ fehler: r.fehler ?? 'Löschen fehlgeschlagen', fehlgeschlagen: r.fehlgeschlagen }, { status: 502 })
    return NextResponse.json({ ok: r.fehlgeschlagen.length === 0, erledigt: r.erledigt, fehlgeschlagen: r.fehlgeschlagen, fehler: r.fehler })
  } catch (err) { return NextResponse.json({ fehler: fehlerText(err) }, { status: 500 }) }
}

// GET /api/abo/rechnungen/[id]/pdf – Abo-Rechnung des aktiven Betriebs als PDF (KAN-489).
// Nur lesend, nur Betriebsleitung. Die Rechnung kommt von Stripe; ausgeliefert wird sie nur, wenn ihr Stripe-Kunde der
// des aktiven Betriebs ist – eine fremde oder unbekannte Rechnungs-ID endet mit 404 (kein Hinweis, ob es sie gibt).
// Das PDF holt der Server bei Stripe ab; die Stripe-Adresse geht nicht an den Browser.

import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { getCurrentMembership, canAdmin } from '@/lib/auth/roles'
import { pruefeZweiFaktor } from '@/lib/api/zweiFaktor'
import { getStripe } from '@/lib/stripe/client'
import { fehlerText } from '@/lib/fehler'
import { ladeAboKunde, stripeEingerichtet } from '@/lib/abo/rechnungenLaden'
import { gehoertZuKunde, pdfAdresseOk, rechnungDateiname, rechnungsIdAus, type StripeRechnungRoh } from '@/lib/abo/rechnungen'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const NICHT_GEFUNDEN = 'Rechnung nicht gefunden.'
const antwort = (fehler: string, status: number) => NextResponse.json({ fehler, error: fehler }, { status })

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const zweiFaktor = await pruefeZweiFaktor()
  if (zweiFaktor) return zweiFaktor
  const { id: roh } = await params

  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return antwort('Nicht angemeldet', 401)
  const membership = await getCurrentMembership()
  if (!membership?.tenantId) return antwort('Kein Betrieb', 401)
  if (!canAdmin(membership.role)) return antwort('Nur die Betriebsleitung kann die Abo-Rechnungen abrufen.', 403)

  const id = rechnungsIdAus(roh)
  if (!id) return antwort(NICHT_GEFUNDEN, 404)

  let kunde
  try {
    kunde = await ladeAboKunde(supabase, membership.tenantId)
  } catch (err) {
    return antwort(fehlerText(err, 'Betrieb konnte nicht geladen werden'), 500)
  }
  // Submandant bzw. Betrieb ohne Stripe-Kunden: es gibt keine Rechnung, die ihm gehört
  if (kunde.abrechnungUeber || !kunde.kundeId || !stripeEingerichtet()) return antwort(NICHT_GEFUNDEN, 404)

  let rechnung: StripeRechnungRoh
  try {
    rechnung = await getStripe().invoices.retrieve(id) as unknown as StripeRechnungRoh
  } catch (err) {
    // unbekannte ID → 404 wie eine fremde; alles andere ist ein Fehler von Stripe
    if ((err as { statusCode?: number })?.statusCode === 404) return antwort(NICHT_GEFUNDEN, 404)
    console.error('[Abo-Rechnungen] Stripe-Abruf der Rechnung fehlgeschlagen:', err)
    return antwort('Die Rechnung konnte nicht von Stripe geladen werden. Bitte später erneut versuchen.', 502)
  }
  if (!gehoertZuKunde(rechnung, kunde.kundeId) || rechnung.status === 'draft') return antwort(NICHT_GEFUNDEN, 404)

  const adresse = pdfAdresseOk(rechnung.invoice_pdf)
  if (!adresse) return antwort('Zu dieser Rechnung gibt es kein PDF.', 404)

  let pdf: ArrayBuffer
  try {
    const res = await fetch(adresse, { redirect: 'follow', cache: 'no-store' })
    if (!res.ok) return antwort(`Das PDF konnte nicht von Stripe geladen werden (HTTP ${res.status}).`, 502)
    pdf = await res.arrayBuffer()
  } catch (err) {
    return antwort(`Das PDF konnte nicht von Stripe geladen werden: ${fehlerText(err, 'unbekannter Fehler')}`, 502)
  }
  // Stripe liefert unter dieser Adresse das PDF – etwas anderes (z. B. eine HTML-Fehlerseite) nicht als PDF ausgeben
  if (new TextDecoder('latin1').decode(pdf.slice(0, 5)) !== '%PDF-') return antwort('Stripe hat kein PDF geliefert. Bitte später erneut versuchen.', 502)

  return new NextResponse(new Uint8Array(pdf), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${rechnungDateiname(rechnung.number, id)}"`,
      'Cache-Control': 'no-store',
    },
  })
}

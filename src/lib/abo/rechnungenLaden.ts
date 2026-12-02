// ── Abo-Rechnungen laden (KAN-489) ──────────────────────────────────────────────────────────────────────
//
// Server-Teil zu lib/abo/rechnungen.ts: Stripe-Kunde des aktiven Betriebs lesen und dessen Rechnungen live bei Stripe
// abrufen. Der Betrieb kommt immer aus der Mitgliedschaft des Aufrufers (tenantId), nie aus der Anfrage – die
// Rechnungen eines Kunden bekommt nur, wessen aktiver Betrieb diesen Stripe-Kunden trägt.

import { getStripe } from '@/lib/stripe/client'
import { AktionsFehler, fehlerText } from '@/lib/fehler'
import { ABO_RECHNUNGEN_MAX, aboRechnungenAus, standOhneAbruf, type AboRechnungenStand, type StripeRechnungRoh } from '@/lib/abo/rechnungen'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = Record<string, any>

export type AboKunde = { kundeId: string | null; abrechnungUeber: string | null }

/** Stripe-Kunde und Abrechnungsverbund des Betriebs; wirft bei einem Lesefehler (nie „kein Kunde“ daraus machen) */
export async function ladeAboKunde(supabase: R, tenantId: string): Promise<AboKunde> {
  const { data, error } = await supabase.from('tenants')
    .select('stripe_customer_id, abrechnung_ueber').eq('id', tenantId).maybeSingle()
  if (error) throw new AktionsFehler(`Betrieb konnte nicht geladen werden (${error.message ?? 'unbekannter Fehler'})`)
  const t = (data ?? {}) as R
  return { kundeId: (t.stripe_customer_id as string | null) ?? null, abrechnungUeber: (t.abrechnung_ueber as string | null) ?? null }
}

export const stripeEingerichtet = (): boolean => !!(process.env.STRIPE_SECRET_KEY ?? '').trim()

/**
 * Stand der Seite „Abo & Rechnungen“ für den Betrieb. admin (Service-Role) nur für den Namen des Hauptmandanten –
 * den darf ein Submandant per RLS nicht lesen.
 */
export async function ladeAboRechnungen(supabase: R, admin: R, tenantId: string): Promise<AboRechnungenStand> {
  const kunde = await ladeAboKunde(supabase, tenantId)
  let hauptName: string | null = null
  if (kunde.abrechnungUeber) {
    const { data, error } = await admin.from('tenants').select('name').eq('id', kunde.abrechnungUeber).maybeSingle()
    if (error) throw new AktionsFehler(`Hauptbetrieb konnte nicht geladen werden (${error.message ?? 'unbekannter Fehler'})`)
    hauptName = ((data as R | null)?.name as string | undefined) ?? null
  }
  const vorab = standOhneAbruf({ abrechnungUeber: kunde.abrechnungUeber, hauptName, kundeId: kunde.kundeId, stripeSchluessel: stripeEingerichtet() })
  if (vorab) return vorab
  try {
    const seite = await getStripe().invoices.list({ customer: kunde.kundeId as string, limit: ABO_RECHNUNGEN_MAX })
    return { art: 'liste', rechnungen: aboRechnungenAus(seite.data as unknown as StripeRechnungRoh[]), weitere: !!seite.has_more }
  } catch (err) {
    console.error('[Abo-Rechnungen] Stripe-Abruf fehlgeschlagen:', err)
    return { art: 'fehler', meldung: `Die Rechnungen konnten nicht von Stripe geladen werden (${fehlerText(err, 'unbekannter Fehler')}). Bitte später erneut versuchen.` }
  }
}

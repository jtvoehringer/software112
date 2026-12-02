import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { getCurrentMembership, canAdmin } from '@/lib/auth/roles'
import Link from '@/components/ui/Link'
import { fmtEur, fmtEuro } from '@/lib/format'
import { ladeAboRechnungen } from '@/lib/abo/rechnungenLaden'
import { ABO_RECHNUNG_STATUS, ABO_RECHNUNGEN_MAX, rechnungDatumText, zeitraumText, type AboRechnung } from '@/lib/abo/rechnungen'

// KAN-489 (02.12.2026): „Abo & Rechnungen“ unter System – die Rechnungen, die der Plattformbetreiber dem Betrieb für
// sein Abo stellt, mit PDF je Rechnung. Nur Betriebsleitung (wie „Mein Betrieb“ und das Stripe-Kundenportal), nur der
// aktive Betrieb, nur lesend – auch im Nur-Lesen-Modus erreichbar. Quelle: Stripe, live (lib/abo/rechnungenLaden.ts).

export const metadata: Metadata = { title: 'Abo & Rechnungen' }
export const dynamic = 'force-dynamic'

/** Betrag wie überall in der App (Tausenderpunkt, zwei Stellen); eine andere Währung als Euro mit ihrem Kürzel */
const betrag = (n: number, waehrung: string): string => (waehrung === 'EUR' ? fmtEur(n) : `${fmtEuro(n)} ${waehrung}`)

function Hinweis({ children }: { children: React.ReactNode }) {
  return <div className="card p-5 text-sm text-s112-text-1 space-y-2">{children}</div>
}

function Zeile({ r }: { r: AboRechnung }) {
  const status = ABO_RECHNUNG_STATUS[r.status]
  return (
    <tr className="border-t border-s112-border">
      <td className="px-4 py-3 text-s112-text">{zeitraumText(r.von, r.bis)}</td>
      <td className="px-4 py-3 text-s112-text tabular-nums">{r.nummer ?? '–'}</td>
      <td className="px-4 py-3 text-s112-text-1 tabular-nums">{rechnungDatumText(r.datum)}</td>
      <td className="px-4 py-3 text-right tabular-nums text-s112-text-1">{betrag(r.netto, r.waehrung)}</td>
      <td className="px-4 py-3 text-right tabular-nums text-s112-text-1">{betrag(r.ust, r.waehrung)}</td>
      <td className="px-4 py-3 text-right tabular-nums font-semibold text-s112-text">{betrag(r.brutto, r.waehrung)}</td>
      <td className="px-4 py-3">
        <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${status.farbe}`}>{status.label}</span>
        {r.status === 'offen' && r.offen > 0 && r.offen !== r.brutto && (
          <span className="block text-[11.5px] text-s112-muted">noch {betrag(r.offen, r.waehrung)}</span>
        )}
        {r.gutschrift && <span className="block text-[11.5px] text-s112-muted">Gutschrift vorhanden</span>}
      </td>
      <td className="px-4 py-3 text-right">
        {r.pdf
          ? <a href={`/api/abo/rechnungen/${r.id}/pdf`} target="_blank" rel="noopener" data-rechnung-pdf
              className="text-s112-blue-700 font-medium hover:underline"
              aria-label={`Rechnung ${r.nummer ?? ''} als PDF`}>PDF</a>
          : <span className="text-s112-muted">–</span>}
      </td>
    </tr>
  )
}

export default async function AboRechnungenPage() {
  const membership = await getCurrentMembership()
  if (!membership || !canAdmin(membership.role)) redirect('/dashboard')

  const stand = await ladeAboRechnungen(await createSupabaseServerClient(), createSupabaseAdminClient(), membership.tenantId)

  return (
    <div className="max-w-5xl mx-auto p-6 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-s112-text">Abo &amp; Rechnungen</h1>
          <p className="text-sm text-s112-text-2">Die Rechnungen für Ihr software:112-Abo – zum Nachlesen und als PDF.</p>
        </div>
        <Link href="/abo" className="text-sm font-medium text-s112-blue-700 hover:underline">Paket und Zahlungsdaten verwalten →</Link>
      </div>

      {stand.art === 'verbund' && (
        <Hinweis>
          <p>
            Ihr Betrieb wird über <strong>{stand.hauptName ?? 'den Hauptmandanten'}</strong> abgerechnet (Abrechnungsverbund).
            Die Rechnungen erhält der Hauptmandant – dort sind sie unter „Abo &amp; Rechnungen“ abrufbar.
          </p>
        </Hinweis>
      )}

      {(stand.art === 'ohne_kunde' || stand.art === 'nicht_eingerichtet') && (
        <Hinweis>
          <p data-rechnungen-leer>Für Ihren Betrieb liegen noch keine Abo-Rechnungen vor.</p>
          <p className="text-s112-text-2">
            Sobald Ihr Abo über die Plattform abgerechnet wird, finden Sie hier jede Rechnung mit PDF.
            Fragen zur Abrechnung beantworten wir gern über den <Link href="/hilfe/support" className="text-s112-blue-700 hover:underline">Support</Link>.
          </p>
        </Hinweis>
      )}

      {stand.art === 'fehler' && (
        <div role="alert" className="card p-5 text-sm text-s112-err-fg bg-s112-err-bg">{stand.meldung}</div>
      )}

      {stand.art === 'liste' && stand.rechnungen.length === 0 && (
        <Hinweis><p data-rechnungen-leer>Für Ihren Betrieb liegen noch keine Abo-Rechnungen vor.</p></Hinweis>
      )}

      {stand.art === 'liste' && stand.rechnungen.length > 0 && (
        <>
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <th className="text-left px-4 py-3 font-semibold text-s112-text-1">Zeitraum</th>
                  <th className="text-left px-4 py-3 font-semibold text-s112-text-1">Rechnungsnr.</th>
                  <th className="text-left px-4 py-3 font-semibold text-s112-text-1">Datum</th>
                  <th className="text-right px-4 py-3 font-semibold text-s112-text-1">Netto</th>
                  <th className="text-right px-4 py-3 font-semibold text-s112-text-1">USt</th>
                  <th className="text-right px-4 py-3 font-semibold text-s112-text-1">Brutto</th>
                  <th className="text-left px-4 py-3 font-semibold text-s112-text-1">Status</th>
                  <th className="text-right px-4 py-3 font-semibold text-s112-text-1">Download</th>
                </tr>
              </thead>
              <tbody>{stand.rechnungen.map(r => <Zeile key={r.id} r={r} />)}</tbody>
            </table>
          </div>
          <p className="text-[11.5px] text-s112-muted">
            {stand.weitere && <>Angezeigt werden die letzten {ABO_RECHNUNGEN_MAX} Rechnungen – ältere finden Sie unter „Paket und Zahlungsdaten verwalten“ im Kundenportal. </>}
            Gutschriften und Zahlungsbelege finden Sie ebenfalls im Kundenportal.
          </p>
        </>
      )}
    </div>
  )
}

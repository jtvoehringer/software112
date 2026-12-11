// behoerdenmeldung: ara-verpackung
import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { geladen } from '@/lib/supabase/geladen'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { getCurrentMembership } from '@/lib/auth/roles'
import Link from '@/components/ui/Link'
import PrintButton from '@/app/(dashboard)/reports/PrintButton'
import CsvExportKnopf from '@/components/CsvExportKnopf'
import { csvPfad } from '@/lib/behoerden/katalog'
import { fmtEur, fmtNum } from '@/lib/format'
import { heuteWien } from '@/lib/datum/wien'
import { ladeAraVerpackung } from '@/lib/behoerden/araVerpackung'
import { PACKSTOFFE, packstoffKgText, type Packstoff } from '@/lib/export/verpackung'
import { ARA_TARIFE, ARA_TARIFGRUPPE, araTarifJahre } from '@/lib/export/araTarife'

export const metadata: Metadata = { title: 'ARA – exportierte Verpackungsmengen' }
export const dynamic = 'force-dynamic'

// KAN-492 Teil 3: exportierte Verpackungsmengen je Exportauftrag als Beilage zur Rückverrechnung der ARA-Lizenzentgelte.
// Druck und CSV aus derselben Ladefunktion (lib/behoerden/araVerpackung.ts). Keine Übermittlung – die Liste geht mit
// den Exportpapieren an die ARA (eigene Lizenz) bzw. an den Lieferanten der Flaschen und Kartons.

const DATUM_RE = /^\d{4}-\d{2}-\d{2}$/
const tag = (d: string) => d.split('-').reverse().join('.')
const KURZ: Record<Packstoff, string> = { glas: 'Glas', karton: 'Karton', kork: 'Kork', aluminium: 'Alu', kunststoff: 'Kunststoff', etikett: 'Papier' }

export default async function AraVerpackungPage({ searchParams }: { searchParams: Promise<{ von?: string; bis?: string; nur?: string }> }) {
  const sp = await searchParams
  const membership = await getCurrentMembership()
  if (!membership?.tenantId) redirect('/dashboard')
  const tenantId = membership.tenantId
  const supabase = await createSupabaseServerClient()

  // Vorgabe: das laufende Jahr bis heute (die Rückverrechnung hat praktisch keine Frist – der Zeitraum ist frei)
  const heute = heuteWien()
  const eingabeVon = DATUM_RE.test(sp.von ?? '') ? sp.von! : `${heute.slice(0, 4)}-01-01`
  const eingabeBis = DATUM_RE.test(sp.bis ?? '') ? sp.bis! : heute
  const [von, bis] = eingabeVon <= eingabeBis ? [eingabeVon, eingabeBis] : [eingabeBis, eingabeVon]
  const nurOffen = sp.nur === 'offen'

  const [ara, einstRes] = await Promise.all([
    ladeAraVerpackung(supabase, tenantId, { von, bis, nurOffen }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (supabase.from('tenant_einstellungen') as any).select('betrieb_name, betrieb_uid, modul_export').eq('tenant_id', tenantId).maybeSingle(),
  ])
  const einst = geladen(einstRes, 'Einstellungen') as { betrieb_name?: string | null; betrieb_uid?: string | null; modul_export?: boolean | null } | null
  // wie die übrigen Seiten unter /weinexport: nur mit dem Modul Exportaufträge
  if (!einst?.modul_export) redirect('/dashboard')

  const s = ara.summen
  const jahre = [...new Set(ara.zeilen.map(z => Number(z.datum.slice(0, 4))))].sort((a, b) => a - b)
  const ohneTarif = jahre.filter(j => !ARA_TARIFE[j])

  return (
    <div className="max-w-6xl space-y-4">
      <div className="flex items-start justify-between gap-3 flex-wrap print:hidden">
        <nav className="flex items-center gap-2 text-sm text-s112-muted">
          <Link href="/weinexport" className="hover:text-s112-blue-700">Weinexport</Link>
          <span>/</span>
          <span className="font-medium text-s112-text">ARA – Verpackung</span>
        </nav>
        <div className="flex items-end gap-2 flex-wrap">
          <form method="GET" action="/weinexport/ara-verpackung" className="flex items-end gap-2 flex-wrap">
            <label className="text-xs text-s112-muted">Von
              <input type="date" name="von" defaultValue={von} className="block border border-s112-border rounded-lg px-3 py-1.5 text-sm text-s112-text" />
            </label>
            <label className="text-xs text-s112-muted">Bis
              <input type="date" name="bis" defaultValue={bis} className="block border border-s112-border rounded-lg px-3 py-1.5 text-sm text-s112-text" />
            </label>
            <label className="flex items-center gap-1.5 text-sm text-s112-text-1 pb-1.5">
              <input type="checkbox" name="nur" value="offen" defaultChecked={nurOffen} /> nur noch nicht gemeldete
            </label>
            <button type="submit" className="border border-s112-border rounded-lg px-3 py-1.5 text-sm hover:bg-s112-bg">Anzeigen</button>
          </form>
          <PrintButton />
          <CsvExportKnopf href={csvPfad('ara-verpackung', { von, bis, nur: nurOffen ? 'offen' : null })} />
        </div>
      </div>

      <div className="card p-8 print:border-0 print:shadow-none print:p-0">
        <div className="flex items-start justify-between border-b-2 border-s112-text pb-4 mb-6">
          <div>
            <p className="font-semibold text-s112-text">{einst?.betrieb_name ?? ''}</p>
            <p className="text-sm text-s112-text-2">UID: {einst?.betrieb_uid ?? '–'}</p>
          </div>
          <div className="text-right">
            <h1 className="text-lg font-semibold text-s112-text">Exportierte Verpackungsmengen</h1>
            <p className="text-2xl font-semibold text-s112-blue-700">{tag(von)} – {tag(bis)}</p>
            <p className="text-xs text-s112-tertiary mt-1">
              {ara.lizenz === 'eigen' ? 'Beilage zur eigenen ARA-Meldung (Rückverrechnung für exportierte Verpackungen)'
                : ara.lizenz === 'lieferant' ? 'Beilage für den Lieferanten der Verpackung (Rückverrechnung der ARA-Lizenzentgelte)'
                : 'Beilage zur Rückverrechnung der ARA-Lizenzentgelte'}
              {nurOffen ? ' · nur noch nicht gemeldete Aufträge' : ''}
            </p>
          </div>
        </div>

        {ara.warnungen.length > 0 && (
          <div role="status" className="bg-s112-warn-bg border border-s112-warn/30 rounded-xl px-4 py-3 mb-5 text-sm text-s112-warn-fg print:hidden">
            <ul className="list-disc pl-5 space-y-0.5">{ara.warnungen.map((w, i) => <li key={i}>{w}</li>)}</ul>
          </div>
        )}

        {ara.zeilen.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-sm">
              <thead>
                <tr className="border-b border-s112-border text-left text-xs text-s112-text-2">
                  <th scope="col" className="py-2 pr-3 font-semibold">Auftrag</th>
                  <th scope="col" className="py-2 pr-3 font-semibold">Versand</th>
                  <th scope="col" className="py-2 pr-3 font-semibold">Kunde, Land</th>
                  <th scope="col" className="py-2 pr-3 font-semibold text-right">Flaschen</th>
                  {PACKSTOFFE.map(p => <th key={p} scope="col" className="py-2 pr-3 font-semibold text-right">{KURZ[p]} (kg)</th>)}
                  <th scope="col" className="py-2 pr-3 font-semibold text-right">Gesamt (kg)</th>
                  <th scope="col" className="py-2 pr-3 font-semibold text-right">Richtwert</th>
                  <th scope="col" className="py-2 font-semibold">Gemeldet</th>
                </tr>
              </thead>
              <tbody>
                {ara.zeilen.map(z => (
                  <tr key={z.id} className="border-b border-s112-border/60 align-top">
                    <td className="py-2 pr-3"><Link href={`/weinexport/${z.id}`} className="font-mono text-[13px] hover:text-s112-blue-700">{z.referenz ?? '–'}</Link></td>
                    <td className="py-2 pr-3 whitespace-nowrap">{tag(z.datum)}</td>
                    <td className="py-2 pr-3">{z.kunde ?? '–'}<span className="block text-xs text-s112-text-2">{z.landName ?? z.land ?? '–'}{z.mrn ? ` · MRN ${z.mrn}` : ''}</span></td>
                    <td className="py-2 pr-3 text-right tabular-nums">{fmtNum(z.flaschen, 0)}</td>
                    {PACKSTOFFE.map(p => <td key={p} className="py-2 pr-3 text-right tabular-nums">{z.kg[p] === null ? 'offen' : packstoffKgText(z.kg[p])}</td>)}
                    <td className="py-2 pr-3 text-right tabular-nums">{z.gesamtKg === null ? 'offen' : packstoffKgText(z.gesamtKg)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{z.richtwertEur === null ? '–' : fmtEur(z.richtwertEur)}</td>
                    <td className="py-2 whitespace-nowrap">{z.gemeldetAm ? tag(z.gemeldetAm) : '–'}</td>
                  </tr>
                ))}
                <tr className="font-semibold">
                  <td colSpan={3} className="py-2 pr-3">Summe ({ara.zeilen.length} {ara.zeilen.length === 1 ? 'Auftrag' : 'Aufträge'})</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{fmtNum(s.flaschen, 0)}</td>
                  {PACKSTOFFE.map(p => <td key={p} className="py-2 pr-3 text-right tabular-nums">{s.kg[p] === null ? 'offen' : packstoffKgText(s.kg[p])}</td>)}
                  <td className="py-2 pr-3 text-right tabular-nums">{s.gesamtKg === null ? 'offen' : packstoffKgText(s.gesamtKg)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{s.richtwertEur === null ? '–' : fmtEur(s.richtwertEur)}</td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>
        )}

        <div className="text-xs text-s112-muted mt-6 space-y-1.5">
          <p>
            Gezählt werden Exportaufträge ab „Versendet“ in die EU oder ein Drittland, zu denen ein Ausfuhr- bzw. Gelangensnachweis abgelegt ist, nach dem Versanddatum
            (ersatzweise Lieferdatum bzw. Auftragsdatum). Die Mengen stammen aus den Verpackungsangaben der Füllungen und dem Kartongewicht des Betriebs; fehlt eine Angabe, bleibt der Wert offen.
          </p>
          <p>
            Der Richtwert ist kg × ARA-Tarif des Versandjahres (netto) und dient nur der Orientierung – den Betrag der Rückverrechnung bestimmt die ARA bzw. der Lieferant.
            {ohneTarif.length > 0 ? ` Für ${ohneTarif.join(', ')} ist kein Tarif hinterlegt (vorhanden: ${araTarifJahre().join(', ')}).` : ''}
          </p>
          {jahre.filter(j => ARA_TARIFE[j]).map(j => (
            <p key={j}>
              Tarif {j} (€/kg): {PACKSTOFFE.map(p => `${KURZ[p]} ${fmtNum(ARA_TARIFE[j][p], 3)} (${ARA_TARIFGRUPPE[p].nr})`).join(' · ')}
            </p>
          ))}
        </div>
      </div>
    </div>
  )
}

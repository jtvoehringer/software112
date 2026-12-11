// behoerdenmeldung: begleitdokument
import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { geladen } from '@/lib/supabase/geladen'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { getCurrentMembership } from '@/lib/auth/roles'
import Link from '@/components/ui/Link'
import PrintButton from '@/app/(dashboard)/reports/PrintButton'
import CsvExportKnopf from '@/components/CsvExportKnopf'
import { csvPfad } from '@/lib/behoerden/katalog'
import { landAnzeige } from '@/lib/katalog/laender'
import { zahlDe } from '@/lib/export/dokumente'
import { BEGLEITDOKUMENT_RECHTSGRUNDLAGE, BEGLEITDOKUMENT_TITEL, BEHANDLUNGSCODES } from '@/lib/export/begleitdokument'
import { ladeBegleitdokument } from '@/lib/behoerden/begleitdokument'

export const metadata: Metadata = { title: 'Begleitdokument' }
export const dynamic = 'force-dynamic'

// KAN-451 Teil B (11.12.2026): Begleitdokument nach Art. 10 und Anhang V der Delegierten VO (EU) 2018/273.
// Druck und CSV aus derselben Ladefunktion (lib/behoerden/begleitdokument.ts). Ohne MVV-Code bzw. ARC trägt das
// Dokument – auch im Druck – den Vermerk „Entwurf“ (Entscheidung 1A). Kategorie und Behandlungscode leitet die
// Software nicht ab; die Felder bleiben zum Eintragen von Hand frei.

const tag = (d: string | null) => (d ? d.slice(0, 10).split('-').reverse().join('.') : '–')
const oder = (v: string | null | undefined) => (v && v.trim() ? v : '–')

function Feld({ nr, name, children }: { nr: string; name: string; children: React.ReactNode }) {
  return (
    <div className="border border-s112-border p-3 break-inside-avoid">
      <p className="text-[11px] text-s112-muted">{nr} {name}</p>
      <div className="text-sm text-s112-text mt-0.5">{children}</div>
    </div>
  )
}

export default async function BegleitdokumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const membership = await getCurrentMembership()
  if (!membership?.tenantId) redirect('/dashboard')
  const tenantId = membership.tenantId
  const supabase = await createSupabaseServerClient()
  // wie die übrigen Seiten unter /weinexport: nur mit dem Modul Exportaufträge
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const einst = geladen(await (supabase.from('tenant_einstellungen') as any)
    .select('modul_export').eq('tenant_id', tenantId).maybeSingle(), 'Einstellungen')
  if (!einst?.modul_export) redirect('/dashboard')

  const dok = await ladeBegleitdokument(supabase, tenantId, { id })
  if (!dok) return (
    <div className="p-8">
      <p className="text-s112-err-fg">Exportauftrag nicht gefunden.</p>
      <Link href="/weinexport" className="text-s112-blue-700 text-sm mt-2 inline-block">← Zurück</Link>
    </div>
  )
  const k = dok.kopf

  return (
    <div className="max-w-5xl space-y-4">
      <div className="flex items-start justify-between gap-3 flex-wrap print:hidden">
        <nav className="flex items-center gap-2 text-sm text-s112-muted">
          <Link href="/weinexport" className="hover:text-s112-blue-700">Weinexport</Link>
          <span>/</span>
          <Link href={`/weinexport/${id}`} className="hover:text-s112-blue-700">{k.referenz ?? 'Exportauftrag'}</Link>
          <span>/</span>
          <span className="font-medium text-s112-text">Begleitdokument</span>
        </nav>
        <div className="flex items-start gap-2 flex-wrap">
          <PrintButton />
          <CsvExportKnopf href={csvPfad('begleitdokument', { id, referenz: k.referenz })} />
        </div>
      </div>

      {dok.fehlt.length > 0 && (
        <div role="status" className="bg-s112-warn-bg border border-s112-warn/30 rounded-xl px-4 py-3 text-sm text-s112-warn-fg print:hidden">
          <p className="font-semibold">Für das Begleitdokument fehlt noch:</p>
          <ul className="list-disc pl-5 mt-1 space-y-0.5">{dok.fehlt.map((t, i) => <li key={i}>{t}</li>)}</ul>
          <p className="mt-1">
            Fehlende Angaben stehen im Dokument als „–“. Eintragen am <Link href={`/weinexport/${id}`} className="underline">Exportauftrag</Link>.
            Welches Begleitdokument für die Sendung gilt, klärst du mit Zollamt bzw. Bundeskellereiinspektion.
          </p>
        </div>
      )}

      <div className="card p-8 print:border-0 print:shadow-none print:p-0">
        {k.entwurf && (
          <p role="note" className="border-2 border-s112-text px-3 py-2 text-base font-bold uppercase tracking-wide text-center text-s112-text mb-5">
            {k.entwurf}
          </p>
        )}
        {dok.storniert && (
          <p className="border-2 border-s112-text px-3 py-2 text-sm font-semibold text-center text-s112-text mb-5">Der Exportauftrag ist storniert.</p>
        )}

        <div className="flex items-start justify-between gap-4 border-b-2 border-s112-text pb-4 mb-5">
          <div>
            <h1 className="text-lg font-semibold text-s112-text">{BEGLEITDOKUMENT_TITEL}</h1>
            <p className="text-xs text-s112-muted">{BEGLEITDOKUMENT_RECHTSGRUNDLAGE}</p>
          </div>
          <div className="text-right shrink-0">
            <p className="text-[11px] text-s112-muted">1 Bezugsnummer{k.bezugsnummerArt ? ` (${k.bezugsnummerArt})` : ''}</p>
            <p className="text-xl font-semibold font-mono text-s112-text">{k.bezugsnummer ?? '–'}</p>
            <p className="text-[11px] text-s112-muted">Auftrag {oder(k.referenz)}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-3 mb-5">
          <Feld nr="2" name="Versender">
            <p className="font-medium">{oder(k.versenderName)}</p>
            <p>{oder(k.versenderAnschrift)}</p>
            <p>Österreich</p>
            {k.versenderVerbrauchsteuernr && <p className="font-mono text-xs mt-1">Verbrauchsteuernummer: {k.versenderVerbrauchsteuernr}</p>}
          </Feld>
          <Feld nr="3" name="Empfänger">
            <p className="font-medium">{oder(k.empfaengerName)}</p>
            <p>{oder(k.empfaengerAnschrift)}</p>
            <p>{k.empfaengerLand ? landAnzeige(k.empfaengerLand) : '–'}</p>
            {k.empfaengerVerbrauchsteuernr && <p className="font-mono text-xs mt-1">Verbrauchsteuernummer: {k.empfaengerVerbrauchsteuernr}</p>}
          </Feld>
          <Feld nr="4" name="Lieferort (wenn abweichend)">{oder(k.lieferort)}</Feld>
          <Feld nr="5" name="Zuständige Behörde des Versandorts"><span className="text-s112-muted">&nbsp;</span></Feld>
          <Feld nr="6" name="Beförderer (wenn nicht der Versender)"><span className="text-s112-muted">&nbsp;</span></Feld>
          <Feld nr="7" name="Transportmittel und Kennzeichen">{oder(k.transportmittel)}</Feld>
          <Feld nr="8" name="Beginn der Beförderung">{tag(k.beginnBefoerderung)}</Feld>
          <Feld nr="9" name="Verbrauchsteuerverfahren">{oder(k.verfahren)}</Feld>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr className="border-b border-s112-border text-left text-xs text-s112-text-2">
                <th className="py-2 pr-3 font-semibold">Pos.</th>
                <th className="py-2 pr-3 font-semibold">KN-Code</th>
                <th className="py-2 pr-3 font-semibold">Beschreibung des Erzeugnisses</th>
                <th className="py-2 pr-3 font-semibold">Kategorie*</th>
                <th className="py-2 pr-3 font-semibold text-right">% vol</th>
                <th className="py-2 pr-3 font-semibold text-right">Behältnisse</th>
                <th className="py-2 pr-3 font-semibold text-right">Menge (l)</th>
                <th className="py-2 pr-3 font-semibold text-right">Packstücke</th>
                <th className="py-2 font-semibold">Zone (Code)*</th>
              </tr>
            </thead>
            <tbody>
              {dok.zeilen.map(z => (
                <tr key={z.positionId} className="border-b border-s112-border/60 align-top">
                  <td className="py-2 pr-3">{z.position}</td>
                  <td className="py-2 pr-3 font-mono whitespace-nowrap">{z.knCode ?? '–'}</td>
                  <td className="py-2 pr-3">
                    {z.bezeichnung ?? '–'}
                    <div className="text-xs text-s112-muted">
                      {[z.jahrgang, z.rebsorte, z.farbe, z.pruefnummer ? `Prüfnr. ${z.pruefnummer}` : null].filter(Boolean).join(' · ')}
                    </div>
                  </td>
                  <td className="py-2 pr-3 text-s112-muted">………………</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{zahlDe(z.alkohol, 1)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums whitespace-nowrap">
                    {zahlDe(z.flaschen)}{z.flaschen !== null && z.flaschengroesseMl ? ` × ${zahlDe(z.flaschengroesseMl / 1000, 3)} l` : ''}
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">{zahlDe(z.liter)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{z.packstuecke ?? '–'}</td>
                  <td className="py-2 whitespace-nowrap">{z.weinbauzone ?? '……'} (<span className="text-s112-muted">……</span>)</td>
                </tr>
              ))}
              {dok.zeilen.length === 0 && (
                <tr><td colSpan={9} className="py-4 text-center text-s112-muted">Der Exportauftrag hat keine Positionen.</td></tr>
              )}
              {dok.zeilen.length > 0 && (
                <tr className="font-semibold">
                  <td colSpan={5} className="py-2 pr-3">Summe</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{zahlDe(dok.flaschenGesamt)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{zahlDe(dok.literGesamt)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{dok.packstueckeGesamt ?? '–'}</td>
                  <td />
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {(k.kleinerzeugerVermerk || k.ausfuhrvermerk) && (
          <div className="mt-5 space-y-2">
            {k.kleinerzeugerVermerk && <p className="border border-s112-text px-3 py-2 text-sm font-semibold text-s112-text">{k.kleinerzeugerVermerk}</p>}
            {k.ausfuhrvermerk && <p className="border border-s112-text px-3 py-2 text-sm text-s112-text">{k.ausfuhrvermerk}</p>}
          </div>
        )}

        <div className="grid grid-cols-3 gap-8 mt-12 text-center text-xs text-s112-text-2">
          <p className="border-t border-s112-text pt-1">Ort, Datum</p>
          <p className="border-t border-s112-text pt-1">Name des Unterzeichners</p>
          <p className="border-t border-s112-text pt-1">Unterschrift des Versenders</p>
        </div>

        <p className="text-xs text-s112-muted mt-6">
          * Kategorie des Weinbauerzeugnisses (z. B. „Wein mit g.U.“) und Behandlungscode trägst du von Hand ein. Die Weinbauzone steht vor der
          Klammer (Österreich: B), der Behandlungscode in der Klammer: {BEHANDLUNGSCODES.map(c => `${c.code} = ${c.text}`).join('; ')}.
        </p>
      </div>
    </div>
  )
}

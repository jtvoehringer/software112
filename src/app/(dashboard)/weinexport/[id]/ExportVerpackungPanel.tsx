'use client'
// KAN-492 Teil 2 (11.12.2026): Verpackung im Export (ARA) – exportierte Verpackungsmengen in kg je Packstoff aus den
// Angaben der Füllungen und dem Kartongewicht des Betriebs, dazu der Vermerk „gemeldet am“. Den Betrag der
// Rückverrechnung bestimmt die ARA; hier stehen nur die Mengen. Rechenregeln: lib/export/verpackung.ts.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from '@/components/ui/Link'
import { zeigeErfolg } from '@/lib/ui/erfolg'
import { rueckfrage } from '@/lib/ui/rueckfrage'
import { fehlerText } from '@/lib/fehler'
import { PACKSTOFFE, PACKSTOFF_NAME, araGemeldetFehler, packstoffKgText, type SendungsVerpackung } from '@/lib/export/verpackung'
import type { AraLizenz } from '@/lib/handel/verpackung'
import { araGemeldetSetzen } from './actions'

type Props = {
  auftragId: string
  verpackung: SendungsVerpackung
  lizenz: AraLizenz | null
  /** Zählt der Auftrag für die Meldung (ab „Versendet“, mit Nachweis)? Sonst der Grund */
  zaehlt: boolean
  zaehltGrund: string | null
  gemeldetAm: string | null
  darfAendern: boolean
  heute: string
}

const tagText = (tag: string) => `${tag.slice(8, 10)}.${tag.slice(5, 7)}.${tag.slice(0, 4)}`

export default function ExportVerpackungPanel({ auftragId, verpackung, lizenz, zaehlt, zaehltGrund, gemeldetAm, darfAendern, heute }: Props) {
  const router = useRouter()
  const [datum, setDatum] = useState(heute)
  const [laeuft, setLaeuft] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)
  const zeilen = PACKSTOFFE.filter(s => verpackung.kg[s] === null || (verpackung.kg[s] ?? 0) > 0)

  async function setzen(wert: string | null) {
    if (wert !== null) {
      const f = araGemeldetFehler(wert, heute)
      if (f) { setFehler(f); return }
    } else if (!(await rueckfrage({ titel: 'Vermerk „gemeldet“ zurücknehmen?', text: 'Der Auftrag erscheint danach wieder als noch nicht gemeldet.', bestaetigen: 'Zurücknehmen' }))) return
    setLaeuft(true)
    try {
      setFehler(null)
      const erg = await araGemeldetSetzen(auftragId, wert)
      if (erg.error) { setFehler(erg.error); return }
      zeigeErfolg(wert ? 'Als gemeldet vermerkt.' : 'Vermerk zurückgenommen.')
      router.refresh()
    } catch (e) {
      setFehler(fehlerText(e))
    } finally {
      setLaeuft(false)
    }
  }

  return (
    <section className="bg-white rounded-xl border border-s112-border p-5 mt-6" data-export-verpackung>
      <h2 className="font-semibold text-s112-text">Verpackung im Export (ARA)</h2>
      <p className="text-sm text-s112-muted mt-1">
        Exportierte Verpackung in kg je Packstoff – Grundlage für die Rückverrechnung der Lizenzentgelte
        {lizenz === 'eigen' ? ' in der eigenen ARA-Meldung' : lizenz === 'lieferant' ? ' über den Lieferanten der Flaschen und Kartons' : ''}.
        Den Betrag bestimmt die ARA. {verpackung.flaschen > 0 && <>Gerechnet für {verpackung.flaschen.toLocaleString('de-DE')} Flaschen{verpackung.kartons > 0 ? <> in {verpackung.kartons.toLocaleString('de-DE')} Kartons</> : null}.</>}
      </p>
      {lizenz === null && (
        <p className="text-sm text-s112-muted mt-2">
          In den <Link href="/betrieb/einstellungen" className="underline">Betriebseinstellungen</Link> ist noch nicht hinterlegt, wie der Betrieb bei der ARA lizenziert ist.
        </p>
      )}

      {zeilen.length === 0 ? (
        <p className="text-sm text-s112-muted mt-3">Keine Verpackung – der Auftrag enthält nur lose Ware bzw. keine Positionen.</p>
      ) : (
        <table className="mt-3 w-full max-w-md text-sm">
          <thead>
            <tr className="text-left text-xs text-s112-muted border-b border-s112-border">
              <th scope="col" className="py-1.5 font-medium">Packstoff</th>
              <th scope="col" className="py-1.5 font-medium text-right">Menge (kg)</th>
            </tr>
          </thead>
          <tbody>
            {zeilen.map(s => (
              <tr key={s} className="border-b border-s112-border/40">
                <td className="py-1.5 text-s112-text-1">{PACKSTOFF_NAME[s]}</td>
                <td className="py-1.5 text-right font-mono text-[13px]">{verpackung.kg[s] === null ? <span className="text-s112-muted">offen</span> : packstoffKgText(verpackung.kg[s])}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" className="py-1.5 text-left font-semibold text-s112-text">Gesamt</th>
              <td className="py-1.5 text-right font-mono text-[13px] font-semibold">{verpackung.gesamtKg === null ? <span className="text-s112-muted font-normal">offen</span> : packstoffKgText(verpackung.gesamtKg)}</td>
            </tr>
          </tfoot>
        </table>
      )}

      {verpackung.hinweise.length > 0 && (
        <div role="status" className="mt-3 bg-s112-warn-bg border border-s112-warn/30 rounded-lg px-3 py-2 text-sm text-s112-warn-fg">
          <p className="font-medium">Die Mengen sind unvollständig – es gibt keinen Schätzwert:</p>
          <ul className="list-disc pl-5 mt-1 space-y-0.5">
            {verpackung.hinweise.map(h => <li key={h}>{h}</li>)}
          </ul>
          {verpackung.ohneAngaben.some(o => o.id) && (
            <p className="mt-1">
              Nachtragen bei:{' '}
              {verpackung.ohneAngaben.filter(o => o.id).map((o, i) => (
                <span key={o.id}>{i > 0 ? ', ' : ''}<Link href={`/weinhandel/fuellungen/${o.id}/edit#verpackung`} className="underline font-medium">{o.name}</Link></span>
              ))}
            </p>
          )}
        </div>
      )}

      <div className="mt-4 border-t border-s112-border/60 pt-3">
        {gemeldetAm ? (
          <div className="flex items-center gap-3 flex-wrap text-sm">
            <span className="text-s112-text-1">Gemeldet am <strong>{tagText(gemeldetAm)}</strong></span>
            {darfAendern && (
              <button type="button" disabled={laeuft} onClick={() => setzen(null)} className="text-s112-blue-700 hover:underline disabled:opacity-50">
                {laeuft ? 'Speichert …' : 'Vermerk zurücknehmen'}
              </button>
            )}
          </div>
        ) : !zaehlt ? (
          <p className="text-sm text-s112-muted">Noch nicht in der Meldung: {zaehltGrund}</p>
        ) : !darfAendern ? (
          <p className="text-sm text-s112-muted">Noch nicht gemeldet.</p>
        ) : (
          <form onSubmit={e => { e.preventDefault(); void setzen(datum) }} className="flex items-end gap-3 flex-wrap">
            <div>
              <label htmlFor="export-ara-gemeldet" className="block text-xs text-s112-muted mb-1">Der ARA bzw. dem Lieferanten gemeldet am</label>
              <input id="export-ara-gemeldet" type="date" value={datum} max={heute} onChange={e => setDatum(e.target.value)} disabled={laeuft} required
                aria-describedby={fehler ? 'export-ara-fehler' : undefined}
                className="border border-s112-border rounded-lg px-3 py-1.5 text-sm" />
            </div>
            <button type="submit" disabled={laeuft} className="bg-s112-teal text-s112-yellow rounded-lg px-4 py-1.5 text-sm font-semibold hover:bg-s112-teal/90 disabled:opacity-50">
              {laeuft ? 'Speichert …' : 'Als gemeldet vermerken'}
            </button>
          </form>
        )}
      </div>
      {fehler && <div id="export-ara-fehler" role="alert" className="mt-3 bg-s112-err-bg border border-s112-err/30 rounded-lg px-3 py-2 text-sm text-s112-err">{fehler}</div>}
    </section>
  )
}

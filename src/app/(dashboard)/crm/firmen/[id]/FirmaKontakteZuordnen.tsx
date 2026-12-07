'use client'

// Kontakte an der Firma zuordnen bzw. neu anlegen – KAN-490 (07.12.2026)
//
// Bisher ließ sich ein Kontakt nur am Kontakt selbst einer Firma zuordnen (Feld „Firma“); auf der Firmenseite stand
// „Keine Kontakte zu dieser Firma“ ohne Möglichkeit, das zu ändern (Befund Gebeshuber). Das Feld am Kontakt bleibt.
//  • „Kontakt zuordnen“: Suche unter den aktiven Kontakten des Betriebs (Name, E-Mail, Kundennummer, Ort …).
//    Ein Kontakt, der schon einer anderen Firma zugeordnet ist, wird nur nach Rückfrage umgehängt.
//  • „Neuer Kontakt“: öffnet das Kontaktformular mit vorbelegter Firma und kehrt nach dem Speichern hierher zurück.

import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Link2, UserPlus } from 'lucide-react'
import Link from '@/components/ui/Link'
import FehlerMeldung from '@/components/ui/FehlerMeldung'
import { useDialog } from '@/components/ui/useDialog'
import { rueckfrage } from '@/lib/ui/rueckfrage'
import { zeigeErfolg } from '@/lib/ui/erfolg'
import { fehlerText } from '@/lib/fehler'
import { kontaktFirmaZuordnen, sucheKontakteZumZuordnen, type ZuordnenTreffer } from '../../actions'

const knopf = 'inline-flex items-center gap-1.5 text-xs font-medium text-s112-blue-700 border border-s112-teal/30 rounded-full px-2.5 py-1 hover:bg-s112-teal hover:text-s112-yellow transition-colors'

export default function FirmaKontakteZuordnen({ firmaId, firmaName }: { firmaId: string; firmaName: string }) {
  const router = useRouter()
  const [offen, setOffen] = useState(false)
  const [q, setQ] = useState('')
  const [treffer, setTreffer] = useState<ZuordnenTreffer[] | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)
  const [sucht, startSuche] = useTransition()
  const [speichert, startSpeichern] = useTransition()
  const lauf = useRef(0)
  const schliessen = () => { setOffen(false); setQ(''); setTreffer(null); setFehler(null) }
  const dialog = useDialog(offen, schliessen, 'Kontakt zuordnen')

  // Suche mit 300 ms Verzögerung; nur die Antwort auf die letzte Eingabe zählt
  useEffect(() => {
    if (!offen) return
    const text = q.trim()
    const nr = ++lauf.current
    const t = window.setTimeout(() => {
      if (text.length < 2) { setTreffer(null); return }
      startSuche(async () => {
        try {
          const r = await sucheKontakteZumZuordnen(firmaId, text)
          if (nr !== lauf.current) return
          if (r.error) { setFehler(r.error); setTreffer(null) } else { setFehler(null); setTreffer(r.treffer ?? []) }
        } catch (e) {
          if (nr === lauf.current) setFehler(fehlerText(e))
        }
      })
    }, 300)
    return () => window.clearTimeout(t)
  }, [q, offen, firmaId])

  async function zuordnen(k: ZuordnenTreffer) {
    if (k.firma_id && k.firma_id !== firmaId) {
      const ja = await rueckfrage({
        titel: `${k.name} zu „${firmaName}“ umhängen?`,
        text: `Der Kontakt ist derzeit der Firma „${k.firma_name ?? 'unbekannt'}“ zugeordnet. Diese Zuordnung wird ersetzt.`,
        bestaetigen: 'Umhängen',
      })
      if (!ja) return
    }
    startSpeichern(async () => {
      try {
        const r = await kontaktFirmaZuordnen(k.id, firmaId, Boolean(k.firma_id))
        if (r.error) { setFehler(r.error); return }
        zeigeErfolg(`${k.name} ist der Firma zugeordnet.`)
        schliessen()
        router.refresh()
      } catch (e) {
        setFehler(fehlerText(e))
      }
    })
  }

  return (
    <>
      <div className="flex items-center justify-end gap-2 flex-wrap">
        <button type="button" onClick={() => setOffen(true)} className={knopf}><Link2 size={13} aria-hidden="true" />Kontakt zuordnen</button>
        <Link href={`/crm/kontakte?neu_firma=${firmaId}`} className={knopf}><UserPlus size={13} aria-hidden="true" />Neuer Kontakt</Link>
      </div>

      {offen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={schliessen}>
          <div {...dialog} className="bg-white rounded-xl shadow-2xl p-6 w-full max-w-lg mx-4 max-h-[calc(100dvh-2rem)] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <h3 className="text-base font-semibold text-s112-text mb-1">Kontakt zuordnen</h3>
            <p className="text-xs text-s112-muted mb-3">Bestehenden Kontakt der Firma „{firmaName}“ zuordnen.</p>
            <label htmlFor="kontakt-zuordnen-suche" className="block text-xs font-medium text-s112-text-2 mb-1">Kontakt suchen</label>
            <input id="kontakt-zuordnen-suche" autoFocus value={q} onChange={e => setQ(e.target.value)}
              placeholder="Name, E-Mail, Kundennummer oder Ort"
              className="w-full border border-s112-border rounded-lg px-3 py-1.5 text-sm focus:outline-hidden focus:ring-2 focus:ring-s112-teal/40" />
            {fehler && <div className="mt-3"><FehlerMeldung text={fehler} /></div>}
            <div className="mt-3 space-y-1.5" aria-live="polite">
              {q.trim().length < 2 && <p className="text-xs text-s112-muted">Mindestens zwei Zeichen eingeben.</p>}
              {q.trim().length >= 2 && sucht && treffer === null && <p className="text-xs text-s112-muted">Suche …</p>}
              {treffer !== null && treffer.length === 0 && !sucht && (
                <p className="text-xs text-s112-muted">Kein passender Kontakt gefunden. Über „Neuer Kontakt“ kannst du ihn anlegen.</p>
              )}
              {(treffer ?? []).map(k => (
                <div key={k.id} className="flex items-center gap-3 border border-s112-border rounded-lg px-3 py-2">
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-s112-text truncate">{k.name}</div>
                    <div className="text-xs text-s112-muted truncate">
                      {[k.accountnummer, k.ort, k.email].filter(Boolean).join(' · ') || 'ohne weitere Angaben'}
                    </div>
                    {k.firma_id && <div className="text-xs text-s112-warn-fg truncate">derzeit bei: {k.firma_name ?? 'anderer Firma'}</div>}
                  </div>
                  <button type="button" onClick={() => zuordnen(k)} disabled={speichert}
                    className="shrink-0 text-xs font-medium bg-s112-teal text-s112-yellow rounded-lg px-3 py-1.5 hover:opacity-90 disabled:opacity-50">
                    {k.firma_id ? 'Umhängen' : 'Zuordnen'}
                  </button>
                </div>
              ))}
              {treffer !== null && treffer.length === 20 && <p className="text-xs text-s112-muted">Es werden höchstens 20 Treffer gezeigt – Suche bei Bedarf verfeinern.</p>}
            </div>
            <div className="mt-4 flex justify-end">
              <button type="button" onClick={schliessen} className="text-sm text-s112-text-2 hover:text-s112-text-1">Schließen</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

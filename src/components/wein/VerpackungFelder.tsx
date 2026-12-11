'use client'

// KAN-492: Verpackung der Flasche je Packstoff (Glas, Verschluss, Etikett) – Felder im Füllungsformular (neu und
// bearbeiten). Die Angaben sind optional und dienen nur den exportierten Verpackungsmengen (ARA); der Vorschlag für
// das Glas rechnet aus dem Leergewicht-Feld desselben Formulars (name="leergewicht_g").

import { useRef, useState } from 'react'
import { VERSCHLUSS_MATERIALIEN, VERSCHLUSS_NAME, glasVorschlag, grammText } from '@/lib/handel/verpackung'

type Vorgabe = { glas_g?: number | string | null; verschluss_material?: string | null; verschluss_g?: number | string | null; etikett_g?: number | string | null }

const eingabe = (v: number | string | null | undefined): string => (v === null || v === undefined || v === '' ? '' : String(v).replace('.', ','))

export default function VerpackungFelder({ vorgabe, inputCls, labelCls }: { vorgabe?: Vorgabe; inputCls: string; labelCls: string }) {
  const [glas, setGlas] = useState(eingabe(vorgabe?.glas_g))
  const [material, setMaterial] = useState(vorgabe?.verschluss_material ?? '')
  const [verschluss, setVerschluss] = useState(eingabe(vorgabe?.verschluss_g))
  const [etikett, setEtikett] = useState(eingabe(vorgabe?.etikett_g))
  const [hinweis, setHinweis] = useState<string | null>(null)
  const wurzel = useRef<HTMLDivElement>(null)

  function glasVorschlagen() {
    const feld = wurzel.current?.closest('form')?.elements.namedItem('leergewicht_g')
    const leergewicht = feld instanceof HTMLInputElement ? feld.value : ''
    const vorschlag = glasVorschlag(leergewicht, verschluss, etikett)
    if (vorschlag === null) {
      setHinweis(leergewicht.trim()
        ? 'Aus diesen Angaben lässt sich kein Glasgewicht berechnen – bitte Leergewicht, Verschluss und Etikett prüfen.'
        : 'Bitte zuerst das Leergewicht der Flasche eintragen.')
      return
    }
    setGlas(grammText(vorschlag))
    setHinweis('Vorschlag: Leergewicht minus Verschluss und Etikett. Eine Kapsel ist darin noch enthalten – bei Bedarf abziehen.')
  }

  return (
    <div ref={wurzel} id="verpackung" className="scroll-mt-24 space-y-3 border-t border-s112-border pt-3">
      <p className="text-xs text-s112-muted">
        Verpackung je Packstoff – für die exportierten Verpackungsmengen (ARA-Rückverrechnung). Alle Angaben sind freiwillig und erscheinen auf keinem Kundendokument.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className={labelCls} htmlFor="verschluss_material">Verschluss – Material</label>
          <select id="verschluss_material" name="verschluss_material" value={material} onChange={e => setMaterial(e.target.value)} className={inputCls}>
            <option value="">– nicht erfasst –</option>
            {VERSCHLUSS_MATERIALIEN.map(m => <option key={m} value={m}>{VERSCHLUSS_NAME[m]}</option>)}
          </select>
        </div>
        <div>
          <label className={labelCls} htmlFor="verschluss_g">Verschluss – Gewicht (g)</label>
          <input id="verschluss_g" type="text" inputMode="decimal" name="verschluss_g" value={verschluss} onChange={e => setVerschluss(e.target.value)} placeholder="z. B. 5" className={inputCls} />
        </div>
        <div>
          <label className={labelCls} htmlFor="etikett_g">
            Etiketten (g) <span className="text-s112-muted font-normal">– alle Etiketten einer Flasche zusammen</span>
          </label>
          <input id="etikett_g" type="text" inputMode="decimal" name="etikett_g" value={etikett} onChange={e => setEtikett(e.target.value)} placeholder="z. B. 2" className={inputCls} />
        </div>
        <div>
          <label className={labelCls} htmlFor="glas_g">
            Glas (g) <span className="text-s112-muted font-normal">– die leere Flasche ohne Verschluss und Etikett</span>
          </label>
          <input id="glas_g" type="text" inputMode="decimal" name="glas_g" value={glas} onChange={e => setGlas(e.target.value)} placeholder="z. B. 490" className={inputCls} />
          <button type="button" onClick={glasVorschlagen} className="mt-1 text-xs text-s112-teal hover:underline">
            Aus dem Leergewicht berechnen
          </button>
        </div>
      </div>
      {hinweis && <p role="status" className="text-xs text-s112-muted">{hinweis}</p>}
    </div>
  )
}

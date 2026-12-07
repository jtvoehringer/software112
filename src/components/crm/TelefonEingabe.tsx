'use client'

// Telefon bzw. Mobil mit Landesvorwahl – KAN-490 (07.12.2026)
//
// Eine Auswahl für die Vorwahl und ein Feld für die Nummer; gesendet werden `<name>_vorwahl` und `<name>`.
// Tippt jemand die Landesvorwahl mit in die Nummer („+66818702865“, „0066 …“), springt die Auswahl beim Verlassen
// des Feldes auf diese Vorwahl und die Nummer steht ohne sie da – dieselbe Regel wie beim Speichern (telefonFelder,
// die Server Action rechnet selbst noch einmal). Eine gespeicherte Vorwahl, die nicht in der Liste steht (Import),
// bleibt als eigene Zeile wählbar; vorher zeigte die Auswahl dann „+43“ und das Speichern überschrieb sie.
// Die Flaggen kommen aus der Schrift „Twemoji Country Flags“ (globals.css, Klasse flaggen) – Windows stellt
// Flaggen-Emojis sonst als zwei Buchstaben dar.

import { useState } from 'react'
import { DIAL_CODES } from '@/lib/crm/types'
import { STANDARD_VORWAHL, telefonFelder } from '@/lib/crm/telefon'

export default function TelefonEingabe({
  name, vorwahl, nummer, onLand, inputKlasse,
}: {
  /** 'telefon' oder 'mobil' – Feldname der Nummer, die Vorwahl heißt `<name>_vorwahl` */
  name: 'telefon' | 'mobil'
  vorwahl?: string | null
  nummer?: string | null
  /** ISO-Code des Landes zur gewählten Vorwahl (z. B. zum Vorbelegen des Feldes „Land“) */
  onLand?: (iso: string) => void
  inputKlasse: string
}) {
  const [vw, setVw] = useState(vorwahl || STANDARD_VORWAHL)
  const [nr, setNr] = useState(nummer ?? '')
  const bekannt = DIAL_CODES.some(d => d.code === vw)
  const beschriftung = name === 'mobil' ? 'Mobil' : 'Telefon'

  function vorwahlSetzen(code: string) {
    setVw(code)
    const d = DIAL_CODES.find(x => x.code === code)
    if (d) onLand?.(d.iso)
  }

  return (
    <div className="flex gap-1.5">
      <select
        name={`${name}_vorwahl`}
        aria-label={`${beschriftung}: Landesvorwahl`}
        value={vw}
        onChange={e => vorwahlSetzen(e.target.value)}
        className="flaggen border border-s112-border rounded-lg px-2 py-1.5 text-sm focus:outline-hidden focus:ring-2 focus:ring-s112-teal/40 w-24 shrink-0"
      >
        {!bekannt && <option value={vw}>{vw}</option>}
        {DIAL_CODES.map(d => (
          <option key={d.code} value={d.code}>{d.flag} {d.code}</option>
        ))}
      </select>
      <input
        name={name}
        aria-label={beschriftung}
        value={nr}
        onChange={e => setNr(e.target.value)}
        onBlur={() => {
          const t = telefonFelder(nr, vw)
          if (t.vorwahl !== vw) vorwahlSetzen(t.vorwahl)
          if ((t.nummer ?? '') !== nr.trim()) setNr(t.nummer ?? '')
        }}
        inputMode="tel"
        autoComplete="off"
        className={inputKlasse}
      />
    </div>
  )
}

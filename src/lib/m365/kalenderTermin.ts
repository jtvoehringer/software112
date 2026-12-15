// Körper eines Outlook-Termins für Microsoft Graph (POST /me/events) – ohne Importe, damit node:test ihn laden kann.

export const M365_ZEITZONE = 'W. Europe Standard Time'

export type KalenderTermin = {
  betreff: string
  /** YYYY-MM-DD */
  datum: string
  /** Enddatum (Ganztags, mehrtägig) – inklusive */
  bisDatum?: string | null
  ganztags: boolean
  /** HH:MM */
  von?: string | null
  bis?: string | null
  beschreibung?: string | null
  ort?: string | null
  teilnehmer: { email: string; name?: string | null }[]
  /** Privater CRM-Termin („nur für mich sichtbar“) → in Outlook Vertraulichkeit „Privat“ */
  privat?: boolean
}

export function kalenderTerminKoerper(t: KalenderTermin) {
  const start = t.ganztags ? `${t.datum}T00:00:00` : `${t.datum}T${t.von ?? '09:00'}:00`
  let end: string
  if (t.ganztags) {
    // Graph: Ganztags-Ende ist exklusiv (Folgetag 00:00)
    const e = new Date(`${t.bisDatum || t.datum}T00:00:00Z`); e.setUTCDate(e.getUTCDate() + 1)
    end = `${e.toISOString().slice(0, 10)}T00:00:00`
  } else {
    end = `${t.datum}T${t.bis ?? t.von ?? '10:00'}:00`
    if (end <= start) { const [h, m] = (t.von ?? '09:00').split(':').map(Number); end = `${t.datum}T${String(h + 1).padStart(2, '0')}:${String(m).padStart(2, '0')}:00` }
  }
  return {
    subject: t.betreff,
    body: { contentType: 'text', content: (t.beschreibung ?? '') + '\n\n– angelegt in software:112' },
    start: { dateTime: start, timeZone: M365_ZEITZONE },
    end:   { dateTime: end,   timeZone: M365_ZEITZONE },
    isAllDay: t.ganztags,
    location: t.ort ? { displayName: t.ort } : undefined,
    attendees: t.teilnehmer.map(p => ({ emailAddress: { address: p.email, name: p.name ?? undefined }, type: 'required' })),
    // Ein im CRM privater Termin darf in Outlook nicht als normaler Termin stehen: mit „private“ sehen
    // Kollegen mit Kalenderfreigabe und die Frei/Belegt-Abfrage (getSchedule) nur die belegte Zeit, nie den Betreff.
    // Immer ausdrücklich gesetzt – ein fehlendes Kennzeichen hieße „normal“.
    sensitivity: t.privat ? 'private' : 'normal',
  }
}

export type FreiBelegtZeile = { von: string; bis: string; status: string; betreff: string | null; privat: boolean }

/**
 * Belegte Zeiten aus getSchedule. Ein privater Termin eines Kollegen erscheint als „privat“ ohne Details:
 * Outlook liefert den Betreff privater Termine ohnehin nicht – er wird hier trotzdem nie weitergegeben,
 * auch wenn Microsoft ihn einmal mitschickt (Stellvertreter mit Zugriff auf private Termine).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function freiBelegtZeilen(items: Record<string, any>[]): FreiBelegtZeile[] {
  return items
    .filter(i => i.status !== 'free')
    .map(i => {
      const privat = i.isPrivate === true
      return {
        von: String(i.start?.dateTime ?? '').slice(11, 16), bis: String(i.end?.dateTime ?? '').slice(11, 16), status: i.status as string,
        betreff: privat ? null : ((i.subject as string | null) ?? null), privat,
      }
    })
}

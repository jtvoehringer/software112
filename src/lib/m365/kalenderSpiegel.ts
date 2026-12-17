// Spiegelung von Outlook-Kalendern in den CRM-Kalender: eigener Kalender (/me) und
// – seit 17.12.2026 – der Kalender des gemeinsamen Postfachs (office@ …), das die
// Person unter Nachrichten › Einstellungen eingetragen hat. Der gemeinsame Kalender
// braucht die delegierte Berechtigung Calendars.Read.Shared und in Exchange den
// Vollzugriff auf das Postfach.
// Ohne Importe, damit node:test die Datei direkt laden kann.

type Roh = Record<string, unknown>

export type SpiegelEintrag = {
  id: string
  datum: string
  titel: string
  typ: 'outlook'
  art: 'outlook'
  ganztags: boolean
  uhrzeit_von: string | null
  uhrzeit_bis: string | null
  bis_datum: string | null
  ueberfaellig: false
  erledigt: false
  href: string
  ist_privat: boolean
  /** Adresse des gemeinsamen Postfachs, aus dessen Kalender der Termin stammt */
  postfach?: string
}

const ADRESSE = /^[^\s@/?#]+@[^\s@/?#]+\.[^\s@/?#]+$/

/** Gemeinsames Postfach der Verbindung, wenn die Adresse gültig und nicht die eigene ist */
export function geteiltesPostfach(monitored: unknown, eigene: unknown): string | null {
  const m = typeof monitored === 'string' ? monitored.trim().toLowerCase() : ''
  if (!ADRESSE.test(m)) return null
  const e = typeof eigene === 'string' ? eigene.trim().toLowerCase() : ''
  return m === e ? null : m
}

/** Hat die Verbindung das Leserecht auf geteilte Kalender erhalten? */
export function hatGeteilteKalender(scope: unknown): boolean {
  return typeof scope === 'string' && scope.split(/\s+/).some(s => /^calendars\.read(write)?\.shared$/i.test(s))
}

/** Graph-Adresse der Kalenderansicht: eigener Kalender oder der eines gemeinsamen Postfachs */
export function kalenderAnsichtUrl(postfach: string | null, von: string, bis: string): string {
  const wer = postfach ? `users/${encodeURIComponent(postfach)}` : 'me'
  return `https://graph.microsoft.com/v1.0/${wer}/calendarView`
    + `?startDateTime=${encodeURIComponent(`${von}T00:00:00`)}&endDateTime=${encodeURIComponent(`${bis}T23:59:59`)}`
    + `&$select=id,subject,start,end,isAllDay,webLink,isCancelled,sensitivity,iCalUId`
    + `&$top=250&$orderby=start/dateTime`
}

function zeit(v: unknown): string {
  const dt = (v as { dateTime?: unknown } | null | undefined)?.dateTime
  return typeof dt === 'string' ? dt : ''
}

/** Graph-Termine als Einträge des CRM-Kalenders (abgesagte und solche ohne Datum entfallen) */
export function spiegelEintraege(events: Roh[], postfach?: string | null): SpiegelEintrag[] {
  const liste: SpiegelEintrag[] = []
  for (const e of events) {
    if (e.isCancelled) continue
    const allDay = !!e.isAllDay
    const start = zeit(e.start), ende = zeit(e.end)
    const startDate = start.slice(0, 10), endDate = ende.slice(0, 10)
    if (!startDate) continue
    // Graph liefert bei Ganztags-Terminen das Enddatum EXKLUSIV (Tag danach) →
    // für die Anzeige als Mehrtage-Balken einen Tag zurückrechnen.
    let bisDatum: string | null = null
    if (allDay && endDate && endDate !== startDate) {
      const d = new Date(`${endDate}T00:00:00Z`)
      d.setUTCDate(d.getUTCDate() - 1)
      bisDatum = d.toISOString().slice(0, 10)   // datum-ok: reines Datum, gerechnet über UTC-Mitternacht
    }
    liste.push({
      // Derselbe Termin kann im eigenen und im gemeinsamen Kalender stehen → eigene Kennung je Quelle
      id: `${postfach ? 'og_' : 'o_'}${String(e.id ?? '')}`,
      datum: startDate,
      titel: (typeof e.subject === 'string' && e.subject) || '(kein Betreff)',
      typ: 'outlook',
      art: 'outlook',
      ganztags: allDay,
      uhrzeit_von: allDay ? null : start.slice(11, 19),
      uhrzeit_bis: allDay ? null : ende.slice(11, 19),
      bis_datum: bisDatum,
      ueberfaellig: false,
      erledigt: false,
      href: (typeof e.webLink === 'string' && e.webLink) || '#',
      // In Outlook als „Privat“ markiert → im CRM-Kalender mit Schloss
      ist_privat: e.sensitivity === 'private',
      ...(postfach ? { postfach } : {}),
    })
  }
  return liste
}

/**
 * Termine des gemeinsamen Kalenders, die nicht schon im eigenen stehen (Einladung von
 * office@ an die Person selbst): gleiche iCalUId und gleicher Beginn = derselbe Termin.
 */
export function ohneEigene(geteilt: Roh[], eigene: Roh[]): Roh[] {
  const schluessel = (e: Roh) => (typeof e.iCalUId === 'string' && e.iCalUId ? `${e.iCalUId}|${zeit(e.start)}` : '')
  const bekannt = new Set(eigene.map(schluessel).filter(Boolean))
  return geteilt.filter(e => { const s = schluessel(e); return !s || !bekannt.has(s) })
}

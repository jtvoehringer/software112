// Mehrtägige ganztägige Einträge in der Wochenansicht des CRM-Kalenders (Balken über mehrere Tage) – ohne Importe (node:test).

/** Farbe und Vorsatz des Balkens: nur Urlaub und Abwesenheit heißen so, jeder andere mehrtägige Termin ist ein Termin */
export function mehrtaegigBalken(art: string | null | undefined): { farbe: string; vorsatz: string | null } {
  if (art === 'urlaub') return { farbe: '#D9A441', vorsatz: 'Urlaub' }
  if (art === 'abwesenheit') return { farbe: '#99999D', vorsatz: 'Abwesenheit' }
  return { farbe: '#2f63ac', vorsatz: null }
}

/** Beschriftung der Balken-Zeile: „urlaub“ nur, wenn dort ausschließlich Urlaub steht */
export function mehrtaegigZeile(eintraege: { art?: string | null }[]): string {
  if (eintraege.length > 0 && eintraege.every(e => e.art === 'urlaub')) return 'urlaub'
  if (eintraege.length > 0 && eintraege.every(e => e.art === 'abwesenheit')) return 'abwesend'
  return 'mehrtägig'
}


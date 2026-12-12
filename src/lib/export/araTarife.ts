// ── ARA-Lizenztarife als Richtwert (KAN-492 Teil 3, 11.12.2026) ──────────────────────────────────────────────────────
//
// Den Betrag der Rückverrechnung bestimmt die ARA bzw. der Lieferant – die Liste „ARA – exportierte
// Verpackungsmengen“ zeigt dazu nur einen RICHTWERT: kg je Packstoff × Tarif des Jahres (Entscheidung Jörgen
// 11.12.2026, Variante A). Tarife in € je kg netto laut ARA-Tarifblatt (Tarifblätter 2026 und 2027; 2025 aus der
// Vorjahresspalte des Blatts 2026). Zuordnung der Packstoffe (Entscheidung Jörgen 11.12.2026):
//
//   Glas (Flasche, Glasstopfen)   → 1.02.0 Glas, Haushalt
//   Karton                        → 2.01.0 Papier, Karton, Pappe, Wellpappe – Gewerbe
//   Kork                          → 1.04.5 Holz, Haushalt
//   Aluminium (Schraubverschluss) → 1.03.2 Aluminium, Haushalt
//   Kunststoff (Verschluss)       → 1.04.1 Kunststoffe, Haushalt
//   Etikett                       → 2.01.0 Papier – Gewerbe, wie der Karton (Entscheidung Jörgen 12.12.2026)
//
// Die Tarife ändern sich jährlich und sind für alle Betriebe gleich; sie stehen deshalb hier im Code und nicht in der
// Datenbank. Neues Tarifblatt → Jahr ergänzen (Test kan492-ara-liste prüft die Werte). Für ein Jahr ohne Tarif gibt es
// keinen Richtwert (null) – kein Rückgriff auf ein anderes Jahr.
// Isomorph, ohne '@/'-Importe (node:test).

// @ts-expect-error TS5097 – Pfad mit .ts-Endung, damit Node die Datei in den Tests ohne Bundler lädt
import { rund } from '../zahl/runden.ts'
// @ts-expect-error TS5097 – Pfad mit .ts-Endung, damit Node die Datei in den Tests ohne Bundler lädt
import { PACKSTOFFE, type Mengen, type Packstoff } from './verpackung.ts'

export const ARA_TARIFGRUPPE: Record<Packstoff, { nr: string; name: string }> = {
  glas: { nr: '1.02.0', name: 'Glas (Haushalt)' },
  karton: { nr: '2.01.0', name: 'Papier, Karton, Wellpappe (Gewerbe)' },
  kork: { nr: '1.04.5', name: 'Holz (Haushalt)' },
  aluminium: { nr: '1.03.2', name: 'Aluminium (Haushalt)' },
  kunststoff: { nr: '1.04.1', name: 'Kunststoffe (Haushalt)' },
  etikett: { nr: '2.01.0', name: 'Papier (Gewerbe)' },
}

/** € je kg netto je Jahr und Packstoff */
export const ARA_TARIFE: Readonly<Record<number, Readonly<Record<Packstoff, number>>>> = {
  2025: { glas: 0.102, karton: 0.07, kork: 0.02, aluminium: 0.48, kunststoff: 0.99, etikett: 0.07 },
  2026: { glas: 0.108, karton: 0.07, kork: 0.02, aluminium: 0.48, kunststoff: 1.04, etikett: 0.07 },
  2027: { glas: 0.108, karton: 0.07, kork: 0.02, aluminium: 0.48, kunststoff: 1.04, etikett: 0.07 },
}

export function araTarifJahre(): number[] {
  return Object.keys(ARA_TARIFE).map(Number).sort((a, b) => a - b)
}

/**
 * Richtwert in € (netto, auf Cent) für die Mengen eines Auftrags nach dem Tarif des Jahres. null, wenn es für das Jahr
 * keinen Tarif gibt oder eine Menge offen ist – ein Teilbetrag wäre irreführend.
 */
export function araRichtwert(kg: Mengen, jahr: number): number | null {
  const tarif = ARA_TARIFE[jahr]
  if (!tarif) return null
  let summe = 0
  for (const stoff of PACKSTOFFE) {
    const menge = kg[stoff]
    if (menge === null) return null
    summe += rund(menge * tarif[stoff], 2)
  }
  return rund(summe, 2)
}

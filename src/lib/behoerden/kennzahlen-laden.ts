// KAN-276: Lader der Behandlungskennzahlen (Kellerbehandlungen + Stoffverwendungen) für Lagerstand, Lagerbewegungen und
// RV. Rechnung und Annahmen in src/lib/kellerbuch/behandlungskennzahlen.ts.
// KAN-277: Gibt es Behandlungen mit Kennzahl, werden sie über die Bewegungen vererbt (Annahme B3) – der Bewegungsgraph
// kommt vom Lader der Mischungsrechnung (Journal bzw. Bewegungstabellen), für alle Chargen des Betriebs in Blöcken.

/* eslint-disable @typescript-eslint/no-explicit-any -- Projektkonvention (supabase.from('…') as any), siehe CLAUDE.md */
import { alle } from '@/lib/supabase/alle'
import { kennzahlArt, kennzahlBehandlungen, kennzahlHinweise, kennzahlenIndex, kennzahlenVererbt, type Behandlungskennzahlen } from '@/lib/kellerbuch/behandlungskennzahlen'
import { ladeBewegungsgraph } from '@/lib/wein/blendKomposition'
import type { Ereignis } from '@/lib/wein/mischungsrechnung'
import { bloecke } from '@/lib/supabase/alle'
import { num, type R } from './kellerbuch-hilfen'
import { AktionsFehler } from '@/lib/fehler'

export type KennzahlLookup = (weinausbauId: string | null | undefined, bis: string | null) => Behandlungskennzahlen

/** Alle Behandlungen und Stoffverwendungen des Betriebs bis `bis` → Abfrage je Charge und Datum samt Hinweisen */
export async function ladeBehandlungskennzahlen(supabase: any, tenantId: string, bis: string | null): Promise<{ kennzahl: KennzahlLookup; hinweise: string[] }> {
  let qb = (supabase.from('keller_behandlungen') as any)
    .select('id, datum, created_at, weinausbau_id, menge, einheit, volumen_liter_ist, storniert_am, typ_name_snapshot, typ:typ_id(name)')
    .eq('tenant_id', tenantId).not('weinausbau_id', 'is', null).is('storniert_am', null)
  let qs = (supabase.from('kellermittel_buchungen') as any)
    .select('id, datum, erstellt_am, art, menge, zweck, weinausbau_id, keller_behandlung_id, storno_von_id, kellermittel:kellermittel_id(art, einheit)')
    .eq('tenant_id', tenantId).in('art', ['verwendung', 'storno'])
  if (bis) { qb = qb.lte('datum', bis); qs = qs.lte('datum', bis) }
  const [b, s, c] = await Promise.all([
    alle<R>(qb.order('id')),
    alle<R>(qs.order('id')),
    alle<R>((supabase.from('weinausbau') as any).select('id, menge_liter').eq('tenant_id', tenantId).order('id')),
  ])
  for (const [n, res] of [['keller_behandlungen', b], ['kellermittel_buchungen', s], ['weinausbau', c]] as const) {
    if (res.error) throw new AktionsFehler(`Laden fehlgeschlagen (${n}): ${res.error.message}`)
  }
  const { liste, mitSchaetzvolumen } = kennzahlBehandlungen(b.data, s.data, new Map(c.data.map(x => [String(x.id), num(x.menge_liter)])))
  const hinweise = kennzahlHinweise(liste, mitSchaetzvolumen)
  // ohne Behandlung mit Kennzahl gibt es nichts zu vererben
  if (!liste.some(x => kennzahlArt(x))) return { kennzahl: kennzahlenIndex(liste), hinweise }
  const ereignisse = new Map<string, Ereignis>()
  for (const block of bloecke(c.data.map(x => String(x.id)))) {
    const g = await ladeBewegungsgraph(supabase, tenantId, block)
    for (const e of g.ereignisse) ereignisse.set(e.id, e)
    for (const w of g.warnungen) if (!hinweise.includes(w)) hinweise.push(w)
  }
  const relevant = liste.filter(x => !bis || x.datum <= bis)
  return { kennzahl: kennzahlenVererbt(relevant, [...ereignisse.values()].filter(e => !bis || e.datum <= bis)), hinweise }
}

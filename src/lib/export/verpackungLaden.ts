// ── Verpackung im Export laden (KAN-492 Teil 2) ──
// Positionen des Auftrags mit den Verpackungsangaben ihrer Füllung und die Kartongewichte des Betriebs. Die Regeln
// stehen in lib/export/verpackung.ts – hier nur das Laden, immer im eigenen Betrieb.
import { alle } from '@/lib/supabase/alle'
import { AktionsFehler, dbFehlerText } from '@/lib/fehler'
import { sendungsVerpackung, type SendungsVerpackung } from '@/lib/export/verpackung'
import { istAraLizenz, type AraLizenz } from '@/lib/handel/verpackung'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = Record<string, any>

export type ExportVerpackung = { verpackung: SendungsVerpackung; lizenz: AraLizenz | null }

/** Verpackungsmengen eines Exportauftrags (der Auftrag selbst ist vom Aufrufer im eigenen Betrieb geladen) */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function ladeExportVerpackung(supabase: any, tenantId: string, auftragId: string): Promise<ExportVerpackung> {
  const [posRes, cfgRes] = await Promise.all([
    // exportauftrag_positionen hat keine tenant_id – die Zeilen hängen am mandantengefilterten Auftrag (RLS über den Auftrag)
    alle<R>(supabase.from('exportauftrag_positionen')
      .select('id, menge, einheit, flaschen_je_karton, sort_order, fuellungen(id,name,jahrgang,glas_g,verschluss_material,verschluss_g,etikett_g)')
      .eq('exportauftrag_id', auftragId)
      .order('sort_order')
      .order('id')),
    supabase.from('tenant_einstellungen')
      .select('ara_lizenz, karton_6_g, karton_12_g')
      .eq('tenant_id', tenantId)
      .maybeSingle(),
  ])
  if (posRes.error) throw new AktionsFehler(dbFehlerText(posRes.error, 'Die Positionen des Exportauftrags konnten nicht geladen werden'))
  if (cfgRes.error) throw new AktionsFehler(dbFehlerText(cfgRes.error, 'Die Betriebseinstellungen konnten nicht geladen werden'))
  const cfg = (cfgRes.data ?? {}) as R
  const verpackung = sendungsVerpackung(
    posRes.data.map(x => ({ menge: x.menge, einheit: x.einheit, flaschen_je_karton: x.flaschen_je_karton, fuellung: x.fuellungen ?? null })),
    { karton_6_g: cfg.karton_6_g, karton_12_g: cfg.karton_12_g },
  )
  return { verpackung, lizenz: istAraLizenz(cfg.ara_lizenz) ? cfg.ara_lizenz : null }
}

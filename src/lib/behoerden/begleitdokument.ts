// ── Behördendokument „Begleitdokument nach VO (EU) 2018/273“ (KAN-451 Teil B, 11.12.2026 – Epic KAN-431) ────────────────
//
// Die Angaben des Exportauftrags in der Ordnung von Anhang V Abschnitt A der Delegierten Verordnung (EU) 2018/273.
// Seite /weinexport/[id]/begleitdokument (Druck) und CSV nutzen ladeBegleitdokument(). Regeln (Entwurf ohne MVV-Code
// bzw. ARC, Vermerk für kleine Weinerzeuger, Ausfuhrvermerk) und Entscheidungen: src/lib/export/begleitdokument.ts.
// Fehlende Werte bleiben leer bzw. „–“, nie geschätzt. Tests: scripts/tests/kan451-begleitdokument.test.mjs

/* eslint-disable @typescript-eslint/no-explicit-any -- Supabase-Abfragen nach Projektkonvention mit „as any“ (CLAUDE.md) */
import { STELLEN, type CsvSpalte } from '@/lib/csv'
import { AktionsFehler } from '@/lib/fehler'
import { ladeExportauftrag, importeurName, type ExportPositionZeile } from './exportauftrag'
import { textOderNull, type R } from './verkehr-hilfen'
import { vstVerfahrenLabel } from '../export/verbrauchsteuer'
import {
  ENTWURF_VERMERK, ausfuhrvermerk, begleitdokumentFehlt, hinweiseZusammen, bezugsnummer, kleinerzeugerVermerk, knText, transportmittel, weinbauzone,
} from '../export/begleitdokument'

export type BegleitdokumentKopf = {
  referenz: string | null
  /** 'MVV-Code' | 'ARC' – null, solange das Dokument ein Entwurf ist */
  bezugsnummerArt: string | null
  bezugsnummer: string | null
  /** ENTWURF_VERMERK bzw. null */
  entwurf: string | null
  versenderName: string | null
  versenderAnschrift: string | null
  versenderVerbrauchsteuernr: string | null
  empfaengerName: string | null
  empfaengerAnschrift: string | null
  empfaengerLand: string | null
  empfaengerVerbrauchsteuernr: string | null
  /** Bestimmungsort des Auftrags, wenn er vom Ort der Empfängeranschrift abweicht */
  lieferort: string | null
  transportmittel: string | null
  beginnBefoerderung: string | null
  verfahren: string | null
  kleinerzeugerVermerk: string | null
  ausfuhrvermerk: string | null
}

export type BegleitdokumentZeile = BegleitdokumentKopf & {
  positionId: string
  position: number
  knCode: string | null
  bezeichnung: string | null
  jahrgang: string | null
  rebsorte: string | null
  farbe: string | null
  pruefnummer: string | null
  alkohol: number | null
  /** Anzahl der Behältnisse (Flaschen) und ihr Nennvolumen */
  flaschen: number | null
  flaschengroesseMl: number | null
  liter: number | null
  /** Packstücke (Kartons) */
  packstuecke: number | null
  weinbauzone: string | null
}

export const SPALTEN_BEGLEITDOKUMENT: CsvSpalte<BegleitdokumentZeile>[] = [
  { kopf: 'Referenz', typ: 'code', wert: z => z.referenz },
  { kopf: 'Art der Bezugsnummer', typ: 'text', wert: z => z.bezugsnummerArt },
  { kopf: 'Bezugsnummer', typ: 'code', wert: z => z.bezugsnummer },
  { kopf: 'Vermerk', typ: 'text', wert: z => z.entwurf },
  { kopf: 'Versender', typ: 'text', wert: z => z.versenderName },
  { kopf: 'Anschrift Versender', typ: 'text', wert: z => z.versenderAnschrift },
  { kopf: 'Verbrauchsteuernummer Versender', typ: 'code', wert: z => z.versenderVerbrauchsteuernr },
  { kopf: 'Empfänger', typ: 'text', wert: z => z.empfaengerName },
  { kopf: 'Anschrift Empfänger', typ: 'text', wert: z => z.empfaengerAnschrift },
  { kopf: 'Bestimmungsland', typ: 'text', wert: z => z.empfaengerLand },
  { kopf: 'Verbrauchsteuernummer Empfänger', typ: 'code', wert: z => z.empfaengerVerbrauchsteuernr },
  { kopf: 'Lieferort', typ: 'text', wert: z => z.lieferort },
  { kopf: 'Transportmittel', typ: 'text', wert: z => z.transportmittel },
  { kopf: 'Beginn der Beförderung', typ: 'datum', wert: z => z.beginnBefoerderung },
  { kopf: 'Verbrauchsteuerverfahren', typ: 'text', wert: z => z.verfahren },
  { kopf: 'Vermerk kleiner Weinerzeuger', typ: 'text', wert: z => z.kleinerzeugerVermerk },
  { kopf: 'Ausfuhrvermerk', typ: 'text', wert: z => z.ausfuhrvermerk },
  { kopf: 'Pos.', typ: 'ganzzahl', wert: z => z.position },
  { kopf: 'KN-Code', typ: 'code', wert: z => z.knCode },
  { kopf: 'Bezeichnung', typ: 'text', wert: z => z.bezeichnung },
  { kopf: 'Jahrgang', typ: 'code', wert: z => z.jahrgang },
  { kopf: 'Rebsorte', typ: 'text', wert: z => z.rebsorte },
  { kopf: 'Farbe', typ: 'text', wert: z => z.farbe },
  { kopf: 'Prüfnummer', typ: 'code', wert: z => z.pruefnummer },
  { kopf: 'Alkohol (% vol)', typ: 'dezimal', stellen: 1, wert: z => z.alkohol },
  { kopf: 'Behältnisse (Flaschen)', typ: 'dezimal', stellen: 2, wert: z => z.flaschen },
  { kopf: 'Nennvolumen (ml)', typ: 'ganzzahl', wert: z => z.flaschengroesseMl },
  { kopf: 'Menge (l)', typ: 'dezimal', stellen: STELLEN.liter, wert: z => z.liter },
  { kopf: 'Packstücke (Kartons)', typ: 'ganzzahl', wert: z => z.packstuecke },
  { kopf: 'Weinbauzone', typ: 'code', wert: z => z.weinbauzone },
]

/** „Straße, PLZ Ort“ – null, wenn Straße oder Ort fehlen (eine halbe Anschrift gilt als fehlend) */
export function anschrift(strasse: unknown, plz: unknown, ort: unknown): string | null {
  const s = textOderNull(strasse)
  const o = [textOderNull(plz), textOderNull(ort)].filter(Boolean).join(' ')
  return s && textOderNull(ort) ? `${s}, ${o}` : null
}

export function begleitdokumentKopf(auftrag: R, betrieb: R, empfaenger: R | null, gebiet: string | null): BegleitdokumentKopf {
  const nr = bezugsnummer(auftrag)
  const empfaengerOrt = textOderNull(empfaenger?.ort)
  const zielOrt = textOderNull(auftrag.destination_stadt)
  return {
    referenz: textOderNull(auftrag.referenz),
    bezugsnummerArt: nr?.art ?? null,
    bezugsnummer: nr?.nummer ?? null,
    entwurf: nr ? null : ENTWURF_VERMERK,
    versenderName: textOderNull(betrieb.betrieb_name),
    versenderAnschrift: anschrift(betrieb.betrieb_strasse, betrieb.betrieb_plz, betrieb.betrieb_ort),
    versenderVerbrauchsteuernr: textOderNull(betrieb.betrieb_verbrauchsteuernr),
    empfaengerName: importeurName(auftrag),
    empfaengerAnschrift: anschrift(empfaenger?.strasse, empfaenger?.plz, empfaenger?.ort),
    empfaengerLand: textOderNull(auftrag.destination_land),
    empfaengerVerbrauchsteuernr: textOderNull(auftrag.empfaenger_verbrauchsteuernr),
    lieferort: zielOrt && zielOrt.toLowerCase() !== (empfaengerOrt ?? '').toLowerCase() ? zielOrt : null,
    transportmittel: transportmittel(auftrag.transport_art),
    beginnBefoerderung: textOderNull(auftrag.versanddatum),
    verfahren: vstVerfahrenLabel(auftrag.verbrauchsteuer_verfahren) || null,
    kleinerzeugerVermerk: kleinerzeugerVermerk({ kleinerWeinerzeuger: betrieb.kleiner_weinerzeuger, verfahren: auftrag.verbrauchsteuer_verfahren }),
    ausfuhrvermerk: ausfuhrvermerk({ gebiet, mrn: auftrag.ausfuhr_mrn, datum: auftrag.ausfuhr_anmeldung_datum })?.text ?? null,
  }
}

/** Positionszeilen des Exportauftrags (aus ladeExportauftrag, Zahlen dort schon gerundet) → Zeilen des Begleitdokuments */
export function begleitdokumentZeilen(kopf: BegleitdokumentKopf, positionen: readonly ExportPositionZeile[]): BegleitdokumentZeile[] {
  return positionen.map(p => ({
    ...kopf,
    positionId: p.positionId,
    position: p.position,
    knCode: knText(p.taric) || null,
    bezeichnung: p.bezeichnung,
    jahrgang: p.jahrgang,
    rebsorte: p.rebsorte,
    farbe: p.farbe,
    pruefnummer: p.pruefnummer,
    alkohol: p.alkohol,
    flaschen: p.flaschen,
    flaschengroesseMl: p.flaschengroesseMl,
    liter: p.liter,
    packstuecke: p.kartons,
    weinbauzone: weinbauzone(p.ursprungsland),
  }))
}

export type Begleitdokument = {
  kopf: BegleitdokumentKopf
  zeilen: BegleitdokumentZeile[]
  literGesamt: number | null
  flaschenGesamt: number | null
  packstueckeGesamt: number | null
  /** Was dem Dokument noch fehlt (Hinweisliste des Auftrags + Angaben des Dokuments) – nur am Bildschirm */
  fehlt: string[]
  warnungen: string[]
  storniert: boolean
}

type Client = any

/**
 * Begleitdokument eines Exportauftrags – für /weinexport/[id]/begleitdokument und die CSV.
 * null = Auftrag nicht gefunden. Das Modul „Weinexport“ prüfen Seite (Umleitung) bzw. Route (Katalog-Eintrag).
 */
export async function ladeBegleitdokument(supabase: Client, tenantId: string, p: { id: string }): Promise<Begleitdokument | null> {
  const erg = await ladeExportauftrag(supabase, tenantId, p)
  if (!erg) return null
  const a = erg.auftrag
  // Anschrift des Empfängers aus den Stammdaten: Der Auftrag führt nur Ort und Land. Ohne Leserecht auf Kontakte
  // (Profil) kommt keine Zeile – die Anschrift steht dann als fehlend in der Hinweisliste, nichts wird geraten.
  const empfaengerAbfrage = a.firma_id
    ? (supabase.from('firmen') as any).select('strasse, plz, ort').eq('id', a.firma_id).eq('tenant_id', tenantId).maybeSingle()
    : a.kontakt_id
      ? (supabase.from('kontakte') as any).select('strasse, plz, ort').eq('id', a.kontakt_id).eq('tenant_id', tenantId).maybeSingle()
      : Promise.resolve({ data: null, error: null })
  const [betriebRes, empfaengerRes] = await Promise.all([
    (supabase.from('tenant_einstellungen') as any)
      .select('betrieb_name, betrieb_strasse, betrieb_plz, betrieb_ort, betrieb_verbrauchsteuernr, kleiner_weinerzeuger')
      .eq('tenant_id', tenantId)
      .maybeSingle(),
    empfaengerAbfrage,
  ])
  if (betriebRes.error) throw new AktionsFehler(`Laden fehlgeschlagen (tenant_einstellungen): ${betriebRes.error.message}`)
  if (empfaengerRes.error) throw new AktionsFehler(`Laden fehlgeschlagen (Empfänger): ${empfaengerRes.error.message}`)

  const gebiet = erg.grunddaten.lieferfall.gebiet
  const kopf = begleitdokumentKopf(a, (betriebRes.data ?? {}) as R, (empfaengerRes.data ?? null) as R | null, gebiet)
  const zeilen = begleitdokumentZeilen(kopf, erg.zeilen)
  const fehlt = hinweiseZusammen(
    begleitdokumentFehlt({
      mvv_code: a.mvv_code, emcs_arc_nummer: a.emcs_arc_nummer, versanddatum: a.versanddatum, transport_art: a.transport_art,
      gebiet, ausfuhr_mrn: a.ausfuhr_mrn, ausfuhr_anmeldung_datum: a.ausfuhr_anmeldung_datum,
      versenderName: kopf.versenderName, versenderAnschrift: kopf.versenderAnschrift,
      empfaengerName: kopf.empfaengerName, empfaengerAnschrift: kopf.empfaengerAnschrift,
    }),
    erg.grunddaten.hinweise.map(h => h.text),
  )
  zeilen.forEach(z => { if (!z.weinbauzone) fehlt.push(`Pos. ${z.position}: Weinbauzone von Hand eintragen (Ursprungsland ist nicht Österreich).`) })
  const summen = erg.grunddaten.summen
  return {
    kopf, zeilen,
    literGesamt: summen.liter,
    flaschenGesamt: summen.flaschen ?? null,
    packstueckeGesamt: summen.kartons,
    fehlt: [...new Set(fehlt)],
    warnungen: erg.warnungen,
    storniert: !!a.storniert_am,
  }
}

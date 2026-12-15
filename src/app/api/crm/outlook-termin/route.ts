import { NextRequest, NextResponse } from 'next/server'
import { ladeOutlookVerbindung, ladeOutlookKollegen } from '@/lib/m365/benutzer'
import { kalenderTerminAnlegen, kalenderTerminFinden, kalenderTerminAendern } from '@/lib/m365/graph'
import { terminAusAktivitaet } from '@/lib/m365/kalenderTermin'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { ereignisMelden } from '@/lib/system/ereignis'
import { pruefeZweiFaktor } from '@/lib/api/zweiFaktor'
import { leseKonflikt } from '@/lib/api/lesebereich'
import { getCurrentMembership } from '@/lib/auth/roles'
import { schreibSperreKonflikt } from '@/lib/auth/sperren'

export const dynamic = 'force-dynamic'

// POST /api/crm/outlook-termin { aktivitaet_id, anlegen, teilnehmer } – eine CRM-Aktivität in den Outlook-Kalender
// des angemeldeten Benutzers spiegeln. Die Daten kommen aus der Datenbank (nicht aus dem Formular), der Termin
// trägt die Kennung der Aktivität: Gibt es ihn schon, wird er angeglichen (Betreff, Zeit, privat) – sonst nur
// mit `anlegen` neu angelegt und die Kollegen (user_ids) eingeladen. Outlook stellt die Einladung zu, der Termin
// landet damit auch in deren Kalendern (kein Zugriff auf fremde Kalender).
// Antwort immer HTTP 200 mit { ok, aktion } oder { ok:false, grund, meldung } – das CRM-Speichern
// selbst ist davon unabhängig (Aktivität ist zu dem Zeitpunkt schon gespeichert).
export async function POST(req: NextRequest) {
  const zweiFaktor = await pruefeZweiFaktor()
  if (zweiFaktor) return zweiFaktor
  const leseSperre = leseKonflikt(await getCurrentMembership(), 'crm')   // KAN-455: Lesebereich je Profil
  if (leseSperre) return leseSperre
  const gesperrt = await schreibSperreKonflikt(await getCurrentMembership())   // KAN-5: Nur-Lesen-Modus bei gesperrtem Abo
  if (gesperrt) return gesperrt
  const body = (await req.json().catch(() => ({}))) as { aktivitaet_id?: string; anlegen?: boolean; teilnehmer?: string[] }
  const aktivitaetId = typeof body.aktivitaet_id === 'string' && /^[0-9a-f-]{36}$/i.test(body.aktivitaet_id) ? body.aktivitaet_id : null
  if (!aktivitaetId) return NextResponse.json({ ok: false, grund: 'eingabe', meldung: 'Aktivität fehlt' })

  const r = await ladeOutlookVerbindung()
  if (!r.ok) return NextResponse.json({ ok: false, grund: r.grund, meldung: r.meldung ?? null })
  if (!r.v.schreiben) {
    return NextResponse.json({ ok: false, grund: 'kein_schreibrecht',
      meldung: r.v.schreibenAktiv
        ? 'Ihre Outlook-Verbindung hat noch kein Schreibrecht auf den Kalender – unter Nachrichten einmal „Trennen“ und neu verbinden.'
        : 'Termine in Outlook anlegen ist für diesen Betrieb noch nicht freigeschaltet (Mein Betrieb → M365, Berechtigung Calendars.ReadWrite in Entra).' })
  }

  // Mit dem Benutzer-Client: fremde private Termine sind per RLS unsichtbar und damit nicht spiegelbar
  const supabase = await createSupabaseServerClient()
  const { data: aktRoh, error: aktErr } = await supabase.from('aktivitaeten')
    .select('id, art, betreff, beschreibung, datum, bis_datum, ganztags, uhrzeit_von, uhrzeit_bis, ist_privat')
    .eq('id', aktivitaetId).eq('tenant_id', r.v.tenantId).maybeSingle()
  if (aktErr) return NextResponse.json({ ok: false, grund: 'daten', meldung: 'Aktivität konnte nicht geladen werden' })
  const akt = aktRoh as Record<string, unknown> | null
  if (!akt?.datum) return NextResponse.json({ ok: false, grund: 'eingabe', meldung: 'Aktivität nicht gefunden oder ohne Datum' })

  const kollegen = await ladeOutlookKollegen(r.v.tenantId, r.v.userId)
  const gewuenscht = new Set((body.teilnehmer ?? []).filter(Boolean))
  const teilnehmer = kollegen.filter(k => gewuenscht.has(k.id)).map(k => ({ email: k.email, name: k.name }))
  const ohneOutlook = [...gewuenscht].filter(id => !kollegen.some(k => k.id === id)).length

  try {
    const termin = terminAusAktivitaet(akt, teilnehmer)
    const vorhanden = await kalenderTerminFinden(r.v.token, aktivitaetId)
    if (vorhanden) {
      await kalenderTerminAendern(r.v.token, vorhanden.id, termin, aktivitaetId)
      return NextResponse.json({ ok: true, aktion: 'aktualisiert', id: vorhanden.id, webLink: vorhanden.webLink, eingeladen: 0, ohneOutlook: 0 })
    }
    if (!body.anlegen) return NextResponse.json({ ok: true, aktion: 'keine' })
    const ev = await kalenderTerminAnlegen(r.v.token, termin, aktivitaetId)
    return NextResponse.json({ ok: true, aktion: 'angelegt', id: ev.id, webLink: ev.webLink, eingeladen: teilnehmer.length, ohneOutlook })
  } catch (err) {
    const meldung = err instanceof Error ? err.message : String(err)
    void ereignisMelden({ art: 'server', quelle: 'crm/outlook-termin', meldung, tenantId: r.v.tenantId })
    // 403 = Berechtigung fehlt trotz Scope (Entra-Consent nicht erteilt)
    const grund = /403/.test(meldung) ? 'kein_schreibrecht' : 'graph'
    return NextResponse.json({ ok: false, grund, meldung })
  }
}

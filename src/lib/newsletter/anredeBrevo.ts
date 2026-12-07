// Anrede eines Kontakts an Brevo übergeben – KAN-491 (07.12.2026, Entscheidung Jörgen: Attribut ANREDE)
//
// Brevo bekommt die fertige Anrede („Sehr geehrter Herr Dr. Huber“, „Lieber Robert“, „Dear Ms Smith“) als
// Kontakt-Attribut ANREDE; im Newsletter steht dann {{ contact.ANREDE }}. Steht die Anrede nicht fest, wird ein
// leerer Wert übergeben – es gibt keine Ersatzanrede (der Kontakt steht in der Liste „Anrede fehlt“).
// Das Attribut muss im Brevo-Konto des Betriebs angelegt sein (Kontakte > Einstellungen > Kontaktattribute,
// Typ Text). Fehlt es, lehnt Brevo den Aufruf ab – der Eintrag in die Liste wird dann ohne Anrede wiederholt,
// damit die Newsletter-Anmeldung nie daran scheitert.

import 'server-only'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { upsertContact, type BrevoZugang } from '@/lib/brevo/api'
import { anredeVon, type AnredeTeile } from '@/lib/crm/anrede'
import { ladeNewsletterBetriebNachId } from '@/lib/newsletter/betrieb'
import { ereignisMelden } from '@/lib/system/ereignis'
import { AktionsFehler } from '@/lib/fehler'

/** Name des Kontakt-Attributs in Brevo */
export const BREVO_ANREDE = 'ANREDE'

/** Spalten des Kontakts, aus denen die Anrede entsteht */
export const ANREDE_SPALTEN = 'geschlecht, per_du, anrede, titel, vorname, nachname, sprache'

/** Attribute für upsertContact: die Anrede, leer wenn sie nicht feststeht */
export function anredeAttribute(k: AnredeTeile | null | undefined): Record<string, string> {
  return { [BREVO_ANREDE]: anredeVon(k) ?? '' }
}

/** Kontakt in Brevo eintragen bzw. aktualisieren – mit Anrede; lehnt Brevo das Attribut ab, noch einmal ohne. */
export async function brevoKontaktMitAnrede(p: {
  zugang: BrevoZugang
  email: string
  kontakt: AnredeTeile
  listIds?: number[]
}): Promise<{ ohneAnrede: boolean }> {
  const basis = { zugang: p.zugang, email: p.email, vorname: p.kontakt.vorname, nachname: p.kontakt.nachname, listIds: p.listIds }
  try {
    await upsertContact({ ...basis, attributes: anredeAttribute(p.kontakt) })
    return { ohneAnrede: false }
  } catch {
    await upsertContact(basis)
    return { ohneAnrede: true }
  }
}

/**
 * Nach dem Speichern eines Kontakts im CRM: Hat er den Newsletter bestätigt und der Betrieb ein eigenes Brevo-Konto,
 * wird die Anrede dort nachgezogen. Wirft nie – ein Fehler wird als Ereignis gemeldet, das Speichern bleibt gültig.
 */
export async function anredeNachBrevo(tenantId: string, kontaktId: string): Promise<void> {
  try {
    const admin = createSupabaseAdminClient()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Supabase-Typen ohne Tabellenschema (Konvention)
    const { data, error } = await (admin.from('kontakte') as any)
      .select(`id, email, newsletter_bestaetigt, anonymisiert_am, ${ANREDE_SPALTEN}`)
      .eq('id', kontaktId).eq('tenant_id', tenantId).maybeSingle()
    if (error) throw new AktionsFehler(error.message)   // wird unten gefangen und als Ereignis gemeldet
    const k = data as (AnredeTeile & { email?: string | null; newsletter_bestaetigt?: boolean | null; anonymisiert_am?: string | null }) | null
    if (!k?.email || !k.newsletter_bestaetigt || k.anonymisiert_am) return
    const betrieb = await ladeNewsletterBetriebNachId(tenantId)
    if (!betrieb?.aktiv || !betrieb.zugang) return
    const { ohneAnrede } = await brevoKontaktMitAnrede({ zugang: betrieb.zugang, email: k.email, kontakt: k })
    if (ohneAnrede) {
      await ereignisMelden({ art: 'db', quelle: 'crm/anrede-brevo', meldung: `Brevo hat das Attribut ${BREVO_ANREDE} abgelehnt (Betrieb ${tenantId}) – im Brevo-Konto anlegen.` })
    }
  } catch (e) {
    await ereignisMelden({ art: 'db', quelle: 'crm/anrede-brevo', meldung: `Anrede nicht an Brevo übergeben (Betrieb ${tenantId}): ${e instanceof Error ? e.message : String(e)}` })
  }
}

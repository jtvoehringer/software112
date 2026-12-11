import { createSupabaseServerClient } from '@/lib/supabase/server'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { NextRequest, NextResponse } from 'next/server'
import { getValidUserAccessToken, getMailboxBase } from '@/lib/m365/graph'
import { getCurrentMembership } from '@/lib/auth/roles'
import { pruefeZweiFaktor } from '@/lib/api/zweiFaktor'
import { leseKonflikt } from '@/lib/api/lesebereich'
import { schreibSperreKonflikt } from '@/lib/auth/sperren'
import { seitenBetriebKonflikt } from '@/lib/auth/seitenBetrieb'
import { fehlerText } from '@/lib/fehler'
import { postfachZugang, type PostfachZugang } from '@/lib/nachrichten/zugang'
import { istGraphId, ordnerNameFehler, type OrdnerArt } from '@/lib/nachrichten/ordner'
import { graphFehlerText, ordnerAnlegen, ordnerInPapierkorb, ordnerLaden, ordnerUmbenennen, standardOrdnerIds } from '@/lib/nachrichten/graph'
export const dynamic = 'force-dynamic'
type R = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

export async function GET(req: NextRequest) {
  const zweiFaktor = await pruefeZweiFaktor()
  if (zweiFaktor) return zweiFaktor
  try {
    const mailbox = req.nextUrl.searchParams.get('mailbox') === 'shared' ? 'shared' : 'own'
    const supabase = await createSupabaseServerClient()
    const admin    = createSupabaseAdminClient()
    const membership = await getCurrentMembership()
    const leseSperre = leseKonflikt(membership, 'crm')   // KAN-455: Lesebereich je Profil
    if (leseSperre) return leseSperre
    const tenantId = membership?.tenantId
    if (!tenantId) return NextResponse.json({ fehler: 'Kein Betrieb' }, { status: 401 })

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return NextResponse.json({ fehler: 'Nicht angemeldet' }, { status: 401 })
    const [{ data: uc, error: ucErr }, { data: tc, error: tcErr }] = await Promise.all([
      (admin.from('user_email_connections') as any).select('m365_aktiv, m365_access_token_enc, m365_refresh_token_enc, m365_token_expires_at, imap_aktiv, imap_host, imap_port, imap_user, imap_pass_enc, monitored_email').eq('tenant_id', tenantId).eq('user_id', user?.id ?? '').maybeSingle(),
      (admin.from('tenant_einstellungen') as any).select('m365_tenant_id, m365_client_id, m365_client_secret_enc').eq('tenant_id', tenantId).maybeSingle(),
    ])
    { const ladeFehler = [ucErr, tcErr].find(Boolean)
      if (ladeFehler) return NextResponse.json({ fehler: `Daten konnten nicht geladen werden: ${ladeFehler.message}` }, { status: 500 }) }
    if (!(uc as R | null)?.m365_aktiv) return NextResponse.json({ fehler: 'Mailbox nicht verbunden' }, { status: 400 })

    const token = await getValidUserAccessToken(uc as R, tc as R, admin, tenantId, user?.id ?? '')
    const mailboxBase = getMailboxBase(uc as R, mailbox)
    const headers = { Authorization: `Bearer ${token}` }
    const res = await fetch(
      `${mailboxBase}/mailFolders?$select=id,displayName,unreadItemCount,totalItemCount,childFolderCount&$top=100`,
      { headers }
    )
    const data = await res.json() as R
    if (!res.ok || data.error) {
      const code = (data as R)?.error?.code
      const msg = (data as R)?.error?.message ?? res.statusText
      const hint = mailbox === 'shared'
        ? ' – Hat die verbundene Person "Vollzugriff" (Full Access) DIREKT (nicht nur über eine Gruppe) auf diese Mailbox in Exchange? Microsoft Graph berücksichtigt Full-Access-Rechte, die nur über eine Gruppenmitgliedschaft vergeben wurden, oft nicht - anders als Outlook.'
        : ''
      return NextResponse.json({ fehler: `Ordner konnten nicht geladen werden (Graph API ${res.status}${code ? ' ' + code : ''}): ${msg}${hint}` }, { status: 502 })
    }
    // Unterordner mitspiegeln (Rückmeldung 17.9.2026): Graph liefert nur die
    // oberste Ebene; childFolders je Ordner mit Unterordnern nachladen, bis zu
    // drei Ebenen tief, parallel je Ebene. Ergebnis flach mit parentId/depth,
    // die Sortierung (Eltern → Kinder) macht der Client.
    type F = { id: string; name: string; unread: number; total: number; parentId: string | null; depth: number; childCount: number; art?: OrdnerArt | null }
    const zuF = (f: R, parentId: string | null, depth: number): F => ({
      id: f.id, name: f.displayName, unread: f.unreadItemCount ?? 0, total: f.totalItemCount ?? 0,
      parentId, depth, childCount: f.childFolderCount ?? 0,
    })
    let ebene: F[] = ((data.value ?? []) as R[]).map(f => zuF(f, null, 0))
    const folders: F[] = [...ebene]
    for (let depth = 1; depth <= 3; depth++) {
      const eltern = ebene.filter(f => f.childCount > 0)
      if (eltern.length === 0) break
      const kinder = await Promise.all(eltern.map(async e => {
        try {
          const r = await fetch(`${mailboxBase}/mailFolders/${e.id}/childFolders?$select=id,displayName,unreadItemCount,totalItemCount,childFolderCount&$top=100`, { headers })
          const d = await r.json() as R
          return r.ok && !d.error ? ((d.value ?? []) as R[]).map(f => zuF(f, e.id, depth)) : []
        } catch { return [] }
      }))
      ebene = kinder.flat()
      folders.push(...ebene)
    }
    // Standardordner kennzeichnen (11.12.2026): Posteingang, Gesendet … lassen sich nicht umbenennen oder löschen und
    // bekommen ihr Symbol unabhängig von der Sprache des Postfachs. Kostet je Standardordner eine kleine Abfrage –
    // der Client fragt deshalb nur beim ersten Laden je Mailbox danach (?arten=1) und merkt sich das Ergebnis.
    if (req.nextUrl.searchParams.get('arten') === '1') {
      const arten = await standardOrdnerIds(mailboxBase, token)
      for (const f of folders) f.art = arten.get(f.id) ?? null
      return NextResponse.json({ folders, arten: true })
    }
    return NextResponse.json({ folders })
  } catch (err) { return NextResponse.json({ fehler: String(err) }, { status: 500 }) }
}

// ── Ordner verwalten (11.12.2026) ─────────────────────────────────────────────
// POST   { name, elternId?, mailbox }  – Ordner bzw. Unterordner anlegen
// PATCH  { id, name, mailbox }         – eigenen Ordner umbenennen
// DELETE { id, mailbox }               – eigenen Ordner löschen = samt Inhalt nach „Gelöschte Elemente“ verschieben
// Alles passiert direkt im echten Postfach (Graph) und ist damit sofort auch in Outlook sichtbar. Standardordner
// (Posteingang, Gesendet …) bleiben geschützt.

/** Gemeinsame Prüfungen der schreibenden Handler; liefert den Postfach-Zugang oder die fertige Fehlerantwort */
async function zugangZumVerwalten(mailbox: 'own' | 'shared'): Promise<PostfachZugang | NextResponse> {
  const membership = await getCurrentMembership()
  const leseSperre = leseKonflikt(membership, 'crm')   // KAN-455: Lesebereich je Profil
  if (leseSperre) return leseSperre
  const tenantId = membership?.tenantId
  if (!tenantId) return NextResponse.json({ fehler: 'Kein Betrieb' }, { status: 401 })
  const konflikt = await seitenBetriebKonflikt(tenantId)   // KAN-30: Seite aus einem anderen Betrieb?
  if (konflikt) return konflikt
  const gesperrt = await schreibSperreKonflikt(membership)   // KAN-5: Nur-Lesen-Modus bei gesperrtem Abo
  if (gesperrt) return gesperrt
  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ fehler: 'Nicht angemeldet' }, { status: 401 })
  const z = await postfachZugang(tenantId, user.id, mailbox)
  return 'antwort' in z ? z.antwort : z
}

const postfachAus = (body: R) => body.mailbox === 'shared' ? 'shared' as const : 'own' as const
const ordnerAntwort = (f: R | null) => ({ id: f?.id as string, name: f?.displayName as string, parentId: (f?.parentFolderId ?? null) as string | null })

export async function POST(req: NextRequest) {
  const zweiFaktor = await pruefeZweiFaktor()
  if (zweiFaktor) return zweiFaktor
  try {
    const body = await req.json().catch(() => ({})) as R
    const nameFehler = ordnerNameFehler(body.name)
    if (nameFehler) return NextResponse.json({ fehler: nameFehler }, { status: 400 })
    const elternId = body.elternId == null || body.elternId === '' ? null : body.elternId
    if (elternId !== null && !istGraphId(elternId)) return NextResponse.json({ fehler: 'Ungültiger Elternordner.' }, { status: 400 })
    const z = await zugangZumVerwalten(postfachAus(body))
    if (z instanceof NextResponse) return z
    const a = await ordnerAnlegen(z.base, z.token, String(body.name).trim(), elternId)
    if (!a.ok) return NextResponse.json({ fehler: `Ordner konnte nicht angelegt werden: ${graphFehlerText(a)}` }, { status: a.code === 'ErrorFolderExists' ? 409 : 502 })
    return NextResponse.json({ ok: true, ordner: ordnerAntwort(a.daten) })
  } catch (err) { return NextResponse.json({ fehler: fehlerText(err) }, { status: 500 }) }
}

export async function PATCH(req: NextRequest) {
  const zweiFaktor = await pruefeZweiFaktor()
  if (zweiFaktor) return zweiFaktor
  try {
    const body = await req.json().catch(() => ({})) as R
    if (!istGraphId(body.id)) return NextResponse.json({ fehler: 'Kein Ordner angegeben.' }, { status: 400 })
    const nameFehler = ordnerNameFehler(body.name)
    if (nameFehler) return NextResponse.json({ fehler: nameFehler }, { status: 400 })
    const z = await zugangZumVerwalten(postfachAus(body))
    if (z instanceof NextResponse) return z
    if ((await standardOrdnerIds(z.base, z.token)).has(body.id)) return NextResponse.json({ fehler: 'Standardordner lassen sich nicht umbenennen.' }, { status: 400 })
    const a = await ordnerUmbenennen(z.base, z.token, body.id, String(body.name).trim())
    if (!a.ok) return NextResponse.json({ fehler: `Ordner konnte nicht umbenannt werden: ${graphFehlerText(a)}` }, { status: a.code === 'ErrorFolderExists' ? 409 : 502 })
    return NextResponse.json({ ok: true, ordner: ordnerAntwort(a.daten) })
  } catch (err) { return NextResponse.json({ fehler: fehlerText(err) }, { status: 500 }) }
}

export async function DELETE(req: NextRequest) {
  const zweiFaktor = await pruefeZweiFaktor()
  if (zweiFaktor) return zweiFaktor
  try {
    const body = await req.json().catch(() => ({})) as R
    if (!istGraphId(body.id)) return NextResponse.json({ fehler: 'Kein Ordner angegeben.' }, { status: 400 })
    const z = await zugangZumVerwalten(postfachAus(body))
    if (z instanceof NextResponse) return z
    if ((await standardOrdnerIds(z.base, z.token)).has(body.id)) return NextResponse.json({ fehler: 'Standardordner lassen sich nicht löschen.' }, { status: 400 })
    const ordner = await ordnerLaden(z.base, z.token, body.id)
    if (!ordner.ok) return NextResponse.json({ fehler: `Ordner konnte nicht gelöscht werden: ${graphFehlerText(ordner)}` }, { status: ordner.status === 404 ? 404 : 502 })
    // Liegt im Papierkorb schon ein gleichnamiger Ordner, bekommt dieser einen Zeitstempel im Namen
    const stempel = new Date().toLocaleString('de-AT', { timeZone: 'Europe/Vienna', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '').replace(':', '.')
    const a = await ordnerInPapierkorb(z.base, z.token, body.id, `${String(ordner.daten?.displayName ?? 'Ordner').slice(0, 80)} (gelöscht ${stempel})`)
    if (!a.ok) return NextResponse.json({ fehler: `Ordner konnte nicht gelöscht werden: ${graphFehlerText(a)}` }, { status: 502 })
    return NextResponse.json({ ok: true, nachrichten: Number(ordner.daten?.totalItemCount ?? 0) })   // null-vorgabe-ok: ohne Zähler nennt die Meldung keine Zahl
  } catch (err) { return NextResponse.json({ fehler: fehlerText(err) }, { status: 500 }) }
}

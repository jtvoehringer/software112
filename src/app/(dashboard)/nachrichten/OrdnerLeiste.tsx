'use client'

// Ordnerleiste des Nachrichten-Moduls (11.12.2026, Vorbild Hohenstein Suite): Ordnerbaum mit Unterordnern und Zählern,
// auf- und zuklappbar; eigene Ordner anlegen, umbenennen und löschen; Nachrichten per Ziehen auf einen Ordner
// verschieben. Alles wirkt direkt im Microsoft-365-Postfach und ist damit sofort auch in Outlook sichtbar.

import { useEffect, useMemo, useRef, useState } from 'react'
import { Inbox, Send, FileText, Trash2, AlertOctagon, Archive, Folder, FolderPlus, ChevronRight, MoreHorizontal, Pencil } from 'lucide-react'
import { fehlerText } from '@/lib/fehler'
import { rueckfrage } from '@/lib/ui/rueckfrage'
import { zeigeErfolg } from '@/lib/ui/erfolg'
import { ordnerNameFehler, sichtbareOrdner, teilbaumIds, nachrichtenText, MAX_ORDNERNAME, type MailOrdner } from '@/lib/nachrichten/ordner'

/** Kennung der gezogenen Nachrichten (DataTransfer) – Inhalt: JSON { ids: string[] } */
export const ZIEH_TYP = 'application/x-s112-mail'

// Tiefer lädt /api/nachrichten/folders die Unterordner nicht (Ebenen 0 bis 3) – ein dort angelegter Ordner wäre unsichtbar
const MAX_TIEFE = 3
const ZUGEKLAPPT_SCHLUESSEL = 's112_mail_ordner_zu'

export function OrdnerSymbol({ ordner }: { ordner: MailOrdner }) {
  const k = 'w-3.5 h-3.5'
  const name = ordner.name.toLowerCase()
  const art = ordner.art
    ?? (name === 'inbox' || name === 'posteingang' ? 'inbox'
      : name === 'sent items' || name === 'gesendete elemente' ? 'sentitems'
      : name === 'deleted items' || name === 'gelöschte elemente' ? 'deleteditems'
      : name === 'drafts' || name === 'entwürfe' ? 'drafts' : null)
  switch (art) {
    case 'inbox':        return <Inbox className={k} />
    case 'sentitems':
    case 'outbox':       return <Send className={k} />
    case 'drafts':       return <FileText className={k} />
    case 'deleteditems': return <Trash2 className={k} />
    case 'junkemail':    return <AlertOctagon className={k} />
    case 'archive':      return <Archive className={k} />
    default:             return <Folder className={k} />
  }
}

type Bearbeitung = { art: 'neu'; elternId: string | null } | { art: 'umbenennen'; id: string }

export default function OrdnerLeiste({
  folders, aktivId, mailbox, onWaehlen, onGeaendert, onDrop, onFehler,
}: {
  /** Ordner in Anzeigereihenfolge (sortiereOrdner) */
  folders: MailOrdner[]
  aktivId: string | null
  mailbox: 'own' | 'shared'
  onWaehlen: (id: string) => void
  /** Ordner angelegt/umbenannt/gelöscht – die Seite lädt die Ordner neu; `geloeschtId`: dieser Ordner ist jetzt im Papierkorb */
  onGeaendert: (geloeschtId?: string) => void
  onDrop: (ids: string[], zielId: string) => void
  onFehler: (text: string) => void
}) {
  const [zu, setZu] = useState<Set<string>>(new Set())
  const [menue, setMenue] = useState<string | null>(null)
  const [bearbeitung, setBearbeitung] = useState<Bearbeitung | null>(null)
  const [name, setName] = useState('')
  const [nameFehler, setNameFehler] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [dropZiel, setDropZiel] = useState<string | null>(null)
  const menueRef = useRef<HTMLDivElement>(null)

  // Zugeklappte Ordner je Browser merken
  useEffect(() => {
    try {
      const roh = localStorage.getItem(ZUGEKLAPPT_SCHLUESSEL)
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Browser-Wert (localStorage) erst nach dem Einhängen lesen – beim Rendern gäbe es einen Hydration-Fehler
      if (roh) setZu(new Set(JSON.parse(roh) as string[]))
    } catch { /* ohne gespeicherten Zustand */ }
  }, [])
  function klappen(id: string) {
    setZu(prev => {
      const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id)
      try { localStorage.setItem(ZUGEKLAPPT_SCHLUESSEL, JSON.stringify([...n].slice(-200))) } catch { /* Speicher nicht verfügbar */ }
      return n
    })
  }

  // Menü bei Klick daneben bzw. Esc schließen
  useEffect(() => {
    if (!menue) return
    const maus = (e: MouseEvent) => { if (menueRef.current && !menueRef.current.contains(e.target as Node)) setMenue(null) }
    const taste = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenue(null) }
    document.addEventListener('mousedown', maus)
    document.addEventListener('keydown', taste)
    return () => { document.removeEventListener('mousedown', maus); document.removeEventListener('keydown', taste) }
  }, [menue])

  const sichtbar = useMemo(() => sichtbareOrdner(folders, zu), [folders, zu])
  const hatKinder = useMemo(() => new Set(folders.map(f => f.parentId).filter(Boolean) as string[]), [folders])
  // Ordner im Papierkorb: dort nichts Neues anlegen und nicht noch einmal „löschen“
  const imPapierkorb = useMemo(() => {
    const korb = folders.find(f => f.art === 'deleteditems')
    return korb ? teilbaumIds(folders, korb.id) : new Set<string>()
  }, [folders])

  function starteNeu(elternId: string | null) {
    setMenue(null); setName(''); setNameFehler(null)
    setBearbeitung({ art: 'neu', elternId })
    if (elternId && zu.has(elternId)) klappen(elternId)
  }
  function starteUmbenennen(f: MailOrdner) {
    setMenue(null); setName(f.name); setNameFehler(null)
    setBearbeitung({ art: 'umbenennen', id: f.id })
  }

  async function anfrage(method: 'POST' | 'PATCH' | 'DELETE', body: object) {
    const res = await fetch('/api/nachrichten/folders', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, mailbox }) })
    const antwort = await res.json().catch(() => ({})) as { fehler?: string; nachrichten?: number }
    return { res, antwort }
  }

  async function speichern() {
    if (!bearbeitung || busy) return
    const neu = name.trim()
    const elternId = bearbeitung.art === 'neu' ? bearbeitung.elternId : (folders.find(f => f.id === bearbeitung.id)?.parentId ?? null)
    const geschwister = folders.filter(f => (f.parentId ?? null) === elternId && (bearbeitung.art === 'neu' || f.id !== bearbeitung.id)).map(f => f.name)
    const f = ordnerNameFehler(neu, geschwister)
    if (f) { setNameFehler(f); return }
    if (bearbeitung.art === 'umbenennen' && folders.find(x => x.id === bearbeitung.id)?.name === neu) { setBearbeitung(null); return }
    setBusy(true)
    try {
      const { res, antwort } = bearbeitung.art === 'neu'
        ? await anfrage('POST', { name: neu, elternId: bearbeitung.elternId })
        : await anfrage('PATCH', { id: bearbeitung.id, name: neu })
      if (!res.ok) { setNameFehler(antwort.fehler ?? 'Der Ordner konnte nicht gespeichert werden.'); return }
      zeigeErfolg(bearbeitung.art === 'neu' ? `Ordner „${neu}“ angelegt.` : `Ordner in „${neu}“ umbenannt.`)
      setBearbeitung(null)
      onGeaendert()
    } catch (e) { setNameFehler(fehlerText(e)) }
    finally { setBusy(false) }
  }

  async function loeschen(f: MailOrdner) {
    setMenue(null); setBearbeitung(null)
    const inhalt = [
      f.total > 0 ? nachrichtenText(f.total) : null,
      hatKinder.has(f.id) ? 'alle Unterordner' : null,
    ].filter(Boolean).join(' und ')
    const ok = await rueckfrage({
      titel: `Ordner „${f.name}“ löschen?`,
      text: `Der Ordner${inhalt ? ` samt Inhalt (${inhalt})` : ''} wird nach „Gelöschte Elemente“ verschoben – auch in Outlook. Dort lässt er sich wiederherstellen.`,
      bestaetigen: 'Löschen', gefaehrlich: true,
    })
    if (!ok) return
    setBusy(true)
    try {
      const { res, antwort } = await anfrage('DELETE', { id: f.id })
      if (!res.ok) { onFehler(antwort.fehler ?? 'Der Ordner konnte nicht gelöscht werden.'); return }
      zeigeErfolg(`Ordner „${f.name}“ nach „Gelöschte Elemente“ verschoben.`)
      onGeaendert(f.id)
    } catch (e) { onFehler(fehlerText(e)) }
    finally { setBusy(false) }
  }

  function eingabe(tiefe: number) {
    return (
      <form onSubmit={e => { e.preventDefault(); void speichern() }} className="py-1 pr-1" style={{ paddingLeft: `${8 + tiefe * 14}px` }}>
        <div className="flex items-center gap-1">
          <input autoFocus value={name} onChange={e => { setName(e.target.value); setNameFehler(null) }} maxLength={MAX_ORDNERNAME}
            onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setBearbeitung(null) } }}
            placeholder="Ordnername" aria-label="Ordnername" aria-invalid={!!nameFehler} aria-describedby={nameFehler ? 'ordnername-fehler' : undefined}
            className="flex-1 min-w-0 border border-s112-border rounded-sm px-2 py-1 text-xs bg-white focus:outline-hidden focus:ring-2 focus:ring-s112-teal/40" />
          <button type="submit" disabled={busy || !name.trim()}
            className="text-xs bg-s112-teal text-s112-yellow px-2 py-1 rounded-sm hover:bg-s112-teal/90 disabled:opacity-40">{busy ? '…' : 'OK'}</button>
        </div>
        {nameFehler && <p id="ordnername-fehler" role="alert" className="text-[11px] text-s112-err-fg mt-1">{nameFehler}</p>}
      </form>
    )
  }

  // Stelle der Eingabe für einen neuen Unterordner: nach der letzten sichtbaren Zeile im Teilbaum des Elternordners
  const neuUnter = bearbeitung?.art === 'neu' ? bearbeitung.elternId : null
  const neuTeilbaum = useMemo(() => neuUnter ? teilbaumIds(folders, neuUnter) : null, [folders, neuUnter])
  const neuNachId = neuTeilbaum ? [...sichtbar].reverse().find(f => neuTeilbaum.has(f.id))?.id ?? null : null
  const neuTiefe = neuUnter ? (folders.find(f => f.id === neuUnter)?.depth ?? 0) + 1 : 0

  return (
    <>
      <div className="px-3 pb-1 flex items-center justify-between">
        <span className="text-[11px] text-s112-muted font-medium uppercase tracking-wide">Ordner</span>
        <button type="button" onClick={() => starteNeu(null)} title="Neuen Ordner anlegen"
          className="inline-flex items-center gap-1 text-[11px] text-s112-blue-700 hover:underline">
          <FolderPlus className="w-3.5 h-3.5" /> Neu
        </button>
      </div>
      <nav className="flex-1 px-2 space-y-0.5 overflow-y-auto" aria-label="E-Mail-Ordner">
        {sichtbar.map(f => {
          const tiefe = f.depth ?? 0
          const istAktiv = f.id === aktivId
          const eigen = !f.art
          const zeile = bearbeitung?.art === 'umbenennen' && bearbeitung.id === f.id ? eingabe(tiefe) : (
            <div className="relative group">
              <div
                onDragOver={e => { if (e.dataTransfer.types.includes(ZIEH_TYP) && f.id !== aktivId) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setDropZiel(f.id) } }}
                onDragLeave={() => setDropZiel(z => z === f.id ? null : z)}
                onDrop={e => {
                  e.preventDefault(); setDropZiel(null)
                  try {
                    const d = JSON.parse(e.dataTransfer.getData(ZIEH_TYP)) as { ids?: unknown }
                    const ids = Array.isArray(d.ids) ? d.ids.filter((x): x is string => typeof x === 'string') : []
                    if (ids.length && f.id !== aktivId) onDrop(ids, f.id)
                  } catch { /* kein gültiger Inhalt */ }
                }}
                className={`flex items-center rounded-lg text-sm transition-colors
                  ${dropZiel === f.id ? 'bg-s112-blue-50 ring-1 ring-s112-teal' : istAktiv ? 'bg-s112-teal/10 text-s112-blue-700 font-medium' : 'text-s112-text-2 hover:bg-white'}`}
                style={{ paddingLeft: `${4 + tiefe * 14}px` }}>
                {hatKinder.has(f.id) ? (
                  <button type="button" onClick={() => klappen(f.id)} aria-expanded={!zu.has(f.id)}
                    aria-label={zu.has(f.id) ? `Unterordner von ${f.name} anzeigen` : `Unterordner von ${f.name} ausblenden`}
                    className="w-4 h-7 inline-flex items-center justify-center text-s112-muted hover:text-s112-text shrink-0">
                    <ChevronRight className={`w-3 h-3 transition-transform ${zu.has(f.id) ? '' : 'rotate-90'}`} />
                  </button>
                ) : <span className="w-4 shrink-0" />}
                <button type="button" onClick={() => onWaehlen(f.id)} aria-current={istAktiv ? 'true' : undefined}
                  title={`${f.name} – ${nachrichtenText(f.total)}${f.unread ? `, ${f.unread} ungelesen` : ''}`}
                  className="flex-1 min-w-0 flex items-center gap-2 py-2 pr-1 text-left">
                  <span className="shrink-0"><OrdnerSymbol ordner={f} /></span>
                  <span className="flex-1 truncate text-xs">{f.name}</span>
                  {f.unread > 0 && <span className="text-xs bg-s112-teal text-s112-yellow px-1.5 py-0.5 rounded-full group-hover:hidden group-focus-within:hidden">{f.unread}</span>}
                </button>
                <button type="button" onClick={() => setMenue(m => m === f.id ? null : f.id)}
                  aria-label={`Aktionen für Ordner ${f.name}`} aria-haspopup="menu" aria-expanded={menue === f.id}
                  className={`w-6 h-6 mr-1 shrink-0 items-center justify-center rounded-sm text-s112-muted hover:text-s112-text hover:bg-s112-bg
                    ${menue === f.id ? 'inline-flex' : 'hidden group-hover:inline-flex group-focus-within:inline-flex'}`}>
                  <MoreHorizontal className="w-3.5 h-3.5" />
                </button>
              </div>
              {menue === f.id && (
                <div ref={menueRef} role="menu" aria-label={`Aktionen für Ordner ${f.name}`}
                  className="absolute right-1 top-8 z-20 w-48 rounded-lg border border-s112-border bg-white shadow-md py-1 text-xs">
                  {tiefe < MAX_TIEFE && !imPapierkorb.has(f.id) && (
                    <button type="button" role="menuitem" onClick={() => starteNeu(f.id)} className="w-full text-left px-3 py-1.5 hover:bg-s112-bg inline-flex items-center gap-2 text-s112-text-1">
                      <FolderPlus className="w-3.5 h-3.5" /> Unterordner anlegen
                    </button>
                  )}
                  {eigen && (
                    <button type="button" role="menuitem" onClick={() => starteUmbenennen(f)} className="w-full text-left px-3 py-1.5 hover:bg-s112-bg inline-flex items-center gap-2 text-s112-text-1">
                      <Pencil className="w-3.5 h-3.5" /> Umbenennen
                    </button>
                  )}
                  {eigen && !imPapierkorb.has(f.id) && (
                    <button type="button" role="menuitem" disabled={busy} onClick={() => void loeschen(f)} className="w-full text-left px-3 py-1.5 hover:bg-s112-err-bg text-s112-err-fg inline-flex items-center gap-2 disabled:opacity-50">
                      <Trash2 className="w-3.5 h-3.5" /> Ordner löschen
                    </button>
                  )}
                  {!eigen && <p className="px-3 py-1.5 text-[11px] text-s112-muted">Standardordner lassen sich nicht umbenennen oder löschen.</p>}
                </div>
              )}
            </div>
          )
          return (
            <div key={f.id}>
              {zeile}
              {neuNachId === f.id && eingabe(neuTiefe)}
            </div>
          )
        })}
        {bearbeitung?.art === 'neu' && (!bearbeitung.elternId || !neuNachId) && eingabe(0)}
      </nav>
    </>
  )
}

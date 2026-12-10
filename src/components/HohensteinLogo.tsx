import { MARKE, MARKE_WORT } from '@/lib/marke'

// Textlogo der Dachmarke „hohenstein partner solutions“ im Aufbau des bisherigen Bildlogos (graue Wortmarke, Linie,
// blaue Zeile darunter). Ersetzt das alte Bildlogo der Vorgängermarke, bis ein Logo aus CD 2.0 vorliegt.
export default function HohensteinLogo({ className = '' }: { className?: string }) {
  return (
    <span role="img" aria-label={MARKE} className={`inline-flex flex-col leading-none select-none ${className}`}>
      <span aria-hidden className="text-[15px] font-semibold tracking-tight text-[#8a8a8a] border-b border-[#b5b5b5] pb-[2px]">
        {MARKE_WORT.oben}
      </span>
      <span aria-hidden className="text-[8.5px] tracking-[0.02em] text-[#6f9fe0] pt-[2px]">{MARKE_WORT.unten}</span>
    </span>
  )
}

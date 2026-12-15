import { Lock } from 'lucide-react'

/**
 * Schloss für private Termine – überall dasselbe Zeichen (Rückmeldung Hannes, 15.12.2026):
 * Wer einen Termin als privat anlegt, sieht am Schloss, dass er privat ist; alle anderen sehen
 * am Schloss, dass ein Zeitblock privat und deshalb ohne Details ist.
 */
export function PrivatSchloss({ size = 11, className = '' }: { size?: number; className?: string }) {
  return (
    <span role="img" aria-label="Privater Termin" title="Privater Termin" className={`inline-flex shrink-0 align-[-1px] ${className}`}>
      <Lock size={size} aria-hidden="true" />
    </span>
  )
}

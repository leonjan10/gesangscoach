import type { MicState } from '../audio/engine';
import { engine } from '../audio/engine';

/** Explains microphone problems in plain language. Renders nothing when fine. */
export default function MicNotice({ state, error }: { state: MicState; error: string }) {
  if (state === 'running' || state === 'idle' || state === 'starting') {
    if (!window.isSecureContext)
      return (
        <div className="card warn small">
          <b>Unsichere Verbindung:</b> Mikrofon und App-Installation funktionieren nur über <b>HTTPS</b> oder <b>localhost</b>.
          Öffne die App über die HTTPS-Adresse (siehe Anleitung in den Einstellungen → Hilfe).
        </div>
      );
    if (engine.useTestSignal)
      return <div className="card warn small">Testmodus: Statt des Mikrofons wird ein synthetisches Signal analysiert.</div>;
    return null;
  }
  return (
    <div className={`card ${state === 'paused' ? 'warn' : 'bad'} small`} role="alert">
      <b>{state === 'paused' ? 'Pausiert' : 'Mikrofon-Problem'}:</b> {error}
    </div>
  );
}

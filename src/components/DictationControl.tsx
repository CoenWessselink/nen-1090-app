import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Mic, Square } from 'lucide-react';
import { getLocale, useLanguage } from '@/i18n';
import './dictation-control.css';

const copy = {
  nl: {
    dictate: 'Dicteren', start: 'Start dicteren', stop: 'Stop', cancel: 'Annuleren', close: 'Sluiten',
    add: 'Tekst toevoegen', retry: 'Opnieuw dicteren', heard: 'Controleer de tekst voordat je deze toevoegt.',
    privacy: 'Je browser kan spraak naar een externe dienst sturen. Dicteer geen vertrouwelijke gegevens.',
    listening: 'Ik luister. Na een pauze stopt het dicteren.', waiting: 'Spraak wordt omgezet…',
    unavailable: 'Dicteren is niet beschikbaar in deze browser.', offline: 'Dicteren via de browser vereist hier een verbinding.',
    denied: 'De microfoon of spraakherkenning is geblokkeerd.', silent: 'Geen spraak herkend. Probeer het opnieuw.',
    failed: 'Spraakherkenning is niet gelukt.', limit: 'De tekst past niet in dit veld. Dicteer een kortere tekst.',
    fallback: 'Typ in het tekstveld of gebruik de microfoon van je toetsenbord als die beschikbaar is.',
  },
  en: {
    dictate: 'Dictate', start: 'Start dictation', stop: 'Stop', cancel: 'Cancel', close: 'Close',
    add: 'Append text', retry: 'Dictate again', heard: 'Check the text before adding it.',
    privacy: 'Your browser may send speech to an external service. Do not dictate confidential information.',
    listening: 'Listening. Dictation stops after a pause.', waiting: 'Converting speech to text…',
    unavailable: 'Dictation is unavailable in this browser.', offline: 'Browser dictation requires a connection here.',
    denied: 'Microphone access or speech recognition is blocked.', silent: 'No speech detected. Try again.',
    failed: 'Speech recognition failed.', limit: 'The text is too long for this field. Dictate a shorter message.',
    fallback: 'Type in the text field or use your keyboard microphone if available.',
  },
  de: {
    dictate: 'Diktieren', start: 'Diktat starten', stop: 'Stopp', cancel: 'Abbrechen', close: 'Schließen',
    add: 'Text hinzufügen', retry: 'Erneut diktieren', heard: 'Prüfe den Text vor dem Hinzufügen.',
    privacy: 'Dein Browser kann Sprache an einen externen Dienst senden. Diktiere keine vertraulichen Angaben.',
    listening: 'Ich höre zu. Nach einer Pause endet das Diktat.', waiting: 'Sprache wird in Text umgewandelt…',
    unavailable: 'Das Diktieren ist in diesem Browser nicht verfügbar.', offline: 'Das Diktieren im Browser erfordert hier eine Verbindung.',
    denied: 'Mikrofon oder Spracherkennung gesperrt.', silent: 'Keine Sprache erkannt. Versuche es erneut.',
    failed: 'Spracherkennung fehlgeschlagen.', limit: 'Der Text ist zu lang für dieses Feld. Diktiere einen kürzeren Text.',
    fallback: 'Tippe im Textfeld oder nutze das Mikrofon deiner Tastatur, sofern verfügbar.',
  },
};

interface Recognizer {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: { results: SpeechRecognitionResultList }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type Browser = Window & {
  SpeechRecognition?: new () => Recognizer;
  webkitSpeechRecognition?: new () => Recognizer;
};
type Props = {
  field: string;
  value: string;
  onChange: (text: string) => void;
  disabled?: boolean;
  maxLength?: number;
};

export function DictationControl(props: Props) {
  const language = useLanguage();
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    if (props.disabled) setOpened(false);
  }, [props.disabled]);
  const title = copy[language].dictate;
  return (
    <div className="wip-dictation">
      <button type="button" className="wip-dictate" aria-haspopup="dialog"
        aria-label={title + ' · ' + props.field} disabled={props.disabled} onClick={() => setOpened(true)}>
        <Mic size={16} aria-hidden="true" />{title}
      </button>
      {opened && !props.disabled && createPortal(
        <DictationDialog {...props} key={language} close={() => setOpened(false)} />, document.body
      )}
    </div>
  );
}

type Problem = 'offline' | 'silent' | 'denied' | 'failed';
type Phase = 'ready' | 'listening' | 'waiting' | 'review' | Problem;

// A session belongs to one field and one weld. Only a deliberate Add commits
// text to the form. Audio and interim transcripts never enter the draft queue.
function DictationDialog({ field, value, onChange, maxLength, close }: Props & { close: () => void }) {
  const labels = copy[useLanguage()];
  const browser = window as Browser;
  const Engine = browser.SpeechRecognition || browser.webkitSpeechRecognition;
  const dialog = useRef<HTMLDialogElement>(null);
  const current = useRef<Recognizer | null>(null);
  const timeout = useRef<number | undefined>(undefined);
  const [phase, setPhase] = useState<Phase>(navigator.onLine === false ? 'offline' : 'ready');
  const [text, setText] = useState('');
  const id = useId();
  const supported = Boolean(Engine) && window.isSecureContext !== false;

  function disconnect() {
    window.clearTimeout(timeout.current);
    const session = current.current;
    current.current = null;
    if (!session) return;
    session.onend = session.onerror = session.onresult = null;
    try { session.abort(); } catch { /* The browser may have already stopped. */ }
  }

  useLayoutEffect(() => {
    const node = dialog.current!;
    if (node.showModal) node.showModal();
    else node.setAttribute('open', '');
    return () => {
      disconnect();
      node.close?.();
    };
  }, []);

  useEffect(() => {
    const pause = () => {
      if (!current.current) return;
      disconnect();
      setText('');
      setPhase('ready');
    };
    const visibility = () => { if (document.hidden) pause(); };
    const network = () => {
      if (navigator.onLine === false) {
        pause();
        setPhase(p => p === 'review' ? p : 'offline');
      } else setPhase(p => p === 'offline' ? 'ready' : p);
    };
    window.addEventListener('pagehide', pause);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('offline', network);
    window.addEventListener('online', network);
    return () => {
      window.removeEventListener('pagehide', pause);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('offline', network);
      window.removeEventListener('online', network);
    };
  }, []);

  function fail(problem: Problem) {
    disconnect();
    setText('');
    setPhase(problem);
  }
  function stop() {
    const session = current.current;
    if (!session) return;
    setPhase('waiting');
    window.clearTimeout(timeout.current);
    timeout.current = window.setTimeout(() => fail('failed'), 8000);
    try { session.stop(); } catch { fail('failed'); }
  }
  function start() {
    if (!Engine || !supported || current.current) return;
    if (navigator.onLine === false) return fail('offline');
    setText('');
    try {
      const session = current.current = new Engine();
      let finalText = '';
      session.lang = getLocale();
      session.continuous = false;
      session.interimResults = true;
      session.onresult = (event) => {
        if (session !== current.current) return;
        const results = Array.from(event.results);
        finalText = results.filter(r => r.isFinal).map(r => r[0]?.transcript.trim()).filter(Boolean).join(' ');
        setText(results.map(r => r[0]?.transcript.trim()).filter(Boolean).join(' '));
      };
      session.onerror = ({ error }) => {
        if (session !== current.current) return;
        if (error === 'not-allowed' || error === 'service-not-allowed') fail('denied');
        else fail(error === 'no-speech' ? 'silent' : 'failed');
      };
      session.onend = () => {
        if (session !== current.current) return;
        window.clearTimeout(timeout.current);
        current.current = null;
        setText(finalText);
        setPhase(finalText ? 'review' : 'silent');
      };
      setPhase('listening');
      timeout.current = window.setTimeout(stop, 45000);
      session.start();
    } catch { fail('failed'); }
  }

  const next = (value || '') + (value && !/\s$/.test(value) ? ' ' : '') + text;
  const overflow = maxLength !== undefined && next.length > maxLength;
  const recording = phase === 'listening' || phase === 'waiting';
  const unavailable = !supported || phase === 'offline';
  const message = phase === 'review' ? (overflow ? labels.limit : labels.heard)
    : phase === 'offline' ? labels.offline : !supported ? labels.unavailable
      : phase === 'ready' ? '' : labels[phase];
  return (
    <dialog ref={dialog} className="wip-dictation-dialog" aria-labelledby={id}
      aria-describedby={id + '-help'} onCancel={close}>
      <h3 id={id}>{labels.dictate} · {field}</h3>
      <p id={id + '-help'}>{unavailable ? labels.fallback : labels.privacy}</p>
      <p role="status">{message}</p>
      {!unavailable && ['failed', 'denied'].includes(phase) && <p>{labels.fallback}</p>}
      {text && <div className="wip-speech-preview">{text}</div>}
      <div className="wip-dictation-actions">
        {recording ? (
          <button type="button" className="wip-dictate wip-dictate-stop" disabled={phase === 'waiting'} onClick={stop}>
            <Square size={15} aria-hidden="true" fill="currentColor" />{labels.stop}
          </button>
        ) : !unavailable && (
          <button type="button" className="wip-dictate" onClick={start}>
            <Mic size={16} aria-hidden="true" />{phase === 'review' ? labels.retry : labels.start}
          </button>
        )}
        {phase === 'review' && (
          <button type="button" className="wip-dictate wip-dictate-add" disabled={overflow}
            onClick={() => { onChange(next); close(); }}>{labels.add}</button>
        )}
        <button type="button" className="wip-dictate" onClick={close}>{unavailable ? labels.close : labels.cancel}</button>
      </div>
    </dialog>
  );
}

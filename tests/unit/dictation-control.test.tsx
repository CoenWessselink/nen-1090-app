import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setLanguage } from '@/i18n/language';
import { DictationControl } from '@/components/DictationControl';

let sessions: Stub[];
class Stub {
  lang = '';
  continuous = true;
  start = vi.fn();
  stop = vi.fn();
  abort = vi.fn();
  onresult: ((event: { results: unknown[] }) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  constructor() { sessions.push(this); }
  emit(transcript: string, isFinal = true) {
    this.onresult?.({ results: [{ 0: { transcript }, isFinal }] });
  }
}

beforeEach(() => {
  sessions = [];
  setLanguage('nl', false);
  vi.stubGlobal('SpeechRecognition', Stub);
  vi.stubGlobal('webkitSpeechRecognition', undefined);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  setLanguage('nl', false);
});
const button = (name: string) => screen.getByRole('button', { name });
const open = () => fireEvent.click(button('Dicteren · Opmerking'));
const start = () => fireEvent.click(button('Start dicteren'));
const props = () => ({ value: 'Rand', onChange: vi.fn(), field: 'Opmerking' });

it('requires explicit start, shows the privacy notice and only appends a final result on request', () => {
  const p = props();
  const submit = vi.fn();
  const view = render(<form onSubmit={submit}><DictationControl {...p} /></form>);
  open();
  expect(screen.getByText(/externe dienst/)).toBeVisible();
  expect(sessions).toHaveLength(0);
  start();
  const r = sessions[0];
  expect(r.start).toHaveBeenCalledTimes(1);
  expect(r.lang).toBe('nl-NL');
  expect(r.continuous).toBe(false);
  act(() => r.emit('links', false));
  expect(screen.getByText('links')).toBeVisible();
  expect(screen.queryByText('Tekst toevoegen')).toBeNull();
  fireEvent.click(button('Stop'));
  expect(r.stop).toHaveBeenCalledTimes(1);
  act(() => { r.emit('  links herstellen  '); r.onend?.(); });
  expect(p.onChange).not.toHaveBeenCalled();
  view.rerender(<form onSubmit={submit}><DictationControl {...p} value="Rand A " /></form>);
  fireEvent.click(button('Tekst toevoegen'));
  expect(p.onChange).toHaveBeenCalledExactlyOnceWith('Rand A links herstellen');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(submit).not.toHaveBeenCalled();
});

it.each([
  ['en', 'Dictate', 'Start dictation', 'en-GB'],
  ['de', 'Diktieren', 'Diktat starten', 'de-DE'],
] as const)('uses the %s locale with the Safari interface', (lang, label, action, locale) => {
  vi.stubGlobal('SpeechRecognition', undefined);
  vi.stubGlobal('webkitSpeechRecognition', Stub);
  setLanguage(lang, false);
  render(<DictationControl {...props()} />);
  fireEvent.click(button(label + ' · Opmerking'));
  fireEvent.click(button(action));
  expect(sessions[0].lang).toBe(locale);
});

it('cancels the microphone and ignores late finals after navigation to a new point', () => {
  const p = props();
  const view = render(<DictationControl key="point-1" {...p} />);
  open(); start();
  const r = sessions[0], late = r.onend;
  act(() => r.emit('eerste punt'));
  view.rerender(<DictationControl key="point-2" {...p} />);
  expect(r.abort).toHaveBeenCalledTimes(1);
  act(() => late?.());
  expect(p.onChange).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('can discard a recording and rejects oversized results without truncating existing observations', () => {
  const p = props();
  render(<DictationControl {...p} maxLength={8} />);
  open(); start();
  fireEvent.click(button('Annuleren'));
  expect(sessions[0].abort).toHaveBeenCalledOnce();
  open(); start();
  act(() => { sessions[1].emit('te lang'); sessions[1].onend?.(); });
  expect(button('Tekst toevoegen')).toBeDisabled();
  expect(screen.getByRole('status')).toHaveTextContent('kortere tekst');
  fireEvent.click(button('Opnieuw dicteren'));
  act(() => { sessions[2].emit('las'); sessions[2].onend?.(); });
  fireEvent.click(button('Tekst toevoegen'));
  expect(p.onChange).toHaveBeenCalledExactlyOnceWith('Rand las');
});

it('offers the keyboard fallback offline and cancels an active session when a connection drops', () => {
  let online = false;
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
  const p = props();
  render(<DictationControl {...p} />);
  open();
  expect(screen.getByText(/toetsenbord/)).toBeVisible();
  expect(screen.queryByText('Start dicteren')).toBeNull();
  online = true;
  fireEvent(window, new Event('online'));
  start();
  online = false;
  fireEvent(window, new Event('offline'));
  expect(sessions[0].abort).toHaveBeenCalledOnce();
  expect(p.onChange).not.toHaveBeenCalled();
});

it('does not request access on unsupported browsers or let disabled fields accept speech', () => {
  vi.stubGlobal('SpeechRecognition', undefined);
  const p = props();
  const view = render(<DictationControl disabled {...p} />);
  expect(button('Dicteren · Opmerking')).toBeDisabled();
  view.rerender(<DictationControl {...p} />);
  open();
  expect(screen.getByText(/toetsenbord/)).toBeVisible();
  expect(screen.queryByText('Start dicteren')).toBeNull();
  expect(sessions).toHaveLength(0);
});

it.each(['not-allowed', 'service-not-allowed', 'network', 'no-speech'])('handles %s without changing the observation', error => {
  const p = props();
  render(<DictationControl {...p} />);
  open(); start();
  act(() => sessions[0].onerror?.({ error }));
  expect(screen.getByRole('status')).toHaveTextContent(/geblokkeerd|niet gelukt|Geen spraak herkend/);
  expect(p.onChange).not.toHaveBeenCalled();
  expect(button('Start dicteren')).toBeEnabled();
});

it('does not keep recording after leaving the page or after an unresponsive stop', () => {
  vi.useFakeTimers();
  const p = props();
  render(<DictationControl {...p} />);
  open(); start();
  fireEvent(window, new Event('pagehide'));
  expect(sessions[0].abort).toHaveBeenCalledOnce();
  start();
  act(() => vi.advanceTimersByTime(45000));
  expect(sessions[1].stop).toHaveBeenCalledOnce();
  act(() => vi.advanceTimersByTime(8000));
  expect(sessions[1].abort).toHaveBeenCalledOnce();
  expect(p.onChange).not.toHaveBeenCalled();
});

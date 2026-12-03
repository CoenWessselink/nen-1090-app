import { t, useLanguage, translateSystemMessage } from '@/i18n';
import { useEffect, useRef, useState } from 'react';
import { languageNames } from '@/i18n/language';
import { Play, Volume2 } from 'lucide-react';
import './work-media.css';

export function ProductVideo() {
  const language = useLanguage();
  const video = useRef<HTMLVideoElement>(null);
  const [message, setMessage] = useState('40 seconden · met muziek en ondertiteling. De schermen in de video zijn Nederlandstalig.');
  useEffect(() => {
    const track = video.current?.textTracks[0];
    if (track) track.mode = 'showing';
  }, [language]);
  function updatePlaybackStatus() {
    const media = video.current;
    if (!media) return;
    if (media.ended) setMessage(t("De video is afgelopen. Je kunt hem opnieuw afspelen."));
    else if (media.paused) setMessage(t("De video is gepauzeerd."));
    else if (media.muted || media.volume === 0) setMessage(t("De video speelt zonder geluid."));
    else setMessage(t("De video speelt met geluid. Je kunt het volume aanpassen in de videospeler."));
  }
  async function playWithSound() {
    if (!video.current) return;
    video.current.muted = false;
    video.current.volume = 0.65;
    try {
      await video.current.play();
      updatePlaybackStatus();
    } catch {
      setMessage(t("Druk op afspelen in de videospeler om de video te starten."));
    }
  }
  return (
    <section className="wi-product-video" aria-labelledby="wi-product-video-title">
      <div className="wi-product-video-copy">
        <span className="wi-media-kicker">{t("Zo werkt WeldInspect Pro")}</span>
        <h2 id="wi-product-video-title">{t("Van werkplaats naar overzichtelijk dossier.")}</h2>
        <p>{t("Bekijk de projecten, inspecties en documenten in de app. De schermen tonen voorbeeldgegevens.")}</p>
        <button type="button" className="btn btn-primary" onClick={() => void playWithSound()}><Play size={18} aria-hidden="true" />{t(" Afspelen met geluid")}</button>
        <p className="wi-video-status" aria-live="polite"><Volume2 size={16} aria-hidden="true" /> {translateSystemMessage(message)}</p>
      </div>
      <video ref={video} controls playsInline preload="none" poster="/media/wip/product-demo-poster.webp" aria-label={t("WeldInspect Pro productvideo met muziek")} onPlay={updatePlaybackStatus} onPause={updatePlaybackStatus} onEnded={updatePlaybackStatus} onVolumeChange={updatePlaybackStatus}>
        <source src="/media/wip/product-demo.mp4" type="video/mp4" />
        <track key={language} kind="captions" src={`/media/wip/product-demo${language === 'nl' ? '' : '.' + language}.vtt`} srcLang={language} label={languageNames[language]} default />{t("Je browser ondersteunt deze video niet. ")}<a href="/media/wip/product-demo.mp4">{t("Open de productvideo")}</a>.
      </video>
    </section>
  );
}

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import { sound } from '../utils/audio';

interface OpeningSplashProps {
  onComplete: () => void;
}

export const OpeningSplash: React.FC<OpeningSplashProps> = ({ onComplete }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const finishedRef = useRef(false);
  const [fadingOut, setFadingOut] = useState(false);
  const [needsSoundTap, setNeedsSoundTap] = useState(false);

  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setFadingOut(true);
    const v = videoRef.current;
    if (v) {
      try {
        v.pause();
      } catch {
        // ignore
      }
    }
    window.setTimeout(() => {
      onComplete();
    }, 360);
  }, [onComplete]);

  useEffect(() => {
    const video = videoRef.current;
    // Safety fallback agar aplikasi tidak pernah macet di layar pembuka
    const safetyTimer = window.setTimeout(() => {
      finish();
    }, 6500);

    if (!video) {
      return () => window.clearTimeout(safetyTimer);
    }

    const startPlayback = async () => {
      try {
        // Coba putar langsung dengan suara (aktif otomatis di APK Android)
        video.muted = false;
        video.volume = 1;
        await video.play();
      } catch {
        // Fallback khusus browser web jika kebijakan autoplay memblokir suara awal
        try {
          video.muted = true;
          setNeedsSoundTap(true);
          await video.play();
        } catch {
          finish();
        }
      }
    };

    startPlayback();

    return () => {
      window.clearTimeout(safetyTimer);
    };
  }, [finish]);

  const handleEnableSound = (e: React.MouseEvent) => {
    e.stopPropagation();
    const video = videoRef.current;
    sound.unlock();
    if (video) {
      video.muted = false;
      video.volume = 1;
      video.play().catch(() => {});
    }
    setNeedsSoundTap(false);
  };

  return (
    <div
      className={`opening-splash ${fadingOut ? 'fade-out' : ''}`}
      role="presentation"
      aria-label="Opening Awas Serigala! Auuu"
    >
      <video
        ref={videoRef}
        className="opening-video"
        src="/opening.mp4"
        poster="/opening-poster.jpg"
        playsInline
        preload="auto"
        onEnded={finish}
        onError={finish}
      />

      <div className="opening-controls">
        {needsSoundTap && (
          <button
            type="button"
            className="opening-pill-btn sound"
            onClick={handleEnableSound}
          >
            <Volume2 size={15} />
            <span>Nyalakan Suara</span>
          </button>
        )}
        <button
          type="button"
          className="opening-pill-btn skip"
          onClick={() => {
            sound.unlock();
            finish();
          }}
        >
          Lewati ›
        </button>
      </div>
    </div>
  );
};

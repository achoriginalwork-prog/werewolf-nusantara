import React, { useState } from 'react';
import { Eye, EyeOff, ArrowRight, Moon } from 'lucide-react';
import type { GameMode, Player } from '../types/game';
import { ROLES } from '../data/roles';
import { sound } from '../utils/audio';

interface RoleRevealPhaseProps {
  mode: GameMode;
  players: Player[];
  centerCount: number;
  onFinishReveal: () => void;
  onAbort: () => void;
}

export const RoleRevealPhase: React.FC<RoleRevealPhaseProps> = ({
  mode,
  players,
  centerCount,
  onFinishReveal,
  onAbort,
}) => {
  const [idx, setIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [hasSeen, setHasSeen] = useState(false);
  const [readyForNight, setReadyForNight] = useState(false);

  const currentPlayer = players[idx];
  const role = currentPlayer ? ROLES[currentPlayer.initialRole] : null;

  const handleNext = () => {
    sound.playTap();
    sound.vibrate(25);
    setRevealed(false);
    setHasSeen(false);
    if (idx + 1 < players.length) {
      setIdx(idx + 1);
    } else {
      setReadyForNight(true);
    }
  };

  if (readyForNight) {
    return (
      <div className="phase-fullscreen center-content">
        <div className="night-prep-card">
          <div className="big-moon-icon">🌑</div>
          <h2>Semua Kartu Sudah Dibagikan!</h2>
          {mode === 'one_night' && centerCount > 0 && (
            <div className="center-cards-badge">
              🃏 +{centerCount} Kartu Rahasia telah diletakkan tertutup di Tengah Meja
            </div>
          )}
          <div className="instruction-steps">
            <p>1. Letakkan HP ini di <strong>Tengah Meja</strong> agar terjangkau semua pemain.</p>
            <p>2. Pastikan <strong>Volume Suara HP</strong> cukup keras.</p>
            <p>3. Semua pemain bersiap <strong>Menutup Mata</strong> saat tombol ditekan!</p>
          </div>

          <button
            className="start-game-btn"
            onClick={() => {
              sound.playNightHowl();
              sound.vibrate([60, 40, 80]);
              onFinishReveal();
            }}
          >
            <Moon size={20} />
            <span>MULAI FASE MALAM</span>
          </button>

          <button className="ghost-btn" onClick={onAbort}>
            Batalkan & Kembali ke Menu
          </button>
        </div>
      </div>
    );
  }

  if (!currentPlayer || !role) return null;

  return (
    <div className="phase-fullscreen">
      <div className="top-progress-bar">
        <span>
          Pembagian Kartu ({idx + 1} / {players.length})
        </span>
        <button className="text-danger-btn" onClick={onAbort}>
          Keluar
        </button>
      </div>

      <div className="pass-card-wrapper">
        {!revealed ? (
          <div className="pass-shield-card">
            <div className="shield-icon">📱</div>
            <p className="pass-label">Oper HP ke:</p>
            <h2 className="player-spotlight">{currentPlayer.name}</h2>
            <p className="privacy-note">
              Pastikan tidak ada pemain lain yang mengintip layar HP ini!
            </p>

            {!hasSeen ? (
              <button
                className="reveal-btn"
                onClick={() => {
                  sound.playTap();
                  sound.vibrate(35);
                  setRevealed(true);
                  setHasSeen(true);
                }}
              >
                <Eye size={20} />
                <span>LIHAT KARTU PERANKU</span>
              </button>
            ) : (
              <div className="post-peek-actions">
                <button
                  className="secondary-btn"
                  onClick={() => {
                    sound.playTap();
                    setRevealed(true);
                  }}
                >
                  <Eye size={17} /> Intip Lagi
                </button>
                <button className="primary-btn" onClick={handleNext}>
                  <span>
                    {idx + 1 < players.length
                      ? `Oper ke ${players[idx + 1].name}`
                      : 'Selesai Bagikan Kartu'}
                  </span>
                  <ArrowRight size={18} />
                </button>
              </div>
            )}
          </div>
        ) : (
          <div
            className="secret-role-card"
            style={{
              borderColor: role.color,
              boxShadow: `0 0 38px ${role.color}33`,
            }}
          >
            <span className="card-owner-tag">Kartu Awal • {currentPlayer.name}</span>
            <div className="secret-role-emoji">{role.emoji}</div>
            <h2 style={{ color: role.color }}>
              {role.name}
              {currentPlayer.roleCopyIndex ? ` ${currentPlayer.roleCopyIndex}` : ''}
            </h2>
            {currentPlayer.roleCopyIndex && (
              <div className="copy-turn-badge">
                🔔 Nomor Giliranmu: <strong>{role.shortName} {currentPlayer.roleCopyIndex}</strong> — Bangun hanya saat Narator memanggil{' '}
                <strong>{role.shortName} {currentPlayer.roleCopyIndex}</strong>!
              </div>
            )}
            <span
              className={`team-badge ${
                role.team === 'werewolf'
                  ? 'badge-wolf'
                  : role.team === 'tanner'
                  ? 'badge-tanner'
                  : 'badge-village'
              }`}
            >
              {role.team === 'werewolf'
                ? '🐺 Tim Werewolf'
                : role.team === 'tanner'
                ? '🪦 Tim Tanner (Menang Bila Mati)'
                : '🧑‍🌾 Tim Warga Desa'}
            </span>

            <p className="secret-role-desc">{role.fullRule}</p>

            <button
              className="hide-role-btn"
              onClick={() => {
                sound.playTap();
                setRevealed(false);
              }}
            >
              <EyeOff size={18} />
              <span>SEMBUNYIKAN KARTU</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import {
  BookOpen,
  Plus,
  Minus,
  Trash2,
  Shuffle,
  Volume2,
  Settings2,
  Play,
  Users,
  Sparkles,
  HelpCircle,
  RotateCcw,
} from 'lucide-react';
import type { CustomRules, GameMode, PresetConfig, RoleDefinition, RoleId } from '../types/game';
import { PRESETS, ROLE_LIST_BY_MODE } from '../data/roles';
import { balanceCountsForMode } from '../App';
import { sound } from '../utils/audio';

interface SetupScreenProps {
  mode: GameMode;
  setMode: (m: GameMode) => void;
  playerNames: string[];
  setPlayerNames: (names: string[]) => void;
  roleCounts: Record<string, number>;
  setRoleCounts: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  rules: CustomRules;
  setRules: React.Dispatch<React.SetStateAction<CustomRules>>;
  onOpenRules: () => void;
  onStartGame: () => void;
}

export const SetupScreen: React.FC<SetupScreenProps> = ({
  mode,
  setMode,
  playerNames,
  setPlayerNames,
  roleCounts,
  setRoleCounts,
  rules,
  setRules,
  onOpenRules,
  onStartGame,
}) => {
  const [newPlayer, setNewPlayer] = useState('');
  const [activeTab, setActiveTab] = useState<'players' | 'roles' | 'rules'>('players');
  const [selectedRoleInfo, setSelectedRoleInfo] = useState<RoleDefinition | null>(null);

  const rolesForMode = ROLE_LIST_BY_MODE[mode];
  const villagerId: RoleId = mode === 'one_night' ? 'on_villager' : 'cl_villager';

  const requiredCards =
    mode === 'one_night' ? playerNames.length + rules.centerCardCount : playerNames.length;

  const currentTotalCards = rolesForMode.reduce((acc, r) => acc + (roleCounts[r.id] || 0), 0);
  const diffCards = requiredCards - currentTotalCards;

  const wolfCount =
    mode === 'one_night'
      ? (roleCounts['on_werewolf'] || 0) + (roleCounts['on_mystic_wolf'] || 0)
      : (roleCounts['cl_werewolf'] || 0) + (roleCounts['cl_wolf_cub'] || 0);

  const minPlayers = mode === 'one_night' ? 3 : 4;
  const isReady =
    playerNames.length >= minPlayers &&
    currentTotalCards === requiredCards &&
    (mode === 'one_night' ? wolfCount >= 1 || rules.centerCardCount > 0 : wolfCount >= 1);

  const addPlayer = () => {
    const trimmed = newPlayer.trim();
    if (!trimmed) return;
    sound.playTap();
    setPlayerNames([...playerNames, trimmed]);
    setNewPlayer('');
  };

  const addQuickPlayer = (count = 1) => {
    sound.playTap();
    const added: string[] = [];
    for (let i = 0; i < count; i++) {
      added.push(`Pemain ${playerNames.length + i + 1}`);
    }
    setPlayerNames([...playerNames, ...added]);
  };

  const removePlayer = (idx: number) => {
    sound.playTap();
    setPlayerNames(playerNames.filter((_, i) => i !== idx));
  };

  const updatePlayerName = (idx: number, val: string) => {
    const copy = [...playerNames];
    copy[idx] = val;
    setPlayerNames(copy);
  };

  const shufflePlayers = () => {
    sound.playTap();
    const copy = [...playerNames];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    setPlayerNames(copy);
  };

  // Saat klik + / - pada peran: otomatis tukar slot dengan Warga Desa bila Auto-Sinkron aktif!
  const changeRoleCount = (roleId: RoleId, delta: number) => {
    sound.playTap();
    setRoleCounts((prev) => {
      const curVal = prev[roleId] || 0;
      const nextVal = Math.max(0, curVal + delta);
      if (nextVal === curVal) return prev;

      const updated = { ...prev, [roleId]: nextVal };

      if (rules.autoSyncRoles && roleId !== villagerId) {
        const sumNow = rolesForMode.reduce((s, r) => s + (updated[r.id] || 0), 0);
        if (delta > 0 && sumNow > requiredCards && (updated[villagerId] || 0) > 0) {
          // Otomatis kurangi 1 Warga Desa agar total tetap sinkron dengan jumlah pemain!
          updated[villagerId] = Math.max(0, (updated[villagerId] || 0) - delta);
        } else if (delta < 0 && sumNow < requiredCards) {
          // Otomatis isi slot kosong dengan Warga Desa!
          updated[villagerId] = (updated[villagerId] || 0) + Math.abs(delta);
        }
      }

      return updated;
    });
  };

  const autoBalanceRoles = () => {
    sound.playTap();
    setRoleCounts((prev) => balanceCountsForMode(prev, mode, requiredCards));
  };

  const syncPlayersToMatchRoles = () => {
    sound.playTap();
    const targetPlayers =
      mode === 'one_night'
        ? Math.max(minPlayers, currentTotalCards - rules.centerCardCount)
        : Math.max(minPlayers, currentTotalCards);

    if (targetPlayers > playerNames.length) {
      addQuickPlayer(targetPlayers - playerNames.length);
    } else if (targetPlayers < playerNames.length) {
      setPlayerNames(playerNames.slice(0, targetPlayers));
    }
  };

  const resetRoleCounts = () => {
    sound.playTap();
    setRules((r) => ({ ...r, autoSyncRoles: false }));
    setRoleCounts((prev) => {
      const copy = { ...prev };
      rolesForMode.forEach((r) => {
        copy[r.id] = 0;
      });
      return copy;
    });
  };

  const applyPreset = (preset: PresetConfig) => {
    sound.playTap();
    const nextCenter =
      mode === 'one_night' && preset.centerCards !== undefined
        ? preset.centerCards
        : rules.centerCardCount;

    if (mode === 'one_night' && preset.centerCards !== undefined) {
      setRules((r) => ({ ...r, centerCardCount: nextCenter, autoSyncRoles: true }));
    } else {
      setRules((r) => ({ ...r, autoSyncRoles: true }));
    }

    const targetTotal =
      mode === 'one_night' ? playerNames.length + nextCenter : playerNames.length;

    setRoleCounts((prev) => {
      const copy = { ...prev };
      rolesForMode.forEach((r) => {
        copy[r.id] = 0;
      });
      Object.entries(preset.roles).forEach(([k, v]) => {
        copy[k] = v;
      });
      // Langsung sesuaikan dengan jumlah pemain saat ini agar 100% sinkron!
      return balanceCountsForMode(copy, mode, targetTotal);
    });
  };

  const testNarrator = () => {
    sound.unlock();
    sound.voiceEnabled = true;
    sound.voiceLang = rules.narratorLang;
    setRules((r) => ({ ...r, narratorVoice: true }));
    if (rules.narratorLang === 'en') {
      sound.speak(
        'Welcome to Werewolf. Night has fallen. Everyone, close your eyes.',
        undefined,
        'test_voice'
      );
    } else {
      sound.speak(
        'Selamat datang di permainan Werewolf. Malam telah tiba, semua pemain tutup mata.',
        undefined,
        'test_voice'
      );
    }
  };

  const roleTabLabel =
    mode === 'one_night' && rules.centerCardCount > 0
      ? `2. Peran (${currentTotalCards}/${playerNames.length}+${rules.centerCardCount})`
      : `2. Peran (${currentTotalCards}/${requiredCards})`;

  return (
    <div className="screen-container">
      {/* HERO HEADER */}
      <header className="app-header">
        <div className="brand-row">
          <div className="brand-logo">🐺</div>
          <div>
            <h1 className="brand-title">WEREWOLF NUSANTARA</h1>
            <p className="brand-sub">1 HP Pass & Play • English Voice Narrator</p>
          </div>
        </div>
        <button className="rules-trigger-btn" onClick={onOpenRules}>
          <BookOpen size={17} />
          <span>Aturan</span>
        </button>
      </header>

      {/* MODE SELECTOR */}
      <div className="mode-switcher">
        <button
          className={`mode-card ${mode === 'one_night' ? 'selected' : ''}`}
          onClick={() => {
            sound.playTap();
            setMode('one_night');
          }}
        >
          <div className="mode-card-top">
            <span className="mode-icon">⚡</span>
            <span className="mode-tag">1 Malam Saja</span>
          </div>
          <h3>Mode 1 Malam</h3>
          <p>
            {rules.centerCardCount === 0
              ? 'Kartu = Jumlah Pemain • Tukar Peran • 1x Voting'
              : `+${rules.centerCardCount} Kartu Tengah • Tukar Peran • 1x Voting`}
          </p>
        </button>

        <button
          className={`mode-card ${mode === 'classic' ? 'selected' : ''}`}
          onClick={() => {
            sound.playTap();
            setMode('classic');
          }}
        >
          <div className="mode-card-top">
            <span className="mode-icon">🌕</span>
            <span className="mode-tag">Multi-Malam</span>
          </div>
          <h3>Mode Klasik</h3>
          <p>Kartu = Jumlah Pemain • Mangsa, Lindungi & Terawang</p>
        </button>
      </div>

      {/* STEP SUB-TABS */}
      <div className="setup-tabs">
        <button
          className={`setup-tab ${activeTab === 'players' ? 'active' : ''}`}
          onClick={() => setActiveTab('players')}
        >
          <Users size={16} />
          <span>1. Pemain ({playerNames.length})</span>
        </button>
        <button
          className={`setup-tab ${activeTab === 'roles' ? 'active' : ''}`}
          onClick={() => setActiveTab('roles')}
        >
          <Sparkles size={16} />
          <span>{roleTabLabel}</span>
        </button>
        <button
          className={`setup-tab ${activeTab === 'rules' ? 'active' : ''}`}
          onClick={() => setActiveTab('rules')}
        >
          <Settings2 size={15} />
          <span>3. Pengaturan</span>
        </button>
      </div>

      {/* TAB 1: PLAYERS */}
      {activeTab === 'players' && (
        <section className="panel-card">
          <div className="panel-head">
            <div>
              <h2>Daftar Pemain ({playerNames.length} Orang)</h2>
              <p className="muted-text">
                Minimal {minPlayers} pemain. Jumlah peran otomatis ikut sinkron saat pemain ditambah/dihapus!
              </p>
            </div>
            <div className="head-actions">
              <button className="small-btn" onClick={shufflePlayers} title="Acak Urutan">
                <Shuffle size={15} /> Acak
              </button>
              <button className="small-btn accent" onClick={() => addQuickPlayer(1)}>
                <Plus size={15} /> Cepat
              </button>
            </div>
          </div>

          <div className="add-player-bar">
            <input
              type="text"
              placeholder="Ketik nama pemain..."
              value={newPlayer}
              onChange={(e) => setNewPlayer(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addPlayer()}
              maxLength={20}
            />
            <button className="primary-inline-btn" onClick={addPlayer}>
              <Plus size={18} /> Tambah
            </button>
          </div>

          <div className="player-list">
            {playerNames.map((name, idx) => (
              <div key={idx} className="player-item">
                <span className="player-num">{idx + 1}</span>
                <input
                  className="player-edit-input"
                  value={name}
                  onChange={(e) => updatePlayerName(idx, e.target.value)}
                  maxLength={20}
                />
                {playerNames.length > 3 && (
                  <button
                    className="delete-btn"
                    onClick={() => removePlayer(idx)}
                    aria-label="Hapus pemain"
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            ))}
          </div>

          <button className="next-step-btn" onClick={() => setActiveTab('roles')}>
            Lanjut Cek & Custom Peran ({currentTotalCards}/{requiredCards} Sinkron) →
          </button>
        </section>
      )}

      {/* TAB 2: CUSTOM ROLE COUNTS */}
      {activeTab === 'roles' && (
        <section className="panel-card">
          <div className="deck-status-banner">
            <div>
              <strong>
                {diffCards === 0 ? '✅ Sinkron: ' : '⚠️ '}
                {currentTotalCards} Peran / {playerNames.length} Pemain
                {mode === 'one_night' && rules.centerCardCount > 0
                  ? ` (+${rules.centerCardCount} Kartu Tengah = ${requiredCards})`
                  : ''}
              </strong>
              <p>
                {rules.autoSyncRoles
                  ? 'Auto-Sinkron Aktif: tambah peran otomatis menggantikan slot Warga Desa'
                  : 'Mode Manual: sesuaikan total kartu secara bebas'}
              </p>
            </div>
            <div className="deck-actions">
              {diffCards !== 0 && (
                <button className="auto-fill-btn" onClick={autoBalanceRoles}>
                  ✨ Sinkronkan
                </button>
              )}
              <button className="icon-btn-sm" onClick={resetRoleCounts} title="Kosongkan semua ke 0">
                <RotateCcw size={15} />
              </button>
            </div>
          </div>

          {/* PILIHAN KARTU TENGAH KHUSUS MODE 1 MALAM */}
          {mode === 'one_night' && (
            <div className="segmented-setting">
              <strong>Sistem Kartu Mode 1 Malam:</strong>
              <div className="seg-buttons">
                <button
                  className={rules.centerCardCount === 0 ? 'active' : ''}
                  onClick={() =>
                    setRules({ ...rules, centerCardCount: 0, autoSyncRoles: true })
                  }
                >
                  🎯 Pas Jumlah Pemain ({playerNames.length} Kartu)
                </button>
                <button
                  className={rules.centerCardCount === 3 ? 'active' : ''}
                  onClick={() =>
                    setRules({ ...rules, centerCardCount: 3, autoSyncRoles: true })
                  }
                >
                  🃏 +3 Kartu Tengah ({playerNames.length + 3} Kartu)
                </button>
              </div>
            </div>
          )}

          <label className="toggle-row compact-toggle">
            <div>
              <strong>🔄 Otomatis Sinkronkan Jumlah Peran & Pemain</strong>
            </div>
            <input
              type="checkbox"
              checked={rules.autoSyncRoles}
              onChange={(e) => setRules({ ...rules, autoSyncRoles: e.target.checked })}
            />
          </label>

          {/* PRESETS */}
          <div className="preset-strip">
            {PRESETS.filter((p) => p.mode === mode).map((preset) => (
              <button
                key={preset.id}
                className="preset-chip"
                onClick={() => applyPreset(preset)}
              >
                <strong>{preset.title}</strong>
                <span>{preset.subtitle}</span>
              </button>
            ))}
          </div>

          <div className="role-picker-list">
            {rolesForMode.map((role) => {
              const count = roleCounts[role.id] || 0;
              return (
                <div
                  key={role.id}
                  className={`role-picker-row ${count > 0 ? 'active' : ''}`}
                  style={count > 0 ? { borderColor: `${role.color}88` } : undefined}
                >
                  <div
                    className="role-picker-info"
                    onClick={() => setSelectedRoleInfo(role)}
                  >
                    <span className="role-emoji">{role.emoji}</span>
                    <div className="role-text">
                      <div className="role-name-line">
                        <strong>{role.name}</strong>
                        <span
                          className={`mini-team-dot team-${role.team}`}
                          title={role.team}
                        />
                        <HelpCircle size={13} className="info-ico" />
                      </div>
                      <p>{role.summary}</p>
                    </div>
                  </div>

                  <div className="counter-box">
                    <button
                      className="cnt-btn"
                      onClick={() => changeRoleCount(role.id, -1)}
                      disabled={count === 0}
                    >
                      <Minus size={15} />
                    </button>
                    <span className={`cnt-val ${count > 0 ? 'nonzero' : ''}`}>{count}</span>
                    <button
                      className="cnt-btn plus"
                      onClick={() => changeRoleCount(role.id, 1)}
                    >
                      <Plus size={15} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB 3: CUSTOM RULES */}
      {activeTab === 'rules' && (
        <section className="panel-card rules-config-list">
          <h2>Pengaturan Aturan & Suara</h2>

          <div className="setting-group">
            <h3>🔊 Audio & Voice Narrator</h3>

            <label className="toggle-row">
              <div>
                <strong>Voice Narrator Aktif</strong>
                <p>Memandu semua pemain tutup/buka mata dari tengah meja</p>
              </div>
              <input
                type="checkbox"
                checked={rules.narratorVoice}
                onChange={(e) => {
                  sound.voiceEnabled = e.target.checked;
                  setRules({ ...rules, narratorVoice: e.target.checked });
                }}
              />
            </label>

            <div className="segmented-setting">
              <strong>Bahasa Suara Narator:</strong>
              <div className="seg-buttons">
                <button
                  className={rules.narratorLang === 'en' ? 'active' : ''}
                  onClick={() => {
                    sound.voiceLang = 'en';
                    setRules({ ...rules, narratorLang: 'en' });
                  }}
                >
                  🇬🇧 English Voice (Jernih)
                </button>
                <button
                  className={rules.narratorLang === 'id' ? 'active' : ''}
                  onClick={() => {
                    sound.voiceLang = 'id';
                    setRules({ ...rules, narratorLang: 'id' });
                  }}
                >
                  🇮🇩 Bahasa Indonesia
                </button>
              </div>
            </div>

            <button className="outline-test-btn" onClick={testNarrator}>
              <Volume2 size={16} /> Test Voice Narrator ({rules.narratorLang === 'en' ? 'English' : 'Indonesia'})
            </button>

            <label className="toggle-row">
              <div>
                <strong>Efek Suara & Lonceng</strong>
                <p>Lolongan malam, lonceng pagi, & peringatan waktu habis</p>
              </div>
              <input
                type="checkbox"
                checked={rules.soundEffects}
                onChange={(e) => {
                  sound.sfxEnabled = e.target.checked;
                  setRules({ ...rules, soundEffects: e.target.checked });
                }}
              />
            </label>

            <label className="toggle-row">
              <div>
                <strong>Ketukan Malam Penyamaran</strong>
                <p>Bunyi ritme lembut di malam hari agar gerakan tangan tersamar</p>
              </div>
              <input
                type="checkbox"
                checked={rules.ambientMaskingSound}
                onChange={(e) => setRules({ ...rules, ambientMaskingSound: e.target.checked })}
              />
            </label>
          </div>

          <div className="setting-group">
            <h3>⏱️ Waktu & Sistem Voting</h3>

            <div className="number-setting-row">
              <div>
                <strong>Durasi Timer Diskusi Siang</strong>
                <p>Rekomendasi 3–5 menit</p>
              </div>
              <div className="counter-box">
                <button
                  className="cnt-btn"
                  onClick={() =>
                    setRules({ ...rules, discussionMinutes: Math.max(1, rules.discussionMinutes - 1) })
                  }
                >
                  <Minus size={14} />
                </button>
                <span className="cnt-val nonzero">{rules.discussionMinutes}m</span>
                <button
                  className="cnt-btn plus"
                  onClick={() =>
                    setRules({ ...rules, discussionMinutes: Math.min(15, rules.discussionMinutes + 1) })
                  }
                >
                  <Plus size={14} />
                </button>
              </div>
            </div>

            <div className="number-setting-row">
              <div>
                <strong>Durasi Tunggu Kartu Tengah / Kosong</strong>
                <p>Waktu panggil palsu bila peran ada di tengah atau sudah mati</p>
              </div>
              <div className="counter-box">
                <button
                  className="cnt-btn"
                  onClick={() =>
                    setRules({
                      ...rules,
                      nightFakeWaitSeconds: Math.max(5, rules.nightFakeWaitSeconds - 2),
                    })
                  }
                >
                  <Minus size={14} />
                </button>
                <span className="cnt-val nonzero">{rules.nightFakeWaitSeconds}d</span>
                <button
                  className="cnt-btn plus"
                  onClick={() =>
                    setRules({
                      ...rules,
                      nightFakeWaitSeconds: Math.min(25, rules.nightFakeWaitSeconds + 2),
                    })
                  }
                >
                  <Plus size={14} />
                </button>
              </div>
            </div>

            {mode === 'classic' && (
              <div className="segmented-setting">
                <strong>Metode Voting Eksekusi (Mode Klasik):</strong>
                <div className="seg-buttons">
                  <button
                    className={rules.votingMethod === 'secret_pass' ? 'active' : ''}
                    onClick={() => setRules({ ...rules, votingMethod: 'secret_pass' })}
                  >
                    📱 Oper HP Rahasia
                  </button>
                  <button
                    className={rules.votingMethod === 'group_input' ? 'active' : ''}
                    onClick={() => setRules({ ...rules, votingMethod: 'group_input' })}
                  >
                    👉 Tunjuk Bersama (1-2-3!)
                  </button>
                </div>
              </div>
            )}
          </div>

          {mode === 'one_night' ? (
            <div className="setting-group">
              <h3>⚡ Aturan Kustom Mode 1 Malam</h3>

              <div className="number-setting-row">
                <div>
                  <strong>Jumlah Kartu Tertutup di Tengah</strong>
                  <p>0 = Pas sesuai jumlah pemain • 3 = Standar ONUW</p>
                </div>
                <div className="counter-box">
                  <button
                    className="cnt-btn"
                    onClick={() =>
                      setRules({
                        ...rules,
                        centerCardCount: Math.max(0, rules.centerCardCount - 1),
                      })
                    }
                  >
                    <Minus size={14} />
                  </button>
                  <span className="cnt-val nonzero">{rules.centerCardCount}</span>
                  <button
                    className="cnt-btn plus"
                    onClick={() =>
                      setRules({
                        ...rules,
                        centerCardCount: Math.min(5, rules.centerCardCount + 1),
                      })
                    }
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>

              <label className="toggle-row">
                <div>
                  <strong>Lone Wolf Boleh Intip 1 Kartu Tengah</strong>
                  <p>Jika ada kartu tengah & hanya 1 Werewolf, ia boleh intip 1 kartu tengah</p>
                </div>
                <input
                  type="checkbox"
                  checked={rules.loneWolfCanPeekCenter}
                  onChange={(e) =>
                    setRules({ ...rules, loneWolfCanPeekCenter: e.target.checked })
                  }
                />
              </label>
            </div>
          ) : (
            <div className="setting-group">
              <h3>🌕 Aturan Kustom Mode Klasik</h3>

              <label className="toggle-row">
                <div>
                  <strong>Doctor Boleh Melindungi Diri Sendiri</strong>
                  <p>Izinkan Doctor memilih dirinya sendiri di malam hari</p>
                </div>
                <input
                  type="checkbox"
                  checked={rules.doctorCanSelfHeal}
                  onChange={(e) => setRules({ ...rules, doctorCanSelfHeal: e.target.checked })}
                />
              </label>

              <label className="toggle-row">
                <div>
                  <strong>Doctor Dilarang Lindungi Orang Sama 2x Beruntun</strong>
                  <p>Mencegah Doctor mengunci 1 orang terus-menerus tiap malam</p>
                </div>
                <input
                  type="checkbox"
                  checked={rules.doctorNoConsecutiveSame}
                  onChange={(e) =>
                    setRules({ ...rules, doctorNoConsecutiveSame: e.target.checked })
                  }
                />
              </label>

              <label className="toggle-row">
                <div>
                  <strong>Buka Identitas Peran Saat Pemain Mati</strong>
                  <p>Jika dimatikan, peran korban tetap misterius sampai akhir game</p>
                </div>
                <input
                  type="checkbox"
                  checked={rules.revealRoleOnDeath}
                  onChange={(e) => setRules({ ...rules, revealRoleOnDeath: e.target.checked })}
                />
              </label>

              <label className="toggle-row">
                <div>
                  <strong>Voting Seri Mengeksekusi Semua yang Seri</strong>
                  <p>Default mati (jika seri di Mode Klasik, tidak ada eksekusi siang itu)</p>
                </div>
                <input
                  type="checkbox"
                  checked={rules.classicTieKillsAll}
                  onChange={(e) => setRules({ ...rules, classicTieKillsAll: e.target.checked })}
                />
              </label>
            </div>
          )}
        </section>
      )}

      {/* STICKY BOTTOM LAUNCH BAR */}
      <div className="sticky-start-bar">
        {!isReady ? (
          <div className="validation-box">
            {playerNames.length < minPlayers ? (
              <span>
                ⚠️ Minimal {minPlayers} pemain.{' '}
                <button
                  className="inline-fix-btn"
                  onClick={() => addQuickPlayer(minPlayers - playerNames.length)}
                >
                  + Tambah Pemain
                </button>
              </span>
            ) : wolfCount < 1 && (mode === 'classic' || rules.centerCardCount === 0) ? (
              <span>⚠️ Tambahkan minimal 1 kartu Werewolf agar permainan bisa dimulai.</span>
            ) : (
              <span>
                ⚠️ Peran ({currentTotalCards}) & Target ({requiredCards}) belum sama:{' '}
                <button className="inline-fix-btn" onClick={autoBalanceRoles}>
                  Sesuaikan Peran
                </button>
                <button className="inline-fix-btn" onClick={syncPlayersToMatchRoles}>
                  Sesuaikan Pemain
                </button>
              </span>
            )}
          </div>
        ) : (
          <button
            className="start-game-btn"
            onClick={() => {
              sound.unlock();
              sound.vibrate([40, 30, 60]);
              onStartGame();
            }}
          >
            <Play size={20} fill="currentColor" />
            <span>
              MULAI PERMAINAN ({playerNames.length} PEMAIN • {mode === 'one_night' ? '1 MALAM' : 'KLASIK'})
            </span>
          </button>
        )}
      </div>

      {/* ROLE DETAIL POPUP */}
      {selectedRoleInfo && (
        <div className="modal-backdrop" onClick={() => setSelectedRoleInfo(null)}>
          <div className="role-detail-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="role-detail-emoji">{selectedRoleInfo.emoji}</div>
            <h3>{selectedRoleInfo.name}</h3>
            <p className="role-detail-body">{selectedRoleInfo.fullRule}</p>
            <div className="catalog-tip">
              <strong>💡 Tips Bermain:</strong> {selectedRoleInfo.tips}
            </div>
            <button className="primary-btn full" onClick={() => setSelectedRoleInfo(null)}>
              Mengerti
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

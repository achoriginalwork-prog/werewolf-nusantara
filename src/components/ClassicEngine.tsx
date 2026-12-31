import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Clock,
  Heart,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Skull,
  Sparkles,
  Sun,
  Trophy,
  Vote,
} from 'lucide-react';
import type { CustomRules, NightLogEntry, Player, RoleId } from '../types/game';
import { ROLES } from '../data/roles';
import { sound } from '../utils/audio';

interface ClassicEngineProps {
  initialPlayers: Player[];
  deckRoleCounts: Record<string, number>;
  rules: CustomRules;
  onOpenRules: () => void;
  onPlayAgain: () => void;
  onBackToMenu: () => void;
}

type ClassicPhase =
  | 'night_intro'
  | 'night_step'
  | 'morning_report'
  | 'hunter_revenge'
  | 'day_discuss'
  | 'voting'
  | 'spill_role'
  | 'vote_report'
  | 'game_over';

interface ClassicNightTask {
  key: 'cupid' | 'doctor' | 'werewolf' | 'sorcerer' | 'seer' | 'witch';
  roleId: RoleId;
  title: string;
  wakeSpeech: string;
  sleepSpeech: string;
  wakeVoiceKey: string;
  sleepVoiceKey: string;
}

export const ClassicEngine: React.FC<ClassicEngineProps> = ({
  initialPlayers,
  deckRoleCounts,
  rules,
  onOpenRules,
  onPlayAgain,
  onBackToMenu,
}) => {
  const [players, setPlayers] = useState<Player[]>(initialPlayers);
  const [dayNumber, setDayNumber] = useState(1);
  const [phase, setPhase] = useState<ClassicPhase>('night_intro');
  const [logs, setLogs] = useState<NightLogEntry[]>([]);

  // Status khusus sepanjang game
  const [lastDoctorTargetIds, setLastDoctorTargetIds] = useState<Record<string, string>>({});
  const [tonightProtectedIds, setTonightProtectedIds] = useState<string[]>([]);
  const [tonightWolfTargetIds, setTonightWolfTargetIds] = useState<string[]>([]);
  const [tonightWitchSavedIds, setTonightWitchSavedIds] = useState<string[]>([]);
  const [tonightWitchPoisonIds, setTonightWitchPoisonIds] = useState<string[]>([]);
  const [witchPotions, setWitchPotions] = useState<
    Record<string, { heal: boolean; poison: boolean }>
  >(() => {
    const init: Record<string, { heal: boolean; poison: boolean }> = {};
    initialPlayers
      .filter((p) => p.initialRole === 'cl_witch')
      .forEach((p) => {
        init[p.id] = { heal: true, poison: true };
      });
    return init;
  });

  const [wolfCubRageThisNight, setWolfCubRageThisNight] = useState(false);
  const [wolfCubRageQueued, setWolfCubRageQueued] = useState(false);

  // Antrean Hunter yang mati dan harus menembak
  const [pendingHunterIds, setPendingHunterIds] = useState<string[]>([]);
  const [afterHunterNextPhase, setAfterHunterNextPhase] = useState<'day_discuss' | 'next_night'>(
    'day_discuss'
  );
  const [announcements, setAnnouncements] = useState<string[]>([]);

  // Pemenang
  const [winnerInfo, setWinnerInfo] = useState<{
    team: 'village' | 'werewolf' | 'tanner' | 'lovers';
    title: string;
    reason: string;
  } | null>(null);

  // Langkah malam
  const [taskIdx, setTaskIdx] = useState(0);
  const [subActorIdx, setSubActorIdx] = useState(0);
  const [stepStage, setStepStage] = useState<'waking' | 'acting' | 'fake_wait' | 'sleeping'>('waking');
  const [fakeCountdown, setFakeCountdown] = useState(rules.nightFakeWaitSeconds);
  const [actionUnlocked, setActionUnlocked] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  // Diskusi & Voting Tap Kartu + Konfirmasi + Spill Peran
  const [timeLeft, setTimeLeft] = useState(rules.discussionMinutes * 60);
  const [timerRunning, setTimerRunning] = useState(true);
  const [confirmCandidate, setConfirmCandidate] = useState<Player | null>(null);
  const [confirmSkipVote, setConfirmSkipVote] = useState(false);
  const [spilledPlayer, setSpilledPlayer] = useState<Player | null>(null);
  const [spilledCause, setSpilledCause] = useState<'vote' | 'hunter'>('vote');
  const [spillExtraNotes, setSpillExtraNotes] = useState<string[]>([]);
  const [spillWinner, setSpillWinner] = useState<{
    team: 'village' | 'werewolf' | 'tanner' | 'lovers';
    title: string;
    reason: string;
  } | null>(null);
  const [spilledPlayerIds, setSpilledPlayerIds] = useState<string[]>([]);

  const playersRef = useRef(players);
  playersRef.current = players;

  const isWolf = (rid: RoleId) => rid === 'cl_werewolf' || rid === 'cl_wolf_cub';

  const addLog = (actorName: string, roleId: RoleId, description: string) => {
    setLogs((prev) => [
      ...prev,
      { step: prev.length + 1, actorName: `[Malam/Hari ${dayNumber}] ${actorName}`, roleId, description },
    ]);
  };

  const isEn = rules.narratorLang === 'en';
  const getWakeLine = (rid: RoleId) => (isEn ? ROLES[rid].wakeNarrationEn : ROLES[rid].wakeNarration);
  const getSleepLine = (rid: RoleId) =>
    isEn ? ROLES[rid].sleepNarrationEn : ROLES[rid].sleepNarration;

  // Daftar tugas malam untuk malam ke-N
  const nightTasks = useMemo<ClassicNightTask[]>(() => {
    const list: ClassicNightTask[] = [];
    const has = (rid: RoleId) => (deckRoleCounts[rid] || 0) > 0;

    if (dayNumber === 1 && has('cl_cupid')) {
      list.push({
        key: 'cupid',
        roleId: 'cl_cupid',
        title: 'Cupid',
        wakeSpeech: getWakeLine('cl_cupid'),
        sleepSpeech: getSleepLine('cl_cupid'),
        wakeVoiceKey: 'cl_cupid_wake',
        sleepVoiceKey: 'cl_cupid_sleep',
      });
    }
    if (has('cl_doctor')) {
      list.push({
        key: 'doctor',
        roleId: 'cl_doctor',
        title: 'Doctor / Guard',
        wakeSpeech: getWakeLine('cl_doctor'),
        sleepSpeech: getSleepLine('cl_doctor'),
        wakeVoiceKey: 'cl_doctor_wake',
        sleepVoiceKey: 'cl_doctor_sleep',
      });
    }
    if (has('cl_werewolf') || has('cl_wolf_cub')) {
      list.push({
        key: 'werewolf',
        roleId: 'cl_werewolf',
        title: 'Kawanan Werewolf',
        wakeSpeech: getWakeLine('cl_werewolf'),
        sleepSpeech: getSleepLine('cl_werewolf'),
        wakeVoiceKey: 'cl_werewolf_wake',
        sleepVoiceKey: 'cl_werewolf_sleep',
      });
    }
    if (has('cl_sorcerer')) {
      list.push({
        key: 'sorcerer',
        roleId: 'cl_sorcerer',
        title: 'Sorcerer',
        wakeSpeech: getWakeLine('cl_sorcerer'),
        sleepSpeech: getSleepLine('cl_sorcerer'),
        wakeVoiceKey: 'cl_sorcerer_wake',
        sleepVoiceKey: 'cl_sorcerer_sleep',
      });
    }
    if (has('cl_seer')) {
      list.push({
        key: 'seer',
        roleId: 'cl_seer',
        title: 'Seer',
        wakeSpeech: getWakeLine('cl_seer'),
        sleepSpeech: getSleepLine('cl_seer'),
        wakeVoiceKey: 'cl_seer_wake',
        sleepVoiceKey: 'cl_seer_sleep',
      });
    }
    if (has('cl_witch')) {
      list.push({
        key: 'witch',
        roleId: 'cl_witch',
        title: 'Witch',
        wakeSpeech: getWakeLine('cl_witch'),
        sleepSpeech: getSleepLine('cl_witch'),
        wakeVoiceKey: 'cl_witch_wake',
        sleepVoiceKey: 'cl_witch_sleep',
      });
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayNumber, deckRoleCounts, isEn]);

  const currentTask = nightTasks[taskIdx];

  const getAliveActorsForTask = (task: ClassicNightTask | undefined): Player[] => {
    if (!task) return [];
    const alive = playersRef.current.filter((p) => p.alive);
    if (task.key === 'werewolf') {
      return alive.filter((p) => isWolf(p.currentRole));
    }
    return alive.filter((p) => p.currentRole === task.roleId);
  };

  // Cek syarat menang Mode Klasik
  const evaluateWinCondition = (
    curPlayers: Player[]
  ): { team: 'village' | 'werewolf' | 'tanner' | 'lovers'; title: string; reason: string } | null => {
    const alive = curPlayers.filter((p) => p.alive);
    const aliveWolves = alive.filter((p) => isWolf(p.currentRole));
    const aliveNonWolves = alive.filter((p) => !isWolf(p.currentRole));

    // Cek Sepasang Kekasih beda tim (1 Wolf + 1 Non-Wolf) ketika tinggal berdua
    if (alive.length === 2 && alive[0].isLover && alive[1].isLover) {
      const oneWolfOneHuman =
        (isWolf(alive[0].currentRole) && !isWolf(alive[1].currentRole)) ||
        (!isWolf(alive[0].currentRole) && isWolf(alive[1].currentRole));
      if (oneWolfOneHuman) {
        return {
          team: 'lovers',
          title: '💘 SEPASANG KEKASIH MENANG!',
          reason: `${alive[0].name} & ${alive[1].name} bertahan hidup berdua melawan seluruh desa dan kawanan serigala!`,
        };
      }
    }

    if (aliveWolves.length === 0) {
      return {
        team: 'village',
        title: '🧑‍🌾 TIM WARGA DESA MENANG!',
        reason: 'Seluruh kawanan Werewolf telah berhasil dibasmi! Desa kembali aman.',
      };
    }

    if (aliveWolves.length >= aliveNonWolves.length) {
      return {
        team: 'werewolf',
        title: '🐺 TIM WEREWOLF MENANG!',
        reason: `Jumlah Werewolf (${aliveWolves.length}) telah menyamai/mengungguli warga tersisa (${aliveNonWolves.length})!`,
      };
    }

    return null;
  };

  // Proses kematian pemain + efek berantai Lovers + antrean Wolf Cub & Hunter
  const applyDeaths = (
    initialDeadIds: string[],
    causeLabel: string,
    curPlayers: Player[]
  ): {
    updatedPlayers: Player[];
    newsLines: string[];
    newHunters: string[];
    cubDied: boolean;
  } => {
    const deadSet = new Set<string>(initialDeadIds);
    const newsLines: string[] = [];
    let cubDied = false;

    initialDeadIds.forEach((id) => {
      const victim = curPlayers.find((p) => p.id === id);
      if (victim && victim.alive) {
        const r = ROLES[victim.currentRole];
        const roleTag = rules.revealRoleOnDeath ? ` (${r.emoji} ${r.name})` : ' (Peran Dirahasiakan)';
        newsLines.push(`💀 ${victim.name}${roleTag} gugur ${causeLabel}.`);
      }
    });

    // Cek rantai Lovers (patah hati)
    let addedLover = true;
    while (addedLover) {
      addedLover = false;
      const deadArr = Array.from(deadSet);
      for (const did of deadArr) {
        const dp = curPlayers.find((p) => p.id === did);
        if (dp?.isLover) {
          const partner = curPlayers.find((p) => p.alive && p.isLover && p.id !== did && !deadSet.has(p.id));
          if (partner) {
            deadSet.add(partner.id);
            const r = ROLES[partner.currentRole];
            const roleTag = rules.revealRoleOnDeath ? ` (${r.emoji} ${r.name})` : '';
            newsLines.push(
              `💔 ${partner.name}${roleTag} ikut gugur karena patah hati kehilangan kekasihnya!`
            );
            addedLover = true;
          }
        }
      }
    }

    const newHunters: string[] = [];
    const updatedPlayers = curPlayers.map((p) => {
      if (p.alive && deadSet.has(p.id)) {
        if (p.currentRole === 'cl_wolf_cub') {
          cubDied = true;
        }
        if (p.currentRole === 'cl_hunter') {
          newHunters.push(p.id);
        }
        return { ...p, alive: false };
      }
      return p;
    });

    if (cubDied) {
      newsLines.push(
        '🐾 Wolf Cub telah mati! Malam berikutnya kawanan Werewolf murka dan dapat memangsa 2 warga!'
      );
    }

    return { updatedPlayers, newsLines, newHunters, cubDied };
  };

  // Masking audio malam
  useEffect(() => {
    if (phase === 'night_intro' || phase === 'night_step') {
      sound.startNightMasking(rules.ambientMaskingSound);
    } else {
      sound.stopNightMasking();
    }
    return () => sound.stopNightMasking();
  }, [phase, rules.ambientMaskingSound]);

  // Intro Malam ke-N
  useEffect(() => {
    if (phase !== 'night_intro') return;
    setTonightProtectedIds([]);
    setTonightWolfTargetIds([]);
    setTonightWitchSavedIds([]);
    setTonightWitchPoisonIds([]);
    setWolfCubRageThisNight(wolfCubRageQueued);
    if (wolfCubRageQueued) setWolfCubRageQueued(false);

    sound.playNightHowl();
    sound.speak(
      isEn
        ? `Night has fallen. Everyone, close your eyes.`
        : `Malam telah tiba. Semua pemain harap menutup mata.`,
      () => {
        setTimeout(() => {
          setTaskIdx(0);
          setPhase('night_step');
        }, 1000);
      },
      'night_intro'
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, dayNumber]);

  // Jalankan tiap langkah malam
  useEffect(() => {
    if (phase !== 'night_step' || !currentTask) return;
    setSubActorIdx(0);
    setActionUnlocked(false);
    setSelectedIds([]);
    setFeedbackMsg(null);
    setStepStage('waking');

    const actors = getAliveActorsForTask(currentTask);

    sound.speak(
      currentTask.wakeSpeech,
      () => {
        if (actors.length === 0) {
          setFakeCountdown(Math.min(rules.nightFakeWaitSeconds, 8));
          setStepStage('fake_wait');
        } else {
          setStepStage('acting');
        }
      },
      currentTask.wakeVoiceKey
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, taskIdx]);

  // Timer fake wait
  useEffect(() => {
    if (phase !== 'night_step' || stepStage !== 'fake_wait') return;
    if (fakeCountdown <= 0) {
      finishNightTask();
      return;
    }
    const t = setTimeout(() => setFakeCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, stepStage, fakeCountdown]);

  const finishNightTask = () => {
    if (!currentTask) return;
    setStepStage('sleeping');
    setActionUnlocked(false);
    setFeedbackMsg(null);

    sound.speak(
      currentTask.sleepSpeech,
      () => {
        setTimeout(() => {
          if (taskIdx + 1 < nightTasks.length) {
            setTaskIdx((i) => i + 1);
          } else {
            resolveMorning();
          }
        }, 1200);
      },
      currentTask.sleepVoiceKey
    );
  };

  // Resolusi Pagi Hari setelah semua panggilan malam selesai
  const resolveMorning = () => {
    sound.playMorningBell();
    const deadTonight = new Set<string>();

    tonightWolfTargetIds.forEach((tid) => {
      const protectedByDoc = tonightProtectedIds.includes(tid);
      const savedByWitch = tonightWitchSavedIds.includes(tid);
      if (!protectedByDoc && !savedByWitch) {
        deadTonight.add(tid);
      }
    });

    tonightWitchPoisonIds.forEach((pid) => {
      deadTonight.add(pid);
    });

    const { updatedPlayers, newsLines, newHunters, cubDied } = applyDeaths(
      Array.from(deadTonight),
      'di malam hari',
      playersRef.current
    );

    if (cubDied) {
      setWolfCubRageQueued(true);
    }

    setPlayers(updatedPlayers);

    const finalNews =
      newsLines.length > 0
        ? newsLines
        : ['🌅 Malam berlalu dengan damai. Tidak ada satu pun warga yang gugur semalam!'];
    setAnnouncements(finalNews);

    sound.speak(
      isEn
        ? newsLines.length > 0
          ? `Morning has arrived. Everyone, open your eyes. Someone did not survive last night.`
          : `Morning has arrived. Everyone, open your eyes. No one died last night.`
        : newsLines.length > 0
        ? `Pagi telah tiba. Semua pemain buka mata. Ada korban yang gugur semalam.`
        : `Pagi telah tiba. Semua pemain buka mata. Semalam tidak ada korban jiwa.`,
      undefined,
      newsLines.length > 0 ? 'morning_death' : 'morning_safe'
    );

    if (newHunters.length > 0) {
      setPendingHunterIds(newHunters);
      setAfterHunterNextPhase('day_discuss');
    } else {
      setPendingHunterIds([]);
    }

    const win = newHunters.length === 0 ? evaluateWinCondition(updatedPlayers) : null;
    if (win) {
      sound.playVictory();
      setWinnerInfo(win);
      setPhase('game_over');
    } else {
      setPhase('morning_report');
    }
  };

  // Timer Diskusi Siang
  useEffect(() => {
    if (phase !== 'day_discuss' || !timerRunning) return;
    if (timeLeft <= 0) {
      sound.vibrate([100, 50, 100]);
      sound.speak(
        isEn
          ? 'Time is up! Choose a player to execute!'
          : 'Waktu diskusi habis! Saatnya melakukan voting eksekusi.',
        undefined,
        'time_up'
      );
      setTimerRunning(false);
      return;
    }
    if (timeLeft === 60) {
      sound.speak(
        isEn ? 'One minute remaining!' : 'Waktu diskusi tersisa satu menit.',
        undefined,
        'one_minute'
      );
    } else if (timeLeft <= 10) {
      sound.playTick(true);
    }
    const t = setTimeout(() => setTimeLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [phase, timerRunning, timeLeft, isEn]);

  const alivePlayers = players.filter((p) => p.alive);
  const deadPlayers = players.filter((p) => !p.alive);

  // ==========================================
  // RENDER FASE MALAM KLASIK
  // ==========================================
  if (phase === 'night_intro') {
    return (
      <div className="phase-fullscreen center-content night-bg">
        <div className="pulse-moon">🌑</div>
        <h2>Malam ke-{dayNumber}</h2>
        <p className="muted-text">Semua pemain menutup mata...</p>
      </div>
    );
  }

  if (phase === 'night_step' && currentTask) {
    const roleDef = ROLES[currentTask.roleId];
    const actors = getAliveActorsForTask(currentTask);
    const activeActor = actors[subActorIdx];
    const maxWolfKills = wolfCubRageThisNight ? Math.min(2, alivePlayers.length) : 1;

    return (
      <div className="phase-fullscreen night-bg">
        <div className="top-progress-bar">
          <span>
            Malam ke-{dayNumber} ({taskIdx + 1}/{nightTasks.length})
          </span>
          <span className="live-audio-pill">🔊 Narator Aktif</span>
        </div>

        <div className="night-stage-card">
          <div className="night-role-badge" style={{ borderColor: roleDef.color }}>
            <span className="role-emoji-lg">{roleDef.emoji}</span>
            <div>
              <h2>{currentTask.title}</h2>
              <p className="muted-text">
                {stepStage === 'waking'
                  ? 'Narator sedang memanggil...'
                  : stepStage === 'sleeping'
                  ? 'Tutup mata kembali...'
                  : 'Lakukan aksimu secara senyap di layar'}
              </p>
            </div>
          </div>

          {stepStage === 'fake_wait' && (
            <div className="fake-wait-panel">
              <p>Menunggu aksi {currentTask.title}...</p>
              <div className="countdown-ring">{fakeCountdown}</div>
            </div>
          )}

          {stepStage === 'acting' && (
            <>
              {!actionUnlocked ? (
                <div className="unlock-action-panel">
                  {currentTask.key !== 'werewolf' && actors.length > 1 && activeActor && (
                    <div className="multi-copy-notice">
                      Giliran #{subActorIdx + 1}: <strong>{activeActor.name}</strong>
                    </div>
                  )}
                  <button
                    className="touch-wake-btn"
                    onClick={() => {
                      sound.playTap();
                      setActionUnlocked(true);
                    }}
                  >
                    👆 Sentuh Layar ({currentTask.title})
                  </button>
                </div>
              ) : feedbackMsg ? (
                <div className="result-feedback-box">
                  <pre className="feedback-pre">{feedbackMsg}</pre>
                  <button
                    className="primary-btn full"
                    onClick={() => {
                      sound.playTap();
                      if (currentTask.key !== 'werewolf' && subActorIdx + 1 < actors.length) {
                        setSubActorIdx((i) => i + 1);
                        setActionUnlocked(false);
                        setSelectedIds([]);
                        setFeedbackMsg(null);
                      } else {
                        finishNightTask();
                      }
                    }}
                  >
                    Selesai & Tutup Mata
                  </button>
                </div>
              ) : (
                <>
                  {currentTask.key !== 'werewolf' && activeActor && (
                    <div className="multi-copy-notice">
                      🎭 Giliran: <strong>{activeActor.name}</strong> ({currentTask.title})
                    </div>
                  )}
                  {currentTask.key === 'cupid' && activeActor ? (
                <div className="night-action-box">
                  <p className="prompt-text">
                    Pilih 2 pemain untuk dipasangkan menjadi Sepasang Kekasih ({selectedIds.length}/2):
                  </p>
                  <div className="target-grid">
                    {alivePlayers.map((p) => {
                      const chosen = selectedIds.includes(p.id);
                      return (
                        <button
                          key={p.id}
                          className={`target-btn ${chosen ? 'selected' : ''}`}
                          onClick={() => {
                            if (chosen) return;
                            sound.playTap();
                            const next = [...selectedIds, p.id];
                            setSelectedIds(next);
                            if (next.length === 2) {
                              const l1 = players.find((x) => x.id === next[0])!;
                              const l2 = players.find((x) => x.id === next[1])!;
                              setPlayers((prev) =>
                                prev.map((pl) =>
                                  next.includes(pl.id) ? { ...pl, isLover: true } : pl
                                )
                              );
                              addLog(
                                activeActor.name,
                                'cl_cupid',
                                `Memasangkan ${l1.name} & ${l2.name} menjadi Kekasih`
                              );
                              setFeedbackMsg(
                                `💘 ${l1.name} & ${l2.name} kini menjadi Sepasang Kekasih!`
                              );
                            }
                          }}
                        >
                          {p.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : currentTask.key === 'doctor' && activeActor ? (
                <div className="night-action-box">
                  <p className="prompt-text">Pilih 1 pemain untuk dilindungi malam ini:</p>
                  <div className="target-grid">
                    {alivePlayers.map((p) => {
                      const isSelf = p.id === activeActor.id;
                      const blockedSelf = isSelf && !rules.doctorCanSelfHeal;
                      const blockedRepeat =
                        rules.doctorNoConsecutiveSame &&
                        lastDoctorTargetIds[activeActor.id] === p.id;
                      const disabled = blockedSelf || blockedRepeat;

                      return (
                        <button
                          key={p.id}
                          className="target-btn"
                          disabled={disabled}
                          onClick={() => {
                            sound.playTap();
                            setTonightProtectedIds((prev) => [...prev, p.id]);
                            setLastDoctorTargetIds((prev) => ({
                              ...prev,
                              [activeActor.id]: p.id,
                            }));
                            addLog(activeActor.name, 'cl_doctor', `Melindungi ${p.name}`);
                            setFeedbackMsg(`🛡️ Kamu melindungi ${p.name} malam ini.`);
                          }}
                        >
                          {p.name}
                          {blockedRepeat ? ' (Kemarin)' : blockedSelf ? ' (Tidak bisa diri sendiri)' : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : currentTask.key === 'werewolf' ? (
                <div className="night-action-box">
                  <div className="ally-chips">
                    {actors.map((w) => (
                      <span key={w.id} className="ally-chip wolf">
                        🐺 {w.name}
                      </span>
                    ))}
                  </div>
                  <p className="prompt-text">
                    {maxWolfKills === 2
                      ? `🐾 Kemarahan Wolf Cub! Pilih 2 korban malam ini (${selectedIds.length}/2):`
                      : 'Pilih 1 warga untuk dimangsa malam ini:'}
                  </p>
                  <div className="target-grid">
                    {alivePlayers.map((p) => {
                      const chosen = selectedIds.includes(p.id);
                      return (
                        <button
                          key={p.id}
                          className={`target-btn ${chosen ? 'selected' : ''}`}
                          onClick={() => {
                            if (chosen) return;
                            sound.playTap();
                            const next = [...selectedIds, p.id];
                            setSelectedIds(next);
                            if (next.length >= maxWolfKills) {
                              setTonightWolfTargetIds(next);
                              const victimNames = next
                                .map((id) => players.find((x) => x.id === id)?.name)
                                .join(' & ');
                              addLog(
                                'Kawanan Werewolf',
                                'cl_werewolf',
                                `Menyerang ${victimNames}`
                              );
                              setFeedbackMsg(`🐺 Target serangan malam ini:\n${victimNames}`);
                            }
                          }}
                        >
                          {p.name} {isWolf(p.currentRole) ? '🐺' : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : currentTask.key === 'sorcerer' && activeActor ? (
                <div className="night-action-box">
                  <p className="prompt-text">Pilih 1 pemain untuk dicek apakah dia Seer:</p>
                  <div className="target-grid">
                    {alivePlayers
                      .filter((p) => p.id !== activeActor.id)
                      .map((p) => (
                        <button
                          key={p.id}
                          className="target-btn"
                          onClick={() => {
                            sound.playTap();
                            const isTargetSeer = p.currentRole === 'cl_seer';
                            addLog(
                              activeActor.name,
                              'cl_sorcerer',
                              `Memeriksa ${p.name} → ${isTargetSeer ? 'SEER' : 'Bukan Seer'}`
                            );
                            setFeedbackMsg(
                              isTargetSeer
                                ? `🔮 YA! ${p.name} adalah SEER!`
                                : `🌑 ${p.name} BUKAN Seer.`
                            );
                          }}
                        >
                          {p.name}
                        </button>
                      ))}
                  </div>
                </div>
              ) : currentTask.key === 'seer' && activeActor ? (
                <div className="night-action-box">
                  <p className="prompt-text">Pilih 1 pemain untuk diterawang auranya:</p>
                  <div className="target-grid">
                    {alivePlayers
                      .filter((p) => p.id !== activeActor.id)
                      .map((p) => (
                        <button
                          key={p.id}
                          className="target-btn"
                          onClick={() => {
                            sound.playTap();
                            const readsAsWolf =
                              isWolf(p.currentRole) || p.currentRole === 'cl_lycan';
                            addLog(
                              activeActor.name,
                              'cl_seer',
                              `Menerawang ${p.name} → terbaca ${readsAsWolf ? 'WEREWOLF' : 'BAIK'}`
                            );
                            setFeedbackMsg(
                              readsAsWolf
                                ? `🐺 BAHAYA! ${p.name} memiliki aura WEREWOLF!`
                                : `🧑‍🌾 AMAN! ${p.name} memiliki aura WARGA BAIK.`
                            );
                          }}
                        >
                          {p.name}
                        </button>
                      ))}
                  </div>
                </div>
              ) : currentTask.key === 'witch' && activeActor ? (
                <div className="night-action-box">
                  {(() => {
                    const pot = witchPotions[activeActor.id] || { heal: false, poison: false };
                    const attackedPlayers = alivePlayers.filter((p) =>
                      tonightWolfTargetIds.includes(p.id)
                    );
                    return (
                      <div className="witch-panel">
                        <div className="witch-victim-box">
                          {attackedPlayers.length > 0 ? (
                            <p>
                              🩸 Diserang Werewolf malam ini:{' '}
                              <strong>{attackedPlayers.map((a) => a.name).join(', ')}</strong>
                            </p>
                          ) : (
                            <p>Tidak ada korban gigitan Werewolf.</p>
                          )}

                          {pot.heal &&
                            attackedPlayers.map((victim) => (
                              <button
                                key={victim.id}
                                className="secondary-btn full"
                                onClick={() => {
                                  sound.playTap();
                                  setTonightWitchSavedIds((prev) => [...prev, victim.id]);
                                  setWitchPotions((prev) => ({
                                    ...prev,
                                    [activeActor.id]: { ...pot, heal: false },
                                  }));
                                  addLog(
                                    activeActor.name,
                                    'cl_witch',
                                    `Memakai Ramuan Kehidupan untuk menyelamatkan ${victim.name}`
                                  );
                                  setFeedbackMsg(
                                    `💚 Ramuan Kehidupan dipakai! ${victim.name} diselamatkan.`
                                  );
                                }}
                              >
                                💚 Gunakan Ramuan Hidup (Selamatkan {victim.name})
                              </button>
                            ))}
                        </div>

                        {pot.poison ? (
                          <div className="witch-poison-box">
                            <p className="prompt-text">
                              ☠️ Gunakan Ramuan Racun (1x seumur hidup) ke pemain:
                            </p>
                            <div className="target-grid">
                              {alivePlayers
                                .filter((p) => p.id !== activeActor.id)
                                .map((p) => (
                                  <button
                                    key={p.id}
                                    className="target-btn"
                                    onClick={() => {
                                      sound.playTap();
                                      setTonightWitchPoisonIds((prev) => [...prev, p.id]);
                                      setWitchPotions((prev) => ({
                                        ...prev,
                                        [activeActor.id]: { ...pot, poison: false },
                                      }));
                                      addLog(
                                        activeActor.name,
                                        'cl_witch',
                                        `Meracuni ${p.name} dengan Ramuan Racun`
                                      );
                                      setFeedbackMsg(`☠️ Kamu meracuni ${p.name} malam ini!`);
                                    }}
                                  >
                                    ☠️ {p.name}
                                  </button>
                                ))}
                            </div>
                          </div>
                        ) : (
                          <p className="muted-text">Ramuan Racun sudah habis dipakai.</p>
                        )}

                        <button
                          className="primary-btn full"
                          onClick={() => {
                            sound.playTap();
                            setFeedbackMsg('Kamu menyimpan ramuanmu malam ini.');
                          }}
                        >
                          Simpan Ramuan & Lewati
                        </button>
                      </div>
                    );
                  })()}
                </div>
                  ) : null}
                </>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  // ==========================================
  // LAPORAN PAGI / HASIL VOTING & TEMBAKAN HUNTER
  // ==========================================
  if (phase === 'morning_report' || phase === 'vote_report') {
    const isMorning = phase === 'morning_report';
    return (
      <div className="phase-fullscreen center-content">
        <div className="report-card">
          <div className="report-icon">{isMorning ? '🌅' : '⚖️'}</div>
          <h2>{isMorning ? `Kabar Pagi Hari ke-${dayNumber}` : `Hasil Eksekusi Hari ke-${dayNumber}`}</h2>

          <div className="announcement-list">
            {announcements.map((line, i) => (
              <div key={i} className="announcement-item">
                {line}
              </div>
            ))}
          </div>

          {dayNumber === 1 && isMorning && players.some((p) => p.isLover) && (
            <p className="lover-hint">
              💘 Catatan: Cupid telah memanah 2 pemain semalam! (Sepasang kekasih boleh saling
              melirik diam-diam atau cek status bila ragu).
            </p>
          )}

          <button
            className="start-game-btn"
            onClick={() => {
              sound.playTap();
              if (pendingHunterIds.length > 0) {
                setPhase('hunter_revenge');
                return;
              }
              const win = evaluateWinCondition(players);
              if (win) {
                sound.playVictory();
                setWinnerInfo(win);
                setPhase('game_over');
                return;
              }
              if (isMorning) {
                setTimeLeft(rules.discussionMinutes * 60);
                setTimerRunning(true);
                setPhase('day_discuss');
              } else {
                setDayNumber((d) => d + 1);
                setPhase('night_intro');
              }
            }}
          >
            {pendingHunterIds.length > 0 ? (
              <span>🏹 Lanjut: Tembakan Terakhir Hunter!</span>
            ) : isMorning ? (
              <>
                <Sun size={19} />
                <span>Mulai Diskusi Hari ke-{dayNumber}</span>
              </>
            ) : (
              <>
                <Moon size={19} />
                <span>Lanjut ke Malam ke-{dayNumber + 1}</span>
              </>
            )}
          </button>
        </div>
      </div>
    );
  }

  const executeClassicCandidate = (victim: Player, cause: 'vote' | 'hunter') => {
    sound.playTap();
    sound.vibrate([60, 40, 90]);

    const shooter = cause === 'hunter' ? players.find((p) => p.id === pendingHunterIds[0]) : null;
    const causeLabel =
      cause === 'hunter'
        ? `ditembak oleh Hunter (${shooter?.name || 'Hunter'})`
        : 'dieksekusi warga';

    const { updatedPlayers, newsLines, newHunters, cubDied } = applyDeaths(
      [victim.id],
      causeLabel,
      players
    );

    if (cubDied) setWolfCubRageQueued(true);
    if (cause === 'hunter') {
      addLog(shooter?.name || 'Hunter', 'cl_hunter', `Menembak ${victim.name}`);
    } else {
      addLog('Warga Desa', victim.currentRole, `Mengeksekusi ${victim.name} lewat voting siang`);
    }

    setPlayers(updatedPlayers);
    setConfirmCandidate(null);
    setSpilledPlayer({ ...victim, alive: false });
    setSpilledCause(cause);
    setSpilledPlayerIds((prev) => (prev.includes(victim.id) ? prev : [...prev, victim.id]));
    setSpillExtraNotes(newsLines.slice(1));

    const remainingHunters =
      cause === 'hunter' ? [...pendingHunterIds.slice(1), ...newHunters] : newHunters;
    if (cause === 'vote') {
      setAfterHunterNextPhase('next_night');
    }
    setPendingHunterIds(remainingHunters);

    if (cause === 'vote' && victim.currentRole === 'cl_tanner') {
      setSpillWinner({
        team: 'tanner',
        title: '🃏 TANNER MENANG SENDIRIAN!',
        reason: `${victim.name} adalah TANNER! Karena warga mengeksekusinya di siang hari, permainan langsung tamat dan ${victim.name} menang!`,
      });
    } else if (remainingHunters.length === 0) {
      setSpillWinner(evaluateWinCondition(updatedPlayers));
    } else {
      setSpillWinner(null);
    }

    setPhase('spill_role');
  };

  // TEMBAKAN TERAKHIR HUNTER
  if (phase === 'hunter_revenge') {
    const hunterId = pendingHunterIds[0];
    const hunter = players.find((p) => p.id === hunterId);
    return (
      <div className="screen-container">
        <section className="panel-card">
          <h2>🏹 Tembakan Terakhir {hunter?.name || 'Hunter'}!</h2>
          <p className="muted-text">
            Tap 1 kartu pemain yang masih hidup untuk ikut ditembak mati bersama Hunter:
          </p>
          <div className="vote-cards-grid">
            {alivePlayers.map((target) => (
              <button
                key={target.id}
                className="player-vote-card alive"
                onClick={() => {
                  sound.playTap();
                  setConfirmCandidate(target);
                }}
              >
                <div className="pvc-mystery">🎯</div>
                <strong className="pvc-name">{target.name}</strong>
                <span className="pvc-tap-hint">Tap untuk Tembak</span>
              </button>
            ))}
          </div>
        </section>

        {confirmCandidate && (
          <div className="modal-backdrop center-modal" onClick={() => setConfirmCandidate(null)}>
            <div className="confirm-kill-dialog" onClick={(e) => e.stopPropagation()}>
              <div className="confirm-skull">🏹</div>
              <h3>Konfirmasi Tembakan Hunter</h3>
              <p>
                Benar mau menembak <strong>{confirmCandidate.name}</strong>?
              </p>
              <div className="confirm-btn-row">
                <button className="secondary-btn" onClick={() => setConfirmCandidate(null)}>
                  Tidak, Batal
                </button>
                <button
                  className="confirm-yes-btn"
                  onClick={() => executeClassicCandidate(confirmCandidate, 'hunter')}
                >
                  Ya, Tembak!
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==========================================
  // DISKUSI SIANG MODE KLASIK
  // ==========================================
  if (phase === 'day_discuss') {
    const mins = Math.floor(timeLeft / 60);
    const secs = timeLeft % 60;

    return (
      <div className="screen-container">
        <div className="day-header-card">
          <div className="day-top-row">
            <span className="phase-chip day">☀️ HARI KE-{dayNumber} • DISKUSI</span>
            <button className="rules-trigger-btn" onClick={onOpenRules}>
              <BookOpen size={15} /> Aturan
            </button>
          </div>

          <div className={`big-timer ${timeLeft <= 30 ? 'urgent' : ''}`}>
            {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
          </div>

          <div className="timer-controls">
            <button className="small-btn" onClick={() => setTimerRunning((r) => !r)}>
              {timerRunning ? <Pause size={15} /> : <Play size={15} />}
              <span>{timerRunning ? 'Jeda' : 'Lanjut'}</span>
            </button>
            <button className="small-btn" onClick={() => setTimeLeft((t) => t + 60)}>
              <Clock size={15} /> +1 Menit
            </button>
          </div>
        </div>

        <section className="panel-card">
          <h3>🟢 Masih Hidup ({alivePlayers.length} Pemain)</h3>
          <div className="player-badges-wrap">
            {alivePlayers.map((p) => (
              <span key={p.id} className="seat-chip alive">
                {p.name}
              </span>
            ))}
          </div>

          {deadPlayers.length > 0 && (
            <>
              <h4 className="sub-heading-dead">💀 Telah Gugur ({deadPlayers.length})</h4>
              <div className="player-badges-wrap">
                {deadPlayers.map((p) => {
                  const showRole = rules.revealRoleOnDeath || spilledPlayerIds.includes(p.id);
                  return (
                    <span key={p.id} className="seat-chip dead">
                      {p.name}{' '}
                      {showRole
                        ? `(${ROLES[p.currentRole].emoji} ${ROLES[p.currentRole].shortName})`
                        : ''}
                    </span>
                  );
                })}
              </div>
            </>
          )}
        </section>

        <div className="sticky-start-bar">
          <button
            className="start-game-btn danger"
            onClick={() => {
              sound.stopSpeech();
              sound.playTap();
              setTimerRunning(false);
              setConfirmCandidate(null);
              setConfirmSkipVote(false);
              setPhase('voting');
            }}
          >
            <Vote size={20} />
            <span>PILIH KARTU PEMAIN UNTUK DIEKSEKUSI</span>
          </button>
        </div>
      </div>
    );
  }

  // ==========================================
  // VOTING TAP KARTU + KONFIRMASI YA/TIDAK (SAMA DENGAN MODE 1 MALAM)
  // ==========================================
  if (phase === 'voting') {
    return (
      <div className="screen-container">
        <section className="panel-card">
          <div className="panel-head">
            <div>
              <h2>🗳️ Voting Hari ke-{dayNumber}: Tap Kartu Tersangka!</h2>
              <p className="muted-text">
                Ketuk kartu pemain yang sepakat kalian voting mati untuk membuka perannya:
              </p>
            </div>
            <button
              className="small-btn"
              onClick={() => {
                sound.playTap();
                setPhase('day_discuss');
              }}
            >
              ← Diskusi
            </button>
          </div>

          <div className="vote-cards-grid">
            {players.map((p, idx) => {
              const roleDef = ROLES[p.currentRole];
              if (!p.alive) {
                const showRole = rules.revealRoleOnDeath || spilledPlayerIds.includes(p.id);
                return (
                  <div key={p.id} className="player-vote-card eliminated">
                    <span className="pvc-num">#{idx + 1}</span>
                    <div className="pvc-emoji">{showRole ? roleDef.emoji : '💀'}</div>
                    <strong className="pvc-name">{p.name}</strong>
                    <span
                      className="pvc-role-revealed"
                      style={{ color: showRole ? roleDef.color : '#94a3b8' }}
                    >
                      {showRole ? `💀 ${roleDef.shortName}` : '💀 Gugur'}
                    </span>
                  </div>
                );
              }

              return (
                <button
                  key={p.id}
                  className="player-vote-card alive"
                  onClick={() => {
                    sound.playTap();
                    setConfirmCandidate(p);
                  }}
                >
                  <span className="pvc-num">#{idx + 1}</span>
                  <div className="pvc-mystery">🂠</div>
                  <strong className="pvc-name">{p.name}</strong>
                  <span className="pvc-tap-hint">Tap untuk Eksekusi</span>
                </button>
              );
            })}
          </div>

          <button
            className="secondary-btn full"
            onClick={() => {
              sound.playTap();
              setConfirmSkipVote(true);
            }}
          >
            🏳️ Tidak Ada Eksekusi (Lewati ke Malam ke-{dayNumber + 1})
          </button>
        </section>

        {/* MODAL KONFIRMASI: YA / TIDAK */}
        {confirmCandidate && (
          <div className="modal-backdrop center-modal" onClick={() => setConfirmCandidate(null)}>
            <div className="confirm-kill-dialog" onClick={(e) => e.stopPropagation()}>
              <div className="confirm-skull">⚰️</div>
              <h3>Konfirmasi Eksekusi</h3>
              <p>
                Benar mau membunuh <strong>{confirmCandidate.name}</strong>?
              </p>
              <div className="confirm-btn-row">
                <button
                  className="secondary-btn"
                  onClick={() => {
                    sound.playTap();
                    setConfirmCandidate(null);
                  }}
                >
                  Tidak, Batal
                </button>
                <button
                  className="confirm-yes-btn"
                  onClick={() => executeClassicCandidate(confirmCandidate, 'vote')}
                >
                  <Skull size={17} />
                  <span>Ya, Bunuh!</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODAL KONFIRMASI LEWATI EKSEKUSI */}
        {confirmSkipVote && (
          <div className="modal-backdrop center-modal" onClick={() => setConfirmSkipVote(false)}>
            <div className="confirm-kill-dialog" onClick={(e) => e.stopPropagation()}>
              <div className="confirm-skull">🌙</div>
              <h3>Lewati Eksekusi Hari Ini?</h3>
              <p>
                Tidak ada pemain yang dibunuh hari ini. Permainan akan langsung masuk ke{' '}
                <strong>Malam ke-{dayNumber + 1}</strong>.
              </p>
              <div className="confirm-btn-row">
                <button
                  className="secondary-btn"
                  onClick={() => {
                    sound.playTap();
                    setConfirmSkipVote(false);
                  }}
                >
                  Tidak, Batal
                </button>
                <button
                  className="primary-btn"
                  onClick={() => {
                    sound.playTap();
                    setConfirmSkipVote(false);
                    setAnnouncements(['⚖️ Warga sepakat tidak mengeksekusi siapa pun hari ini.']);
                    setPendingHunterIds([]);
                    setPhase('vote_report');
                  }}
                >
                  Ya, Lanjut Malam
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==========================================
  // LAYAR SPILL PERAN KORBAN YANG BARU DIEKSEKUSI
  // ==========================================
  if (phase === 'spill_role' && spilledPlayer) {
    const revealedRole = ROLES[spilledPlayer.currentRole];

    return (
      <div className="phase-fullscreen center-content night-bg">
        <div
          className="spill-card"
          style={{
            borderColor: revealedRole.color,
            boxShadow: `0 0 46px ${revealedRole.color}44`,
          }}
        >
          <span className="spill-tag">
            {spilledCause === 'hunter'
              ? '🏹 KORBAN TEMBAKAN HUNTER'
              : `⚖️ HASIL VOTING HARI KE-${dayNumber}`}
          </span>

          <h2 className="spill-victim-name">💀 {spilledPlayer.name} Mati!</h2>
          <p className="muted-text">Peran {spilledPlayer.name} sebenarnya adalah:</p>

          <div className="spill-role-box" style={{ borderColor: `${revealedRole.color}88` }}>
            <div className="secret-role-emoji">{revealedRole.emoji}</div>
            <h1 style={{ color: revealedRole.color, margin: '4px 0' }}>{revealedRole.name}</h1>
            <span
              className={`team-badge ${
                revealedRole.team === 'werewolf'
                  ? 'badge-wolf'
                  : revealedRole.team === 'tanner'
                  ? 'badge-tanner'
                  : 'badge-village'
              }`}
            >
              {revealedRole.team === 'werewolf'
                ? '🐺 Tim Werewolf'
                : revealedRole.team === 'tanner'
                ? '🃏 Tanner (Menang Bila Dibunuh!)'
                : '🧑‍🌾 Tim Warga Desa'}
            </span>
          </div>

          {spillExtraNotes.length > 0 && (
            <div className="announcement-list">
              {spillExtraNotes.map((line, i) => (
                <div key={i} className="announcement-item">
                  {line}
                </div>
              ))}
            </div>
          )}

          {spillWinner ? (
            <>
              <div className="spill-status-banner finish">{spillWinner.reason}</div>
              <button
                className="start-game-btn"
                onClick={() => {
                  sound.playVictory();
                  setWinnerInfo(spillWinner);
                  setPhase('game_over');
                }}
              >
                <Trophy size={20} />
                <span>LIHAT HASIL AKHIR PERMAINAN</span>
              </button>
            </>
          ) : pendingHunterIds.length > 0 ? (
            <>
              <div className="hunter-alert">
                🏹 <strong>Hunter</strong> gugur! Sebelum meninggalkan permainan, ia berhak menembak
                1 pemain lain!
              </div>
              <button
                className="start-game-btn danger"
                onClick={() => {
                  sound.playTap();
                  setConfirmCandidate(null);
                  setPhase('hunter_revenge');
                }}
              >
                🎯 Pilih Target Tembakan Hunter
              </button>
            </>
          ) : spilledCause === 'hunter' && afterHunterNextPhase === 'day_discuss' ? (
            <>
              <div className="spill-status-banner continue">
                ☀️ Permainan berlanjut! Masih ada Werewolf yang bersembunyi di desa.
              </div>
              <button
                className="start-game-btn"
                onClick={() => {
                  sound.playMorningBell();
                  setTimeLeft(rules.discussionMinutes * 60);
                  setTimerRunning(true);
                  setPhase('day_discuss');
                }}
              >
                <Sun size={19} />
                <span>MULAI DISKUSI HARI KE-{dayNumber}</span>
              </button>
            </>
          ) : (
            <>
              <div className="spill-status-banner continue">
                🌑 Permainan berlanjut! Masih ada Werewolf yang hidup di desa.
              </div>
              <button
                className="start-game-btn"
                onClick={() => {
                  sound.playTap();
                  setDayNumber((d) => d + 1);
                  setPhase('night_intro');
                }}
              >
                <Moon size={19} />
                <span>LANJUT KE MALAM KE-{dayNumber + 1}</span>
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  // ==========================================
  // GAME OVER MODE KLASIK
  // ==========================================
  return (
    <div className="screen-container">
      <div className="victory-banner">
        {winnerInfo?.team === 'lovers' ? (
          <Heart size={38} className="trophy-ico" />
        ) : (
          <Trophy size={38} className="trophy-ico" />
        )}
        <h2>{winnerInfo?.title}</h2>
        <p>{winnerInfo?.reason}</p>
      </div>

      <section className="panel-card">
        <h3>🎭 Ungkap Semua Identitas Pemain</h3>
        <div className="final-roles-table">
          {players.map((p) => {
            const r = ROLES[p.currentRole];
            return (
              <div key={p.id} className={`final-player-row ${p.alive ? 'winner' : ''}`}>
                <div className="fp-left">
                  <strong>
                    {p.name} {p.isLover ? '💘' : ''} {!p.alive ? '💀' : '🟢'}
                  </strong>
                  <small>{p.alive ? 'Selamat hingga akhir' : 'Gugur'}</small>
                </div>
                <span className="mini-card final" style={{ borderColor: r.color }}>
                  {r.emoji} {r.name}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="panel-card">
        <h3>📜 Catatan Peristiwa Desa</h3>
        {logs.length === 0 ? (
          <p className="muted-text">Belum ada catatan.</p>
        ) : (
          <ol className="night-log-list">
            {logs.map((l) => (
              <li key={l.step}>
                <strong>{l.actorName}</strong>: {l.description}
              </li>
            ))}
          </ol>
        )}
      </section>

      <div className="end-actions-bar">
        <button className="primary-btn" onClick={onPlayAgain}>
          <Sparkles size={18} /> Main Lagi (Acak Peran Baru)
        </button>
        <button className="secondary-btn" onClick={onBackToMenu}>
          <RotateCcw size={17} /> Kembali ke Pengaturan
        </button>
      </div>
    </div>
  );
};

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

  // Diskusi & Voting
  const [timeLeft, setTimeLeft] = useState(rules.discussionMinutes * 60);
  const [timerRunning, setTimerRunning] = useState(true);
  const [votes, setVotes] = useState<Record<string, string>>({}); // voterId -> targetId or 'SKIP'
  const [votePassIdx, setVotePassIdx] = useState(0);
  const [voteShield, setVoteShield] = useState(true);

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

  // TEMBAKAN TERAKHIR HUNTER
  if (phase === 'hunter_revenge') {
    const hunterId = pendingHunterIds[0];
    const hunter = players.find((p) => p.id === hunterId);
    return (
      <div className="phase-fullscreen center-content">
        <div className="report-card">
          <div className="report-icon">🏹</div>
          <h2>Tembakan Terakhir Hunter!</h2>
          <p>
            <strong>{hunter?.name}</strong> adalah Hunter yang baru saja gugur! Pilih 1 pemain masih
            hidup untuk ditembak mati bersamamu:
          </p>
          <div className="target-grid">
            {alivePlayers.map((target) => (
              <button
                key={target.id}
                className="target-btn"
                onClick={() => {
                  sound.playTap();
                  sound.vibrate([50, 30, 70]);
                  const { updatedPlayers, newsLines, newHunters, cubDied } = applyDeaths(
                    [target.id],
                    `ditembak oleh Hunter (${hunter?.name})`,
                    players
                  );
                  if (cubDied) setWolfCubRageQueued(true);
                  addLog(hunter?.name || 'Hunter', 'cl_hunter', `Menembak ${target.name}`);
                  setPlayers(updatedPlayers);
                  const remainingHunters = [...pendingHunterIds.slice(1), ...newHunters];
                  setPendingHunterIds(remainingHunters);
                  setAnnouncements(newsLines);

                  if (remainingHunters.length > 0) {
                    // Masih ada Hunter berantai
                    return;
                  }
                  const win = evaluateWinCondition(updatedPlayers);
                  if (win) {
                    sound.playVictory();
                    setWinnerInfo(win);
                    setPhase('game_over');
                  } else if (afterHunterNextPhase === 'day_discuss') {
                    setPhase('morning_report');
                  } else {
                    setPhase('vote_report');
                  }
                }}
              >
                🎯 {target.name}
              </button>
            ))}
          </div>
        </div>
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
                {deadPlayers.map((p) => (
                  <span key={p.id} className="seat-chip dead">
                    {p.name}{' '}
                    {rules.revealRoleOnDeath
                      ? `(${ROLES[p.currentRole].emoji} ${ROLES[p.currentRole].shortName})`
                      : ''}
                  </span>
                ))}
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
              setVotes({});
              setVotePassIdx(0);
              setVoteShield(true);
              setPhase('voting');
            }}
          >
            <Vote size={20} />
            <span>MULAI VOTING EKSEKUSI HARI KE-{dayNumber}</span>
          </button>
        </div>
      </div>
    );
  }

  // ==========================================
  // VOTING EKSEKUSI SIANG MODE KLASIK
  // ==========================================
  const finalizeClassicVotes = (finalVotes: Record<string, string>) => {
    const tally: Record<string, number> = { SKIP: 0 };
    alivePlayers.forEach((p) => (tally[p.id] = 0));

    alivePlayers.forEach((voter) => {
      const choice = finalVotes[voter.id] || 'SKIP';
      const weight = voter.currentRole === 'cl_mayor' ? 2 : 1;
      if (tally[choice] !== undefined) {
        tally[choice] += weight;
      }
    });

    const candidateScores = alivePlayers.map((p) => ({ id: p.id, score: tally[p.id] }));
    const maxCandidateScore = Math.max(0, ...candidateScores.map((c) => c.score));

    if (maxCandidateScore === 0 || tally['SKIP'] > maxCandidateScore) {
      setAnnouncements(['⚖️ Mayoritas memilih Abstain/Skip. Tidak ada eksekusi siang ini!']);
      setPendingHunterIds([]);
      setPhase('vote_report');
      return;
    }

    const topIds = candidateScores
      .filter((c) => c.score === maxCandidateScore)
      .map((c) => c.id);

    if (topIds.length > 1 && !rules.classicTieKillsAll) {
      const tiedNames = topIds
        .map((id) => alivePlayers.find((x) => x.id === id)?.name)
        .join(' & ');
      setAnnouncements([
        `⚖️ Suara SERI tertinggi (${maxCandidateScore} suara) antara ${tiedNames}! Tidak ada yang dieksekusi siang ini.`,
      ]);
      setPendingHunterIds([]);
      setPhase('vote_report');
      return;
    }

    // Cek apakah Tanner termasuk yang dieksekusi!
    const executedTanner = topIds
      .map((id) => alivePlayers.find((x) => x.id === id)!)
      .find((p) => p.currentRole === 'cl_tanner');

    const { updatedPlayers, newsLines, newHunters, cubDied } = applyDeaths(
      topIds,
      `dieksekusi warga (${maxCandidateScore} suara)`,
      players
    );
    if (cubDied) setWolfCubRageQueued(true);
    setPlayers(updatedPlayers);

    if (executedTanner) {
      sound.playVictory();
      setWinnerInfo({
        team: 'tanner',
        title: '🃏 TANNER MENANG SENDIRIAN!',
        reason: `${executedTanner.name} berhasil memancing warga desa untuk mengeksekusinya di siang hari!`,
      });
      setPhase('game_over');
      return;
    }

    setAnnouncements(newsLines);
    if (newHunters.length > 0) {
      setPendingHunterIds(newHunters);
      setAfterHunterNextPhase('next_night');
    } else {
      setPendingHunterIds([]);
      const win = evaluateWinCondition(updatedPlayers);
      if (win) {
        sound.playVictory();
        setWinnerInfo(win);
        setPhase('game_over');
        return;
      }
    }
    setPhase('vote_report');
  };

  if (phase === 'voting') {
    if (rules.votingMethod === 'secret_pass') {
      const voter = alivePlayers[votePassIdx];
      return (
        <div className="phase-fullscreen">
          <div className="top-progress-bar">
            <span>
              Voting Hari ke-{dayNumber} ({votePassIdx + 1} / {alivePlayers.length})
            </span>
          </div>

          <div className="pass-card-wrapper">
            {voteShield ? (
              <div className="pass-shield-card">
                <div className="shield-icon">🗳️</div>
                <p className="pass-label">Oper HP ke:</p>
                <h2 className="player-spotlight">{voter.name}</h2>
                <button
                  className="reveal-btn"
                  onClick={() => {
                    sound.playTap();
                    setVoteShield(false);
                  }}
                >
                  Buka Surat Suara
                </button>
              </div>
            ) : (
              <div className="vote-ballot-card">
                <h3>
                  {voter.name}, pilih tersangka untuk dieksekusi:
                  {voter.currentRole === 'cl_mayor' && (
                    <small className="mayor-note"> (🎖️ Suara Mayor dihitung 2!)</small>
                  )}
                </h3>
                <div className="target-grid">
                  {alivePlayers
                    .filter((p) => p.id !== voter.id)
                    .map((target) => (
                      <button
                        key={target.id}
                        className="target-btn"
                        onClick={() => {
                          sound.playTap();
                          const next = { ...votes, [voter.id]: target.id };
                          setVotes(next);
                          if (votePassIdx + 1 < alivePlayers.length) {
                            setVotePassIdx((i) => i + 1);
                            setVoteShield(true);
                          } else {
                            finalizeClassicVotes(next);
                          }
                        }}
                      >
                        👉 {target.name}
                      </button>
                    ))}
                  <button
                    className="target-btn skip"
                    onClick={() => {
                      sound.playTap();
                      const next = { ...votes, [voter.id]: 'SKIP' };
                      setVotes(next);
                      if (votePassIdx + 1 < alivePlayers.length) {
                        setVotePassIdx((i) => i + 1);
                        setVoteShield(true);
                      } else {
                        finalizeClassicVotes(next);
                      }
                    }}
                  >
                    🏳️ Abstain / Lewati Eksekusi
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      );
    }

    // Group Voting Mode Klasik
    const allVoted = alivePlayers.every((p) => Boolean(votes[p.id]));
    return (
      <div className="screen-container">
        <section className="panel-card">
          <h2>👉 Voting Bersama Hari ke-{dayNumber}</h2>
          <div className="group-vote-rows">
            {alivePlayers.map((voter) => (
              <div key={voter.id} className="group-vote-row">
                <strong>{voter.name}:</strong>
                <select
                  value={votes[voter.id] || ''}
                  onChange={(e) => setVotes({ ...votes, [voter.id]: e.target.value })}
                >
                  <option value="">-- Pilih --</option>
                  <option value="SKIP">🏳️ Abstain / Skip</option>
                  {alivePlayers
                    .filter((t) => t.id !== voter.id)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </select>
              </div>
            ))}
          </div>
          <button
            className="start-game-btn danger"
            disabled={!allVoted}
            onClick={() => finalizeClassicVotes(votes)}
          >
            <Skull size={20} />
            <span>EKSEKUSI HASIL VOTING</span>
          </button>
        </section>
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

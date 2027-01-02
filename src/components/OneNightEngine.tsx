import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Clock,
  Pause,
  Play,
  RotateCcw,
  Skull,
  Sparkles,
  Sun,
  Trophy,
  Vote,
} from 'lucide-react';
import type { CenterCard, CustomRules, NightLogEntry, Player, RoleId } from '../types/game';
import { ROLES } from '../data/roles';
import { sound } from '../utils/audio';

interface OneNightEngineProps {
  initialPlayers: Player[];
  initialCenterCards: CenterCard[];
  deckRoleCounts: Record<string, number>;
  rules: CustomRules;
  onOpenRules: () => void;
  onPlayAgain: () => void;
  onBackToMenu: () => void;
}

type Phase =
  | 'night_intro'
  | 'night_step'
  | 'night_closing'
  | 'day_discuss'
  | 'voting'
  | 'spill_role'
  | 'hunter_shot'
  | 'results';

interface NightWakeTask {
  key: string;
  roleId: RoleId;
  title: string;
  wakeSpeech: string;
  sleepSpeech: string;
  wakeVoiceKey?: string;
  sleepVoiceKey?: string;
  actorIds: string[];
  isDoppelInsomniac?: boolean;
}

export const OneNightEngine: React.FC<OneNightEngineProps> = ({
  initialPlayers,
  initialCenterCards,
  deckRoleCounts,
  rules,
  onOpenRules,
  onPlayAgain,
  onBackToMenu,
}) => {
  const [players, setPlayers] = useState<Player[]>(initialPlayers);
  const [centerCards, setCenterCards] = useState<CenterCard[]>(initialCenterCards);
  const [logs, setLogs] = useState<NightLogEntry[]>([]);
  const [phase, setPhase] = useState<Phase>('night_intro');
  const [roundNum, setRoundNum] = useState(1);

  // Voting Tap Kartu + Konfirmasi + Spill Peran
  const [confirmCandidate, setConfirmCandidate] = useState<Player | null>(null);
  const [confirmNoWolfClaim, setConfirmNoWolfClaim] = useState(false);
  const [spilledPlayer, setSpilledPlayer] = useState<Player | null>(null);
  const [spilledCause, setSpilledCause] = useState<'vote' | 'hunter'>('vote');
  const [eliminatedHistory, setEliminatedHistory] = useState<
    { player: Player; finalRole: RoleId; round: number; cause: string }[]
  >([]);

  // State Hasil Akhir
  const [gameWinner, setGameWinner] = useState<{
    team: 'village' | 'werewolf' | 'tanner';
    title: string;
    explanation: string;
  } | null>(null);

  const isEn = rules.narratorLang === 'en';
  const hasCenterCards = centerCards.length > 0;

  const getWakeLine = (rid: RoleId) => (isEn ? ROLES[rid].wakeNarrationEn : ROLES[rid].wakeNarration);
  const getSleepLine = (rid: RoleId) =>
    isEn ? ROLES[rid].sleepNarrationEn : ROLES[rid].sleepNarration;

  const getFinalEffectiveRole = (p: Player): RoleId => {
    if (p.currentRole === 'on_doppelganger' && p.doppelMimicRole) {
      return p.doppelMimicRole;
    }
    return p.currentRole;
  };

  const isWolfRole = (rid: RoleId) => rid === 'on_werewolf' || rid === 'on_mystic_wolf';

  const baseTasks = useMemo<NightWakeTask[]>(() => {
    const list: NightWakeTask[] = [];
    const hasRoleInDeck = (rid: RoleId) => (deckRoleCounts[rid] || 0) > 0;

    const buildNumberedSpeech = (template: string, roleLabel: string, copyNum: number) => {
      const commaIdx = template.indexOf(',');
      if (commaIdx > 0) {
        return `${template.slice(0, commaIdx)} ${copyNum}${template.slice(commaIdx)}`;
      }
      return `${roleLabel} ${copyNum}, ${template}`;
    };

    const pushIndividualRoleTasks = (rid: RoleId, customBaseTitle?: string) => {
      const cnt = deckRoleCounts[rid] || 0;
      if (cnt <= 0) return;

      const baseTitle = customBaseTitle || ROLES[rid].name;
      const shortLabel = ROLES[rid].shortName;

      if (cnt === 1) {
        list.push({
          key: rid === 'on_doppelganger' ? 'doppel' : rid === 'on_mystic_wolf' ? 'mystic_wolf' : rid,
          roleId: rid,
          title: baseTitle,
          wakeSpeech: getWakeLine(rid),
          sleepSpeech: getSleepLine(rid),
          wakeVoiceKey: `${rid}_wake`,
          sleepVoiceKey: `${rid}_sleep`,
          actorIds: initialPlayers.filter((p) => p.initialRole === rid).map((p) => p.id),
        });
        return;
      }

      // Jika ada 2+ kartu untuk peran aksi yang sama: panggil satu per satu (mis. Robber 1, lalu Robber 2)
      for (let copyNum = 1; copyNum <= cnt; copyNum++) {
        const numberedTitle = `${shortLabel} ${copyNum}`;
        const matchingPlayers = initialPlayers.filter(
          (p) => p.initialRole === rid && p.roleCopyIndex === copyNum
        );
        list.push({
          key: `${rid}_${copyNum}`,
          roleId: rid,
          title: numberedTitle,
          wakeSpeech: buildNumberedSpeech(getWakeLine(rid), shortLabel, copyNum),
          sleepSpeech: buildNumberedSpeech(getSleepLine(rid), shortLabel, copyNum),
          // Coba putar MP3 rekaman bernomor dulu (mis. on_robber_1_wake.mp3), otomatis fallback ke TTS bila belum ada
          wakeVoiceKey: `${rid}_${copyNum}_wake`,
          sleepVoiceKey: `${rid}_${copyNum}_sleep`,
          actorIds: matchingPlayers.map((p) => p.id),
        });
      }
    };

    if (hasRoleInDeck('on_doppelganger')) {
      pushIndividualRoleTasks('on_doppelganger', 'Doppelgänger');
    }

    if (hasRoleInDeck('on_werewolf') || hasRoleInDeck('on_mystic_wolf')) {
      list.push({
        key: 'werewolves',
        roleId: 'on_werewolf',
        title: 'Kawanan Werewolf',
        wakeSpeech: getWakeLine('on_werewolf'),
        sleepSpeech: getSleepLine('on_werewolf'),
        wakeVoiceKey: 'on_werewolf_wake',
        sleepVoiceKey: 'on_werewolf_sleep',
        actorIds: initialPlayers
          .filter((p) => p.initialRole === 'on_werewolf' || p.initialRole === 'on_mystic_wolf')
          .map((p) => p.id),
      });
    }

    if (hasRoleInDeck('on_mystic_wolf')) {
      pushIndividualRoleTasks('on_mystic_wolf', 'Mystic Wolf');
    }

    if (hasRoleInDeck('on_minion')) {
      list.push({
        key: 'minion',
        roleId: 'on_minion',
        title: 'Minion',
        wakeSpeech: getWakeLine('on_minion'),
        sleepSpeech: getSleepLine('on_minion'),
        wakeVoiceKey: 'on_minion_wake',
        sleepVoiceKey: 'on_minion_sleep',
        actorIds: initialPlayers.filter((p) => p.initialRole === 'on_minion').map((p) => p.id),
      });
    }

    if (hasRoleInDeck('on_mason')) {
      list.push({
        key: 'mason',
        roleId: 'on_mason',
        title: 'Mason',
        wakeSpeech: getWakeLine('on_mason'),
        sleepSpeech: getSleepLine('on_mason'),
        wakeVoiceKey: 'on_mason_wake',
        sleepVoiceKey: 'on_mason_sleep',
        actorIds: initialPlayers.filter((p) => p.initialRole === 'on_mason').map((p) => p.id),
      });
    }

    const orderedSingles: RoleId[] = [
      'on_seer',
      'on_apprentice_seer',
      'on_robber',
      'on_witch',
      'on_troublemaker',
      'on_drunk',
      'on_insomniac',
    ];

    orderedSingles.forEach((rid) => {
      pushIndividualRoleTasks(rid);
    });

    if (hasRoleInDeck('on_doppelganger') && hasRoleInDeck('on_insomniac')) {
      list.push({
        key: 'doppel_insomniac',
        roleId: 'on_insomniac',
        title: 'Doppelgänger-Insomniac',
        wakeSpeech: isEn
          ? 'Doppelganger Insomniac, wake up and check your card.'
          : 'Doppelganger yang meniru Insomniac, bangunlah untuk memeriksa kartu terakhirmu.',
        sleepSpeech: isEn
          ? 'Doppelganger Insomniac, close your eyes.'
          : 'Doppelganger Insomniac, tutup mata kembali.',
        wakeVoiceKey: 'doppel_insomniac_wake',
        sleepVoiceKey: 'doppel_insomniac_sleep',
        actorIds: [],
        isDoppelInsomniac: true,
      });
    }

    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deckRoleCounts, initialPlayers, isEn]);

  const [taskIdx, setTaskIdx] = useState(0);
  const [subActorIdx, setSubActorIdx] = useState(0);
  const [stepStage, setStepStage] = useState<'waking' | 'acting' | 'fake_wait' | 'sleeping'>('waking');
  const [fakeCountdown, setFakeCountdown] = useState(rules.nightFakeWaitSeconds);

  const [actionUnlocked, setActionUnlocked] = useState(false);
  const [seerMode, setSeerMode] = useState<'player' | 'center' | null>(null);
  const [selectedCenterIndices, setSelectedCenterIndices] = useState<number[]>([]);
  const [selectedPlayerIds, setSelectedPlayerIds] = useState<string[]>([]);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [doppelSubRole, setDoppelSubRole] = useState<RoleId | null>(null);
  const [witchPeekedCenterIdx, setWitchPeekedCenterIdx] = useState<number | null>(null);
  const [witchPeekedPlayerId, setWitchPeekedPlayerId] = useState<string | null>(null);

  const [timeLeft, setTimeLeft] = useState(rules.discussionMinutes * 60);
  const [timerRunning, setTimerRunning] = useState(true);

  const playersRef = useRef(players);
  playersRef.current = players;

  const currentTask = baseTasks[taskIdx];

  const getEffectiveActors = (task: NightWakeTask | undefined): Player[] => {
    if (!task) return [];
    const curPlayers = playersRef.current;
    if (task.isDoppelInsomniac) {
      return curPlayers.filter((p) => p.doppelMimicRole === 'on_insomniac');
    }
    if (task.key === 'werewolves') {
      return curPlayers.filter(
        (p) =>
          p.initialRole === 'on_werewolf' ||
          p.initialRole === 'on_mystic_wolf' ||
          p.doppelMimicRole === 'on_werewolf' ||
          p.doppelMimicRole === 'on_mystic_wolf'
      );
    }
    if (task.key === 'minion') {
      return curPlayers.filter(
        (p) => p.initialRole === 'on_minion' || p.doppelMimicRole === 'on_minion'
      );
    }
    if (task.key === 'mason') {
      return curPlayers.filter(
        (p) => p.initialRole === 'on_mason' || p.doppelMimicRole === 'on_mason'
      );
    }
    return curPlayers.filter((p) => task.actorIds.includes(p.id));
  };

  useEffect(() => {
    if (phase === 'night_intro' || phase === 'night_step') {
      sound.startNightMasking(rules.ambientMaskingSound);
    } else {
      sound.stopNightMasking();
    }
    return () => sound.stopNightMasking();
  }, [phase, rules.ambientMaskingSound]);

  useEffect(() => {
    if (phase === 'night_intro') {
      sound.speak(
        isEn
          ? 'Night has fallen. Everyone, close your eyes and put your heads down.'
          : 'Malam telah tiba di desa. Semua pemain, tutup mata dan tundukkan kepala.',
        () => {
          setTimeout(() => {
            if (baseTasks.length === 0) {
              setPhase('night_closing');
            } else {
              setTaskIdx(0);
              setPhase('night_step');
            }
          }, 1200);
        },
        'night_intro'
      );
    } else if (phase === 'night_closing') {
      sound.playMorningBell();
      sound.speak(
        isEn
          ? 'Daybreak has arrived! Everyone, open your eyes and begin your discussion!'
          : 'Fajar telah menyingsing! Semua pemain, silakan buka mata dan mulai berdiskusi!',
        undefined,
        'morning_awake'
      );
      const t = setTimeout(() => {
        setPhase('day_discuss');
      }, 2400);
      return () => clearTimeout(t);
    }
  }, [phase, baseTasks.length, isEn]);

  useEffect(() => {
    if (phase !== 'night_step' || !currentTask) return;

    setSubActorIdx(0);
    setActionUnlocked(false);
    setSeerMode(hasCenterCards ? null : 'player');
    setSelectedCenterIndices([]);
    setSelectedPlayerIds([]);
    setFeedbackMessage(null);
    setDoppelSubRole(null);
    setWitchPeekedCenterIdx(null);
    setWitchPeekedPlayerId(null);
    setStepStage('waking');

    const actors = getEffectiveActors(currentTask);

    sound.speak(
      currentTask.wakeSpeech,
      () => {
        if (actors.length === 0) {
          setFakeCountdown(rules.nightFakeWaitSeconds);
          setStepStage('fake_wait');
        } else {
          setStepStage('acting');
        }
      },
      currentTask.wakeVoiceKey
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, taskIdx]);

  useEffect(() => {
    if (phase !== 'night_step' || stepStage !== 'fake_wait') return;
    if (fakeCountdown <= 0) {
      finishCurrentTask();
      return;
    }
    const timer = setTimeout(() => setFakeCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, stepStage, fakeCountdown]);

  const addLog = (actorName: string, roleId: RoleId, description: string) => {
    setLogs((prev) => [...prev, { step: prev.length + 1, actorName, roleId, description }]);
  };

  const finishCurrentTask = () => {
    if (!currentTask) return;
    setStepStage('sleeping');
    setActionUnlocked(false);
    setFeedbackMessage(null);
    sound.speak(
      currentTask.sleepSpeech,
      () => {
        setTimeout(() => {
          if (taskIdx + 1 < baseTasks.length) {
            setTaskIdx((i) => i + 1);
          } else {
            setPhase('night_closing');
          }
        }, 1300);
      },
      currentTask.sleepVoiceKey
    );
  };

  const completeIndividualActor = (totalActors: number) => {
    if (subActorIdx + 1 < totalActors) {
      setSubActorIdx((i) => i + 1);
      setActionUnlocked(false);
      setSeerMode(hasCenterCards ? null : 'player');
      setSelectedCenterIndices([]);
      setSelectedPlayerIds([]);
      setFeedbackMessage(null);
      setDoppelSubRole(null);
      setWitchPeekedCenterIdx(null);
      setWitchPeekedPlayerId(null);
    } else {
      finishCurrentTask();
    }
  };

  useEffect(() => {
    if (phase !== 'day_discuss' || !timerRunning) return;
    if (timeLeft <= 0) {
      sound.vibrate([100, 60, 100]);
      sound.speak(
        isEn
          ? 'Time is up! Choose a player to execute!'
          : 'Waktu diskusi telah habis! Pilih pemain untuk dieksekusi.',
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

  // ==========================================
  // EKSEKUSI KARTU PEMAIN & SPILL PERAN
  // ==========================================
  const executeSelectedPlayer = (victim: Player, cause: 'vote' | 'hunter') => {
    sound.playTap();
    sound.vibrate([60, 40, 90]);

    const updatedPlayers = players.map((p) =>
      p.id === victim.id ? { ...p, alive: false } : p
    );
    const victimFinalRole = getFinalEffectiveRole(victim);

    setPlayers(updatedPlayers);
    setConfirmCandidate(null);
    setSpilledPlayer({ ...victim, alive: false });
    setSpilledCause(cause);
    setEliminatedHistory((prev) => [
      ...prev,
      {
        player: victim,
        finalRole: victimFinalRole,
        round: roundNum,
        cause: cause === 'hunter' ? 'Ditembak Hunter' : `Voting Ronde ${roundNum}`,
      },
    ]);
    setPhase('spill_role');
  };

  // Cek apakah game sudah tamat setelah kartu korban di-spill
  const evaluateAfterSpill = (
    justDied: Player,
    curPlayers: Player[]
  ): {
    finished: boolean;
    needsHunterShot: boolean;
    winner?: { team: 'village' | 'werewolf' | 'tanner'; title: string; explanation: string };
    continueNotice?: string;
  } => {
    const diedRole = getFinalEffectiveRole(justDied);

    // 1. ATURAN UTAMA: Kalau Tanner mati -> Permainan langsung tamat, Tanner Menang!
    if (diedRole === 'on_tanner') {
      return {
        finished: true,
        needsHunterShot: false,
        winner: {
          team: 'tanner',
          title: '🪦 TANNER MENANG!',
          explanation: `${justDied.name} adalah TANNER! Karena warga membunuh Tanner, permainan langsung tamat dan ${justDied.name} menang!`,
        },
      };
    }

    // 2. Kalau yang mati adalah Hunter dan masih ada pemain lain hidup -> Hunter menembak 1 orang dulu!
    const aliveNow = curPlayers.filter((p) => p.alive);
    if (diedRole === 'on_hunter' && aliveNow.length > 0) {
      return {
        finished: false,
        needsHunterShot: true,
      };
    }

    const totalWolvesAtStart = curPlayers.filter((p) => isWolfRole(getFinalEffectiveRole(p)));
    const aliveWolves = aliveNow.filter((p) => isWolfRole(getFinalEffectiveRole(p)));
    const aliveNonWolves = aliveNow.filter((p) => !isWolfRole(getFinalEffectiveRole(p)));

    // 3. Kalau di permainan ini ada Werewolf dan SEMUA Werewolf sekarang sudah mati -> Warga Desa Menang!
    if (totalWolvesAtStart.length > 0 && aliveWolves.length === 0) {
      return {
        finished: true,
        needsHunterShot: false,
        winner: {
          team: 'village',
          title: '🧑‍🌾 TIM WARGA DESA MENANG!',
          explanation: `Semua Werewolf telah berhasil dibunuh! (${totalWolvesAtStart
            .map((w) => w.name)
            .join(', ')})`,
        },
      };
    }

    // 4. Kalau ternyata sejak awal tidak ada Werewolf sama sekali di tangan pemain (semua di kartu tengah) tapi warga malah membunuh warga:
    if (totalWolvesAtStart.length === 0) {
      const hasMinion = curPlayers.some((p) => getFinalEffectiveRole(p) === 'on_minion');
      return {
        finished: true,
        needsHunterShot: false,
        winner: {
          team: 'werewolf',
          title: hasMinion ? '🗡️ MINION / WEREWOLF MENANG!' : '💀 WARGA DESA KALAH!',
          explanation:
            'Sebenarnya tidak ada satu pun Werewolf di tangan pemain (semua di Kartu Tengah), namun warga malah mengeksekusi warga tak bersalah!',
        },
      };
    }

    // 5. Kalau Werewolf yang hidup sudah menyamai atau melebihi jumlah Non-Werewolf yang hidup -> Werewolf Menang!
    if (aliveWolves.length >= aliveNonWolves.length) {
      return {
        finished: true,
        needsHunterShot: false,
        winner: {
          team: 'werewolf',
          title: '🐺 TIM WEREWOLF MENANG!',
          explanation: `Warga desa sudah kalah jumlah! Werewolf yang tersisa (${aliveWolves
            .map((w) => w.name)
            .join(', ')}) menguasai desa.`,
        },
      };
    }

    // 6. Masih ada Werewolf yang bersembunyi dan warga masih lebih banyak -> Lanjut Diskusi & Voting lagi!
    return {
      finished: false,
      needsHunterShot: false,
      continueNotice: isWolfRole(diedRole)
        ? `🔥 1 Werewolf berhasil terbunuh! Tapi hati-hati, MASIH ADA ${aliveWolves.length} Werewolf lagi yang bersembunyi!`
        : `⚠️ Masih ada ${aliveWolves.length} Werewolf yang hidup di antara ${aliveNow.length} pemain tersisa. Diskusikan lagi!`,
    };
  };

  // Handler bila warga sepakat "Tidak Ada Werewolf di Desa" (khusus jika memakai Kartu Tengah)
  const handleConfirmNoWolfInVillage = () => {
    sound.playVictory();
    setConfirmNoWolfClaim(false);
    const wolvesInPlay = players.filter((p) => isWolfRole(getFinalEffectiveRole(p)));
    if (wolvesInPlay.length === 0) {
      setGameWinner({
        team: 'village',
        title: '🧑‍🌾 TIM WARGA DESA MENANG!',
        explanation:
          'Tepat sekali! Semua kartu Werewolf memang berada di Kartu Tengah dan warga sepakat tidak membunuh siapa pun!',
      });
    } else {
      setGameWinner({
        team: 'werewolf',
        title: '🐺 TIM WEREWOLF MENANG!',
        explanation: `Warga tertipu dan memilih tidak membunuh siapa pun, padahal ${wolvesInPlay
          .map((w) => w.name)
          .join(', ')} adalah Werewolf!`,
      });
    }
    setPhase('results');
  };

  const effectiveActors = getEffectiveActors(currentTask);
  const activeActor = effectiveActors[subActorIdx];

  const executeSingleRoleAction = (effectiveRole: RoleId, actor: Player) => {
    if (effectiveRole === 'on_seer') {
      const effectiveSeerMode = hasCenterCards ? seerMode : 'player';
      return (
        <div className="night-action-box">
          {!effectiveSeerMode ? (
            <div className="choice-grid-2">
              <button className="choice-card-btn" onClick={() => setSeerMode('player')}>
                <span>👤</span>
                <strong>Intip 1 Kartu Pemain</strong>
              </button>
              <button
                className="choice-card-btn"
                onClick={() => setSeerMode('center')}
                disabled={centerCards.length < 2}
              >
                <span>🃏</span>
                <strong>Intip {Math.min(2, centerCards.length)} Kartu Tengah</strong>
              </button>
            </div>
          ) : effectiveSeerMode === 'player' ? (
            <>
              <p className="prompt-text">Pilih 1 kartu pemain lain untuk dilihat:</p>
              <div className="target-grid">
                {players
                  .filter((p) => p.id !== actor.id)
                  .map((p) => (
                    <button
                      key={p.id}
                      className="target-btn"
                      onClick={() => {
                        sound.playTap();
                        const r = ROLES[p.currentRole];
                        addLog(
                          actor.name,
                          actor.initialRole,
                          `Menerawang kartu milik ${p.name} → melihat ${r.emoji} ${r.name}`
                        );
                        setFeedbackMessage(
                          `Kartu milik ${p.name} saat ini adalah:\n${r.emoji} ${r.name}`
                        );
                      }}
                    >
                      {p.name}
                    </button>
                  ))}
              </div>
            </>
          ) : (
            <>
              <p className="prompt-text">
                Pilih {Math.min(2, centerCards.length)} Kartu Tengah ({selectedCenterIndices.length}/
                {Math.min(2, centerCards.length)}):
              </p>
              <div className="center-cards-row">
                {centerCards.map((c) => {
                  const chosen = selectedCenterIndices.includes(c.index);
                  const maxPick = Math.min(2, centerCards.length);
                  return (
                    <button
                      key={c.index}
                      className={`center-card-btn ${chosen ? 'selected' : ''}`}
                      onClick={() => {
                        if (chosen) return;
                        sound.playTap();
                        const next = [...selectedCenterIndices, c.index];
                        setSelectedCenterIndices(next);
                        if (next.length >= maxPick) {
                          const lines = next.map((idx) => {
                            const cc = centerCards[idx];
                            const rr = ROLES[cc.currentRole];
                            return `${cc.label}: ${rr.emoji} ${rr.name}`;
                          });
                          addLog(
                            actor.name,
                            actor.initialRole,
                            `Mengintip kartu tengah → ${lines.join(', ')}`
                          );
                          setFeedbackMessage(lines.join('\n'));
                        }
                      }}
                    >
                      <span>🂠</span>
                      <small>{c.label}</small>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      );
    }

    if (effectiveRole === 'on_apprentice_seer') {
      if (hasCenterCards) {
        return (
          <div className="night-action-box">
            <p className="prompt-text">Pilih 1 Kartu Tengah untuk diintip:</p>
            <div className="center-cards-row">
              {centerCards.map((c) => (
                <button
                  key={c.index}
                  className="center-card-btn"
                  onClick={() => {
                    sound.playTap();
                    const r = ROLES[c.currentRole];
                    addLog(
                      actor.name,
                      actor.initialRole,
                      `Mengintip ${c.label} → melihat ${r.emoji} ${r.name}`
                    );
                    setFeedbackMessage(`${c.label} adalah:\n${r.emoji} ${r.name}`);
                  }}
                >
                  <span>🂠</span>
                  <small>{c.label}</small>
                </button>
              ))}
            </div>
          </div>
        );
      }
      return (
        <div className="night-action-box">
          <p className="prompt-text">Pilih 1 pemain lain untuk melihat aura kubunya:</p>
          <div className="target-grid">
            {players
              .filter((p) => p.id !== actor.id)
              .map((p) => (
                <button
                  key={p.id}
                  className="target-btn"
                  onClick={() => {
                    sound.playTap();
                    const r = ROLES[p.currentRole];
                    const aura =
                      r.team === 'werewolf'
                        ? '🐺 Kubu Werewolf'
                        : r.team === 'tanner'
                        ? '🪦 Tanner (Independen)'
                        : '🧑‍🌾 Kubu Warga Desa';
                    addLog(actor.name, actor.initialRole, `Melihat aura ${p.name} → ${aura}`);
                    setFeedbackMessage(`Aura ${p.name} adalah:\n${aura}`);
                  }}
                >
                  {p.name}
                </button>
              ))}
          </div>
        </div>
      );
    }

    if (effectiveRole === 'on_mystic_wolf') {
      return (
        <div className="night-action-box">
          <p className="prompt-text">Pilih 1 kartu pemain lain untuk diintip:</p>
          <div className="target-grid">
            {players
              .filter((p) => p.id !== actor.id)
              .map((p) => (
                <button
                  key={p.id}
                  className="target-btn"
                  onClick={() => {
                    sound.playTap();
                    const r = ROLES[p.currentRole];
                    addLog(
                      actor.name,
                      actor.initialRole,
                      `Mystic Wolf mengintip kartu ${p.name} → ${r.emoji} ${r.name}`
                    );
                    setFeedbackMessage(`Kartu milik ${p.name} adalah:\n${r.emoji} ${r.name}`);
                  }}
                >
                  {p.name}
                </button>
              ))}
          </div>
        </div>
      );
    }

    if (effectiveRole === 'on_robber') {
      return (
        <div className="night-action-box">
          <p className="prompt-text">Pilih 1 pemain untuk kamu curi/tukar kartunya:</p>
          <div className="target-grid">
            {players
              .filter((p) => p.id !== actor.id)
              .map((p) => (
                <button
                  key={p.id}
                  className="target-btn"
                  onClick={() => {
                    sound.playTap();
                    const stolenRole = p.currentRole;
                    const myOldRole =
                      players.find((x) => x.id === actor.id)?.currentRole || actor.currentRole;
                    setPlayers((prev) =>
                      prev.map((pl) => {
                        if (pl.id === actor.id) return { ...pl, currentRole: stolenRole };
                        if (pl.id === p.id) return { ...pl, currentRole: myOldRole };
                        return pl;
                      })
                    );
                    const r = ROLES[stolenRole];
                    addLog(
                      actor.name,
                      actor.initialRole,
                      `Menukar kartunya (${ROLES[myOldRole].name}) dengan kartu ${p.name} (${r.name})`
                    );
                    setFeedbackMessage(
                      `Kamu mencuri kartu ${p.name}!\nKartu & Tim Barumu sekarang:\n${r.emoji} ${r.name}`
                    );
                  }}
                >
                  {p.name}
                </button>
              ))}
          </div>
        </div>
      );
    }

    if (effectiveRole === 'on_witch') {
      if (hasCenterCards) {
        if (witchPeekedCenterIdx === null) {
          return (
            <div className="night-action-box">
              <p className="prompt-text">Langkah 1: Pilih 1 Kartu Tengah untuk diintip:</p>
              <div className="center-cards-row">
                {centerCards.map((c) => (
                  <button
                    key={c.index}
                    className="center-card-btn"
                    onClick={() => {
                      sound.playTap();
                      setWitchPeekedCenterIdx(c.index);
                    }}
                  >
                    <span>🂠</span>
                    <small>{c.label}</small>
                  </button>
                ))}
              </div>
            </div>
          );
        }
        const chosenCenter = centerCards[witchPeekedCenterIdx];
        const peekedRole = ROLES[chosenCenter.currentRole];
        return (
          <div className="night-action-box">
            <div className="peek-banner">
              Isi {chosenCenter.label}:{' '}
              <strong>
                {peekedRole.emoji} {peekedRole.name}
              </strong>
            </div>
            <p className="prompt-text">
              Langkah 2: Pilih pemain yang akan menerima kartu {peekedRole.name} ini:
            </p>
            <div className="target-grid">
              {players.map((p) => (
                <button
                  key={p.id}
                  className="target-btn"
                  onClick={() => {
                    sound.playTap();
                    const playerOldRole = p.currentRole;
                    const centerOldRole = chosenCenter.currentRole;
                    setPlayers((prev) =>
                      prev.map((pl) =>
                        pl.id === p.id ? { ...pl, currentRole: centerOldRole } : pl
                      )
                    );
                    setCenterCards((prev) =>
                      prev.map((cc) =>
                        cc.index === chosenCenter.index
                          ? { ...cc, currentRole: playerOldRole }
                          : cc
                      )
                    );
                    addLog(
                      actor.name,
                      actor.initialRole,
                      `Mengintip ${chosenCenter.label} (${ROLES[centerOldRole].name}) lalu menukarnya ke ${p.name}`
                    );
                    setFeedbackMessage(
                      `Kartu ${peekedRole.emoji} ${peekedRole.name} berhasil diberikan kepada ${p.name}!`
                    );
                  }}
                >
                  {p.name} {p.id === actor.id ? '(Dirimu)' : ''}
                </button>
              ))}
            </div>
          </div>
        );
      }

      if (!witchPeekedPlayerId) {
        return (
          <div className="night-action-box">
            <p className="prompt-text">Langkah 1: Pilih 1 kartu pemain lain untuk diintip:</p>
            <div className="target-grid">
              {players
                .filter((p) => p.id !== actor.id)
                .map((p) => (
                  <button
                    key={p.id}
                    className="target-btn"
                    onClick={() => {
                      sound.playTap();
                      setWitchPeekedPlayerId(p.id);
                    }}
                  >
                    {p.name}
                  </button>
                ))}
            </div>
          </div>
        );
      }
      const sourcePlayer = players.find((x) => x.id === witchPeekedPlayerId)!;
      const peekedRole = ROLES[sourcePlayer.currentRole];
      return (
        <div className="night-action-box">
          <div className="peek-banner">
            Kartu {sourcePlayer.name}:{' '}
            <strong>
              {peekedRole.emoji} {peekedRole.name}
            </strong>
          </div>
          <p className="prompt-text">
            Langkah 2: Pilih pemain untuk ditukar dengan kartu {sourcePlayer.name}:
          </p>
          <div className="target-grid">
            {players.map((p) => (
              <button
                key={p.id}
                className="target-btn"
                onClick={() => {
                  sound.playTap();
                  if (p.id === sourcePlayer.id) {
                    addLog(
                      actor.name,
                      actor.initialRole,
                      `Mengintip kartu ${sourcePlayer.name} (${peekedRole.name}) dan membiarkannya tetap`
                    );
                    setFeedbackMessage(`Kartu ${sourcePlayer.name} dibiarkan tetap di tempatnya.`);
                    return;
                  }
                  const rA = sourcePlayer.currentRole;
                  const rB = p.currentRole;
                  setPlayers((prev) =>
                    prev.map((pl) => {
                      if (pl.id === sourcePlayer.id) return { ...pl, currentRole: rB };
                      if (pl.id === p.id) return { ...pl, currentRole: rA };
                      return pl;
                    })
                  );
                  addLog(
                    actor.name,
                    actor.initialRole,
                    `Mengintip kartu ${sourcePlayer.name} (${peekedRole.name}) lalu menukarnya dengan ${p.name}`
                  );
                  setFeedbackMessage(
                    `Kartu ${peekedRole.emoji} ${peekedRole.name} dipindahkan ke ${p.name}!`
                  );
                }}
              >
                {p.id === sourcePlayer.id ? `${p.name} (Jangan Tukar)` : p.name}
              </button>
            ))}
          </div>
        </div>
      );
    }

    if (effectiveRole === 'on_troublemaker') {
      return (
        <div className="night-action-box">
          <p className="prompt-text">
            Pilih 2 pemain lain untuk ditukar kartunya ({selectedPlayerIds.length}/2):
          </p>
          <div className="target-grid">
            {players
              .filter((p) => p.id !== actor.id)
              .map((p) => {
                const chosen = selectedPlayerIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    className={`target-btn ${chosen ? 'selected' : ''}`}
                    onClick={() => {
                      if (chosen) return;
                      sound.playTap();
                      const next = [...selectedPlayerIds, p.id];
                      setSelectedPlayerIds(next);
                      if (next.length === 2) {
                        const p1 = players.find((x) => x.id === next[0])!;
                        const p2 = players.find((x) => x.id === next[1])!;
                        const r1 = p1.currentRole;
                        const r2 = p2.currentRole;
                        setPlayers((prev) =>
                          prev.map((pl) => {
                            if (pl.id === p1.id) return { ...pl, currentRole: r2 };
                            if (pl.id === p2.id) return { ...pl, currentRole: r1 };
                            return pl;
                          })
                        );
                        addLog(
                          actor.name,
                          actor.initialRole,
                          `Menukar kartu milik ${p1.name} dan ${p2.name} tanpa melihat`
                        );
                        setFeedbackMessage(`Kartu milik ${p1.name} dan ${p2.name} telah ditukar!`);
                      }
                    }}
                  >
                    {p.name}
                  </button>
                );
              })}
          </div>
        </div>
      );
    }

    if (effectiveRole === 'on_drunk') {
      if (hasCenterCards) {
        return (
          <div className="night-action-box">
            <p className="prompt-text">
              Pilih 1 Kartu Tengah untuk ditukar dengan kartumu (tanpa dilihat):
            </p>
            <div className="center-cards-row">
              {centerCards.map((c) => (
                <button
                  key={c.index}
                  className="center-card-btn"
                  onClick={() => {
                    sound.playTap();
                    const myCurRole =
                      players.find((x) => x.id === actor.id)?.currentRole || actor.currentRole;
                    const centerRole = c.currentRole;
                    setPlayers((prev) =>
                      prev.map((pl) =>
                        pl.id === actor.id ? { ...pl, currentRole: centerRole } : pl
                      )
                    );
                    setCenterCards((prev) =>
                      prev.map((cc) =>
                        cc.index === c.index ? { ...cc, currentRole: myCurRole } : cc
                      )
                    );
                    addLog(
                      actor.name,
                      actor.initialRole,
                      `Menukar kartunya dengan ${c.label} tanpa melihat (mendapat ${ROLES[centerRole].name})`
                    );
                    setFeedbackMessage(
                      `Kartumu berhasil ditukar dengan ${c.label}!\nKamu tidak tahu apa peran barumu.`
                    );
                  }}
                >
                  <span>🂠</span>
                  <small>{c.label}</small>
                </button>
              ))}
            </div>
          </div>
        );
      }
      return (
        <div className="night-action-box">
          <p className="prompt-text">
            Pilih 1 pemain untuk bertukar kartu secara buta (tanpa dilihat):
          </p>
          <div className="target-grid">
            {players
              .filter((p) => p.id !== actor.id)
              .map((p) => (
                <button
                  key={p.id}
                  className="target-btn"
                  onClick={() => {
                    sound.playTap();
                    const myCurRole =
                      players.find((x) => x.id === actor.id)?.currentRole || actor.currentRole;
                    const targetRole = p.currentRole;
                    setPlayers((prev) =>
                      prev.map((pl) => {
                        if (pl.id === actor.id) return { ...pl, currentRole: targetRole };
                        if (pl.id === p.id) return { ...pl, currentRole: myCurRole };
                        return pl;
                      })
                    );
                    addLog(
                      actor.name,
                      actor.initialRole,
                      `Drunk menukar kartunya dengan ${p.name} tanpa melihat`
                    );
                    setFeedbackMessage(
                      `Kartumu telah ditukar dengan ${p.name} tanpa melihat isinya!`
                    );
                  }}
                >
                  {p.name}
                </button>
              ))}
          </div>
        </div>
      );
    }

    if (effectiveRole === 'on_insomniac') {
      const latestMe = players.find((x) => x.id === actor.id) || actor;
      const r = ROLES[latestMe.currentRole];
      const changed = latestMe.currentRole !== latestMe.initialRole;
      return (
        <div className="night-action-box center-text">
          <div className="insomniac-reveal">
            <span className="role-emoji-xl">{r.emoji}</span>
            <h3>{r.name}</h3>
            <p>
              {changed
                ? '⚠️ Kartumu TELAH DITUKAR oleh seseorang malam ini!'
                : '✅ Kartumu masih tetap sama seperti awal.'}
            </p>
          </div>
          <button
            className="primary-btn full"
            onClick={() => {
              sound.playTap();
              addLog(
                actor.name,
                actor.initialRole,
                `Memeriksa kartu terakhirnya → ${r.emoji} ${r.name}`
              );
              completeIndividualActor(effectiveActors.length);
            }}
          >
            Selesai & Tutup Mata
          </button>
        </div>
      );
    }

    return null;
  };

  // ==========================================
  // FASE MALAM (HANYA 1x DI AWAL)
  // ==========================================
  if (phase === 'night_intro' || phase === 'night_closing') {
    return (
      <div className="phase-fullscreen center-content night-bg">
        <div className="pulse-moon">{phase === 'night_intro' ? '🌑' : '🌅'}</div>
        <h2>
          {phase === 'night_intro'
            ? 'Malam Tiba — Semua Pemain Tutup Mata...'
            : 'Fajar Menyingsing — Buka Mata!'}
        </h2>
        <p className="muted-text">Listen to the Voice Narrator</p>
      </div>
    );
  }

  if (phase === 'night_step' && currentTask) {
    const roleDef = ROLES[currentTask.roleId];
    const isGroupRole =
      currentTask.key === 'werewolves' ||
      currentTask.key === 'mason' ||
      currentTask.key === 'minion';

    return (
      <div className="phase-fullscreen night-bg">
        <div className="top-progress-bar">
          <span>
            Fase Malam ({taskIdx + 1} / {baseTasks.length})
          </span>
          <span className="live-audio-pill">🔊 Voice Active</span>
        </div>

        <div className="night-stage-card">
          <div className="night-role-badge" style={{ borderColor: roleDef.color }}>
            <span className="role-emoji-lg">{roleDef.emoji}</span>
            <div>
              <h2>{currentTask.title}</h2>
              <p className="muted-text">
                {stepStage === 'waking'
                  ? 'Narrator is speaking...'
                  : stepStage === 'sleeping'
                  ? 'Close your eyes...'
                  : 'Hanya pemilik peran ini yang membuka mata!'}
              </p>
            </div>
          </div>

          {stepStage === 'fake_wait' && (
            <div className="fake-wait-panel">
              <p>Menunggu aksi {currentTask.title}...</p>
              <div className="countdown-ring">{fakeCountdown}</div>
              <small className="muted-text">
                (Jangan buka mata jika bukan peranmu — sistem sedang menjaga kerahasiaan kartu)
              </small>
            </div>
          )}

          {stepStage === 'acting' && (
            <>
              {!actionUnlocked ? (
                <div className="unlock-action-panel">
                  <button
                    className="touch-wake-btn"
                    onClick={() => {
                      sound.playTap();
                      setActionUnlocked(true);
                    }}
                  >
                    👆 Sentuh Layar untuk Beraksi ({currentTask.title})
                  </button>
                </div>
              ) : feedbackMessage ? (
                <div className="result-feedback-box">
                  <pre className="feedback-pre">{feedbackMessage}</pre>
                  <button
                    className="primary-btn full"
                    onClick={() => {
                      sound.playTap();
                      if (isGroupRole) {
                        finishCurrentTask();
                      } else {
                        completeIndividualActor(effectiveActors.length);
                      }
                    }}
                  >
                    Selesai & Tutup Mata
                  </button>
                </div>
              ) : isGroupRole ? (
                <div className="group-info-panel">
                  {currentTask.key === 'werewolves' && (
                    <>
                      <h3>Kawanan Werewolf Malam Ini:</h3>
                      <div className="ally-chips">
                        {effectiveActors.map((w) => (
                          <span key={w.id} className="ally-chip wolf">
                            🐺 {w.name}
                          </span>
                        ))}
                      </div>
                      {effectiveActors.length === 1 &&
                      rules.loneWolfCanPeekCenter &&
                      hasCenterCards ? (
                        <div className="lone-wolf-box">
                          <p>
                            Kamu adalah <strong>Lone Wolf (Sendirian)</strong>! Pilih 1 Kartu Tengah
                            untuk diintip:
                          </p>
                          <div className="center-cards-row">
                            {centerCards.map((c) => (
                              <button
                                key={c.index}
                                className="center-card-btn"
                                onClick={() => {
                                  sound.playTap();
                                  const r = ROLES[c.currentRole];
                                  addLog(
                                    effectiveActors[0].name,
                                    'on_werewolf',
                                    `Lone Wolf mengintip ${c.label} → ${r.emoji} ${r.name}`
                                  );
                                  setFeedbackMessage(`${c.label} adalah:\n${r.emoji} ${r.name}`);
                                }}
                              >
                                <span>🂠</span>
                                <small>{c.label}</small>
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <button
                          className="primary-btn full"
                          onClick={() => {
                            addLog(
                              effectiveActors.map((a) => a.name).join(', '),
                              'on_werewolf',
                              'Kawanan Werewolf bangun & memeriksa rekan'
                            );
                            finishCurrentTask();
                          }}
                        >
                          Selesai — Tutup Mata
                        </button>
                      )}
                    </>
                  )}

                  {currentTask.key === 'minion' && (
                    <>
                      <div className="multi-copy-notice">
                        🗡️ Minion: <strong>{effectiveActors.map((a) => a.name).join(', ')}</strong>
                      </div>
                      <h3>Tuan Werewolf yang Harus Kamu Lindungi:</h3>
                      {(() => {
                        const wolves = players.filter(
                          (p) =>
                            p.initialRole === 'on_werewolf' ||
                            p.initialRole === 'on_mystic_wolf' ||
                            p.doppelMimicRole === 'on_werewolf' ||
                            p.doppelMimicRole === 'on_mystic_wolf'
                        );
                        return wolves.length > 0 ? (
                          <div className="ally-chips">
                            {wolves.map((w) => (
                              <span key={w.id} className="ally-chip wolf">
                                🐺 {w.name}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="warning-banner">
                            ⚠️ Tidak ada pemain yang memegang Werewolf! Pastikan warga biasa
                            tereksekusi agar kamu menang!
                          </p>
                        );
                      })()}
                      <button
                        className="primary-btn full"
                        onClick={() => {
                          addLog(
                            effectiveActors.map((a) => a.name).join(', '),
                            'on_minion',
                            'Minion memeriksa identitas Werewolf'
                          );
                          finishCurrentTask();
                        }}
                      >
                        Mengerti — Tutup Mata
                      </button>
                    </>
                  )}

                  {currentTask.key === 'mason' && (
                    <>
                      <h3>Persaudaraan Mason Malam Ini:</h3>
                      <div className="ally-chips">
                        {effectiveActors.map((m) => (
                          <span key={m.id} className="ally-chip village">
                            ⚒️ {m.name}
                          </span>
                        ))}
                      </div>
                      <button
                        className="primary-btn full"
                        onClick={() => {
                          addLog(
                            effectiveActors.map((a) => a.name).join(', '),
                            'on_mason',
                            'Mason bangun dan memeriksa saudara Mason'
                          );
                          finishCurrentTask();
                        }}
                      >
                        Selesai — Tutup Mata
                      </button>
                    </>
                  )}
                </div>
              ) : activeActor ? (
                <>
                  <div className="multi-copy-notice">
                    🎭 Giliran: <strong>{activeActor.name}</strong> ({currentTask.title})
                  </div>
                  {currentTask.roleId === 'on_doppelganger' ? (
                    doppelSubRole ? (
                      executeSingleRoleAction(doppelSubRole, activeActor)
                    ) : (
                      <div className="night-action-box">
                        <p className="prompt-text">
                          Pilih 1 pemain untuk dilihat dan ditiru perannya:
                        </p>
                        <div className="target-grid">
                          {players
                            .filter((p) => p.id !== activeActor.id)
                            .map((p) => (
                              <button
                                key={p.id}
                                className="target-btn"
                                onClick={() => {
                                  sound.playTap();
                                  const copied = p.currentRole;
                                  const r = ROLES[copied];
                                  setPlayers((prev) =>
                                    prev.map((pl) =>
                                      pl.id === activeActor.id
                                        ? { ...pl, doppelMimicRole: copied }
                                        : pl
                                    )
                                  );
                                  addLog(
                                    activeActor.name,
                                    'on_doppelganger',
                                    `Meniru kartu milik ${p.name} → menjadi Doppel-${r.name}`
                                  );
                                  const immediateRoles: RoleId[] = [
                                    'on_seer',
                                    'on_apprentice_seer',
                                    'on_robber',
                                    'on_witch',
                                    'on_troublemaker',
                                    'on_drunk',
                                  ];
                                  if (immediateRoles.includes(copied)) {
                                    setDoppelSubRole(copied);
                                  } else {
                                    setFeedbackMessage(
                                      `Kamu meniru ${r.emoji} ${r.name}!\n${
                                        copied === 'on_werewolf' ||
                                        copied === 'on_mystic_wolf' ||
                                        copied === 'on_minion' ||
                                        copied === 'on_mason'
                                          ? 'Bangunlah nanti saat peran tersebut dipanggil!'
                                          : copied === 'on_insomniac'
                                          ? 'Kamu akan dipanggil di akhir malam untuk cek kartu!'
                                          : 'Kamu sekarang memiliki syarat menang peran ini.'
                                      }`
                                    );
                                  }
                                }}
                              >
                                {p.name}
                              </button>
                            ))}
                        </div>
                      </div>
                    )
                  ) : (
                    executeSingleRoleAction(currentTask.roleId, activeActor)
                  )}
                </>
              ) : null}
            </>
          )}
        </div>
      </div>
    );
  }

  const alivePlayers = players.filter((p) => p.alive);
  const deadPlayers = players.filter((p) => !p.alive);

  // ==========================================
  // FASE DISKUSI SIANG (BERULANG SAMPAI WEREWOLF HABIS / TANNER MATI)
  // ==========================================
  if (phase === 'day_discuss') {
    const mins = Math.floor(timeLeft / 60);
    const secs = timeLeft % 60;

    return (
      <div className="screen-container">
        <div className="day-header-card">
          <div className="day-top-row">
            <span className="phase-chip day">☀️ DISKUSI RONDE {roundNum}</span>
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
          <h3>🟢 Pemain Tersisa ({alivePlayers.length} Orang)</h3>
          <div className="player-badges-wrap">
            {alivePlayers.map((p) => (
              <span key={p.id} className="seat-chip alive">
                {p.name}
              </span>
            ))}
          </div>

          {deadPlayers.length > 0 && (
            <>
              <h4 className="sub-heading-dead">💀 Sudah Terbuka / Mati ({deadPlayers.length})</h4>
              <div className="player-badges-wrap">
                {deadPlayers.map((p) => {
                  const r = ROLES[getFinalEffectiveRole(p)];
                  return (
                    <span key={p.id} className="seat-chip dead">
                      {p.name} ({r.emoji} {r.shortName})
                    </span>
                  );
                })}
              </div>
            </>
          )}
        </section>

        <section className="panel-card">
          <h3>🃏 Daftar Peran dalam Permainan Ini</h3>
          {hasCenterCards && (
            <p className="muted-text">
              Ingat: {centerCards.length} kartu tersimpan tertutup di Tengah Meja!
            </p>
          )}
          <div className="active-deck-grid">
            {Object.entries(deckRoleCounts)
              .filter(([, cnt]) => cnt > 0)
              .map(([rid, cnt]) => {
                const r = ROLES[rid as RoleId];
                if (!r || r.mode !== 'one_night') return null;
                return (
                  <div key={rid} className="deck-pill" style={{ borderColor: `${r.color}66` }}>
                    <span>{r.emoji}</span>
                    <span>{r.shortName}</span>
                    <strong>×{cnt}</strong>
                  </div>
                );
              })}
          </div>
        </section>

        <div className="sticky-start-bar">
          <button
            className="start-game-btn danger"
            onClick={() => {
              sound.stopSpeech();
              sound.playTap();
              setTimerRunning(false);
              setConfirmCandidate(null);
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
  // FASE VOTING: TAP KARTU NAMA -> KONFIRMASI YA/TIDAK
  // ==========================================
  if (phase === 'voting') {
    return (
      <div className="screen-container">
        <section className="panel-card">
          <div className="panel-head">
            <div>
              <h2>🗳️ Voting Ronde {roundNum}: Tap Kartu Tersangka!</h2>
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
              const finalRole = ROLES[getFinalEffectiveRole(p)];
              if (!p.alive) {
                return (
                  <div key={p.id} className="player-vote-card eliminated">
                    <span className="pvc-num">#{idx + 1}</span>
                    <div className="pvc-emoji">{finalRole.emoji}</div>
                    <strong className="pvc-name">{p.name}</strong>
                    <span className="pvc-role-revealed" style={{ color: finalRole.color }}>
                      💀 {finalRole.shortName}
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

          {hasCenterCards && roundNum === 1 && (
            <button
              className="secondary-btn full"
              onClick={() => {
                sound.playTap();
                setConfirmNoWolfClaim(true);
              }}
            >
              🏳️ Sepakat Tidak Ada Werewolf di Pemain (Semua di Tengah)
            </button>
          )}
        </section>

        {/* MODAL KONFIRMASI: BENAR MAU BUNUH SI ANDI? YA / TIDAK */}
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
                  onClick={() => executeSelectedPlayer(confirmCandidate, 'vote')}
                >
                  <Skull size={17} />
                  <span>Ya, Bunuh!</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODAL KONFIRMASI TIDAK ADA WEREWOLF */}
        {confirmNoWolfClaim && (
          <div className="modal-backdrop center-modal" onClick={() => setConfirmNoWolfClaim(false)}>
            <div className="confirm-kill-dialog" onClick={(e) => e.stopPropagation()}>
              <div className="confirm-skull">🃏</div>
              <h3>Yakin Tidak Ada Werewolf?</h3>
              <p>
                Jika benar semua kartu Werewolf ada di Tengah Meja, Warga Desa menang. Tapi jika
                masih ada Werewolf di pemain, Werewolf langsung menang!
              </p>
              <div className="confirm-btn-row">
                <button className="secondary-btn" onClick={() => setConfirmNoWolfClaim(false)}>
                  Tidak, Batal
                </button>
                <button className="primary-btn" onClick={handleConfirmNoWolfInVillage}>
                  Ya, Yakin!
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==========================================
  // LAYAR SPILL PERAN KORBAN YANG BARU DIBUNUH
  // ==========================================
  if (phase === 'spill_role' && spilledPlayer) {
    const revealedRole = ROLES[getFinalEffectiveRole(spilledPlayer)];
    const evalResult = evaluateAfterSpill(spilledPlayer, players);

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
              : `⚖️ HASIL VOTING RONDE ${roundNum}`}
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
                ? '🪦 Tanner (Menang Bila Dibunuh!)'
                : '🧑‍🌾 Tim Warga Desa'}
            </span>
          </div>

          {evalResult.needsHunterShot ? (
            <>
              <div className="hunter-alert">
                🏹 <strong>{spilledPlayer.name}</strong> adalah <strong>Hunter</strong>! Sebelum
                gugur, ia berhak menembak 1 pemain lain!
              </div>
              <button
                className="start-game-btn danger"
                onClick={() => {
                  sound.playTap();
                  setConfirmCandidate(null);
                  setPhase('hunter_shot');
                }}
              >
                🎯 Pilih Target Tembakan Hunter
              </button>
            </>
          ) : evalResult.finished && evalResult.winner ? (
            <>
              <div className="spill-status-banner finish">{evalResult.winner.explanation}</div>
              <button
                className="start-game-btn"
                onClick={() => {
                  sound.playVictory();
                  setGameWinner(evalResult.winner!);
                  setPhase('results');
                }}
              >
                <Trophy size={20} />
                <span>LIHAT HASIL AKHIR PERMAINAN</span>
              </button>
            </>
          ) : (
            <>
              <div className="spill-status-banner continue">{evalResult.continueNotice}</div>
              <div className="post-peek-actions">
                <button
                  className="start-game-btn"
                  onClick={() => {
                    sound.playMorningBell();
                    setRoundNum((r) => r + 1);
                    setTimeLeft(rules.discussionMinutes * 60);
                    setTimerRunning(true);
                    setPhase('day_discuss');
                  }}
                >
                  <Sun size={19} />
                  <span>LANJUT DISKUSI BERIKUTNYA</span>
                </button>
                <button
                  className="secondary-btn full"
                  onClick={() => {
                    sound.playTap();
                    setRoundNum((r) => r + 1);
                    setPhase('voting');
                  }}
                >
                  🗳️ Langsung Pilih Kartu Voting Lagi
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  // ==========================================
  // FASE TEMBAKAN HUNTER (JIKA HUNTER DIVOTING MATI)
  // ==========================================
  if (phase === 'hunter_shot' && spilledPlayer) {
    return (
      <div className="screen-container">
        <section className="panel-card">
          <h2>🏹 Tembakan Terakhir {spilledPlayer.name} (Hunter)!</h2>
          <p className="muted-text">
            Tap 1 kartu pemain yang masih hidup untuk ikut ditembak mati bersama Hunter:
          </p>

          <div className="vote-cards-grid">
            {alivePlayers.map((p) => (
              <button
                key={p.id}
                className="player-vote-card alive"
                onClick={() => {
                  sound.playTap();
                  setConfirmCandidate(p);
                }}
              >
                <div className="pvc-mystery">🎯</div>
                <strong className="pvc-name">{p.name}</strong>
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
                  onClick={() => executeSelectedPlayer(confirmCandidate, 'hunter')}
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
  // LAYAR TAMAT / HASIL AKHIR & BUKA SEMUA KARTU
  // ==========================================
  const winningTeam = gameWinner?.team || 'village';

  return (
    <div className="screen-container">
      <div className="victory-banner">
        <Trophy size={38} className="trophy-ico" />
        <h2>{gameWinner?.title || 'PERMAINAN SELESAI!'}</h2>
        <p>{gameWinner?.explanation}</p>
      </div>

      <section className="panel-card">
        <h3>🪦 Urutan Pemain yang Dieksekusi</h3>
        {eliminatedHistory.length === 0 ? (
          <p className="safe-banner">Tidak ada pemain yang dieksekusi.</p>
        ) : (
          <div className="executed-list">
            {eliminatedHistory.map((item, idx) => {
              const r = ROLES[item.finalRole];
              return (
                <div key={idx} className="executed-chip">
                  <span>
                    #{idx + 1} 💀 <strong>{item.player.name}</strong> <small>({item.cause})</small>
                  </span>
                  <span>
                    {r.emoji} {r.name}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="panel-card">
        <h3>🔄 Buka Semua Kartu Pemain (Awal → Akhir)</h3>
        <div className="final-roles-table">
          {players.map((p) => {
            const initR = ROLES[p.initialRole];
            const finalRid = getFinalEffectiveRole(p);
            const finalR = ROLES[finalRid];
            const swapped = p.initialRole !== p.currentRole;
            const isWinner =
              (winningTeam === 'tanner' && finalRid === 'on_tanner' && !p.alive) ||
              (winningTeam === 'werewolf' && (isWolfRole(finalRid) || finalRid === 'on_minion')) ||
              (winningTeam === 'village' && finalR.team === 'village');

            return (
              <div key={p.id} className={`final-player-row ${isWinner ? 'winner' : ''}`}>
                <div className="fp-left">
                  <strong>
                    {p.name} {!p.alive ? '💀' : '🟢'}
                  </strong>
                  <small>{!p.alive ? 'Tereksekusi' : 'Masih Hidup'}</small>
                </div>
                <div className="fp-cards">
                  <span className="mini-card">
                    {initR.emoji} {initR.shortName}
                    {p.roleCopyIndex ? ` ${p.roleCopyIndex}` : ''}
                  </span>
                  <span className="arrow-swap">{swapped ? '🔀' : '→'}</span>
                  <span className="mini-card final" style={{ borderColor: finalR.color }}>
                    {finalR.emoji} {finalR.shortName}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {hasCenterCards && (
        <section className="panel-card">
          <h3>🃏 Isi Kartu Tengah (Awal → Akhir)</h3>
          <div className="center-reveal-grid">
            {centerCards.map((c) => {
              const rInit = ROLES[c.initialRole];
              const rFinal = ROLES[c.currentRole];
              return (
                <div key={c.index} className="center-reveal-card">
                  <small>{c.label}</small>
                  <strong>
                    {rFinal.emoji} {rFinal.name}
                  </strong>
                  {c.initialRole !== c.currentRole && (
                    <span className="was-tag">Awalnya: {rInit.shortName}</span>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="panel-card">
        <h3>📜 Kronologi Rahasia Malam Tadi</h3>
        {logs.length === 0 ? (
          <p className="muted-text">Tidak ada aksi malam yang dilakukan.</p>
        ) : (
          <ol className="night-log-list">
            {logs.map((l) => (
              <li key={l.step}>
                <strong>{l.actorName}</strong> ({ROLES[l.roleId].shortName}): {l.description}
              </li>
            ))}
          </ol>
        )}
      </section>

      <div className="end-actions-bar">
        <button className="primary-btn" onClick={onPlayAgain}>
          <Sparkles size={18} /> Main Lagi (Acak Kartu Baru)
        </button>
        <button className="secondary-btn" onClick={onBackToMenu}>
          <RotateCcw size={17} /> Ubah Pemain / Peran
        </button>
      </div>
    </div>
  );
};

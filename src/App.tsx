import { useEffect, useState } from 'react';
import type { CenterCard, CustomRules, GameMode, Player, RoleId } from './types/game';
import { DEFAULT_CUSTOM_RULES, ROLE_LIST_BY_MODE } from './data/roles';
import { SetupScreen } from './components/SetupScreen';
import { RulesModal } from './components/RulesModal';
import { RoleRevealPhase } from './components/RoleRevealPhase';
import { OneNightEngine } from './components/OneNightEngine';
import { ClassicEngine } from './components/ClassicEngine';
import { OpeningSplash } from './components/OpeningSplash';
import { sound } from './utils/audio';

type AppStage = 'setup' | 'reveal' | 'playing';

const STORAGE_KEY_PLAYERS = 'ww_nusantara_players_v2';
const STORAGE_KEY_RULES = 'ww_nusantara_rules_v2';
const STORAGE_KEY_ID_VOICE_MIGRATION = 'ww_default_id_voice_v1';

const DEFAULT_PLAYERS = ['Budi', 'Siti', 'Andi', 'Rina', 'Doni'];

const DEFAULT_ROLE_COUNTS: Record<string, number> = {
  // Default 1 Malam untuk 5 pemain (0 kartu tengah = 5 kartu, 100% sinkron!)
  on_werewolf: 1,
  on_seer: 1,
  on_robber: 1,
  on_troublemaker: 1,
  on_villager: 1,
  // Default Klasik untuk 5 pemain = 5 kartu
  cl_werewolf: 1,
  cl_seer: 1,
  cl_doctor: 1,
  cl_villager: 2,
};

const NUMBERED_ONE_NIGHT_ROLES: ReadonlySet<RoleId> = new Set<RoleId>([
  'on_doppelganger',
  'on_mystic_wolf',
  'on_seer',
  'on_apprentice_seer',
  'on_robber',
  'on_witch',
  'on_troublemaker',
  'on_drunk',
  'on_insomniac',
]);

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function balanceCountsForMode(
  prev: Record<string, number>,
  targetMode: GameMode,
  targetTotal: number
): Record<string, number> {
  const updated = { ...prev };
  const roles = ROLE_LIST_BY_MODE[targetMode];
  const villagerId: RoleId = targetMode === 'one_night' ? 'on_villager' : 'cl_villager';
  const mainWolfId: RoleId = targetMode === 'one_night' ? 'on_werewolf' : 'cl_werewolf';

  const currWolves =
    targetMode === 'one_night'
      ? (updated['on_werewolf'] || 0) + (updated['on_mystic_wolf'] || 0)
      : (updated['cl_werewolf'] || 0) + (updated['cl_wolf_cub'] || 0);

  if (currWolves === 0 && targetTotal >= 3) {
    updated[mainWolfId] = 1;
  }

  const sumNow = roles.reduce((s, r) => s + (updated[r.id] || 0), 0);
  const diff = targetTotal - sumNow;

  if (diff > 0) {
    updated[villagerId] = (updated[villagerId] || 0) + diff;
  } else if (diff < 0) {
    let toRemove = Math.abs(diff);
    const curVil = updated[villagerId] || 0;
    const takeVil = Math.min(curVil, toRemove);
    updated[villagerId] = curVil - takeVil;
    toRemove -= takeVil;

    if (toRemove > 0) {
      for (const r of [...roles].reverse()) {
        if (toRemove <= 0) break;
        if (r.id === mainWolfId && (updated[r.id] || 0) <= 1) continue;
        const avail = updated[r.id] || 0;
        const take = Math.min(avail, toRemove);
        updated[r.id] = avail - take;
        toRemove -= take;
      }
    }
  }

  return updated;
}

export function App() {
  const [showOpening, setShowOpening] = useState(true);
  const [mode, setMode] = useState<GameMode>('one_night');
  const [stage, setStage] = useState<AppStage>('setup');
  const [showRulesModal, setShowRulesModal] = useState(false);

  const [playerNames, setPlayerNames] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_PLAYERS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length >= 3) return parsed;
      }
    } catch {
      // ignore
    }
    return DEFAULT_PLAYERS;
  });

  const [rules, setRules] = useState<CustomRules>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_RULES);
      const migrated = localStorage.getItem(STORAGE_KEY_ID_VOICE_MIGRATION);
      if (saved) {
        const parsed = { ...DEFAULT_CUSTOM_RULES, ...JSON.parse(saved) };
        if (!migrated) {
          parsed.narratorLang = 'id';
          localStorage.setItem(STORAGE_KEY_ID_VOICE_MIGRATION, '1');
        }
        return parsed;
      }
      if (!migrated) {
        localStorage.setItem(STORAGE_KEY_ID_VOICE_MIGRATION, '1');
      }
    } catch {
      // ignore
    }
    return DEFAULT_CUSTOM_RULES;
  });

  const [roleCounts, setRoleCounts] = useState<Record<string, number>>(() => {
    let init = { ...DEFAULT_ROLE_COUNTS };
    init = balanceCountsForMode(init, 'one_night', playerNames.length + rules.centerCardCount);
    init = balanceCountsForMode(init, 'classic', playerNames.length);
    return init;
  });

  const [dealtPlayers, setDealtPlayers] = useState<Player[]>([]);
  const [dealtCenterCards, setDealtCenterCards] = useState<CenterCard[]>([]);

  // Otomatis sinkronkan jumlah peran setiap kali jumlah pemain, mode, atau jumlah kartu tengah berubah!
  useEffect(() => {
    if (!rules.autoSyncRoles) return;
    setRoleCounts((prev) => {
      let next = balanceCountsForMode(prev, 'one_night', playerNames.length + rules.centerCardCount);
      next = balanceCountsForMode(next, 'classic', playerNames.length);
      return next;
    });
  }, [playerNames.length, rules.centerCardCount, rules.autoSyncRoles, mode]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_PLAYERS, JSON.stringify(playerNames));
    } catch {
      // ignore
    }
  }, [playerNames]);

  useEffect(() => {
    sound.voiceEnabled = rules.narratorVoice;
    sound.voiceLang = rules.narratorLang;
    sound.sfxEnabled = rules.soundEffects;
    try {
      localStorage.setItem(STORAGE_KEY_RULES, JSON.stringify(rules));
    } catch {
      // ignore
    }
  }, [rules]);

  const dealNewGame = () => {
    sound.stopSpeech();
    sound.stopNightMasking();

    const pool: { roleId: RoleId; roleCopyIndex?: number; roleCopyTotal?: number }[] = [];
    ROLE_LIST_BY_MODE[mode].forEach((role) => {
      const cnt = roleCounts[role.id] || 0;
      const shouldNumber =
        mode === 'one_night' && cnt >= 2 && NUMBERED_ONE_NIGHT_ROLES.has(role.id);
      for (let i = 0; i < cnt; i++) {
        pool.push({
          roleId: role.id,
          roleCopyIndex: shouldNumber ? i + 1 : undefined,
          roleCopyTotal: shouldNumber ? cnt : undefined,
        });
      }
    });

    const shuffled = shuffleArray(pool);

    const newPlayers: Player[] = playerNames.map((name, idx) => {
      const assigned = shuffled[idx];
      return {
        id: `p_${idx}_${Date.now()}`,
        name: name.trim() || `Pemain ${idx + 1}`,
        initialRole: assigned.roleId,
        currentRole: assigned.roleId,
        roleCopyIndex: assigned.roleCopyIndex,
        roleCopyTotal: assigned.roleCopyTotal,
        alive: true,
      };
    });

    const centerLabels = ['Tengah Kiri', 'Tengah', 'Tengah Kanan', 'Tengah #4', 'Tengah #5'];
    const newCenters: CenterCard[] =
      mode === 'one_night' && rules.centerCardCount > 0
        ? shuffled.slice(playerNames.length).map((card, cIdx) => ({
            index: cIdx,
            label:
              rules.centerCardCount === 3
                ? centerLabels[cIdx]
                : `Kartu Tengah #${cIdx + 1}`,
            initialRole: card.roleId,
            currentRole: card.roleId,
            roleCopyIndex: card.roleCopyIndex,
            roleCopyTotal: card.roleCopyTotal,
          }))
        : [];

    setDealtPlayers(newPlayers);
    setDealtCenterCards(newCenters);
    setStage('reveal');
  };

  const abortToMenu = () => {
    sound.stopSpeech();
    sound.stopNightMasking();
    setStage('setup');
  };

  return (
    <div className="app-shell">
      {showOpening && <OpeningSplash onComplete={() => setShowOpening(false)} />}

      {stage === 'setup' && (
        <SetupScreen
          mode={mode}
          setMode={setMode}
          playerNames={playerNames}
          setPlayerNames={setPlayerNames}
          roleCounts={roleCounts}
          setRoleCounts={setRoleCounts}
          rules={rules}
          setRules={setRules}
          onOpenRules={() => setShowRulesModal(true)}
          onStartGame={dealNewGame}
        />
      )}

      {stage === 'reveal' && (
        <RoleRevealPhase
          mode={mode}
          players={dealtPlayers}
          centerCount={dealtCenterCards.length}
          onFinishReveal={() => setStage('playing')}
          onAbort={abortToMenu}
        />
      )}

      {stage === 'playing' && mode === 'one_night' && (
        <OneNightEngine
          initialPlayers={dealtPlayers}
          initialCenterCards={dealtCenterCards}
          deckRoleCounts={roleCounts}
          rules={rules}
          onOpenRules={() => setShowRulesModal(true)}
          onPlayAgain={dealNewGame}
          onBackToMenu={abortToMenu}
        />
      )}

      {stage === 'playing' && mode === 'classic' && (
        <ClassicEngine
          initialPlayers={dealtPlayers}
          deckRoleCounts={roleCounts}
          rules={rules}
          onOpenRules={() => setShowRulesModal(true)}
          onPlayAgain={dealNewGame}
          onBackToMenu={abortToMenu}
        />
      )}

      {showRulesModal && (
        <RulesModal initialMode={mode} onClose={() => setShowRulesModal(false)} />
      )}
    </div>
  );
}

export default App;

export type GameMode = 'one_night' | 'classic';

export type Team = 'village' | 'werewolf' | 'tanner' | 'lovers';

export type RoleId =
  // Mode 1 Malam (One Night Werewolf)
  | 'on_doppelganger'
  | 'on_werewolf'
  | 'on_mystic_wolf'
  | 'on_minion'
  | 'on_mason'
  | 'on_seer'
  | 'on_apprentice_seer'
  | 'on_robber'
  | 'on_witch'
  | 'on_troublemaker'
  | 'on_drunk'
  | 'on_insomniac'
  | 'on_hunter'
  | 'on_tanner'
  | 'on_villager'
  // Mode Klasik (Multi-Malam)
  | 'cl_cupid'
  | 'cl_werewolf'
  | 'cl_wolf_cub'
  | 'cl_sorcerer'
  | 'cl_doctor'
  | 'cl_seer'
  | 'cl_witch'
  | 'cl_hunter'
  | 'cl_mayor'
  | 'cl_lycan'
  | 'cl_tanner'
  | 'cl_villager';

export interface RoleDefinition {
  id: RoleId;
  mode: GameMode;
  name: string;
  shortName: string;
  emoji: string;
  team: 'village' | 'werewolf' | 'tanner';
  wakeOrder: number | null; // null = peran pasif (tidak bangun malam)
  firstNightOnly?: boolean;
  color: string;
  summary: string;
  fullRule: string;
  tips: string;
  wakeNarration: string;
  sleepNarration: string;
  wakeNarrationEn: string;
  sleepNarrationEn: string;
}

export interface Player {
  id: string;
  name: string;
  initialRole: RoleId;
  currentRole: RoleId;
  roleCopyIndex?: number; // 1, 2, ... bila ada 2+ kartu peran aksi yang sama di Mode 1 Malam
  roleCopyTotal?: number;
  doppelMimicRole?: RoleId; // khusus Doppelganger di 1 Malam
  alive: boolean;
  isLover?: boolean;
}

export interface CenterCard {
  index: number;
  label: string;
  initialRole: RoleId;
  currentRole: RoleId;
  roleCopyIndex?: number;
  roleCopyTotal?: number;
}

export interface CustomRules {
  // Umum & Audio
  narratorVoice: boolean;
  narratorLang: 'en' | 'id';
  autoSyncRoles: boolean; // Otomatis sinkronkan jumlah peran dengan jumlah pemain
  soundEffects: boolean;
  ambientMaskingSound: boolean;
  discussionMinutes: number;
  nightFakeWaitSeconds: number;
  votingMethod: 'group_input' | 'secret_pass';

  // Aturan Khusus Mode 1 Malam
  centerCardCount: number; // default 0 (1:1 sesuai jumlah pemain), bisa diubah ke 3 (ONUW) atau 0-5
  loneWolfCanPeekCenter: boolean;
  oneNightTieKillsAll: boolean;
  tannerBlocksVillageWin: boolean;

  // Aturan Khusus Mode Klasik
  doctorCanSelfHeal: boolean;
  doctorNoConsecutiveSame: boolean;
  revealRoleOnDeath: boolean;
  classicTieKillsAll: boolean;
}

export interface NightLogEntry {
  step: number;
  actorName: string;
  roleId: RoleId;
  description: string;
}

export interface PresetConfig {
  id: string;
  mode: GameMode;
  title: string;
  subtitle: string;
  minPlayers: number;
  recommendedPlayers: number;
  centerCards?: number;
  roles: Record<string, number>;
}

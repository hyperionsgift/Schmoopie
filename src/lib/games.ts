import type { Timestamp } from 'firebase/firestore';

export type CoupleGameType =
  | 'gin-rummy'
  | 'cribbage'
  | 'yahtzee'
  | 'euchre'
  | 'spades'
  | 'match';

export interface CoupleGameRound {
  id: string;
  p1: number;
  p2: number;
  label?: string;
  createdAt: string;
}

export interface YahtzeeScorecardData {
  ones?: number | null;
  twos?: number | null;
  threes?: number | null;
  fours?: number | null;
  fives?: number | null;
  sixes?: number | null;
  threeOfAKind?: number | null;
  fourOfAKind?: number | null;
  fullHouse?: number | null;
  smallStraight?: number | null;
  largeStraight?: number | null;
  yahtzee?: number | null;
  chance?: number | null;
  yahtzeeBonuses?: number;
}

export interface CoupleGameDoc {
  id: string;
  gameType: Exclude<CoupleGameType, 'gin-rummy'>;
  customTitle?: string; // Used for 'match' custom/board games (e.g., "Chess", "Scrabble")
  gameNumber: number;
  status: 'active' | 'completed';
  targetScore: number;
  lowScoreWins?: boolean; // e.g., Hearts
  player1Name: string;
  player2Name: string;
  rounds: CoupleGameRound[];
  yahtzeeP1?: YahtzeeScorecardData;
  yahtzeeP2?: YahtzeeScorecardData;
  player1Total: number;
  player2Total: number;
  winner: 'p1' | 'p2' | 'tie' | null;
  skunkType?: 'skunk' | 'double-skunk' | null; // Cribbage special badge
  notes?: string;
  userId: string;
  coupleId: string | null;
  visibleTo: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  completedAt?: Timestamp | null;
}

export interface GameCatalogMeta {
  type: CoupleGameType;
  name: string;
  href: string;
  tagline: string;
  defaultTarget: number;
  targetPresets: number[];
  badge: string;
  accent: string;
}

export const COUPLE_GAMES_CATALOG: GameCatalogMeta[] = [
  {
    type: 'gin-rummy',
    name: 'Gin Rummy',
    href: '/dashboard/games/gin-rummy',
    tagline: 'Play to 500 with live hand scoring & multi-page paper sheet AI scan.',
    defaultTarget: 500,
    targetPresets: [100, 250, 500, 1000],
    badge: 'AI Sheet Scan',
    accent: 'from-violet-500/20 to-purple-500/20 text-violet-400',
  },
  {
    type: 'cribbage',
    name: 'Cribbage',
    href: '/dashboard/games/cribbage',
    tagline: 'Visual 121-pt pegging track with Go, 15s, Runs & Skunk tracker.',
    defaultTarget: 121,
    targetPresets: [61, 121],
    badge: 'Peg Board',
    accent: 'from-amber-500/20 to-orange-500/20 text-amber-400',
  },
  {
    type: 'yahtzee',
    name: 'Yahtzee',
    href: '/dashboard/games/yahtzee',
    tagline: 'Full 13-category scorecard with auto +35 Upper Bonus & Yahtzee bonuses.',
    defaultTarget: 0,
    targetPresets: [],
    badge: '13-Box Card',
    accent: 'from-rose-500/20 to-pink-500/20 text-rose-400',
  },
  {
    type: 'euchre',
    name: 'Euchre',
    href: '/dashboard/games/euchre',
    tagline: 'First to 10 with 1-tap Made It (+1), March (+2), Euchre & Loner (+4).',
    defaultTarget: 10,
    targetPresets: [7, 10, 11, 15],
    badge: 'Loner +4',
    accent: 'from-emerald-500/20 to-teal-500/20 text-emerald-400',
  },
  {
    type: 'spades',
    name: 'Spades & Hearts',
    href: '/dashboard/games/spades',
    tagline: 'Bid & Nil scoring to 500, plus Low-Score-Wins mode for Hearts.',
    defaultTarget: 500,
    targetPresets: [100, 250, 500],
    badge: 'High / Low',
    accent: 'from-sky-500/20 to-indigo-500/20 text-sky-400',
  },
  {
    type: 'match',
    name: 'Board & Quick Games',
    href: '/dashboard/games/match',
    tagline: 'Track Chess, Scrabble, Pickleball, Mario Kart, Catan, Pool & more.',
    defaultTarget: 1,
    targetPresets: [],
    badge: 'Any Game',
    accent: 'from-fuchsia-500/20 to-rose-500/20 text-fuchsia-400',
  },
];

export const BOARD_GAME_PRESETS = [
  'Chess',
  'Scrabble',
  'Backgammon',
  'Pickleball',
  'Mario Kart',
  'Catan',
  'Ticket to Ride',
  'Pool / Billiards',
  'Darts',
  'Connect 4',
  'Wordle',
  'Bananagrams',
];

export interface YahtzeeTotals {
  upperSubtotal: number;
  upperBonus: number;
  lowerTotal: number;
  yahtzeeBonusPoints: number;
  grandTotal: number;
  filledCount: number;
}

const UPPER_KEYS: Array<keyof YahtzeeScorecardData> = [
  'ones',
  'twos',
  'threes',
  'fours',
  'fives',
  'sixes',
];

const LOWER_KEYS: Array<keyof YahtzeeScorecardData> = [
  'threeOfAKind',
  'fourOfAKind',
  'fullHouse',
  'smallStraight',
  'largeStraight',
  'yahtzee',
  'chance',
];

export function computeYahtzeeTotals(card?: YahtzeeScorecardData | null): YahtzeeTotals {
  const c = card || {};
  let upperSubtotal = 0;
  let lowerTotal = 0;
  let filledCount = 0;

  for (const k of UPPER_KEYS) {
    const val = c[k];
    if (typeof val === 'number') {
      upperSubtotal += val;
      filledCount++;
    }
  }
  for (const k of LOWER_KEYS) {
    const val = c[k];
    if (typeof val === 'number') {
      lowerTotal += val;
      filledCount++;
    }
  }

  const upperBonus = upperSubtotal >= 63 ? 35 : 0;
  const yahtzeeBonusPoints = (c.yahtzeeBonuses || 0) * 100;
  const grandTotal = upperSubtotal + upperBonus + lowerTotal + yahtzeeBonusPoints;

  return {
    upperSubtotal,
    upperBonus,
    lowerTotal,
    yahtzeeBonusPoints,
    grandTotal,
    filledCount,
  };
}

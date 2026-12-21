import type { Timestamp } from 'firebase/firestore';

export interface RummyRound {
  id: string;
  p1: number;
  p2: number;
  wentOut?: 'p1' | 'p2' | null;
  note?: string;
  createdAt: string;
}

export interface RummyGame {
  id: string;
  gameNumber: number;
  status: 'active' | 'completed';
  targetScore: number;
  player1Name: string;
  player2Name: string;
  rounds: RummyRound[];
  player1Total: number;
  player2Total: number;
  winner: 'p1' | 'p2' | 'tie' | null;
  importedFromPhoto?: boolean;
  notes?: string;
  userId: string;
  coupleId: string | null;
  visibleTo: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  completedAt?: Timestamp | null;
}

export interface RummySeries {
  id: string;
  player1Name: string;
  player2Name: string;
  targetScore: number;
  legacyPlayer1Wins: number;
  legacyPlayer2Wins: number;
  userId: string;
  coupleId: string | null;
  visibleTo: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export function computeRummyTotals(rounds: Array<{ p1: number; p2: number }>): {
  p1Total: number;
  p2Total: number;
} {
  let p1Total = 0;
  let p2Total = 0;
  for (const r of rounds) {
    p1Total += Number(r.p1) || 0;
    p2Total += Number(r.p2) || 0;
  }
  return { p1Total, p2Total };
}

/**
 * Standard 500 Rummy win condition:
 * When either player reaches or exceeds `targetScore`, the player with the higher total wins.
 */
export function determineRummyWinner(
  p1Total: number,
  p2Total: number,
  targetScore: number
): 'p1' | 'p2' | 'tie' | null {
  if (p1Total < targetScore && p2Total < targetScore) return null;
  if (p1Total > p2Total) return 'p1';
  if (p2Total > p1Total) return 'p2';
  return 'tie';
}

export function generateRoundId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `rnd-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Compresses an uploaded score-sheet image client-side so multi-page photo scans
 * stay crisp and legible while fitting comfortably inside Server Action payload limits.
 */
export async function compressScoreSheetImage(
  file: File,
  maxWidth = 1400,
  quality = 0.84
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new window.Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const targetW = Math.round(img.width * scale);
        const targetH = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export interface OpeningEntry {
  moves: string;
  name: string;
  eco: string;
  idea: string;
}

/**
 * Curated ECO opening database matched against the exact SAN move prefix.
 */
export const OPENING_BOOK: OpeningEntry[] = [
  { moves: 'e4', name: "King's Pawn Opening", eco: 'B00', idea: 'Claims central space and opens lines for the queen and bishop.' },
  { moves: 'd4', name: "Queen's Pawn Opening", eco: 'D00', idea: 'Stakes a solid claim in the center protected by the queen.' },
  { moves: 'c4', name: 'English Opening', eco: 'A10', idea: 'Controls d5 from the flank and keeps central flexibility.' },
  { moves: 'Nf3', name: 'Réti Opening', eco: 'A04', idea: 'Develops a knight flexibly while fighting for e5 and d4.' },
  { moves: 'e4 e5', name: 'Open Game', eco: 'C20', idea: 'Both sides contest the center symmetrically.' },
  { moves: 'e4 c5', name: 'Sicilian Defense', eco: 'B20', idea: 'Fights asymmetrically for d4 with sharp counterplay.' },
  { moves: 'e4 e6', name: 'French Defense', eco: 'C00', idea: 'Prepares to challenge the center with d5.' },
  { moves: 'e4 c6', name: 'Caro-Kann Defense', eco: 'B10', idea: 'Solidly prepares d5 while keeping the light-squared bishop free.' },
  { moves: 'e4 d5', name: 'Scandinavian Defense', eco: 'B01', idea: 'Immediately challenges White\'s central e4 pawn.' },
  { moves: 'e4 d6', name: 'Pirc Defense', eco: 'B07', idea: 'Invites White to build a center before striking back.' },
  { moves: 'e4 g6', name: 'Modern Defense', eco: 'B06', idea: 'Fianchettoes the bishop to pressure the long diagonal.' },
  { moves: 'e4 e5 Nf3', name: "King's Knight Opening", eco: 'C40', idea: 'Develops a knight with tempo against the e5 pawn.' },
  { moves: 'e4 e5 Nf3 Nc6', name: 'Open Game · Classical', eco: 'C44', idea: 'Defends e5 cleanly while developing a piece.' },
  { moves: 'e4 e5 Nf3 Nf6', name: 'Petrov Defense', eco: 'C42', idea: 'Counter-attacks e4 immediately for active equality.' },
  { moves: 'e4 e5 Nf3 Nc6 Bc4', name: 'Italian Game', eco: 'C50', idea: 'Aims the bishop at the vulnerable f7 square and prepares castling.' },
  { moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5', name: 'Giuoco Piano', eco: 'C50', idea: 'Classical development fighting smoothly for central squares.' },
  { moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6', name: 'Two Knights Defense', eco: 'C55', idea: 'Actively pressures e4 instead of passively defending.' },
  { moves: 'e4 e5 Nf3 Nc6 Bb5', name: 'Ruy Lopez (Spanish Game)', eco: 'C60', idea: 'Pressures the knight defending e5, targeting long-term central control.' },
  { moves: 'e4 e5 Nf3 Nc6 Bb5 a6', name: 'Ruy Lopez · Morphy Defense', eco: 'C70', idea: 'Asks the bishop immediately whether it will trade or retreat.' },
  { moves: 'e4 e5 Nf3 Nc6 d4', name: 'Scotch Game', eco: 'C45', idea: 'Strikes the center immediately to open lines for the pieces.' },
  { moves: 'e4 e5 Nf3 Nc6 Nc3', name: 'Three Knights Opening', eco: 'C46', idea: 'Sound development keeping the bishop options flexible.' },
  { moves: 'e4 e5 Nf3 Nc6 Nc3 Nf6', name: 'Four Knights Game', eco: 'C47', idea: 'Classical knights-before-bishops symmetry.' },
  { moves: 'e4 e5 Bc4', name: "Bishop's Opening", eco: 'C23', idea: 'Targets f7 quickly while leaving the f-pawn unblocked.' },
  { moves: 'e4 e5 f4', name: "King's Gambit", eco: 'C30', idea: 'Offers a pawn to deflect Black\'s center and open the f-file.' },
  { moves: 'e4 c5 Nf3', name: 'Sicilian · Open Line', eco: 'B27', idea: 'Prepares d4 to challenge the Sicilian structure.' },
  { moves: 'e4 c5 Nf3 d6', name: 'Sicilian · Najdorf Setup', eco: 'B50', idea: 'Prevents Nb5 and prepares Nf6.' },
  { moves: 'e4 c5 Nf3 Nc6', name: 'Sicilian · Classical Setup', eco: 'B30', idea: 'Controls d4 and develops rapidly.' },
  { moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4', name: 'Open Sicilian', eco: 'B54', idea: 'Wins space and piece activity in exchange for a half-open c-file.' },
  { moves: 'e4 e6 d4 d5', name: 'French Defense · Main Line', eco: 'C00', idea: 'Classic pawn-chain battle in the center.' },
  { moves: 'e4 c6 d4 d5', name: 'Caro-Kann · Main Line', eco: 'B12', idea: 'Contests the center with solid pawn backing.' },
  { moves: 'd4 d5', name: 'Closed Game', eco: 'D00', idea: 'Both sides clamp down firmly on the center.' },
  { moves: 'd4 d5 c4', name: "Queen's Gambit", eco: 'D06', idea: 'Challenges d5 with a wing pawn to seize central space.' },
  { moves: 'd4 d5 c4 e6', name: "Queen's Gambit Declined", eco: 'D30', idea: 'Reinforces d5 solidly with the e-pawn.' },
  { moves: 'd4 d5 c4 c6', name: 'Slav Defense', eco: 'D10', idea: 'Supports d5 without blocking the c8-bishop.' },
  { moves: 'd4 d5 c4 dxc4', name: "Queen's Gambit Accepted", eco: 'D20', idea: 'Accepts the pawn temporarily aiming for dynamic piece play.' },
  { moves: 'd4 d5 Bf4', name: 'London System', eco: 'D02', idea: 'Reliable pyramid structure with active bishop development.' },
  { moves: 'd4 Nf6', name: 'Indian Defense', eco: 'A45', idea: 'Prevents e4 immediately and stays structurally flexible.' },
  { moves: 'd4 Nf6 c4 g6', name: "King's Indian Setup", eco: 'E60', idea: 'Fianchettoes the bishop to strike the center later.' },
  { moves: 'd4 Nf6 c4 e6', name: 'Nimzo/Queen\'s Indian Setup', eco: 'E00', idea: 'Controls e4 with both knight and pawn.' },
  { moves: 'd4 Nf6 c4 e6 Nc3 Bb4', name: 'Nimzo-Indian Defense', eco: 'E20', idea: 'Pins the c3-knight to fight fiercely for e4.' },
];

const OPENING_MAP = new Map<string, OpeningEntry>(
  OPENING_BOOK.map((entry) => [entry.moves, entry])
);

export function lookupOpening(sanHistory: string[]): OpeningEntry | null {
  if (sanHistory.length === 0 || sanHistory.length > 10) return null;
  const key = sanHistory.join(' ');
  return OPENING_MAP.get(key) ?? null;
}

export function getBookReplies(sanHistory: string[]): string[] {
  const prefix = sanHistory.length > 0 ? sanHistory.join(' ') + ' ' : '';
  const targetLen = sanHistory.length + 1;
  const replies: string[] = [];
  for (const entry of OPENING_BOOK) {
    const parts = entry.moves.split(' ');
    if (parts.length === targetLen && entry.moves.startsWith(prefix)) {
      replies.push(parts[targetLen - 1]);
    }
  }
  return Array.from(new Set(replies));
}

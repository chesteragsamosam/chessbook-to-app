"use client";

import { Chess, type Square } from "chess.js";
import { useMemo, useState, type CSSProperties } from "react";
import {
  Chessboard, defaultArrowOptions, type Arrow, type ChessboardOptions, type PieceDropHandlerArgs, type PieceHandlerArgs,
  type SquareHandlerArgs,
} from "react-chessboard";
import { BRAND, withAlpha } from "./brand";
import { useReducedMotion } from "./motion";

export type { Arrow };

type Props = {
  id: string;
  fen: string;
  orientation: "white" | "black";
  /** Called with a legal move in UCI; return false to make the piece go back. */
  onMove?: (uci: string) => boolean | void;
  /** Which side may move pieces; defaults to the side to move. Pass "none" to lock the board. */
  movable?: "w" | "b" | "none";
  arrows?: Arrow[];
  lastMove?: string | null;
  squareStyles?: Record<string, CSSProperties>;
};

/** Arrow colors: my moves in Trust Blue, the opponent's in navy. */
export const ARROW_MINE = BRAND.accent;
export const ARROW_THEIRS = BRAND.ink;

const LAST_MOVE: CSSProperties = { background: withAlpha(BRAND.accent, 0.28) };
const SELECTED: CSSProperties = { background: withAlpha(BRAND.accent, 0.5) };
const TARGET: CSSProperties = { background: `radial-gradient(circle, ${withAlpha(BRAND.ink, 0.38)} 22%, transparent 24%)` };
const CAPTURE: CSSProperties = { background: `radial-gradient(circle, transparent 58%, ${withAlpha(BRAND.ink, 0.38)} 60%)` };

const ARROWS = {
  ...defaultArrowOptions,
  // Arrows drawn by hand: plain, with Shift, Ctrl, Alt, Meta.
  colors: { default: BRAND.accent, shift: BRAND.ink, ctrl: BRAND.mute, alt: BRAND.navy3, meta: BRAND.dim },
  color: BRAND.accent,
  secondaryColor: BRAND.ink,
  tertiaryColor: BRAND.mute,
};

/** How every board in the app looks: brand squares, readable coordinates, brand arrows. */
export const BOARD_LOOK = {
  boardStyle: { borderRadius: "0.75rem", overflow: "hidden" },
  arrowOptions: ARROWS,
  darkSquareStyle: { backgroundColor: BRAND.hazeDim },
  lightSquareStyle: { backgroundColor: BRAND.cloud },
  // Small text: ink on the dark squares and dim on the light ones keep AA contrast.
  darkSquareNotationStyle: { color: BRAND.ink, fontWeight: 600 },
  lightSquareNotationStyle: { color: BRAND.dim, fontWeight: 600 },
  dropSquareStyle: { boxShadow: `inset 0 0 0 3px ${BRAND.accent}` },
} satisfies Partial<ChessboardOptions>;

/** A chessboard that only produces legal moves, by drag-and-drop or by clicking two squares. */
export function Board({ id, fen, orientation, onMove, movable, arrows, lastMove, squareStyles }: Props) {
  const chess = useMemo(() => new Chess(fen), [fen]);
  const reducedMotion = useReducedMotion();
  const turn = chess.turn();
  const canMove = !!onMove && movable !== "none" && (movable === undefined || movable === turn);
  // A selection only belongs to the position it was made in.
  const [selection, setSelection] = useState<{ fen: string; square: string } | null>(null);
  const selected = selection?.fen === fen ? selection.square : null;

  const targets = useMemo(
    () => (selected ? chess.moves({ square: selected as Square, verbose: true }) : []),
    [chess, selected],
  );

  function tryMove(from: string, to: string): boolean {
    const legal = chess.moves({ square: from as Square, verbose: true }).filter((m) => m.to === to);
    if (!legal.length) return false;
    // Promotions go to a queen; underpromotion can be added from the PGN.
    const m = legal.find((x) => !x.promotion || x.promotion === "q") ?? legal[0];
    return onMove?.(`${from}${to}${m.promotion ?? ""}`) !== false;
  }

  const styles: Record<string, CSSProperties> = {};
  if (lastMove) {
    styles[lastMove.slice(0, 2)] = LAST_MOVE;
    styles[lastMove.slice(2, 4)] = LAST_MOVE;
  }
  if (selected) {
    styles[selected] = SELECTED;
    for (const m of targets) styles[m.to] = m.captured ? CAPTURE : TARGET;
  }
  Object.assign(styles, squareStyles);

  // react-chessboard sizes itself at height 100%; a square box keeps it square in any layout.
  return (
    <div className="aspect-square w-full">
      <Chessboard
        options={{
          ...BOARD_LOOK,
          id,
          position: fen,
          boardOrientation: orientation,
          squareStyles: styles,
          arrows: arrows ?? [],
          allowDrawingArrows: true,
          showAnimations: !reducedMotion,
          animationDurationInMs: 200,
          canDragPiece: ({ piece }: PieceHandlerArgs) => canMove && piece.pieceType[0] === turn,
          onPieceDrop: ({ sourceSquare, targetSquare }: PieceDropHandlerArgs) => {
            setSelection(null);
            if (!canMove || !targetSquare) return false;
            return tryMove(sourceSquare, targetSquare);
          },
          onSquareClick: ({ square, piece }: SquareHandlerArgs) => {
            if (!canMove) return;
            if (selected && targets.some((m) => m.to === square)) {
              setSelection(null);
              tryMove(selected, square);
              return;
            }
            setSelection(piece && piece.pieceType[0] === turn && square !== selected ? { fen, square } : null);
          },
        }}
      />
    </div>
  );
}

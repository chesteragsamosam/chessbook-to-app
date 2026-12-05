"use client";

import { Chessboard, type PieceDropHandlerArgs, type PositionDataType, type SquareHandlerArgs } from "react-chessboard";
import { applyTool, movePiece, type Placement, type Tool } from "@/lib/endgame/setup";
import { BOARD_LOOK } from "./Board";

type Props = {
  id: string;
  placement: Placement;
  orientation: "white" | "black";
  /** What a click on a square does; null: clicks do nothing (pieces can still be dragged). */
  tool: Tool | null;
  onChange: (next: Placement) => void;
};

/**
 * A board for setting up a position: any piece can go anywhere. Click a square to apply the tool, drag
 * a piece to move it, drag it off the board (or right-click it) to take it away.
 */
export function SetupBoard({ id, placement, orientation, tool, onChange }: Props) {
  const position: PositionDataType = Object.fromEntries(Object.entries(placement).map(([sq, p]) => [sq, { pieceType: p }]));
  return (
    <div className="aspect-square w-full">
      <Chessboard
        options={{
          ...BOARD_LOOK,
          id,
          position,
          boardOrientation: orientation,
          showAnimations: false,
          allowDragOffBoard: true,
          allowDrawingArrows: false,
          canDragPiece: () => true,
          onPieceDrop: ({ sourceSquare, targetSquare }: PieceDropHandlerArgs) => {
            onChange(movePiece(placement, sourceSquare, targetSquare));
            return true;
          },
          onSquareClick: ({ square }: SquareHandlerArgs) => {
            if (tool) onChange(applyTool(placement, square, tool));
          },
          onSquareRightClick: ({ square }: SquareHandlerArgs) => onChange(applyTool(placement, square, "erase")),
        }}
      />
    </div>
  );
}

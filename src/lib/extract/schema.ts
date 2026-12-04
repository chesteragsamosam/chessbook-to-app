import { z } from "zod";

export const DiagramSchema = z.object({
  number: z.number().int().nullable().describe("Printed exercise/diagram number, or null if none"),
  caption: z.string().nullable().describe('Text printed with the diagram, e.g. "White to play" or a game reference'),
  sideToMove: z.enum(["w", "b"]).nullable().describe("Side to move if the page states or marks it, else null"),
  board: z
    .array(z.string())
    .describe(
      'Exactly 8 strings, rank 8 first. Each string is exactly 8 characters for files a–h: ' +
        'K Q R B N P for White, k q r b n p for Black, "." for an empty square.',
    ),
  bbox: z
    .object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() })
    .describe("Diagram bounding box on the page, normalized to 0–1000 from the top-left corner"),
  orientation: z
    .enum(["white_bottom", "black_bottom"])
    .describe("Which side is at the bottom of the printed diagram (board must still be written rank 8 first)"),
});

export const SolutionSchema = z.object({
  number: z.number().int().describe("Exercise number this solution belongs to"),
  source: z.string().nullable().describe('Game reference line, e.g. "Carlsen – Anand, Chennai 2013", or null'),
  text: z.string().describe("The full solution text exactly as printed, including variations and comments"),
  mainLine: z
    .array(z.string())
    .describe(
      "Only the main-line moves in SAN, one move per element, no move numbers, " +
        "English piece letters (K Q R B N), castling as O-O / O-O-O. Exclude variations in parentheses.",
    ),
});

export const PageExtractionSchema = z.object({
  pageKind: z
    .enum(["exercises", "solutions", "games", "prose", "mixed", "front_matter", "index", "blank"])
    .describe("What this page mostly contains"),
  section: z.string().nullable().describe('Section heading in effect on this page, e.g. "Easy Exercises", or null'),
  printedPageNumber: z.string().nullable().describe("The page number printed on the page itself, if visible"),
  diagrams: z.array(DiagramSchema),
  solutions: z.array(SolutionSchema),
  notes: z
    .string()
    .nullable()
    .describe("Anything you were unsure about (blurry squares, cut-off text), or null"),
});

export type PageExtraction = z.infer<typeof PageExtractionSchema>;
export type DiagramExtraction = z.infer<typeof DiagramSchema>;
export type SolutionExtraction = z.infer<typeof SolutionSchema>;

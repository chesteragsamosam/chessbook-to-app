import { readFileSync } from "node:fs";
import * as mupdf from "mupdf";

export type RenderedPage = {
  pageNumber: number;
  png: Uint8Array;
  text: string;
  kind: "text" | "scanned";
};

/** Pages with fewer extractable characters than this are treated as scans. */
const MIN_TEXT_CHARS = 40;

export function openPdf(path: string) {
  return mupdf.Document.openDocument(readFileSync(path), "application/pdf");
}

/**
 * Render one page (1-based) to PNG and pull its text layer.
 * 200 DPI keeps diagram squares and small notation legible for the vision model
 * while staying well under the API's image size limits.
 */
export function renderPage(doc: mupdf.Document, pageNumber: number, dpi = 200): RenderedPage {
  // mupdf objects live on the WASM heap and are not garbage-collected:
  // every page, pixmap and text page must be destroyed or a long book exhausts memory.
  const page = doc.loadPage(pageNumber - 1);
  let pixmap: mupdf.Pixmap | undefined;
  let stext: mupdf.StructuredText | undefined;
  try {
    const scale = dpi / 72;
    pixmap = page.toPixmap(mupdf.Matrix.scale(scale, scale), mupdf.ColorSpace.DeviceRGB, false, true);
    const png = pixmap.asPNG().slice(); // copy out of the WASM heap
    stext = page.toStructuredText("preserve-whitespace");
    const text = stext.asText().trim();
    return {
      pageNumber,
      png,
      text,
      kind: text.replace(/\s/g, "").length >= MIN_TEXT_CHARS ? "text" : "scanned",
    };
  } finally {
    stext?.destroy();
    pixmap?.destroy();
    page.destroy();
  }
}

export function metadata(doc: mupdf.Document) {
  return {
    pageCount: doc.countPages(),
    title: doc.getMetaData("info:Title") || null,
    author: doc.getMetaData("info:Author") || null,
  };
}

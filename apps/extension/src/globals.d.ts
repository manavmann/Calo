// Fixed when the extension is built (see build.ts), so a build only ever talks
// to one Calo and one Canvas.

/** Where Calo's API and web app are, e.g. "https://calo.example". */
declare const CALO_ORIGIN: string;
/** Canvas, "https://canvas.sfu.ca" in every build but the end-to-end test's. */
declare const CANVAS_ORIGIN: string;

/**
 * The named numbers of the pixel proof.
 *
 * Every one of these is a promise the workbench makes to the user in words:
 * how sure a read-back word has to be before it refuses an export, how much
 * of the page beside a box answers as the control, how long a page's proof
 * may take before it names itself inconclusive. They stand in one file so
 * the test that holds the promises and the code that keeps them read the
 * same numbers.
 */

/**
 * A word read back over this confidence is believed.
 *
 * OCR is not truth; a box whose pixels carry no readable word can still make
 * the engine murmur. Below this floor the murmur is not believed, above it
 * the export is refused — an export that keeps a word is worse than an
 * export that is refused.
 */
export const CONFIDENCE_FLOOR = 62;

/**
 * The control band beside each box, in points of the page.
 *
 * The band is read with the same engine that reads the boxes: a band that
 * still reads the words beside the box proves the machine alive and the
 * crop in the right place. A page whose every band reads nothing gets one
 * wider look before the proof decides.
 */
export const CONTROL_BAND_PT = 16;

/**
 * How long one page's proof may take, in milliseconds.
 *
 * A page whose proof overruns this is named inconclusive and the export is
 * refused — never waved through (AT-V06, AT-V08).
 */
export const PROOF_PAGE_BUDGET_MS = 20_000;

/**
 * How long starting the engine may take, in milliseconds.
 *
 * The first page of an export pays this once; the later pages reuse the
 * engine that is already warm.
 */
export const ENGINE_START_BUDGET_MS = 30_000;

/**
 * The proof assets of the tree may weigh this much, in bytes.
 *
 * The worker, the two WebAssembly cores and the language data of two tongues
 * travel with the workbench. The budget keeps the proof assets from quietly
 * doubling: the test of the tree reads this number, and a change that grows
 * past it has to be argued in the specification, not slipped into a commit.
 */
export const PROOF_ASSET_BUDGET_BYTES = 15_000_000;

/** The languages the proof reads, in the order the engine loads them. */
export const PROOF_LANGUAGES = ['eng', 'deu'] as const;

/**
 * The band inside the edge of a baked box the second render does not sample,
 * in points.
 *
 * The interior of a fill is the black the export wrote; the rim of it is
 * where a JPEG blends the ink with the paper beside it, and where the edges
 * of a vector fill are drawn one pixel at a time. The verify samples the
 * interior and leaves the rim alone (O5).
 */
export const BAKE_EDGE_BAND_PT = 8;

/**
 * How far apart the samples of one box stand, in points.
 *
 * A grid, not a sweep: a fill that is black at every grid point is black at
 * enough of its interior that no word can hide between the points and stay
 * readable.
 */
export const BAKE_SAMPLE_STEP_PT = 6;

/** How far a channel of a JPEG interior may sit from black, 0..255. */
export const BAKE_TOLERANCE_JPEG = 40;

/** How far a channel of an exact (PNG or vector) interior may sit from black. */
export const BAKE_TOLERANCE_EXACT = 4;

/**
 * How dark a pixel over the centre of a stroke has to read, per channel.
 *
 * A stroke is thin — its ink is a line, not a fill — so it is not held to the
 * interior tolerance; it is held to darker than any paper, ringing included.
 */
export const STROKE_MAX_CHANNEL = 120;

/** The stride over the points of a stroke the second render samples. */
export const STROKE_SAMPLE_STRIDE = 3;

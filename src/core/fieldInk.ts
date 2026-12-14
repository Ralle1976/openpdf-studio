/**
 * The ink a field draws its value with (§4.13).
 *
 * The default appearance of a field names the colour its value is drawn
 * with, behind the face and the size (`/Helv 12 Tf 1 0 0 rg`). The workbench
 * reads the colour, paints the typed value with it on the page and writes it
 * back into the appearances, the looks and the bake of an export, so the
 * file keeps the colour the reader showed. A grey speaks one number, a
 * colour three, a printing colour four — the printing colour is turned the
 * way ink turns into light. An appearance that names its colour in a space
 * of its own (`cs`, `scn`) names nothing here: the value stays black, the
 * way every value was drawn before colours were read.
 */

/** The colour a value is drawn with, in red, green and blue in 0..1. */
export type FieldInk = { r: number; g: number; b: number };

/** The ink of black, the colour a field that names none is drawn with. */
export const BLACK_INK: FieldInk = { r: 0, g: 0, b: 0 };

/** The colour operators an appearance speaks, with the numbers before them. */
const SPOKEN = /((?:\d*\.?\d+\s+){0,3})(\d*\.?\d+)\s+(rg|g|k)(?![a-zA-Z])/g;

/** How many numbers each colour operator takes. */
const OPERANDS: Record<string, number> = { rg: 3, g: 1, k: 4 };

/**
 * The colour a default appearance draws its value with.
 *
 * An appearance may speak a colour more than once — the one it spoke last
 * is the one the value is drawn with. An operator that takes another count
 * of numbers than its kind asks for is a colour badly spoken, and names
 * nothing.
 */
export function inkOfAppearance(appearance: string | undefined | null): FieldInk | undefined {
  if (!appearance) return undefined;
  let spoken: RegExpExecArray | null = null;
  for (const match of appearance.matchAll(SPOKEN)) spoken = match;
  if (!spoken) return undefined;
  const numbers = `${spoken[1] ?? ''}${spoken[2] ?? ''}`
    .trim()
    .split(/\s+/)
    .map(Number);
  if (numbers.length !== OPERANDS[String(spoken[3])]) return undefined;
  return inkOfComponents(numbers);
}

/**
 * The colour a list of components names: a grey speaks one, a colour three,
 * a printing colour four, turned the way ink turns into light. A list of
 * another length, or one that carries a number that is not a number, names
 * nothing.
 */
export function inkOfComponents(numbers: number[]): FieldInk | undefined {
  if (numbers.some((component) => !Number.isFinite(component))) return undefined;
  if (numbers.length === 1) {
    const grey = numbers[0]!;
    return { r: grey, g: grey, b: grey };
  }
  if (numbers.length === 3) return { r: numbers[0]!, g: numbers[1]!, b: numbers[2]! };
  if (numbers.length === 4) {
    const [cyan, magenta, yellow, black] = numbers;
    return {
      r: (1 - cyan!) * (1 - black!),
      g: (1 - magenta!) * (1 - black!),
      b: (1 - yellow!) * (1 - black!),
    };
  }
  return undefined;
}

/** The colour for the page, as the screen paints it. */
export function inkCss(ink: FieldInk): string {
  return `rgb(${channel(ink.r)}, ${channel(ink.g)}, ${channel(ink.b)})`;
}

/** The colour for the content stream of a page, cut to what a colour may say. */
export function inkNumbers(ink: FieldInk): [number, number, number] {
  const cut = (value: number) => Number(Math.min(1, Math.max(0, value)).toFixed(4));
  return [cut(ink.r), cut(ink.g), cut(ink.b)];
}

/** A share of a colour, as the screen paints it: a share of 255. */
function channel(value: number): number {
  return Math.round(Math.min(1, Math.max(0, value)) * 255);
}

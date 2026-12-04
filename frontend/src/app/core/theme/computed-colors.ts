/**
 * What `generated-colors.ts` must hold (stage 376): the colours that depend on constants only, computed
 * by the colour engine. `npm run colors` writes them down, `generated-colors.spec.ts` fails when they
 * differ. The app itself never imports this module — it would bring the colour library with it.
 */
import { CONTRASTS, SCHEMES } from './appearance';
import { colorScheme, computeLabelRoles } from './color-engine';
import { SchemeRoles, auraPalette } from './color-scheme';
import type { LabelColor, LabelRoles } from './label-colors';

/**
 * The reference colours of the labels, set in HCT (hue / chroma / tone in the comments): fourteen hues
 * about 25° apart, chroma 36–72 — a fifth softer than the Tailwind 500 they replaced (stage 488) — and
 * tones 34–87 that part the neighbours the softer chroma brings closer (indigo, brown dark; teal, yellow
 * light). `label-colors.spec.ts` keeps the containers apart.
 */
const LABEL_REFERENCES: Readonly<Record<LabelColor, string>> = {
  RED: '#cd4036', // 25 / 72 / 48
  ORANGE: '#ef7b3d', // 44 / 58 / 64
  AMBER: '#fea945', // 66 / 50 / 76
  YELLOW: '#f6d95d', // 98 / 48 / 87
  LIME: '#a4cf52', // 128 / 58 / 78
  GREEN: '#429c68', // 158 / 46 / 58
  TEAL: '#69ccbe', // 186 / 40 / 76
  CYAN: '#42a7c5', // 222 / 42 / 64
  BLUE: '#356cbf', // 264 / 52 / 46
  INDIGO: '#454699', // 285 / 48 / 34
  VIOLET: '#b08ff2', // 302 / 52 / 66
  PURPLE: '#a148ad', // 328 / 62 / 46
  PINK: '#f476af', // 355 / 60 / 66
  BROWN: '#864a22', // 50 / 36 / 38
};

/** Seeds whose schemes of every kind and contrast go into the stamp of the engine. */
const PROBES = ['#6366f1', '#bb2649', '#f5df4d', '#f0eee9'];

/** The roles of a label colour in both themes. */
export interface LabelThemes {
  readonly light: LabelRoles;
  readonly dark: LabelRoles;
}

export interface ComputedColors {
  /** The roles of the default colour (indigo) with the default appearance. */
  readonly DEFAULT_ROLES: SchemeRoles;
  readonly LABEL_ROLES: Readonly<Record<LabelColor, LabelThemes>>;
  /**
   * Changes whenever the engine gives another colour for anything it is asked here: roles kept on a
   * device under an older stamp are computed again.
   */
  readonly ENGINE_STAMP: string;
}

/** FNV-1a, 32 bits: enough to tell two outputs of the engine apart. */
function hash(text: string): string {
  let value = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    value = Math.imul(value ^ text.charCodeAt(index), 0x01000193);
  }
  return (value >>> 0).toString(16).padStart(8, '0');
}

function roles(seed: string, appearance?: Parameters<typeof colorScheme>[1]): SchemeRoles {
  const { neutral, light, dark } = colorScheme({ '500': seed }, appearance);
  return { neutral, light, dark };
}

export function computedColors(): ComputedColors {
  const { neutral, light, dark } = colorScheme(auraPalette('indigo'));
  const defaults: SchemeRoles = { neutral, light, dark };
  const themes = (label: LabelColor): LabelThemes => ({
    light: computeLabelRoles(LABEL_REFERENCES[label], false),
    dark: computeLabelRoles(LABEL_REFERENCES[label], true),
  });
  const labels: Record<LabelColor, LabelThemes> = {
    RED: themes('RED'),
    ORANGE: themes('ORANGE'),
    AMBER: themes('AMBER'),
    YELLOW: themes('YELLOW'),
    LIME: themes('LIME'),
    GREEN: themes('GREEN'),
    TEAL: themes('TEAL'),
    CYAN: themes('CYAN'),
    BLUE: themes('BLUE'),
    INDIGO: themes('INDIGO'),
    VIOLET: themes('VIOLET'),
    PURPLE: themes('PURPLE'),
    PINK: themes('PINK'),
    BROWN: themes('BROWN'),
  };
  const probes = PROBES.flatMap((seed) =>
    SCHEMES.flatMap((scheme) => CONTRASTS.map((contrast) => roles(seed, { scheme, contrast }))),
  );
  return {
    DEFAULT_ROLES: defaults,
    LABEL_ROLES: labels,
    ENGINE_STAMP: hash(JSON.stringify([defaults, labels, probes])),
  };
}

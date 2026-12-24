import { cssVarName } from './tokens.js';

/** The colour roles an accent replaces. Everything else stays as the theme or the preset has it. */
export interface AccentRoles {
  readonly accent: string;
  readonly accentHover: string;
  readonly onAccent: string;
  readonly textAccent: string;
  readonly focusRing: string;
}

const onDark = '#161814';

/**
 * Someone's own colour, for their part of a site: `data-accent="teal"` on `<html>` or on any
 * element. They are natural, weathered tones: lichen, heather, slate and clay. They go with every built-in preset, light and dark, at WCAG AA.
 */
export const accents = {
  teal: {
    light: {
      accent: '#3d665e',
      accentHover: '#2f514a',
      onAccent: '#ffffff',
      textAccent: '#33574f',
      focusRing: '#3d665e',
    },
    dark: {
      accent: '#8ab5aa',
      accentHover: '#a9cbc2',
      onAccent: onDark,
      textAccent: '#a9cbc2',
      focusRing: '#a9cbc2',
    },
  },
  purple: {
    light: {
      accent: '#6b5581',
      accentHover: '#554367',
      onAccent: '#ffffff',
      textAccent: '#5b476f',
      focusRing: '#6b5581',
    },
    dark: {
      accent: '#b3a0c6',
      accentHover: '#cabbd9',
      onAccent: onDark,
      textAccent: '#cabbd9',
      focusRing: '#cabbd9',
    },
  },
  blue: {
    light: {
      accent: '#41637f',
      accentHover: '#334f66',
      onAccent: '#ffffff',
      textAccent: '#37556d',
      focusRing: '#41637f',
    },
    dark: {
      accent: '#93b2ca',
      accentHover: '#b0c8da',
      onAccent: onDark,
      textAccent: '#b0c8da',
      focusRing: '#b0c8da',
    },
  },
  pink: {
    light: {
      accent: '#96505a',
      accentHover: '#7a3f48',
      onAccent: '#ffffff',
      textAccent: '#82444d',
      focusRing: '#96505a',
    },
    dark: {
      accent: '#d9a0a5',
      accentHover: '#e6bcbf',
      onAccent: onDark,
      textAccent: '#e6bcbf',
      focusRing: '#e6bcbf',
    },
  },
} as const satisfies Record<string, { light: AccentRoles; dark: AccentRoles }>;

export type AccentName = keyof typeof accents;

/**
 * The stylesheet of all accents. `scheme: 'dark-auto'` holds only what a dark system preference
 * adds. The attribute is repeated so that an accent wins from a preset in any order of import.
 */
export function generateAccentsCss(scheme: 'all' | 'dark-auto' = 'all'): string {
  const lines = ['/* Accents. Generated from accents.ts. Do not edit directly. */'];
  const block = (selector: string, roles: AccentRoles, indent = '') => {
    lines.push(`${indent}${selector} {`);
    for (const [role, value] of Object.entries(roles)) {
      lines.push(`${indent}  ${cssVarName([role])}: ${value};`);
    }
    lines.push(`${indent}}`);
  };
  if (scheme === 'dark-auto') lines.push('@media (prefers-color-scheme: dark) {');
  for (const [name, { light, dark }] of Object.entries(accents)) {
    const own = `[data-accent='${name}'][data-accent][data-accent]`;
    if (scheme === 'dark-auto') {
      block(
        `${own}:root:not([data-theme='light']),\n  :root:not([data-theme='light']) ${own}:not([data-theme='light'], [data-theme='light'] *)`,
        dark,
        '  '
      );
    } else {
      block(`${own}:not([data-theme='dark'], [data-theme='dark'] *)`, light);
      block(`${own}[data-theme='dark'],\n[data-theme='dark'] ${own}`, dark);
    }
  }
  if (scheme === 'dark-auto') lines.push('}');
  return `${lines.join('\n')}\n`;
}

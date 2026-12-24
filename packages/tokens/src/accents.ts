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
 * element. They go with every built-in preset, light and dark, at WCAG AA.
 */
export const accents = {
  teal: {
    light: {
      accent: '#0f766e',
      accentHover: '#0b5f59',
      onAccent: '#ffffff',
      textAccent: '#0b625c',
      focusRing: '#0f766e',
    },
    dark: {
      accent: '#3fb8ac',
      accentHover: '#66cfc5',
      onAccent: onDark,
      textAccent: '#66cfc5',
      focusRing: '#66cfc5',
    },
  },
  purple: {
    light: {
      accent: '#6d3fc0',
      accentHover: '#5831a3',
      onAccent: '#ffffff',
      textAccent: '#5f36ad',
      focusRing: '#6d3fc0',
    },
    dark: {
      accent: '#ab8df2',
      accentHover: '#c3adf8',
      onAccent: onDark,
      textAccent: '#c3adf8',
      focusRing: '#c3adf8',
    },
  },
  blue: {
    light: {
      accent: '#1f5fc4',
      accentHover: '#184ca0',
      onAccent: '#ffffff',
      textAccent: '#1a53ac',
      focusRing: '#1f5fc4',
    },
    dark: {
      accent: '#6aa5f5',
      accentHover: '#93bfff',
      onAccent: onDark,
      textAccent: '#93bfff',
      focusRing: '#93bfff',
    },
  },
  pink: {
    light: {
      accent: '#b8326f',
      accentHover: '#97255a',
      onAccent: '#ffffff',
      textAccent: '#a32a61',
      focusRing: '#b8326f',
    },
    dark: {
      accent: '#ee7fb3',
      accentHover: '#f7a8cb',
      onAccent: onDark,
      textAccent: '#f7a8cb',
      focusRing: '#f7a8cb',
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

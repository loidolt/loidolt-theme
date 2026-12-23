import { describe, expect, it } from 'vitest';
import { accents, auditContrast, builtInPresets, generateAccentsCss } from './index.js';

describe('accents', () => {
  for (const [name, roles] of Object.entries(accents)) {
    for (const preset of builtInPresets) {
      it.each(['light', 'dark'] as const)(`${name} is readable on ${preset.name}, %s`, (scheme) => {
        const colors = { ...preset.resolved[scheme], ...roles[scheme] };
        expect(auditContrast(colors).filter(({ pass }) => !pass)).toEqual([]);
      });
    }
  }

  it('replaces the accent roles and nothing else', () => {
    const css = generateAccentsCss();
    const names = new Set([...css.matchAll(/(--[\w-]+):/g)].map(([, found]) => found));
    expect([...names].sort()).toEqual([
      '--loidolt-accent',
      '--loidolt-accent-hover',
      '--loidolt-focus-ring',
      '--loidolt-on-accent',
      '--loidolt-text-accent',
    ]);
  });

  it('has a light, a dark and a system rule for each', () => {
    for (const name of Object.keys(accents)) {
      expect(generateAccentsCss()).toContain(
        `[data-accent='${name}'][data-accent][data-accent]:not([data-theme='dark']`
      );
      expect(generateAccentsCss()).toContain(`[data-theme='dark'] [data-accent='${name}']`);
      expect(generateAccentsCss('dark-auto')).toContain(`[data-accent='${name}']`);
    }
    expect(generateAccentsCss('dark-auto')).toMatch(/@media \(prefers-color-scheme: dark\)/);
  });
});

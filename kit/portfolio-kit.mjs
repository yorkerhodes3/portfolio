#!/usr/bin/env node
// Portfolio Kit: one file that is both the command-line tool and the shared rule library.
// Node 20+ and the standard library only, so a project can run it without `npm install`.
//   node portfolio-kit.mjs version
// See kit/SPECIFICATION.md. Later milestones add `check`, `init` and `skill`.
import { pathToFileURL } from 'node:url';

export const KIT_VERSION = '0.4.0';
export const SCHEMA_VERSION = 1;

// The card layout where a title must fit on one line (spec §8, plan D-06).
export const REFERENCE_LAYOUT = Object.freeze({
  viewportWidth: 1280,
  titleWidthPx: 334,
  font: 'Bebas Neue',
  fontSizePx: 30,
  letterSpacingEm: 0.02,
  textTransform: 'uppercase',
});

function main(args) {
  const [command] = args;
  if (command === 'version' || command === '--version') {
    console.log(`portfolio-kit ${KIT_VERSION} (schema v${SCHEMA_VERSION})`);
    return 0;
  }
  console.error(`portfolio-kit ${KIT_VERSION}\nUsage: node portfolio-kit.mjs version`);
  return command ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) process.exitCode = main(process.argv.slice(2));

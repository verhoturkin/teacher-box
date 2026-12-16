// Antigravity PreToolUse hook on read_file:
// 1. Blocks reading build output, lockfiles, node_modules, binary assets and huge fixtures
//    (migrated from .claude/settings.json permissions.deny; AGENTS.md §11).
// 2. Refuses a whole-file read_file of a text file over 25 KB so the agent reads only the part it
//    needs with StartLine/EndLine (migrated from .claude/hooks/big-read.mjs).
// Fails open on any error.
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const LIMIT = 25 * 1024;
const SKIPPED_EXT = /\.(png|jpe?g|gif|webp|bmp|ico|svg|pdf|ipynb|mp4|webm|mp3|wav|ogg)$/i;
const DENIED_PATHS = [
  /(^|\/)package-lock\.json$/,
  /(^|\/)node_modules\//,
  /^data\//,
  /^\.claude\/worktrees\//,
  /^\.idea\//,
  /^site\/screens\//,
  /^frontend\/dist\//,
  /^frontend\/\.angular\//,
  /^frontend\/coverage\/.+\.html$/,
  /^frontend\/src\/app\/shared\/ui\/loading-geometry\.ts$/,
  /^frontend\/scripts\/loading-geometry\/geometry\.json$/,
  /^frontend\/src\/testing\/help-articles\.fixture\.json$/,
  /^backend\/target\/(?!surefire-reports\/)/,
  /^backend\/data\//,
  /^backend\/src\/test\/resources\/upgrade\/previous-release\.sql$/,
  /^e2e\/test-results\//,
  /^docs\/assets\//,
];

function respond(obj) {
  process.stdout.write(JSON.stringify(obj));
}

try {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  const args = input.toolCall?.args ?? {};
  const file = args.Path;
  if (!file) {
    respond({});
    process.exit(0);
  }

  const root = input.workspacePaths?.[0] ?? input.cwd ?? path.resolve(import.meta.dirname, '..', '..');
  const absPath = path.resolve(root, file);
  const relative = path.relative(root, absPath).split(path.sep).join('/');

  if (DENIED_PATHS.some((re) => re.test(relative))) {
    respond({
      decision: 'deny',
      reason: `${relative} is excluded from read_file (build output / lockfile / fixture / binary noise; AGENTS.md §11).`,
    });
    process.exit(0);
  }

  if (
    args.StartLine != null ||
    args.EndLine != null ||
    args.ByteOffset != null ||
    SKIPPED_EXT.test(file)
  ) {
    respond({});
    process.exit(0);
  }

  const size = statSync(absPath).size;
  if (size <= LIMIT) {
    respond({});
    process.exit(0);
  }

  const kb = Math.round(size / 1024);
  respond({
    decision: 'deny',
    reason:
      `${path.basename(file)} is ${kb} KB. Get the outline first (grep -n '^##' for Markdown, ` +
      `grep -n for symbols in code), then call read_file with StartLine/EndLine.`,
  });
} catch {
  // Fail open: a missing file or bad input is left for read_file to report.
  respond({});
}

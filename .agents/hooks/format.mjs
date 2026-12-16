// Antigravity PostToolUse hook on write_file|edit_file: formats an edited file with the frontend's
// Prettier — the same files and config as `npm run format` (frontend/src, e2e). Does nothing for
// other files or without node_modules.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

try {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  const file = input.toolCall?.args?.Path;
  const root = input.workspacePaths?.[0] ?? input.cwd ?? path.resolve(import.meta.dirname, '..', '..');
  if (file) {
    const relative = path.relative(root, path.resolve(root, file)).split(path.sep).join('/');
    const formatted =
      /^frontend\/src\/.+\.(ts|html|scss)$/.test(relative) ||
      /^e2e\/([^/]+\.ts|tests\/.+\.ts|telegram-mock\/.+\.mjs)$/.test(relative);
    const prettier = path.join(root, 'frontend', 'node_modules', 'prettier', 'bin', 'prettier.cjs');
    if (formatted && existsSync(prettier)) {
      execFileSync(
        process.execPath,
        [prettier, '--write', '--log-level', 'silent', path.join(root, relative)],
        {
          cwd: path.join(root, 'frontend'),
          stdio: 'ignore',
        },
      );
    }
  }
} catch {
  // A syntax error is left for the build and lint to report.
}

process.stdout.write('{}');

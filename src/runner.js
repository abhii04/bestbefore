import { spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { basename, delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseReport } from './results.js';

const NODE_SHIM = fileURLToPath(new URL('../shims/node.cjs', import.meta.url));
const PYTHON_SHIM = fileURLToPath(new URL('../shims/python', import.meta.url));
const REPORT = '@report';
const LAUNCHERS = /^(npm|npx|yarn|pnpm|pnpx|corepack)(-cli)?(\.c?js)?$/;

export class UnusableCommand extends Error {}

/** Returns run(time), which runs the command as if it were `time` and resolves to its results. */
export function createRunner(command, workDir) {
  const reportFile = join(workDir, 'report');
  const seenFile = join(workDir, 'seen');
  const wantsReport = command.some((part) => part.includes(REPORT));
  const args = command.map((part) => part.replaceAll(REPORT, reportFile));

  return async function run(time) {
    rmSync(reportFile, { force: true });
    rmSync(seenFile, { force: true });
    const { code, output } = await execute(args, shiftedEnvironment(time - Date.now(), seenFile));

    if (!clockWasShifted(seenFile)) {
      throw new UnusableCommand(`no Node or Python process saw the shifted clock${quote(output)}`);
    }
    if (!wantsReport) {
      return new Map([[command.join(' '), { status: code === 0 ? 'passed' : 'failed', message: tail(output) }]]);
    }
    if (!existsSync(reportFile)) {
      throw new UnusableCommand(`the command exited with ${code} and wrote no report${quote(output)}`);
    }
    return parseReport(readFileSync(reportFile, 'utf8'));
  };
}

function shiftedEnvironment(offset, seenFile) {
  const { NODE_OPTIONS = '', PYTHONPATH } = process.env;
  return {
    ...process.env,
    BESTBEFORE_OFFSET_MS: String(offset),
    BESTBEFORE_SEEN: seenFile,
    NODE_OPTIONS: `${NODE_OPTIONS} --require "${NODE_SHIM.replaceAll('\\', '/')}"`.trim(),
    PYTHONPATH: [PYTHON_SHIM, PYTHONPATH].filter(Boolean).join(delimiter),
    npm_config_update_notifier: 'false',
  };
}

function execute(args, env) {
  return new Promise((resolve, reject) => {
    // npm, npx and friends are .cmd files on Windows, which only a shell can start.
    const child =
      process.platform === 'win32'
        ? spawn(args.map(quoteForCmd).join(' '), { env, shell: true, stdio: ['ignore', 'pipe', 'pipe'] })
        : spawn(args[0], args.slice(1), { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8').on('data', (chunk) => (output += chunk));
    }
    child.on('error', (error) => reject(new UnusableCommand(`cannot start ${args[0]}: ${error.message}`)));
    child.on('close', (code) => resolve({ code, output }));
  });
}

const quoteForCmd = (arg) => (/^[\w./\\:=@-]+$/.test(arg) ? arg : `"${arg.replaceAll('"', '\\"')}"`);

/** npm itself is a Node process, so seeing only npm says nothing about the tests. */
function clockWasShifted(seenFile) {
  if (!existsSync(seenFile)) return false;
  const processes = readFileSync(seenFile, 'utf8').trim().split('\n');
  return processes.some((line) => !LAUNCHERS.test(basename(line.replace(/^node /, '').replaceAll('\\', '/'))));
}

const tail = (output) => output.trimEnd().split(/\r?\n/).filter((line) => line.trim()).slice(-20).join('\n');
const quote = (output) => (output.trim() ? `. Its output ended with:\n\n${tail(output)}` : '');

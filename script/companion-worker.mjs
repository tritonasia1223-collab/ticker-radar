// Run on the owner's Windows PC. The deployed Vercel function never runs shell commands.
// Required env: COMPANION_WORKER_TOKEN. Optional: COMPANION_ORIGIN.
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const checkout = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
try {
  const local = await fs.readFile(path.join(checkout, '.env.companion-worker'), 'utf8');
  for (const line of local.split(/\r?\n/)) {
    const match = line.match(/^([A-Z_]+)=(.+)$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2];
  }
} catch { /* Environment variables can also be supplied by the process manager. */ }
const root = path.resolve(process.env.COMPANION_REPO_ROOT || checkout);
const npmCli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
const origin = process.env.COMPANION_ORIGIN || 'https://ticker-radar-five.vercel.app';
const token = process.env.COMPANION_WORKER_TOKEN;
if (!token || token.length < 32) throw new Error('COMPANION_WORKER_TOKEN must contain at least 32 characters.');
if (!/^https:\/\/[a-z0-9.-]+$/i.test(origin)) throw new Error('COMPANION_ORIGIN must be an HTTPS origin.');
const once = process.argv.includes('--once');

function withinRoot(target) {
  const relative = path.relative(root, path.resolve(target));
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('Worktree path escapes the repository.');
  return target;
}
function run(command, args, cwd, input, timeoutMs = 20 * 60_000) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let output = '';
    const append = chunk => { output = (output + chunk.toString()).slice(-24000); };
    child.stdout.on('data', append); child.stderr.on('data', append);
    child.on('error', reject); child.stdin.on('error', () => {});
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.on('close', code => { clearTimeout(timer); code === 0 ? resolve(output) : reject(new Error(`${command} exited ${code}: ${output.slice(-3000)}`)); });
    child.stdin.end(input || '');
  });
}
async function api(endpoint, body) {
  const response = await fetch(`${origin}/api/companion/worker/${endpoint}`, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(body || {}), signal: AbortSignal.timeout(30000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || `Worker API ${response.status}`);
  return result;
}
async function handle(job) {
  const branch = `codex/companion-${job.id.slice(0, 12)}`;
  const directory = withinRoot(path.join(root, '.worktrees', 'companion-jobs', job.id));
  let temp;
  const task = job.kind === 'editorial'
    ? `Read AGENTS.md, docs/LIQUIDITY-EDITORIAL-HANDOFF.md and tools/liquidity-editorial/README.md first. Read the canonical record at C:\\ticker-radar-master\\data\\liquidity-editorial and prior final writing. This is a request for a whole-article revision proposal, not a new human feedback record. Never label an AI draft as human-approved feedback. Preserve originals and user edits. Work in this isolated checkout; prepare a reviewable code change and record what workflow steps remain before publication. Do not push or deploy.`
    : `Read AGENTS.md and the relevant app files. Implement the requested small UI change in this isolated checkout. Keep the light-only theme. Run appropriate checks. Do not push or deploy.`;
  try {
    await fs.mkdir(path.dirname(directory), { recursive: true });
    await run('git', ['fetch', 'origin', 'master'], root);
    await run('git', ['worktree', 'add', '-b', branch, directory, 'origin/master'], root);
    temp = await fs.mkdtemp(path.join(os.tmpdir(), 'fiscus-job-'));
    const answerFile = path.join(temp, 'answer.txt');
    const prompt = `${task}\n\nUser request: ${job.prompt}\nPage: ${job.page}\n\nFinish with a concise change summary and remaining limitations.`;
    await run(process.env.CODEX_CLI_PATH || 'codex', ['exec', '--approve-for-me', '--sandbox', 'workspace-write', '--cd', directory, '--output-last-message', answerFile, '-'], directory, prompt);
    await run(process.execPath, [npmCli, 'ci', '--prefer-offline', '--no-audit', '--no-fund'], directory, undefined, 8 * 60_000);
    await run(process.execPath, [npmCli, 'run', 'check'], directory, undefined, 5 * 60_000);
    await run(process.execPath, [npmCli, 'run', 'build'], directory, undefined, 8 * 60_000);
    await run('git', ['add', '-A'], directory);
    const staged = await run('git', ['diff', '--cached', '--name-only'], directory);
    if (!staged.trim()) throw new Error('Codex did not produce a file change.');
    await run('git', ['commit', '-m', `Companion ${job.kind} request ${job.id.slice(0, 8)}`], directory);
    const commit = (await run('git', ['rev-parse', 'HEAD'], directory)).trim();
    const summary = (await fs.readFile(answerFile, 'utf8').catch(() => '')).slice(0, 3500);
    await run('git', ['push', '-u', 'origin', branch], directory);
    let pullRequestUrl;
    try {
      const bodyFile = path.join(temp, 'pr-body.md');
      await fs.writeFile(bodyFile, `${summary || 'FISCUS bot request.'}\n\nChecks: TypeScript and production build passed.\n`);
      pullRequestUrl = (await run('gh', ['pr', 'create', '--draft', '--base', 'master', '--head', branch,
        '--title', `FISCUS: ${job.prompt.replace(/\s+/g, ' ').slice(0, 65)}`, '--body-file', bodyFile], directory)).trim().split(/\s+/).at(-1);
    } catch { /* The pushed branch remains reviewable if GitHub CLI is not connected. */ }
    await api('result', { id: job.id, status: 'review', branch, commit, ...(pullRequestUrl?.startsWith('https://github.com/') ? { pullRequestUrl } : {}), summary: summary || `Changed files:\n${staged.slice(0, 2500)}` });
    process.stdout.write(`Review ready: ${job.id} ${branch} ${commit}\n`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    try { await api('result', { id: job.id, status: 'failed', branch, error: message.slice(0, 1900) }); }
    catch (reportError) { process.stderr.write(`Could not report job failure: ${reportError}\n`); }
    process.stderr.write(`Job failed: ${job.id} ${message}\n`);
  } finally { if (temp) await fs.rm(temp, { recursive: true, force: true }); }
}
do {
  try {
    const { job } = await api('claim');
    if (job) await handle(job);
    else if (once) break;
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    if (once) process.exitCode = 1;
  }
  if (!once) await new Promise(resolve => setTimeout(resolve, 12000));
} while (!once);

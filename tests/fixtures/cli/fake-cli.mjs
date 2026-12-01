import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const mode = process.env.FAKE_CLI_MODE || 'agy';
const scenario = process.env.FAKE_CLI_SCENARIO || 'success';
const logPath = process.env.FAKE_CLI_LOG;

function appendLog(entry) {
  if (!logPath) return;
  appendFileSync(logPath, `${JSON.stringify(entry)}\n`, 'utf8');
}

if (args.includes('--version')) {
  if (mode === 'agy') console.log('1.5.20');
  else if (mode === 'claude') console.log('2.1.332 (Claude Code)');
  else console.log('codex-cli 0.166.0');
  process.exit(0);
}

if (mode === 'claude' && args[0] === 'auth' && args[1] === 'status') {
  const loggedIn = process.env.FAKE_CLI_LOGGED_IN !== '0';
  console.log(JSON.stringify({ loggedIn }));
  process.exit(0);
}

if (mode === 'codex' && args[0] === 'login' && args[1] === 'status') {
  const loggedIn = process.env.FAKE_CLI_LOGGED_IN !== '0';
  if (loggedIn) {
    console.log('Logged in using ChatGPT');
    process.exit(0);
  }
  console.error('Not logged in');
  process.exit(1);
}

let stdinData = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  stdinData += chunk;
});

process.stdin.on('end', () => {
  let schemaFileContent = null;
  const schemaFlagIdx = args.findIndex(
    (a) => a === '--json-schema' || a === '--output-schema',
  );
  if (schemaFlagIdx >= 0 && args[schemaFlagIdx + 1]) {
    const val = args[schemaFlagIdx + 1];
    if (existsSync(val)) {
      schemaFileContent = readFileSync(val, 'utf8');
    } else {
      schemaFileContent = val;
    }
  }

  let effectiveScenario = scenario;
  if (scenario === 'repair-then-success') {
    effectiveScenario = stdinData.includes('Lần trước JSON sai:')
      ? 'success'
      : 'bad-json';
  } else if (scenario === 'schema-repair-then-success') {
    effectiveScenario = stdinData.includes('Lần trước JSON sai:')
      ? 'success'
      : 'schema-mismatch';
  }

  appendLog({
    mode,
    scenario: effectiveScenario,
    argv: args,
    cwd: process.cwd(),
    stdin: stdinData,
    schemaFileContent,
  });

  if (effectiveScenario === 'unsupported-effort') {
    const effortIdx = args.indexOf('--effort');
    if (effortIdx >= 0) {
      const effortVal = args[effortIdx + 1] || '';
      process.stderr.write(
        `error: invalid model selection (--model "" --effort "${effortVal}"): --effort is not supported for the current model\n`,
      );
      process.exit(1);
    }
    effectiveScenario = 'success';
  }

  if (effectiveScenario === 'timeout') {
    if (process.env.FAKE_CLI_SPAWN_CHILD === '1') {
      spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
        stdio: 'ignore',
      });
    }
    setInterval(() => {}, 1000);
    return;
  }

  if (effectiveScenario === 'huge') {
    const chunk = 'x'.repeat(256 * 1024);
    for (let i = 0; i < 22; i++) {
      process.stdout.write(chunk);
    }
    process.exit(0);
  }

  const fixtureDir = path.join(__dirname, mode);
  const readFixture = (name) => readFileSync(path.join(fixtureDir, name), 'utf8');

  if (effectiveScenario === 'not-logged-in') {
    process.stderr.write(readFixture('not-logged-in.txt'));
    process.exit(1);
  }

  if (effectiveScenario === 'quota') {
    process.stderr.write(readFixture('quota.txt'));
    process.exit(1);
  }

  if (effectiveScenario === 'print-timeout' && mode === 'agy') {
    process.stdout.write(
      `${JSON.stringify({
        event: 'result',
        result: {
          conversation_id: 'fake-conv',
          status: 'ERROR',
          response: '',
          finished_reason: 'print_timeout',
        },
      })}\n`,
    );
    process.exit(0);
  }

  const fixtureMap = {
    success: 'success.json',
    fenced: 'fenced.txt',
    chatty: 'chatty.txt',
    'bad-json': 'bad-json.txt',
    'schema-mismatch': 'schema-mismatch.json',
  };
  const fileName = fixtureMap[effectiveScenario] || 'success.json';
  const payload = readFixture(fileName);

  if (mode === 'agy') {
    process.stdout.write(
      `${JSON.stringify({ event: 'init', conversation_id: 'fake-conv' })}\n`,
    );
    process.stdout.write(
      `${JSON.stringify({
        event: 'result',
        result: {
          conversation_id: 'fake-conv',
          status: 'SUCCESS',
          response: payload,
          duration_seconds: 0.1,
          num_turns: 1,
        },
      })}\n`,
    );
    process.exit(0);
  }

  if (mode === 'claude') {
    process.stdout.write(
      JSON.stringify({
        type: 'result',
        is_error: false,
        result: payload,
      }),
    );
    process.exit(0);
  }

  // codex: writes to -o <file>
  const outIdx = args.indexOf('-o');
  if (outIdx >= 0 && args[outIdx + 1]) {
    writeFileSync(args[outIdx + 1], payload, 'utf8');
  } else {
    process.stdout.write(payload);
  }
  process.exit(0);
});

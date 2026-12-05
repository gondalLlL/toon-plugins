import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { TOKEN_PATH, stagePushTokenCommand } from './push-token.ts';

const TOKEN = 'ghp_FAKETOKENFORTESTS';

function runStaging(tokenPath: string, setup: (tokenPath: string, keepPath: string) => void) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'push-token-test-'));
  const tp = path.join(dir, 'token');
  const keep = path.join(dir, 'keep');
  setup(tp, keep);
  try {
    const r = spawnSync('sh', ['-c', stagePushTokenCommand(tp)], { input: TOKEN, encoding: 'utf8' });
    const stat = fs.existsSync(tp) ? fs.statSync(tp) : null;
    return {
      exit: r.status,
      isFile: stat?.isFile() ?? false,
      isSymlink: (() => {
        try {
          return fs.lstatSync(tp).isSymbolicLink();
        } catch {
          return false;
        }
      })(),
      mode: stat ? stat.mode & 0o777 : null,
      content: stat?.isFile() ? fs.readFileSync(tp, 'utf8') : null,
      keepContent: fs.existsSync(keep) ? fs.readFileSync(keep, 'utf8') : null,
    };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('stage command removes any planted entry and fails closed on reappearance', () => {
  const cmd = stagePushTokenCommand();
  assert.match(cmd, /rm -f \/tmp\/\.sandcastle-push-token/);
  assert.match(cmd, /umask 077/);
  assert.match(cmd, /set -C/);
  assert.match(cmd, /cat > \/tmp\/\.sandcastle-push-token/);
  assert.equal(stagePushTokenCommand('/tmp/custom-path'), 'rm -f /tmp/custom-path && umask 077 && set -C && cat > /tmp/custom-path');
});

test('a pre-planted symlink does not receive the token (toon-plugins#84)', () => {
  const res = runStaging(TOKEN_PATH, (tp, keep) => {
    fs.writeFileSync(keep, '');
    fs.symlinkSync(keep, tp);
  });
  assert.equal(res.exit, 0);
  assert.equal(res.isSymlink, false);
  assert.equal(res.isFile, true);
  assert.equal(res.mode, 0o600);
  assert.equal(res.content, TOKEN);
  // The symlink target stays empty: the token was not written through the link.
  assert.equal(res.keepContent, '');
});

test('a pre-existing mode-0666 file is replaced with a mode-0600 one', () => {
  const res = runStaging(TOKEN_PATH, (tp) => {
    fs.writeFileSync(tp, 'old-content');
    fs.chmodSync(tp, 0o666);
  });
  assert.equal(res.exit, 0);
  assert.equal(res.mode, 0o600);
  assert.equal(res.content, TOKEN);
});

test('noclobber refuses a redirect onto an entry that reappears mid-staging', () => {
  // The race window the `rm -f` cannot close: an entry replanted between the
  // `rm` and the redirect. `set -C` makes that redirect fail instead of
  // writing through the planted entry.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'push-token-test-'));
  const tp = path.join(dir, 'token');
  try {
    fs.writeFileSync(tp, 'replanted');
    const r = spawnSync('sh', ['-c', `umask 077 && set -C && cat > ${tp}`], {
      input: TOKEN,
      encoding: 'utf8',
    });
    assert.notEqual(r.status, 0);
    assert.equal(fs.readFileSync(tp, 'utf8'), 'replanted');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

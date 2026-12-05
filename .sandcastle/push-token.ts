// Where the fresh push token is staged inside the sandbox container, and the
// shell command that stages it.
//
// The token is written over stdin, so it never appears in argv or in a log
// line. The staging must not follow a pre-planted entry at the path: agent
// sessions run in the container before the push, so one (e.g. under prompt
// injection from issue text) could plant `ln -s /tmp/keep TOKEN_PATH` first.
// The old `umask 077 && cat > TOKEN_PATH` followed the symlink, so the token
// landed in the target and survived the `rm -f TOKEN_PATH` cleanup — the
// following review/gate-fix session could then read the persisted
// push-capable token. A pre-existing mode-0666 file likewise kept its mode
// during the push window. (toon-protocol/toon-plugins#84)
//
// The staging command therefore removes any planted entry first, then
// creates the file with `umask 077` under `set -C` (noclobber), so the
// redirect fails closed instead of writing if an entry reappears between
// the `rm` and the redirect.

/** Where the fresh token is staged inside the container. Mode 600, deleted after use. */
export const TOKEN_PATH = '/tmp/.sandcastle-push-token';

/** Shell command that stages the push token at `path` (default TOKEN_PATH). */
export function stagePushTokenCommand(path: string = TOKEN_PATH): string {
  return `rm -f ${path} && umask 077 && set -C && cat > ${path}`;
}

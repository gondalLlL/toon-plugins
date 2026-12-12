# The events, with their tags

Every event and request this skill names, as JSON, copied from the guide
[Git over TOON](https://github.com/toon-protocol/relay/blob/main/docs/apps/git.md) (relay
`ffdc6c5`). Where this file and the guide differ, the guide wins.

Write each event as its kind, content and tags, and let your client fill in `pubkey`,
`created_at`, `id` and `sig` when it signs. Each tag's values are strings. Replace each
`<…>` with the real value, and `wss://relay.example.com` with the relay the repository is on.

## Announce the repository (kind 30617)

A replaceable event, identified by `(pubkey, 30617, d)`. `d` is the repository
name and is a short, stable identifier.

```json
{
  "kind": 30617,
  "pubkey": "<owner pubkey>",
  "created_at": 1789999000,
  "tags": [
    ["d", "my-repo"],
    ["name", "my-repo"],
    ["description", "A small example repository"],
    ["web", "https://example.com/my-repo"],
    ["clone", "https://example.com/my-repo.git"],
    ["relays", "wss://relay.example.com"],
    ["r", "<earliest unique commit id>", "euc"],
    ["maintainers", "<maintainer pubkey>"],
    ["blossoms", "https://blossom.example.com", "https://blossom2.example.com"]
  ],
  "content": "",
  "id": "<event id>",
  "sig": "<signature>"
}
```

- `r` with `euc` is the root commit id (or earliest unique commit); other
  events use it to refer to the repository across forks.
- `maintainers` grants authority to move refs and set status (ADR 0002). Remove
  a pubkey from it to revoke that pubkey for all events, past and future.
- `blossoms` lists servers that may hold this repository's blobs. It names
  servers, not blobs, and is optional (see [Finding servers](https://github.com/toon-protocol/relay/blob/main/docs/apps/git.md#finding-servers)).
- A later `30617` replaces this one, so it has to carry every tag you still
  want.

## Authorize each upload (BUD-11, kind 24242)

Each upload carries a signed authorization event naming the blob id in an `x`
tag. It is not published to a relay; it travels in an HTTP header.

```json
{
  "kind": 24242,
  "pubkey": "<author pubkey>",
  "created_at": 1790000000,
  "tags": [
    ["t", "upload"],
    ["x", "2cf8d83d9ee29543b34a87727421fdecb7e3f3a183d337639025de576db9ebb4"],
    ["expiration", "1790003600"]
  ],
  "content": "Upload object ce013625030ba8dba906f756967f9e9ca394464a",
  "id": "<event id>",
  "sig": "<signature>"
}
```

`created_at` is in the past, `expiration` in the future, and one event may
carry several `x` tags to authorize several blobs.

## Upload (BUD-02)

Optionally check first: `HEAD /<blob id>` on the server (BUD-01). A `200`
means it already holds the blob, and you skip the upload (unless you are
renewing it, see "Expiry and retention" in `SKILL.md`).

Otherwise:

```
PUT /upload HTTP/1.1
Host: blossom.example.com
Authorization: Nostr <base64url, unpadded, of the kind 24242 event JSON>
Content-Type: application/octet-stream
Content-Length: <length of the object bytes>
X-SHA-256: 2cf8d83d9ee29543b34a87727421fdecb7e3f3a183d337639025de576db9ebb4

<object bytes>
```

A success returns a blob descriptor:

```json
{
  "url": "https://blossom.example.com/2cf8d83d9ee29543b34a87727421fdecb7e3f3a183d337639025de576db9ebb4.bin",
  "sha256": "2cf8d83d9ee29543b34a87727421fdecb7e3f3a183d337639025de576db9ebb4",
  "size": 13,
  "type": "application/octet-stream",
  "uploaded": 1790000001
}
```

Check that `sha256` equals your blob id before going on. The server may require
payment for the upload; follow its rules.

## Publish the state (kind 30618)

A replaceable event, `(pubkey, 30618, d)` with the same `d` as the announcement.
It holds the refs and the object mapping.

```json
{
  "kind": 30618,
  "pubkey": "<author pubkey>",
  "created_at": 1790000100,
  "tags": [
    ["d", "my-repo"],
    ["refs/heads/main", "9f3a1c6e0d2b4a7c8e5f1b3d6a9c0e2f4b7d8a1c"],
    ["HEAD", "ref: refs/heads/main"],
    ["blossom", "9f3a1c6e0d2b4a7c8e5f1b3d6a9c0e2f4b7d8a1c", "<blob id of that commit's object bytes>"],
    ["blossom", "ce013625030ba8dba906f756967f9e9ca394464a",
      "2cf8d83d9ee29543b34a87727421fdecb7e3f3a183d337639025de576db9ebb4"],
    ["arweave", "e1a4c8b2d6f09375a1c3e5b7d9f20486ac1e3b5d",
      "<arweave transaction id>"],
    ["blossom-index", "<blob id of the object index>"]
  ],
  "content": "",
  "id": "<event id>",
  "sig": "<signature>"
}
```

- One `["refs/...", <commit id>]` tag per branch and tag; `HEAD` names the
  default branch.
- One `["blossom", <object id>, <blob id>]` tag per object you want readers to
  find, at most one per object id.
- The event replaces the previous state, so **carry forward** the earlier
  `arweave` tags (never drop them) and the `blossom` tags for objects still
  wanted. The event has a size cap; it is a hint, not an index.
- For objects that do not fit in tags, upload an **object index** as a blob
  (lines of `<object id> <blob id>\n`, sorted by object id) and name it in
  `blossom-index`. The index is a draft proposal (NIP open questions 1–2).
- Only authorized authors' states count. A state from anyone else is ignored
  by readers, however new.

## Issues, patches, pull requests, comments and status

Issues, patches, pull requests and status events reference the repository by
an `a` tag, `30617:<owner pubkey>:<d>`, and tag the owner with `p` so they reach
the owner's notifications. Comments follow NIP-22 instead (below).

### Issue (kind 1621)

```json
{
  "kind": 1621,
  "pubkey": "<reporter pubkey>",
  "created_at": 1790001000,
  "tags": [
    ["a", "30617:<owner pubkey>:my-repo", "wss://relay.example.com"],
    ["p", "<owner pubkey>"],
    ["subject", "Crash when the config file is empty"],
    ["t", "bug"]
  ],
  "content": "Loading an empty config file panics.\n\nExpected: a clear error.",
  "id": "<event id>",
  "sig": "<signature>"
}
```

`content` is Markdown.

### Patch (kind 1617)

`content` is the output of `git format-patch` for a single patch. A series is a
chain: the first patch carries `t` `root`, and each later patch carries an `e`
tag with marker `reply` pointing at the previous patch.

```json
{
  "kind": 1617,
  "pubkey": "<contributor pubkey>",
  "created_at": 1790002000,
  "tags": [
    ["a", "30617:<owner pubkey>:my-repo", "wss://relay.example.com"],
    ["r", "<earliest unique commit id>"],
    ["p", "<owner pubkey>"],
    ["t", "root"],
    ["commit", "<commit id>"],
    ["parent-commit", "<parent commit id>"],
    ["commit-pgp-sig", ""],
    ["committer", "Ada Lovelace", "ada@example.com", "1790001900", "0"]
  ],
  "content": "From <commit id> Mon Sep 17 00:00:00 2001\nFrom: Ada Lovelace <ada@example.com>\nDate: Tue, 20 Oct 2026 10:00:00 +0000\nSubject: [PATCH] Handle an empty config\n\n---\n src/config.rs | 2 +-\n 1 file changed, 1 insertion(+), 1 deletion(-)\n\n...\n--\n2.45.0\n",
  "id": "<event id>",
  "sig": "<signature>"
}
```

A revision of a patch uses `t` `root-revision` instead of `root`, and its first
patch carries an `e` tag with marker `reply` pointing at the original root patch.

### Pull request (kind 1618)

For changes too large for a patch. The commits live on a clone URL or as
objects reachable in the Blossom store; the event names the tip.

```json
{
  "kind": 1618,
  "pubkey": "<contributor pubkey>",
  "created_at": 1790003000,
  "tags": [
    ["a", "30617:<owner pubkey>:my-repo", "wss://relay.example.com"],
    ["r", "<earliest unique commit id>"],
    ["p", "<owner pubkey>"],
    ["subject", "Rework config loading"],
    ["t", "refactor"],
    ["c", "<tip commit id>"],
    ["clone", "https://example.com/contributor/my-repo.git"],
    ["branch-name", "rework-config"],
    ["merge-base", "<merge base commit id>"]
  ],
  "content": "Moves config loading into its own module and adds tests.",
  "id": "<event id>",
  "sig": "<signature>"
}
```

### Pull request update (kind 1619)

Moves the tip of an existing pull request.

```json
{
  "kind": 1619,
  "pubkey": "<contributor pubkey>",
  "created_at": 1790003500,
  "tags": [
    ["a", "30617:<owner pubkey>:my-repo", "wss://relay.example.com"],
    ["r", "<earliest unique commit id>"],
    ["p", "<owner pubkey>"],
    ["P", "<PR author pubkey>"],
    ["E", "<kind 1618 event id>", "wss://relay.example.com"],
    ["c", "<new tip commit id>"],
    ["clone", "https://example.com/contributor/my-repo.git"],
    ["merge-base", "<merge base commit id>"]
  ],
  "content": "",
  "id": "<event id>",
  "sig": "<signature>"
}
```

### Comment (kind 1111, NIP-22)

Comments on an issue, patch or pull request. Uppercase tags name the root
(`E`, `K`, `P`); lowercase tags name the parent being replied to. For a
top-level comment the two are the same.

```json
{
  "kind": 1111,
  "pubkey": "<commenter pubkey>",
  "created_at": 1790004000,
  "tags": [
    ["E", "<kind 1621 event id>", "wss://relay.example.com", "<issue author pubkey>"],
    ["K", "1621"],
    ["P", "<issue author pubkey>", "wss://relay.example.com"],
    ["e", "<kind 1621 event id>", "wss://relay.example.com", "<issue author pubkey>"],
    ["k", "1621"],
    ["p", "<issue author pubkey>", "wss://relay.example.com"]
  ],
  "content": "I can reproduce this on 0.4.2.",
  "id": "<event id>",
  "sig": "<signature>"
}
```

To reply to another comment, set `e`/`k`/`p` to that comment (`k` is `1111`)
and leave `E`/`K`/`P` on the root.

### Status (kinds 1630–1633)

| Kind | Meaning                     |
| ---- | --------------------------- |
| 1630 | Open                        |
| 1631 | Applied / merged / resolved |
| 1632 | Closed                      |
| 1633 | Draft                       |

The newest status event by an honoured author is the current status. Honoured
authors are the authorized authors plus the author of the target issue, patch
or pull request (ADR 0002). Content is an optional Markdown note.

```json
{
  "kind": 1632,
  "pubkey": "<owner or maintainer pubkey>",
  "created_at": 1790005000,
  "tags": [
    ["e", "<kind 1621 event id>", "wss://relay.example.com", "root"],
    ["p", "<owner pubkey>"],
    ["p", "<issue author pubkey>"],
    ["a", "30617:<owner pubkey>:my-repo", "wss://relay.example.com"],
    ["r", "<earliest unique commit id>"]
  ],
  "content": "Closing: fixed in the next release.",
  "id": "<event id>",
  "sig": "<signature>"
}
```

Marking a patch applied (1631) adds, beside the root `e` tag, an `e` tag with
marker `reply` naming the accepted revision root (when a revision was applied),
a `q` tag for each applied patch event, and the commits that were applied, each
also as an `r` tag:

```json
{
  "kind": 1631,
  "pubkey": "<owner or maintainer pubkey>",
  "created_at": 1790006000,
  "tags": [
    ["e", "<kind 1617 root patch event id>", "wss://relay.example.com", "root"],
    ["e", "<kind 1617 accepted revision root event id>", "wss://relay.example.com", "reply"],
    ["p", "<owner pubkey>"],
    ["p", "<patch author pubkey>"],
    ["p", "<revision author pubkey>"],
    ["a", "30617:<owner pubkey>:my-repo", "wss://relay.example.com"],
    ["r", "<earliest unique commit id>"],
    ["q", "<kind 1617 applied patch event id>", "wss://relay.example.com", "<patch author pubkey>"],
    ["applied-as-commits", "<applied commit id>", "<applied commit id 2>"],
    ["r", "<applied commit id>"],
    ["r", "<applied commit id 2>"]
  ],
  "content": "Applied, thanks.",
  "id": "<event id>",
  "sig": "<signature>"
}
```

A merge instead of an apply carries `["merge-commit", <merge commit id>]` and
`["r", <merge commit id>]` in place of `applied-as-commits`. For a pull request
(1618), the root `e` tag names the 1618 event.


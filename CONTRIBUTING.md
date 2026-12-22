# Contributing

Issues and pull requests are welcome. Before opening a pull request, run `pnpm lint`,
`pnpm typecheck` and `pnpm test`.

- Code comments are in Brazilian Portuguese. The README and `docs/` are in English. The interface
  has English, Portuguese and Spanish copy in `src/i18n/`.
- New dependency versions wait 7 days before they can be installed (`pnpm-workspace.yaml`).
- Every room state can be checked in Storybook (`pnpm storybook`).

## Commit messages

Every commit follows [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/),
is written in English and has a descriptive body. The version number and the release notes are
generated from these messages (see [Releases](#releases)), so the format decides what gets
released.

```text
<type>(<scope>): <summary>

<body>

<footers>
```

- **Summary:** imperative mood, lower case, no final period, 72 characters at most. Say what
  changes for the person using or maintaining Pairmodoro, not which files were touched.
- **Body:** always there. What changed and why, in full sentences, wrapped at 72 columns. When it
  helps the next reader, add what was tested and what the change leaves out.
- **Footers:** `BREAKING CHANGE: <what breaks and what to do>`, `Refs #7`, `Closes #7`.
- **Scope:** optional. Use the area when it helps: `room`, `worker`, `habits`, `mcp`, `slack`,
  `android`, `widget`, `i18n`, `deps`.

| Type | Use it for | Release |
| --- | --- | --- |
| `feat` | Something a person using Pairmodoro can now do or see | minor |
| `fix` | Behaviour that was wrong | patch |
| `perf` | Same behaviour, faster or lighter | patch |
| `refactor` | Code change with no change in behaviour | none |
| `docs` | Documentation only | none |
| `test` | Tests only | none |
| `build` | Dependencies and build tooling | none |
| `ci` | GitHub Actions workflows | none |
| `chore` | Anything else that changes no behaviour | none |
| `revert` | Undoing an earlier commit; name it in the body | none |

A `!` after the type or scope (`feat(mcp)!: ...`), or a `BREAKING CHANGE:` footer, makes a major
release. Here "breaking" means breaking someone outside this repository: the HTTP and WebSocket
API (`openapi/pairmodoro.yaml`), the MCP tools, or room links that stop working.

Choose the type by what changes for people, not by the size of the diff. A one-line change that
fixes a wrong timer is a `fix`; a large reorganization nobody can notice is a `refactor`.

```text
feat(widget): ask the server every 2 minutes while the clock runs

The widget holds no connection to the room, so it only learned that
someone else had paused or skipped at the end of the phase. Until then
it kept counting a clock that was no longer running, for up to a whole
focus. It now also asks every 2 minutes in between.

Android holds an inexact alarm until the end of its slack, so each
question is reached in hops and the last hop is exact. Without that,
the 2 minutes stretched to 3 and a half.

Refs #7
```

Pull requests are merged with squash or rebase. With a single commit, its message reaches `main`
as it is; with several, the pull request title becomes the summary. Write both in this format.

Commits before this rule (up to December 2026) are sentences in Portuguese. They stay as they are.

## Releases

Every push to `main` runs [zero-release](https://github.com/zero-release/zero-release)
(`.github/workflows/release.yml`). It reads the commits since the latest `v*` tag. If one of them
is a `feat`, `fix`, `perf` or a breaking change, it creates the next tag and a GitHub Release with
the notes. Otherwise nothing happens.

- No file changes and nothing is committed back: `package.json` stays at `0.0.0`.
- There is one version for the whole repository, whatever folder a commit touches.
- A version says what is on `main`. Publishing the site is a separate, manual step
  ([docs/deploy.md](docs/deploy.md)), so production can be behind the latest version.
- The count starts at `v1.0.0`, a tag placed by hand on the `main` of 22 December 2026: the
  project was live before it had versions.

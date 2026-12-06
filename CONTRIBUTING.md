# Contributing to Zentric

This repository uses **trunk-based development**. `main` is the production
branch and the only long-lived branch. All work happens on short-lived
branches that are merged back through a pull request once every required
check is green.

## Branching model

```
main ──●──●──●──●──●──●──●──●──▶  (production, protected)
         \      /    \      /
          ●────●      ●────●        short-lived branch + PR
```

- Branch off the latest `main`, do the work, open a PR, merge, delete the branch.
- Keep branches small and short-lived (hours to a couple of days).
- Do not push directly to `main`: it is protected by required status checks.

Branch naming:

| Prefix | Use |
|---|---|
| `feat/<topic>` | new feature |
| `fix/<topic>` | bug fix |
| `refactor/<topic>` | internal change, no behaviour change |
| `test/<topic>` | test-only change |
| `docs/<topic>` | documentation |
| `ci/<topic>` | CI/CD and tooling |
| `chore/<topic>` | maintenance |

## Commit messages

Commits follow [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <imperative summary, <= 72 chars>

[Why]  the problem or reason behind the change
[What] what changed and how it was verified
```

Allowed types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`,
`build`, `ci`, `chore`, `revert`, `i18n`.

A `commit-msg` hook rejects anything that does not match the subject format.
Example:

```
fix(seller): sort categories with localeCompare
```

## Local workflow

```bash
# 1. Start from an up-to-date main
git switch main
git pull --ff-only

# 2. Create a short-lived branch
git switch -c feat/my-change

# 3. Make changes, then stage only what belongs to the change
git add -p

# 4. Commit (hooks run automatically)
git commit -m "feat(scope): short summary"

# 5. Push and open a pull request
git push -u origin feat/my-change
gh pr create --base main --fill

# 6. After the PR is green and merged, clean up
git switch main
git pull --ff-only
git branch -d feat/my-change
```

## What a pull request must pass

A PR can only be merged when these checks pass:

- **Backend checks** — build, tests, coverage floor, SonarCloud quality gate.
- **Frontend checks** — typecheck, tests + coverage, build, SonarCloud gate.
- **End-to-end browser tests** — Playwright against the real stack.
- **Lighthouse CI** — performance budget on the production build.
- **Secrets (Gitleaks) & Dependency Audit** — secret scan, ESLint on
  changed files, `pnpm audit`, NuGet vulnerability check.

The PR must also be up to date with `main` before merging. Prefer
**Rebase and merge** to keep history linear.

## Pre-commit and pre-push hooks

Husky hooks are installed on `pnpm install` (see `frontend/package.json`).
They run:

- `pre-commit`: Gitleaks secret scan, lint-staged (ESLint + Prettier),
  TypeScript typecheck, backend release build when backend files change.
- `commit-msg`: Conventional Commits validation.
- `pre-push`: frontend tests and backend tests.

Never bypass hooks with `--no-verify`.

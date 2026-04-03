# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is a **GitLab API Operations Skill Pack** — a documentation and automation toolkit packaged as an npm module for AI agents (Cursor, Claude, OpenClaw). It provides REST, GraphQL, and CLI patterns for interacting with GitLab programmatically.

## Common Commands

```bash
# Install skill into agent-specific directories
npm run install:cursor:project    # Cursor, project scope (.cursor/skills/)
npm run install:cursor:user       # Cursor, user home (~/.cursor/skills/)
npm run install:claude:user       # Claude (~/.claude/skills/)
npm run install:openclaw:user     # OpenClaw (~/.openclaw/skills/)
npm run install:custom            # Custom target (dist/skill-custom/)

# Test npm packaging without publishing
npm run pack:dry-run

# Publish to npm registry
npm run publish:public
```

The installer script (`scripts/install-skill.mjs`) accepts flags directly:
```bash
node scripts/install-skill.mjs --agent cursor --scope project
node scripts/install-skill.mjs --agent claude --scope user
node scripts/install-skill.mjs --target-dir /custom/path
```

## Architecture

**This is a documentation-as-code project** — there is no build step, no TypeScript, and no test suite. The primary artifact is a set of markdown files that AI agents consume.

### Key Files

- **`SKILL.md`** — Master skill definition consumed by AI agents; orchestrates all feature modules
- **`skill-features/`** — Modular documentation split by GitLab domain (auth, projects, repos, issues/MRs, CI/CD, security, GraphQL, validated patterns)
- **`openapi_v2.yaml`** — Complete GitLab REST API v4 OpenAPI spec (75K+ lines); used as source-of-truth for accurate endpoint definitions
- **`QUICK_REFERENCE.md`** — Top operations cheatsheet for REST/GraphQL/CLI with rate limits and HTTP codes
- **`GITLAB_API_COMPREHENSIVE_GUIDE.md`** — 25+ concrete examples across all features
- **`PRACTICAL_SCRIPTS.md`** — 20+ production-ready bash scripts

### Installer Script

`scripts/install-skill.mjs` is a Node.js ES module (requires Node >=18) that:
1. Resolves target directory based on `--agent`/`--scope`/`--target-dir` flags
2. Copies 5 markdown files + the `skill-features/` directory to the target
3. Creates a `skill-install-manifest.json` with metadata at the destination

### Skill Features Modules (skill-features/)

Feature reference modules:
- `00-auth-and-bootstrap.md` — Auth tokens, environment setup, health checks
- `01-discovery-and-projects.md` — Project/group discovery and management
- `02-repository-and-code.md` — Git operations, file management
- `03-issues-and-merge-requests.md` — Issue and MR workflows
- `04-cicd-pipelines-jobs.md` — CI/CD automation
- `05-security-and-vulnerabilities.md` — Security scanning and vulnerability management
- `06-graphql-and-glab-playbook.md` — GraphQL queries and `glab` CLI patterns
- `07-har-validated-patterns.md` — HAR-validated request/response patterns

Use-case step-by-step modules (agent-ready, very specific):
- `08-use-cases-cicd.md` — Pipeline monitoring by commit/branch, failed job detection, log extraction, retry
- `09-use-cases-vulnerabilities.md` — List active vulns (DETECTED+CONFIRMED), filter by severity/type, generate .txt report

## npm Package

Files published to npm are defined in `package.json#files`: the markdown files, `skill-features/` directory, and installer script. The `openapi_v2.yaml` is intentionally excluded (too large).

The package exposes a `gitlab-skill-install` binary pointing to `scripts/install-skill.mjs`.

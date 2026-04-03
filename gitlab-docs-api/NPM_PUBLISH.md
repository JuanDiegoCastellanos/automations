# Publicar en npm (paso a paso)

## 1) Verifica nombre del paquete

Edita `package.json`:

- `name`: debe ser único en npm (ejemplo recomendado: `@tu-scope/gitlab-api-agent-skill`)
- `version`: usa semver (`1.0.0`, `1.0.1`, etc.)

## 2) Verifica contenido a publicar

```bash
npm run pack:dry-run
```

Revisa que incluya:
- `SKILL.md`
- `skill-features/*`
- guías (`QUICK_REFERENCE.md`, `GITLAB_API_COMPREHENSIVE_GUIDE.md`, `PRACTICAL_SCRIPTS.md`)
- instalador (`scripts/install-skill.mjs`)

## 3) Login en npm

```bash
npm login
```

## 4) Publicar

```bash
# paquete público (unscoped o scoped público)
npm run publish:public
```

Si usas scope organizacional privado, ajusta access según tu plan.

## 5) Instalar desde npm

```bash
# sin instalar global, ejecución directa
npx gitlab-api-agent-skill --agent cursor --scope project
```

O global:

```bash
npm i -g gitlab-api-agent-skill
gitlab-skill-install --agent cursor --scope project
```

## 6) Targets de instalación soportados

- Cursor project: `.cursor/skills/gitlab-api-operations`
- Cursor user: `~/.cursor/skills/gitlab-api-operations`
- Claude user: `~/.claude/skills/gitlab-api-operations`
- OpenClaw user: `~/.openclaw/skills/gitlab-api-operations`

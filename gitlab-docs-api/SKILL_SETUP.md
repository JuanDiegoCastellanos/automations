# SKILL Setup (Cursor, Claude, OpenClaw)

## Estructura recomendada

Fuente única en repo:

- `SKILL.md` (índice/orquestación)
- `skill-features/*.md` (módulos por feature)
- `QUICK_REFERENCE.md`
- `GITLAB_API_COMPREHENSIVE_GUIDE.md`
- `PRACTICAL_SCRIPTS.md`

Skill activa para Cursor en proyecto:

- `.cursor/skills/gitlab-api-operations/SKILL.md`

## Instalación por script (Node)

```bash
npm run install:cursor:project
npm run install:cursor:user
npm run install:claude:user
npm run install:openclaw:user
```

Salida personalizada:

```bash
npm run install:custom
# instala en dist/skill-custom
```

## Targets por defecto

- Cursor (project): `.cursor/skills/gitlab-api-operations`
- Cursor (user): `~/.cursor/skills/gitlab-api-operations`
- Claude (user): `~/.claude/skills/gitlab-api-operations`
- OpenClaw (user): `~/.openclaw/skills/gitlab-api-operations`

## Uso recomendado en agentes

1. Cargar `SKILL.md`.
2. Cargar módulo de feature requerido (`skill-features/...`).
3. Si se necesita detalle, consultar `QUICK_REFERENCE.md` o `GITLAB_API_COMPREHENSIVE_GUIDE.md`.
4. Ejecutar flujos reproducibles desde `PRACTICAL_SCRIPTS.md`.

## Notas

- Si existe `openapi_v2.yaml`, usarlo como referencia local de precisión para REST.
- Si no existe en destino, la skill funciona igual con los módulos y guías embebidas.

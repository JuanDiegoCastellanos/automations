---
name: gitlab-api-operations
description: Opera GitLab sin UI web usando REST, GraphQL y glab. Usa esta skill para discovery, proyectos, repositorio, issues/MRs, CI/CD y seguridad/vulnerabilidades con ejemplos operativos y troubleshooting.
---

# GitLab API Operations

## Quick Start

1. Configura variables:
   - `GITLAB_HOST`
   - `GITLAB_TOKEN`
   - `TARGET_PROJECT_PATH`
   - `TARGET_GROUP_PATH`
2. Carga primero el feature solicitado.
3. Ejecuta comandos REST/GraphQL/glab.
4. Devuelve resultados estructurados + acciones recomendadas.

## Feature Files (source of truth)

- `skill-features/00-auth-and-bootstrap.md`
- `skill-features/01-discovery-and-projects.md`
- `skill-features/02-repository-and-code.md`
- `skill-features/03-issues-and-merge-requests.md`
- `skill-features/04-cicd-pipelines-jobs.md`
- `skill-features/05-security-and-vulnerabilities.md`
- `skill-features/06-graphql-and-glab-playbook.md`
- `skill-features/07-har-validated-patterns.md`

## Extended References

- `SKILL.md` (índice/orquestación principal)
- `QUICK_REFERENCE.md` (cheatsheet)
- `GITLAB_API_COMPREHENSIVE_GUIDE.md` (alto detalle)
- `PRACTICAL_SCRIPTS.md` (scripts end-to-end)
- `README.md` (índice de documentación)

## Working Rules

- Prioriza exactitud de endpoint, método, parámetros, tipos y respuestas.
- Si existe `openapi_v2.yaml`, úsalo como referencia local para REST.
- Para vulnerabilidades, usa GraphQL + paginación + evidencia de CI.
- No depender de endpoints web internos (`/-/*.json`) como fuente principal; usar REST v4 y GraphQL.
- Reporta errores con: endpoint, payload sin secretos, HTTP code, causa y siguiente acción.

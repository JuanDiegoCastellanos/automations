# Issues and Merge Requests

## Objetivo

Gestionar trabajo y code review por API: listar, crear y filtrar Issues y MRs a nivel global, grupo y proyecto.

## Endpoints clave

- Issues:
  - `GET /api/v4/issues`
  - `GET /api/v4/projects/{id}/issues`
  - `POST /api/v4/projects/{id}/issues`
  - `GET /api/v4/groups/{id}/issues`
- Merge requests:
  - `GET /api/v4/merge_requests`
  - `GET /api/v4/projects/{id}/merge_requests`
  - `POST /api/v4/projects/{id}/merge_requests`
  - `GET /api/v4/groups/{id}/merge_requests`

## Issues: ejemplos

```bash
# Issues globales
curl --request GET --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/issues?scope=all&state=opened&order_by=updated_at&sort=desc&per_page=100"

# Issues de proyecto filtrados
curl --request GET --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/issues?state=opened&labels=bug,security&issue_type=issue&per_page=100"

# Crear issue
curl --request POST --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --header "Content-Type: application/json" \
  --data '{"title":"Corregir validación JWT","description":"Se detecta bypass en middleware","labels":["security","backend"],"issue_type":"issue","confidential":true}' \
  "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/issues"
```

## Merge requests: ejemplos

```bash
# MRs globales
curl --request GET --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/merge_requests?scope=all&state=opened&per_page=100"

# MRs de proyecto
curl --request GET --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/merge_requests?state=opened&scope=all&order_by=updated_at&sort=desc&per_page=100"

# Crear MR
curl --request POST --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --header "Content-Type: application/json" \
  --data '{"title":"fix: harden auth middleware","source_branch":"fix/auth-hardening","target_branch":"main","remove_source_branch":true,"squash":true,"labels":["security","hotfix"]}' \
  "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/merge_requests"
```

## Filtros útiles para agentes

- Issues:
  - `state`, `labels`, `issue_type`, `author_id`, `assignee_id`, `created_after`, `updated_after`, `search`
- MRs:
  - `state`, `scope`, `author_id`, `reviewer_id`, `source_branch`, `target_branch`, `labels`, `wip`, `search`

## Flujo autónomo recomendado

Para "priorizar backlog de seguridad":
1. Listar issues con label `security`.
2. Ordenar por `updated_at` desc.
3. Cruzar con MRs abiertos relacionados (`search` por IID/clave).
4. Proponer plan de cierre (issue -> MR -> pipeline).

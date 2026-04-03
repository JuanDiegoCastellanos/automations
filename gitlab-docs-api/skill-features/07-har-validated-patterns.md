# HAR Validated Patterns (GitLab Web)

## Objetivo

Traducir patrones de tráfico web (`.har`) a estrategias estables para agentes.

## Observado en HAR

### Proyectos de grupo

- Web usa endpoint interno:
  - `GET /groups/<group>/-/children.json?...&page=1`
- Riesgo:
  - paginación parcial (ej. 20 por página) si no sigues `Link`.

### Pipelines

- Web mezcla:
  - `GET /<group>/<project>/-/pipelines.json`
  - GraphQL (`getPipelines`, `getPipelineDetails`, `getPipelineHeaderData`)

### Jobs y logs

- Web usa:
  - `GET /<group>/<project>/-/jobs/<id>.json`
  - `GET /<group>/<project>/-/jobs/<id>/trace`
  - GraphQL `getJob`

### Vulnerabilidades

- Web usa GraphQL con:
  - `projectVulnerabilities` (lista paginada)
  - `vulnerabilitySeveritiesCount` (totales)

## Recomendación para agentes

1. Preferir APIs estables:
   - REST v4 (`/api/v4/...`)
   - GraphQL (`/api/graphql`)
2. Usar endpoints web internos solo como referencia de comportamiento UI.
3. Implementar paginación obligatoria:
   - REST: `page/per_page` o `Link`
   - GraphQL: `after/endCursor/hasNextPage`
4. Validar consistencia:
   - `count REST/GraphQL` vs resultados recolectados.

## Mapeo sugerido

- `/-/children.json` -> `/api/v4/groups/{id}/projects?include_subgroups=true&with_shared=true`
- `/-/pipelines.json` -> `/api/v4/projects/{id}/pipelines` o GraphQL pipelines
- `/-/jobs/{id}.json` -> `/api/v4/projects/{id}/jobs/{job_id}`
- `/-/jobs/{id}/trace` -> `/api/v4/projects/{id}/jobs/{job_id}/trace`
- Vulnerabilidades UI -> GraphQL `projectVulnerabilities` + `vulnerabilitySeveritiesCount`

# Security and Vulnerabilities

## Objetivo

Habilitar un flujo autónomo para "listar vulnerabilidades del proyecto X" combinando:
- endpoints REST de seguridad disponibles en OpenAPI v2 local,
- GraphQL (fuente recomendada para objetos de vulnerabilidad),
- evidencia CI/CD y artefactos.

## REST de seguridad en OpenAPI v2 (disponible en este repo)

### NPM advisory/audit (proyecto)

- `POST /api/v4/projects/{id}/packages/npm/-/npm/v1/security/advisories/bulk`
- `POST /api/v4/projects/{id}/packages/npm/-/npm/v1/security/audits/quick`

```bash
curl --request POST --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --header "Content-Type: application/json" \
  --data '{"name":"mobilcash-web","version":"1.0.0","requires":{},"dependencies":{}}' \
  "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/packages/npm/-/npm/v1/security/advisories/bulk"

curl --request POST --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --header "Content-Type: application/json" \
  --data '{"name":"mobilcash-web","version":"1.0.0","requires":{},"dependencies":{}}' \
  "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/packages/npm/-/npm/v1/security/audits/quick"
```

### NPM advisory/audit (grupo)

- `POST /api/v4/groups/{id}/-/packages/npm/-/npm/v1/security/advisories/bulk`
- `POST /api/v4/groups/{id}/-/packages/npm/-/npm/v1/security/audits/quick`

```bash
curl --request POST --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --header "Content-Type: application/json" \
  --data '{"name":"mobilcash-web","version":"1.0.0","requires":{},"dependencies":{}}' \
  "$GITLAB_HOST/api/v4/groups/$GROUP_ENC/-/packages/npm/-/npm/v1/security/audits/quick"
```

## GraphQL recomendado para vulnerabilidades

El esquema GraphQL es versionless; para robustez, siempre hacer introspección antes de consultas críticas.

### Paso 1: introspección rápida

```bash
curl --request POST \
  --url "$GITLAB_HOST/api/graphql" \
  --header "Authorization: Bearer $GITLAB_TOKEN" \
  --header "Content-Type: application/json" \
  --data '{"query":"query { __type(name:\"Project\") { fields { name } } }"}'
```

### Paso 2: query base de vulnerabilidades (ajustar según schema)

```graphql
query($fullPath: ID!, $first: Int!, $after: String) {
  project(fullPath: $fullPath) {
    vulnerabilities(first: $first, after: $after) {
      nodes {
        id
        title
        description
        severity
        state
        reportType
        confidence
      }
      pageInfo {
        endCursor
        hasNextPage
      }
    }
  }
}
```

### Paso 3: paginación

- Inicial: `after=null`, `first=100`.
- Repetir mientras `hasNextPage=true`.
- Acumular todos los `nodes`.

## Pipeline de "listar vulnerabilidades de Mobilcash Web"

1. Resolver proyecto (`PROJECT_ENC` y `fullPath`).
2. Pull de vulnerabilidades por GraphQL paginado.
3. Pull de evidencia CI:
   - pipelines recientes (`/pipelines`)
   - jobs de seguridad (`/pipelines/{id}/jobs`)
   - traces de jobs fallidos (`/jobs/{job_id}/trace`)
4. Si aplica NPM, ejecutar audit/advisory REST.
5. Consolidar:
   - resumen por severidad (`critical/high/medium/low`)
   - resumen por estado (`detected/confirmed/resolved/...`)
   - tabla de hallazgos con evidencia (`pipeline_id`, `job_id`, `web_url`)
6. Entregar acciones sugeridas:
   - parche de dependencia
   - MR recomendado
   - variable/policy de CI a ajustar

## Formato de salida sugerido para agentes

```json
{
  "project": "group/mobilcash-web",
  "generated_at": "2026-02-18T00:00:00Z",
  "summary": {
    "total": 0,
    "by_severity": {"critical": 0, "high": 0, "medium": 0, "low": 0},
    "by_state": {"detected": 0, "confirmed": 0, "resolved": 0}
  },
  "findings": [],
  "evidence": {
    "pipelines_checked": [],
    "jobs_checked": [],
    "audit_sources": ["graphql", "npm_audit_quick"]
  }
}
```

## Nota de precisión

En este snapshot `openapi_v2.yaml`, la cobertura directa de recursos de vulnerabilidades es parcial en REST. Para cobertura completa, preferir GraphQL + introspección activa.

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

## Patrones validados con HAR de GitLab web

En tráfico real de `/-/security/vulnerability_report`, la web usa:

- `operationName: projectVulnerabilities`
  - variables observadas: `first=50`, `fullPath`, `sort=severity_desc`, `state=[]`, `dismissalReason=[]`, `reportType=[...]`
- `operationName: vulnerabilitySeveritiesCount`
  - para totales por severidad con filtros de `reportType`.

Esto confirma que para obtener "todo", el agente debe:
1. consultar `projectVulnerabilities` paginado (no solo primera página),
2. opcionalmente cruzar con `vulnerabilitySeveritiesCount` para validar conteos.

### Query recomendada (alineada al HAR)

```graphql
query projectVulnerabilities(
  $fullPath: ID!,
  $after: String,
  $first: Int = 50,
  $state: [VulnerabilityState!],
  $dismissalReason: [VulnerabilityDismissalReason!],
  $reportType: [VulnerabilityReportType!],
  $sort: VulnerabilitySort
) {
  project(fullPath: $fullPath) {
    id
    vulnerabilities(
      after: $after
      first: $first
      state: $state
      dismissalReason: $dismissalReason
      reportType: $reportType
      sort: $sort
    ) {
      nodes {
        id
        title
        state
        severity
        detectedAt
        vulnerabilityPath
        reportType
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
}
```

### Query de conteo por severidad

```graphql
query vulnerabilitySeveritiesCount(
  $fullPath: ID!,
  $state: [VulnerabilityState!],
  $dismissalReason: [VulnerabilityDismissalReason!],
  $reportType: [VulnerabilityReportType!],
  $capped: Boolean = true
) {
  project(fullPath: $fullPath) {
    id
    vulnerabilitySeveritiesCount(
      state: $state
      dismissalReason: $dismissalReason
      reportType: $reportType
      capped: $capped
    ) {
      critical
      high
      medium
      low
      info
      unknown
    }
  }
}
```

## Script robusto: extraer TODAS las vulnerabilidades (GraphQL paginado)

```bash
#!/usr/bin/env bash
set -euo pipefail

FULL_PATH="${1:-$TARGET_PROJECT_PATH}"
AFTER="null"
OUT="[]"

while true; do
  PAYLOAD="$(jq -cn \
    --arg fp "$FULL_PATH" \
    --argjson after "$AFTER" \
    '{
      operationName:"projectVulnerabilities",
      variables:{
        fullPath:$fp,
        after:$after,
        first:50,
        sort:"severity_desc",
        state:[],
        dismissalReason:[],
        reportType:["API_FUZZING","CONTAINER_SCANNING","COVERAGE_FUZZING","DAST","DEPENDENCY_SCANNING","SAST","SECRET_DETECTION","GENERIC"]
      },
      query:"query projectVulnerabilities($fullPath: ID!, $after: String, $first: Int = 50, $state: [VulnerabilityState!], $dismissalReason: [VulnerabilityDismissalReason!], $reportType: [VulnerabilityReportType!], $sort: VulnerabilitySort) { project(fullPath: $fullPath) { vulnerabilities(after: $after, first: $first, state: $state, dismissalReason: $dismissalReason, reportType: $reportType, sort: $sort) { nodes { id title state severity detectedAt vulnerabilityPath reportType } pageInfo { hasNextPage endCursor } } } }"
    }')"

  RESP="$(curl --silent --show-error \
    --request POST \
    --url "$GITLAB_HOST/api/graphql" \
    --header "Authorization: Bearer $GITLAB_TOKEN" \
    --header "Content-Type: application/json" \
    --data "$PAYLOAD")"

  NODES="$(echo "$RESP" | jq '.data.project.vulnerabilities.nodes // []')"
  OUT="$(jq -c --argjson a "$OUT" --argjson b "$NODES" -n '$a + $b')"

  HAS_NEXT="$(echo "$RESP" | jq -r '.data.project.vulnerabilities.pageInfo.hasNextPage // false')"
  if [ "$HAS_NEXT" != "true" ]; then
    break
  fi

  CURSOR="$(echo "$RESP" | jq -r '.data.project.vulnerabilities.pageInfo.endCursor')"
  AFTER="$(jq -cn --arg c "$CURSOR" '$c')"
done

echo "$OUT" | jq -r 'unique_by(.id)'
```

## Runbook anti-fallos (casos reales del transcript)

### 1) Validar conectividad antes de consultar

```bash
curl --silent --show-error --fail \
  --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/metadata" | jq .
```

Si falla con `Could not resolve host`:
- `GITLAB_HOST` está mal, o
- el entorno no tiene acceso DNS/red a esa instancia.

No continuar con GraphQL/REST hasta resolver conectividad.

### 2) Usar header correcto para GraphQL

Preferido:
- `Authorization: Bearer $GITLAB_TOKEN`

Evitar asumir que `PRIVATE-TOKEN` funciona siempre en GraphQL.

### 3) Evitar errores de comillas JSON/curl (error code 3)

No armar JSON manual con comillas escapadas largas en línea.
Usar `jq -n` o heredoc.

Ejemplo seguro:

```bash
QUERY='query($fullPath: ID!, $state: [VulnerabilityState!], $after: String) {
  project(fullPath: $fullPath) {
    vulnerabilities(state: $state, first: 100, after: $after) {
      nodes { id title severity state reportType confidence description vulnerabilityPath }
      pageInfo { hasNextPage endCursor }
    }
  }
}'

PAYLOAD="$(jq -cn \
  --arg q "$QUERY" \
  --arg fp "$TARGET_PROJECT_PATH" \
  '{
    query:$q,
    variables:{
      fullPath:$fp,
      state:["DETECTED","CONFIRMED"],
      after:null
    }
  }')"

curl --silent --show-error --fail \
  --request POST "$GITLAB_HOST/api/graphql" \
  --header "Authorization: Bearer $GITLAB_TOKEN" \
  --header "Content-Type: application/json" \
  --data-binary "$PAYLOAD" | jq .
```

### 4) Regla de ejecución para agentes

Orden obligatorio:
1. healthcheck de host (`/api/v4/metadata`)
2. query GraphQL mínima (`currentUser`)
3. query `projectVulnerabilities` paginada
4. validación de conteos (`vulnerabilitySeveritiesCount`)

### 5) Fallback controlado

Si GraphQL falla:
- Reportar causa exacta (`dns`, `401`, `403`, `schema`, `timeout`).
- Reintentar con payload seguro.
- Solo después evaluar fallback REST (si endpoint existe en esa instancia).

No afirmar "query incorrecta" sin validar conectividad.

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

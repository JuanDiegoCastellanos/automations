# Casos de Uso: CI/CD — Pipelines y Jobs

> **Para agentes:** Este archivo contiene flujos paso a paso. Sigue cada paso en orden. No saltes pasos. Usa los comandos exactos indicados.

---

## Variables de entorno requeridas antes de comenzar

```bash
# OBLIGATORIO: definir estas variables antes de cualquier operación
export GITLAB_HOST="https://gitlab.com"          # URL de tu instancia GitLab (sin / al final)
export GITLAB_TOKEN="glpat-xxxxxxxxxxxx"          # Personal Access Token con scope api o read_api
export TARGET_PROJECT_PATH="grupo/proyecto"       # Ej: myorg/backend-api

# Encodificación del path (necesaria para REST)
export PROJECT_ENC=$(python3 -c "import urllib.parse, os; print(urllib.parse.quote(os.environ['TARGET_PROJECT_PATH'], safe=''))")
```

---

## CASO DE USO 1: ¿Qué job falló en el último pipeline de una rama?

**Cuándo usar:** el usuario dice "qué falló en el último pipeline", "dime qué job falló", "por qué falló el CI"

### Paso 1 — Obtener el último pipeline de la rama

```bash
# Reemplaza NOMBRE_DE_RAMA con la rama real (ej: main, develop, feature/login)
BRANCH="main"

curl --silent --show-error \
  --request GET \
  --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/pipelines?ref=$BRANCH&order_by=id&sort=desc&per_page=1" \
  | jq '.[0]'
```

**Resultado esperado (campos importantes):**
```json
{
  "id": 12345,
  "iid": 42,
  "status": "failed",
  "ref": "main",
  "sha": "a1b2c3d4...",
  "created_at": "2026-02-26T10:00:00Z",
  "web_url": "https://gitlab.com/grupo/proyecto/-/pipelines/12345"
}
```

> **Guarda el campo `id`** — ese es el `PIPELINE_ID`. Si `status` no es `failed`, el pipeline no falló.

### Paso 2 — Obtener los jobs del pipeline y filtrar los fallidos

```bash
PIPELINE_ID=12345   # Reemplaza con el id del paso 1

curl --silent --show-error \
  --request GET \
  --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/pipelines/$PIPELINE_ID/jobs?per_page=100" \
  | jq '[.[] | select(.status == "failed") | {id, name, stage, status, failure_reason, allow_failure, started_at, finished_at, duration, web_url}]'
```

**Resultado esperado:**
```json
[
  {
    "id": 67890,
    "name": "unit-tests",
    "stage": "test",
    "status": "failed",
    "failure_reason": "script_failure",
    "allow_failure": false,
    "started_at": "2026-02-26T10:01:00Z",
    "finished_at": "2026-02-26T10:03:00Z",
    "duration": 120.5,
    "web_url": "https://gitlab.com/grupo/proyecto/-/jobs/67890"
  }
]
```

> **Guarda el campo `id` de cada job fallido** — ese es el `JOB_ID`.

**Valores de `failure_reason`:**
- `script_failure` — el script retornó exit code != 0 (error real en el código)
- `runner_system_failure` — problema en el runner (no en tu código)
- `missing_dependency_failure` — dependencia faltante entre jobs
- `runner_unsupported` — runner no compatible
- `stuck_or_timeout_failure` — timeout excedido
- `job_execution_timeout` — el job superó el tiempo límite configurado
- `api_failure` — fallo en llamada a API interna
- `unknown_failure` — causa desconocida

### Paso 3 — Obtener el log completo del job fallido

```bash
JOB_ID=67890   # Reemplaza con el id del job fallido del paso 2

curl --silent --show-error \
  --request GET \
  --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/jobs/$JOB_ID/trace"
```

> El log viene como texto plano. Puede contener caracteres de control ANSI para colores. Si quieres limpiarlos:

```bash
curl --silent \
  --request GET \
  --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/jobs/$JOB_ID/trace" \
  | sed 's/\x1b\[[0-9;]*m//g'
```

### Paso 4 — Resumen para el usuario

Con la información de los pasos anteriores, reportar:
1. `pipeline_id`, `status`, `sha`, `web_url` del pipeline
2. Lista de jobs fallidos con `name`, `stage`, `failure_reason`
3. Las últimas 50 líneas del log de cada job fallido (busca el error concreto)

---

## CASO DE USO 2: Acabo de hacer push — ¿cómo va mi pipeline?

**Cuándo usar:** el usuario dice "acabo de hacer push del commit X en la rama Y, dime cómo va", "monitorea mi pipeline", "el commit dice 'fix: login bug', ¿ya terminó?"

### Paso 1 — Buscar el pipeline por SHA del commit O por rama

**Opción A — Si tienes el SHA exacto del commit:**
```bash
COMMIT_SHA="a1b2c3d4e5f6..."   # SHA completo o parcial del commit

curl --silent --show-error \
  --request GET \
  --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/pipelines?sha=$COMMIT_SHA&order_by=id&sort=desc&per_page=5" \
  | jq '.[] | {id, iid, status, ref, sha, created_at, web_url}'
```

**Opción B — Si solo tienes el nombre del commit (mensaje), busca el SHA primero:**
```bash
BRANCH="main"       # Rama donde se hizo push
COMMIT_MSG="fix: login bug"   # Parte del mensaje del commit

# Buscar el commit por mensaje en la rama
curl --silent --show-error \
  --request GET \
  --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/repository/commits?ref_name=$BRANCH&per_page=20" \
  | jq --arg msg "$COMMIT_MSG" '[.[] | select(.title | contains($msg))] | .[0] | {id, short_id, title, created_at}'
```

> El campo `id` del commit es el SHA. Guárdalo para el siguiente paso.

**Opción C — Si tienes rama y quieres el pipeline más reciente de esa rama:**
```bash
BRANCH="feature/login-fix"

curl --silent --show-error \
  --request GET \
  --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/pipelines?ref=$BRANCH&order_by=id&sort=desc&per_page=1" \
  | jq '.[0] | {id, iid, status, ref, sha, created_at, updated_at, web_url}'
```

### Paso 2 — Ver el estado del pipeline en detalle

```bash
PIPELINE_ID=12345   # Del paso anterior

curl --silent --show-error \
  --request GET \
  --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/pipelines/$PIPELINE_ID" \
  | jq '{id, iid, status, ref, sha, source, created_at, updated_at, finished_at, duration, web_url}'
```

**Valores posibles de `status`:**
- `created` — creado, aún no inició
- `waiting_for_resource` — esperando runner disponible
- `preparing` — preparando el entorno
- `pending` — en cola
- `running` — ejecutándose ahora mismo
- `success` — terminó exitosamente ✅
- `failed` — falló ❌
- `canceled` — fue cancelado
- `skipped` — fue omitido
- `manual` — esperando aprobación manual
- `scheduled` — programado para más tarde

> Si `status` es `running` o `pending`, el pipeline aún no termina. Espera y repite este paso.

### Paso 3 — Ver el estado de cada job del pipeline

```bash
curl --silent --show-error \
  --request GET \
  --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/pipelines/$PIPELINE_ID/jobs?per_page=100" \
  | jq '[.[] | {id, name, stage, status, allow_failure, started_at, finished_at, duration, failure_reason, web_url}] | sort_by(.id)'
```

### Paso 4 — Si hay jobs fallidos, obtener su log

```bash
# Reemplaza con cada JOB_ID fallido del paso anterior
JOB_ID=67890

curl --silent --show-error \
  --request GET \
  --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/jobs/$JOB_ID/trace" \
  | sed 's/\x1b\[[0-9;]*m//g'
```

---

## CASO DE USO 3: Ver todos los pipelines activos (running/pending) del proyecto

```bash
curl --silent --show-error \
  --request GET \
  --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/pipelines?scope=running&per_page=20" \
  | jq '[.[] | {id, ref, sha, status, created_at, web_url}]'

curl --silent --show-error \
  --request GET \
  --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/pipelines?scope=pending&per_page=20" \
  | jq '[.[] | {id, ref, sha, status, created_at, web_url}]'
```

---

## CASO DE USO 4: Reintentar un pipeline o job fallido

**Reintentar pipeline completo:**
```bash
PIPELINE_ID=12345

curl --silent --show-error \
  --request POST \
  --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/pipelines/$PIPELINE_ID/retry" \
  | jq '{id, status, web_url}'
```

**Reintentar solo un job:**
```bash
JOB_ID=67890

curl --silent --show-error \
  --request POST \
  --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/jobs/$JOB_ID/retry" \
  | jq '{id, name, status, web_url}'
```

---

## CASO DE USO 5: GraphQL alternativo para pipelines (cuando REST no es suficiente)

Usar GraphQL cuando necesitas datos más ricos en una sola consulta.

### Query: último pipeline de una rama con todos sus jobs

```bash
QUERY='query getPipelineWithJobs($fullPath: ID!, $ref: String) {
  project(fullPath: $fullPath) {
    pipelines(ref: $ref, first: 1) {
      nodes {
        id
        iid
        status
        ref
        sha
        createdAt
        finishedAt
        duration
        jobs {
          nodes {
            id
            name
            status
            stage {
              name
            }
            allowFailure
            failureReason
            startedAt
            finishedAt
            duration
            detailedStatus {
              label
              tooltip
            }
            webPath
          }
        }
      }
    }
  }
}'

PAYLOAD=$(jq -cn \
  --arg q "$QUERY" \
  --arg fp "$TARGET_PROJECT_PATH" \
  --arg ref "main" \
  '{query: $q, variables: {fullPath: $fp, ref: $ref}}')

curl --silent --show-error \
  --request POST \
  --url "$GITLAB_HOST/api/graphql" \
  --header "Authorization: Bearer $GITLAB_TOKEN" \
  --header "Content-Type: application/json" \
  --data-binary "$PAYLOAD" \
  | jq '.data.project.pipelines.nodes[0]'
```

### Query: pipeline por SHA específico

```bash
QUERY='query getPipelineBySha($fullPath: ID!, $sha: String) {
  project(fullPath: $fullPath) {
    pipelines(sha: $sha, first: 1) {
      nodes {
        id
        iid
        status
        ref
        sha
        createdAt
        finishedAt
        jobs {
          nodes {
            id
            name
            status
            stage { name }
            failureReason
            allowFailure
          }
        }
      }
    }
  }
}'

COMMIT_SHA="a1b2c3d4e5f6"

PAYLOAD=$(jq -cn \
  --arg q "$QUERY" \
  --arg fp "$TARGET_PROJECT_PATH" \
  --arg sha "$COMMIT_SHA" \
  '{query: $q, variables: {fullPath: $fp, sha: $sha}}')

curl --silent --show-error \
  --request POST \
  --url "$GITLAB_HOST/api/graphql" \
  --header "Authorization: Bearer $GITLAB_TOKEN" \
  --header "Content-Type: application/json" \
  --data-binary "$PAYLOAD" \
  | jq '.data.project.pipelines.nodes[0]'
```

---

## Referencia rápida de endpoints CI/CD

| Acción | Método | Endpoint |
|--------|--------|----------|
| Listar pipelines | GET | `/api/v4/projects/{id}/pipelines` |
| Detalle de pipeline | GET | `/api/v4/projects/{id}/pipelines/{pipeline_id}` |
| Jobs de pipeline | GET | `/api/v4/projects/{id}/pipelines/{pipeline_id}/jobs` |
| Log de job (trace) | GET | `/api/v4/projects/{id}/jobs/{job_id}/trace` |
| Reintentar pipeline | POST | `/api/v4/projects/{id}/pipelines/{pipeline_id}/retry` |
| Cancelar pipeline | POST | `/api/v4/projects/{id}/pipelines/{pipeline_id}/cancel` |
| Reintentar job | POST | `/api/v4/projects/{id}/jobs/{job_id}/retry` |
| Cancelar job | POST | `/api/v4/projects/{id}/jobs/{job_id}/cancel` |
| Crear pipeline | POST | `/api/v4/projects/{id}/pipeline` |

## Parámetros de filtro para GET pipelines

| Parámetro | Tipo | Valores posibles |
|-----------|------|-----------------|
| `ref` | string | nombre de rama o tag |
| `sha` | string | SHA del commit |
| `status` | string | `created`, `waiting_for_resource`, `preparing`, `pending`, `running`, `failed`, `success`, `canceled`, `skipped`, `manual`, `scheduled` |
| `scope` | string | `running`, `pending`, `finished`, `branches`, `tags` |
| `order_by` | string | `id`, `status`, `ref`, `updated_at`, `user_id` |
| `sort` | string | `asc`, `desc` |
| `source` | string | `push`, `web`, `trigger`, `schedule`, `api`, `external`, `pipeline`, `chat`, `webide`, `merge_request_event`, `external_pull_request_event`, `parent_pipeline`, `ondemand_dast_scan`, `ondemand_dast_validation` |

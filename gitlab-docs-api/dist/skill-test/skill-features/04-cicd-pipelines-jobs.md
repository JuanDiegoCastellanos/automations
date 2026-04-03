# CI/CD Pipelines and Jobs

## Objetivo

Automatizar observabilidad y control de ejecución CI: pipelines, jobs, retries, cancelaciones, traces y variables.

## Endpoints clave

- `GET /api/v4/projects/{id}/pipelines`
- `POST /api/v4/projects/{id}/pipeline`
- `GET /api/v4/projects/{id}/pipelines/{pipeline_id}`
- `GET /api/v4/projects/{id}/pipelines/{pipeline_id}/jobs`
- `GET /api/v4/projects/{id}/pipelines/{pipeline_id}/variables`
- `POST /api/v4/projects/{id}/pipelines/{pipeline_id}/retry`
- `POST /api/v4/projects/{id}/pipelines/{pipeline_id}/cancel`
- `GET /api/v4/projects/{id}/jobs`
- `GET /api/v4/projects/{id}/jobs/{job_id}`
- `GET /api/v4/projects/{id}/jobs/{job_id}/trace`
- `POST /api/v4/projects/{id}/jobs/{job_id}/retry`
- `POST /api/v4/projects/{id}/jobs/{job_id}/cancel`
- `GET|POST /api/v4/projects/{id}/variables`

## Ejemplos de consumo

```bash
# Pipelines fallidos recientes
curl --request GET --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/pipelines?status=failed&order_by=updated_at&sort=desc&per_page=100"

# Crear pipeline con variables
curl --request POST --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --header "Content-Type: application/json" \
  --data '{"ref":"main","variables":[{"key":"SECURITY_SCAN","value":"true","variable_type":"env_var"}]}' \
  "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/pipeline"

# Jobs de pipeline
curl --request GET --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/pipelines/<pipeline_id>/jobs?per_page=100"

# Jobs por scope
curl --request GET --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/jobs?scope[]=failed&scope[]=running&per_page=100"

# Trace de job
curl --request GET --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/jobs/<job_id>/trace"
```

## Control de ejecución

```bash
# Retry/cancel pipeline
curl --request POST --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/pipelines/<pipeline_id>/retry"
curl --request POST --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/pipelines/<pipeline_id>/cancel"

# Retry/cancel job
curl --request POST --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/jobs/<job_id>/retry"
curl --request POST --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/jobs/<job_id>/cancel"
```

## Variables de proyecto

```bash
# Listar
curl --request GET --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/variables"

# Crear
curl --request POST --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --header "Content-Type: application/json" \
  --data '{"key":"DAST_MODE","value":"active","protected":false,"masked":false}' \
  "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/variables"
```

## Flujo autónomo recomendado

Para "diagnosticar fallos de pipeline":
1. Listar pipelines `status=failed`.
2. Tomar último `pipeline_id`.
3. Listar jobs del pipeline y filtrar `status=failed`.
4. Descargar `trace` del job fallido.
5. Clasificar causa (test, build, auth, timeout, dependency).

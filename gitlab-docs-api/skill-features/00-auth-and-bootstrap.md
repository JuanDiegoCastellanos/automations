# Auth and Bootstrap

## Objetivo

Establecer un contexto reproducible para operar GitLab por REST, GraphQL y CLI sin interfaz web.

## Variables runtime

### Opción A — cargar desde .env (recomendado)

El repositorio incluye un archivo `.env` en la raíz con todas las variables configuradas.
**Siempre cargar esto primero antes de ejecutar cualquier script o comando:**

```bash
# Desde la raíz del repositorio gitlab-docs-api
source .env

# Verificar que cargaron bien
echo "Host:    $GITLAB_HOST"
echo "Proyecto: $TARGET_PROJECT_PATH"
echo "Token:   ${GITLAB_TOKEN:0:12}..."   # muestra solo los primeros caracteres
```

Contenido del `.env`:
```bash
GITLAB_HOST=https://gitlab.com
GITLAB_TOKEN=glpat-REEMPLAZA_CON_TU_TOKEN
PROJECT_ID=56704650
TARGET_PROJECT_PATH=grupo/proyecto
TARGET_GROUP_PATH=grupo
```

> El `.env` está en `.gitignore` — no se sube al repo ni se publica en npm.

### Opción B — exportar manualmente

```bash
export GITLAB_HOST="https://gitlab.com"
export GITLAB_TOKEN="glpat-xxxxxxxxxxxx"
export PROJECT_ID="56704650"
export TARGET_PROJECT_PATH="grupo/proyecto"
export TARGET_GROUP_PATH="grupo"
```

## URL encoding de rutas namespaced

```bash
export PROJECT_ENC="$(python - <<'PY'
import os, urllib.parse
print(urllib.parse.quote(os.environ['TARGET_PROJECT_PATH'], safe=''))
PY
)"
export GROUP_ENC="$(python - <<'PY'
import os, urllib.parse
print(urllib.parse.quote(os.environ['TARGET_GROUP_PATH'], safe=''))
PY
)"
```

## REST auth

```bash
curl --request GET \
  --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/metadata"
```

## GraphQL auth

```bash
curl --request POST \
  --url "$GITLAB_HOST/api/graphql" \
  --header "Authorization: Bearer $GITLAB_TOKEN" \
  --header "Content-Type: application/json" \
  --data '{"query":"query { currentUser { id username name } }"}'
```

## glab auth

```bash
export GL_HOST="$GITLAB_HOST"
export NO_PROMPT=true
export GITLAB_TOKEN="$GITLAB_TOKEN"
glab auth status || glab auth login
```

## Health checks minimos

```bash
# API metadata
curl --request GET --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/metadata"

# Usuario autenticado (GraphQL)
curl --request POST --url "$GITLAB_HOST/api/graphql" \
  --header "Authorization: Bearer $GITLAB_TOKEN" \
  --header "Content-Type: application/json" \
  --data '{"query":"query { currentUser { username } }"}'

# CLI
glab api "/user"
```

## Errores comunes

- `401 Unauthorized`: token inválido, expirado o sin scope.
- `403 Forbidden`: token válido pero sin permisos sobre recurso.
- `404 Not Found`: path no encoded o recurso fuera de alcance.
- `429 Too Many Requests`: aplicar backoff y reducir paralelismo.

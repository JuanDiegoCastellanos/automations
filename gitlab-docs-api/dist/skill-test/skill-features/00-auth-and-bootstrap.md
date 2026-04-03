# Auth and Bootstrap

## Objetivo

Establecer un contexto reproducible para operar GitLab por REST, GraphQL y CLI sin interfaz web.

## Variables runtime

```bash
export GITLAB_HOST="https://gitlab.com"
export GITLAB_TOKEN="<personal_access_token>"
export GITLAB_USER="<username>"
export TARGET_PROJECT_PATH="group/project"
export TARGET_GROUP_PATH="group"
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

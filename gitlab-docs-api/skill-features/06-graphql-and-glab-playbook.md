# GraphQL and glab Playbook

## Objetivo

Estandarizar operación avanzada por GraphQL y por `glab api` para agentes autónomos.

## GraphQL: patrones

### Query con variables

```bash
curl --request POST \
  --url "$GITLAB_HOST/api/graphql" \
  --header "Authorization: Bearer $GITLAB_TOKEN" \
  --header "Content-Type: application/json" \
  --data '{"query":"query($fullPath: ID!){ project(fullPath:$fullPath){ id fullPath } }","variables":{"fullPath":"'"$TARGET_PROJECT_PATH"'"}}'
```

### Introspección de tipo

```bash
curl --request POST \
  --url "$GITLAB_HOST/api/graphql" \
  --header "Authorization: Bearer $GITLAB_TOKEN" \
  --header "Content-Type: application/json" \
  --data '{"query":"query { __type(name:\"Query\") { fields { name } } }"}'
```

### Reglas de calidad GraphQL

- Usar `variables` para no exceder 10k chars.
- Mantener complejidad bajo límite (auth: 250).
- Tratar Global IDs como opacos (`gid://gitlab/...`).
- Implementar paginación por `pageInfo`.

## glab: comandos útiles

```bash
# Estado
glab auth status
glab api "/user"

# REST por API
glab api "/projects/$PROJECT_ENC"
glab api "/projects/$PROJECT_ENC/issues?state=opened&per_page=100" --paginate
glab api "/projects/$PROJECT_ENC/merge_requests?scope=all&state=opened&per_page=100" --paginate
glab api "/projects/$PROJECT_ENC/pipelines?per_page=100" --paginate

# GraphQL por CLI
glab api graphql -f query='query { currentUser { id username name } }'
glab api graphql -f query='query { __type(name:"Project") { fields { name } } }'
```

## Plantilla de ejecución autónoma

1. Validar auth (`glab auth status` o ping API).
2. Resolver proyecto/grupo.
3. Ejecutar feature workflow (archivo correspondiente).
4. Guardar resultados JSON intermedios.
5. Generar resumen final + acciones.

## Convención de salida

- `status`: `ok|partial|error`
- `scope`: `project|group|instance`
- `operations`: lista de llamadas ejecutadas
- `errors`: lista normalizada `{http_code, endpoint, message}`
- `artifacts`: archivos JSON/CSV/reportes generados

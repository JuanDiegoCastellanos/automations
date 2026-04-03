# Discovery and Projects

## Objetivo

Descubrir alcance (grupos/proyectos accesibles), resolver IDs y leer metadatos para alimentar flujos automáticos.

## Endpoints base (REST)

- `GET /api/v4/projects`
- `GET /api/v4/projects/{id}`
- `GET /api/v4/groups/{id}/projects`
- `GET /api/v4/groups/{id}/subgroups`
- `GET /api/v4/groups/{id}/descendant_groups`
- `GET /api/v4/issues`
- `GET /api/v4/merge_requests`

## Ejemplos operativos

### Listar proyectos visibles

```bash
curl --request GET --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects?membership=true&order_by=last_activity_at&sort=desc&per_page=100"
```

### Obtener proyecto por path o ID

```bash
curl --request GET --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC?statistics=true&license=true"
```

### Proyectos de grupo (incluyendo subgrupos)

```bash
curl --request GET --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/groups/$GROUP_ENC/projects?include_subgroups=true&with_security_reports=true&per_page=100"
```

### Jerarquía de grupos

```bash
curl --request GET --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/groups/$GROUP_ENC/subgroups?per_page=100"
curl --request GET --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/groups/$GROUP_ENC/descendant_groups?per_page=100"
```

### Issues y MRs globales accesibles (usuario autenticado)

```bash
curl --request GET --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/issues?scope=all&state=opened&per_page=100"
curl --request GET --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/merge_requests?scope=all&state=opened&per_page=100"
```

## Bootstrap para agentes (paso a paso)

1. Resolver `GROUP_ENC` y/o `PROJECT_ENC`.
2. Consultar proyecto `GET /projects/{id}`.
3. Validar features activas (`issues_enabled`, `merge_requests_enabled`, `jobs_enabled`).
4. Calcular alcance:
   - proyecto único
   - grupo completo
   - grupo + descendientes
5. Persistir mapa `{project_id, path_with_namespace, web_url, default_branch}`.

## Buenas prácticas

- Siempre usar `per_page` explícito.
- Para conjuntos grandes, seguir header `Link` y paginar.
- En errores, devolver request URL final sin token.

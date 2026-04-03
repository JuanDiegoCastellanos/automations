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

## Hallazgos verificados en HAR (importante)

- En web GitLab, el listado de proyectos de grupo observado usa endpoint interno:
  - `GET /groups/<group>/-/children.json?active=true&filter=&sort=updated_desc&page=1`
- Ese endpoint pagina por defecto en bloques pequeños (se observó `per_page=20`) y si no sigues `Link`, faltan proyectos.
- Para agentes, usar API estable:
  - `GET /api/v4/groups/{id}/projects?include_subgroups=true&per_page=100` + paginación completa.

## Script robusto: listar TODOS los proyectos de un grupo

```bash
#!/usr/bin/env bash
set -euo pipefail

BASE="$GITLAB_HOST/api/v4/groups/$GROUP_ENC/projects?include_subgroups=true&with_shared=true&per_page=100&page="
PAGE=1
OUT="[]"

while true; do
  RESP="$(curl --silent --show-error \
    --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
    --url "${BASE}${PAGE}")"

  COUNT="$(echo "$RESP" | jq 'length')"
  if [ "$COUNT" -eq 0 ]; then
    break
  fi

  OUT="$(jq -c --argjson a "$OUT" --argjson b "$RESP" -n '$a + $b')"
  PAGE=$((PAGE + 1))
done

echo "$OUT" | jq -r 'unique_by(.id) | sort_by(.path_with_namespace) | .[] | [.id,.path_with_namespace,.visibility] | @tsv'
```

## Checklist anti-omisión de proyectos

1. `include_subgroups=true`
2. `with_shared=true` (si aplica)
3. `per_page=100`
4. recorrer páginas hasta respuesta vacía
5. deduplicar por `id`

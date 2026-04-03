# Repository and Code

## Objetivo

Inspeccionar y manipular contenido de repositorio: ramas, commits, archivos y comparaciones.

## Endpoints clave

- `GET /api/v4/projects/{id}/repository/tree`
- `GET /api/v4/projects/{id}/repository/branches`
- `GET /api/v4/projects/{id}/repository/branches/{branch}`
- `POST /api/v4/projects/{id}/repository/branches/{branch}/protect`
- `POST /api/v4/projects/{id}/repository/branches/{branch}/unprotect`
- `GET /api/v4/projects/{id}/repository/commits`
- `GET /api/v4/projects/{id}/repository/commits/{sha}`
- `GET /api/v4/projects/{id}/repository/commits/{sha}/diff`
- `GET /api/v4/projects/{id}/repository/compare`
- `GET|HEAD|POST|PUT|DELETE /api/v4/projects/{id}/repository/files/{file_path}`
- `GET /api/v4/projects/{id}/repository/files/{file_path}/raw`

## Ejemplos

### Tree recursivo

```bash
curl --request GET --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/repository/tree?ref=main&recursive=true&pagination=keyset&per_page=100"
```

### Branches

```bash
curl --request GET --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/repository/branches?search=release&per_page=100"

curl --request GET --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/repository/branches/main"
```

### Commits y diff

```bash
curl --request GET --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/repository/commits?ref_name=main&per_page=100"

curl --request GET --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/repository/commits/<sha>/diff"
```

### Compare

```bash
curl --request GET --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/repository/compare?from=main&to=feature-hardening&straight=false"
```

### Files API

```bash
export FILE_ENC="src%2Fmain.ts"

# HEAD metadata
curl --head --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/repository/files/$FILE_ENC?ref=main"

# GET file object
curl --request GET --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/repository/files/$FILE_ENC?ref=main"

# GET raw
curl --request GET --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/repository/files/$FILE_ENC/raw?ref=main"
```

### Crear/actualizar/eliminar archivo

```bash
# create
curl --request POST --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --header "Content-Type: application/json" \
  --data '{"branch":"main","commit_message":"create security note","content":"hardening checklist","encoding":"text"}' \
  "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/repository/files/docs%2Fsecurity-checklist.md"

# update
curl --request PUT --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --header "Content-Type: application/json" \
  --data '{"branch":"main","commit_message":"update security note","content":"updated checklist","encoding":"text"}' \
  "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/repository/files/docs%2Fsecurity-checklist.md"

# delete
curl --request DELETE --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC/repository/files/docs%2Fsecurity-checklist.md?branch=main&commit_message=remove%20note"
```

## Uso autónomo sugerido

Para "revisar cambios sensibles":
1. Obtener commits recientes.
2. Traer diffs por commit.
3. Filtrar paths críticos (`auth`, `payments`, `config`, `ci`).
4. Reportar riesgos y archivos impactados.

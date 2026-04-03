# Caso de Uso: Limpieza de Artefactos CI/CD

> **Para agentes:** Este archivo contiene el flujo completo para eliminar artefactos de jobs de un proyecto GitLab. Sigue los pasos en orden. Usa siempre variables de entorno para el token, nunca valores hardcodeados.

---

## Variables de entorno requeridas

```bash
export GITLAB_HOST="https://gitlab.com"       # Sin / al final
export GITLAB_TOKEN="glpat-xxxxxxxxxxxx"       # Personal Access Token con scope api
export PROJECT_ID="56704650"                   # ID numérico del proyecto (no el path)
```

> Para obtener el PROJECT_ID si solo tienes el path:
> ```bash
> export TARGET_PROJECT_PATH="grupo/proyecto"
> export PROJECT_ENC=$(python3 -c "import urllib.parse, os; print(urllib.parse.quote(os.environ['TARGET_PROJECT_PATH'], safe=''))")
> curl -s --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
>   "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC" | jq '.id'
> ```

---

## Endpoint utilizado

| Acción | Método | Endpoint |
|--------|--------|----------|
| Listar jobs del proyecto | GET | `/api/v4/projects/{id}/jobs` |
| Eliminar artefactos de un job | DELETE | `/api/v4/projects/{id}/jobs/{job_id}/artifacts` |
| Eliminar artefactos por ref+job_name | DELETE | `/api/v4/projects/{id}/jobs/artifacts/{ref_name}` |

**Notas importantes sobre DELETE artefactos:**
- Respuesta exitosa: `HTTP 204 No Content` (sin body)
- Requiere scope `api` en el token (no solo `read_api`)
- Solo elimina artefactos, no el job ni su log/trace
- No se puede deshacer

---

## CASO DE USO: Eliminar artefactos de todos los jobs excepto los de hoy

### Script completo con opciones de personalización

```bash
#!/usr/bin/env bash
# artifacts_cleanup.sh
# Elimina artefactos de jobs de un proyecto GitLab, con exclusiones configurables.
#
# Uso:
#   bash artifacts_cleanup.sh                        # Elimina todo excepto jobs de hoy
#   bash artifacts_cleanup.sh --dry-run              # Simula sin eliminar nada
#   bash artifacts_cleanup.sh --keep-days 7          # Conserva los últimos 7 días
#   bash artifacts_cleanup.sh --keep-days 30 --dry-run
#   bash artifacts_cleanup.sh --ref main             # Solo jobs de la rama main
#   bash artifacts_cleanup.sh --scope failed         # Solo jobs fallidos

set -euo pipefail

# ── Configuración ────────────────────────────────────────────────────────────
: "${GITLAB_HOST:?ERROR: define GITLAB_HOST (ej: https://gitlab.com)}"
: "${GITLAB_TOKEN:?ERROR: define GITLAB_TOKEN}"
: "${PROJECT_ID:?ERROR: define PROJECT_ID}"

DRY_RUN=false
KEEP_DAYS=0          # 0 = conservar solo hoy; 1 = conservar hoy y ayer; etc.
FILTER_REF=""        # Vacío = todas las ramas
FILTER_SCOPE=""      # Vacío = todos los estados: created pending running failed success canceled skipped manual
BATCH_SIZE=100
SLEEP_BETWEEN_PAGES=0.2   # segundos entre páginas (respetar rate limit)
SLEEP_BETWEEN_DELETES=0.1 # segundos entre deletes

# ── Parsear argumentos ───────────────────────────────────────────────────────
while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run)     DRY_RUN=true ;;
    --keep-days)   KEEP_DAYS="$2"; shift ;;
    --ref)         FILTER_REF="$2"; shift ;;
    --scope)       FILTER_SCOPE="$2"; shift ;;
    *) echo "Argumento desconocido: $1"; exit 1 ;;
  esac
  shift
done

# ── Calcular fecha de corte ──────────────────────────────────────────────────
# Los jobs con finished_at >= CUTOFF_DATE serán conservados
CUTOFF_DATE=$(date -u -d "today -${KEEP_DAYS} days" '+%Y-%m-%d' 2>/dev/null \
  || date -u -v-${KEEP_DAYS}d '+%Y-%m-%d')  # macOS fallback

echo "================================================================"
echo "LIMPIEZA DE ARTEFACTOS GITLAB"
echo "================================================================"
echo "Host:          $GITLAB_HOST"
echo "Proyecto ID:   $PROJECT_ID"
echo "Conservar:     jobs con finished_at >= $CUTOFF_DATE (últimos $KEEP_DAYS día(s) + hoy)"
[ -n "$FILTER_REF" ]   && echo "Filtro rama:   $FILTER_REF"
[ -n "$FILTER_SCOPE" ] && echo "Filtro scope:  $FILTER_SCOPE"
echo "Modo:          $([ "$DRY_RUN" = true ] && echo 'DRY RUN (sin cambios)' || echo 'REAL (eliminará artefactos)')"
echo "================================================================"
echo ""

# ── Verificar conectividad ───────────────────────────────────────────────────
echo "Verificando conexión..."
META=$(curl --silent --show-error --fail \
  --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  "$GITLAB_HOST/api/v4/metadata" 2>&1) || {
  echo "ERROR: No se pudo conectar a $GITLAB_HOST/api/v4/metadata"
  echo "Verifica GITLAB_HOST y GITLAB_TOKEN"
  exit 1
}
echo "Conectado. GitLab version: $(echo "$META" | jq -r '.version')"
echo ""

# ── Construir URL base con filtros opcionales ────────────────────────────────
BASE_URL="$GITLAB_HOST/api/v4/projects/$PROJECT_ID/jobs?per_page=$BATCH_SIZE"
[ -n "$FILTER_REF" ]   && BASE_URL="${BASE_URL}&ref=${FILTER_REF}"
[ -n "$FILTER_SCOPE" ] && BASE_URL="${BASE_URL}&scope[]=${FILTER_SCOPE}"

# ── Contadores ───────────────────────────────────────────────────────────────
TOTAL_JOBS=0
JOBS_WITH_ARTIFACTS=0
JOBS_SKIPPED_DATE=0
JOBS_DELETED=0
JOBS_FAILED_DELETE=0

# ── Iterar páginas ───────────────────────────────────────────────────────────
page=1

while true; do
  echo "── Página $page ──────────────────────────────────────────────"

  RESPONSE=$(curl --silent --show-error --fail \
    --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
    "${BASE_URL}&page=${page}")

  # Salir si la página está vacía
  COUNT=$(echo "$RESPONSE" | jq 'length')
  if [ "$COUNT" -eq 0 ]; then
    echo "Sin más jobs. Fin de paginación."
    break
  fi

  TOTAL_JOBS=$((TOTAL_JOBS + COUNT))
  echo "Jobs en esta página: $COUNT"

  # Procesar cada job de la página
  while IFS=$'\t' read -r JOB_ID JOB_NAME JOB_REF JOB_STATUS FINISHED_AT HAS_ARTIFACTS; do

    # Solo procesar si tiene artefactos
    if [ "$HAS_ARTIFACTS" != "true" ]; then
      continue
    fi

    JOBS_WITH_ARTIFACTS=$((JOBS_WITH_ARTIFACTS + 1))

    # Extraer solo la fecha (YYYY-MM-DD) de finished_at
    if [ -n "$FINISHED_AT" ] && [ "$FINISHED_AT" != "null" ]; then
      JOB_DATE="${FINISHED_AT:0:10}"
    else
      # Si no tiene finished_at (job aún en ejecución), conservar
      echo "  SKIP  job $JOB_ID ($JOB_NAME) — sin fecha de fin (job activo)"
      JOBS_SKIPPED_DATE=$((JOBS_SKIPPED_DATE + 1))
      continue
    fi

    # Comparar fecha: conservar si es >= CUTOFF_DATE
    if [[ "$JOB_DATE" > "$CUTOFF_DATE" || "$JOB_DATE" == "$CUTOFF_DATE" ]]; then
      echo "  KEEP  job $JOB_ID ($JOB_NAME) [$JOB_STATUS] finished=$JOB_DATE — dentro del período de retención"
      JOBS_SKIPPED_DATE=$((JOBS_SKIPPED_DATE + 1))
      continue
    fi

    # Eliminar artefactos
    if [ "$DRY_RUN" = true ]; then
      echo "  [DRY] job $JOB_ID ($JOB_NAME) [$JOB_STATUS] finished=$JOB_DATE ref=$JOB_REF — SE ELIMINARÍA"
      JOBS_DELETED=$((JOBS_DELETED + 1))
    else
      echo -n "  DELETE job $JOB_ID ($JOB_NAME) [$JOB_STATUS] finished=$JOB_DATE ref=$JOB_REF ... "

      HTTP_CODE=$(curl --silent --output /dev/null --write-out "%{http_code}" \
        --request DELETE \
        --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
        "$GITLAB_HOST/api/v4/projects/$PROJECT_ID/jobs/$JOB_ID/artifacts")

      if [ "$HTTP_CODE" = "204" ] || [ "$HTTP_CODE" = "200" ]; then
        echo "OK ($HTTP_CODE)"
        JOBS_DELETED=$((JOBS_DELETED + 1))
      else
        echo "ERROR ($HTTP_CODE)"
        JOBS_FAILED_DELETE=$((JOBS_FAILED_DELETE + 1))
      fi

      sleep "$SLEEP_BETWEEN_DELETES"
    fi

  done < <(echo "$RESPONSE" | jq -r '.[] |
    [
      (.id | tostring),
      (.name // ""),
      (.ref // ""),
      (.status // ""),
      (.finished_at // "null"),
      (if .artifacts != null and (.artifacts | length) > 0 then "true" else "false" end)
    ] | @tsv')

  page=$((page + 1))
  sleep "$SLEEP_BETWEEN_PAGES"
done

# ── Resumen final ────────────────────────────────────────────────────────────
echo ""
echo "================================================================"
echo "RESUMEN"
echo "================================================================"
echo "Jobs revisados:              $TOTAL_JOBS"
echo "Jobs con artefactos:         $JOBS_WITH_ARTIFACTS"
echo "Jobs conservados (fecha):    $JOBS_SKIPPED_DATE"
if [ "$DRY_RUN" = true ]; then
echo "Jobs que SE ELIMINARÍAN:     $JOBS_DELETED  [DRY RUN — nada fue eliminado]"
else
echo "Artefactos eliminados:       $JOBS_DELETED"
echo "Errores al eliminar:         $JOBS_FAILED_DELETE"
fi
echo "================================================================"

if [ "$DRY_RUN" = true ]; then
  echo ""
  echo "Para ejecutar la eliminación real, corre sin --dry-run:"
  echo "  bash artifacts_cleanup.sh --keep-days $KEEP_DAYS $([ -n "$FILTER_REF" ] && echo "--ref $FILTER_REF") $([ -n "$FILTER_SCOPE" ] && echo "--scope $FILTER_SCOPE")"
fi
```

---

## Cómo usar el script

### 1. Preparar variables de entorno

```bash
export GITLAB_HOST="https://gitlab.com"
export GITLAB_TOKEN="glpat-xxxxxxxxxxxx"   # Tu token con scope 'api'
export PROJECT_ID="56704650"               # ID numérico del proyecto
```

### 2. Siempre hacer DRY RUN primero

```bash
# Ver qué se eliminaría sin borrar nada
bash artifacts_cleanup.sh --dry-run
```

### 3. Casos de uso comunes

```bash
# Eliminar todo excepto artefactos de hoy
bash artifacts_cleanup.sh

# Eliminar todo excepto los últimos 7 días
bash artifacts_cleanup.sh --keep-days 7

# Eliminar todo excepto los últimos 30 días
bash artifacts_cleanup.sh --keep-days 30

# Solo limpiar artefactos de la rama main, conservando los últimos 7 días
bash artifacts_cleanup.sh --keep-days 7 --ref main

# Solo limpiar jobs fallidos con más de 3 días
bash artifacts_cleanup.sh --keep-days 3 --scope failed

# Simulación completa antes de borrar (recomendado siempre)
bash artifacts_cleanup.sh --keep-days 7 --dry-run
```

---

## Alternativa rápida: script mínimo (sin personalización)

Si solo necesitas eliminar todo excepto artefactos de hoy sin opciones:

```bash
#!/usr/bin/env bash
# Uso: bash artifacts_quick_cleanup.sh
# Requiere: GITLAB_HOST, GITLAB_TOKEN, PROJECT_ID en el entorno

set -euo pipefail
: "${GITLAB_HOST:?}" "${GITLAB_TOKEN:?}" "${PROJECT_ID:?}"

TODAY=$(date -u '+%Y-%m-%d')
page=1
deleted=0

while true; do
  JOBS=$(curl -s --fail \
    --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
    "$GITLAB_HOST/api/v4/projects/$PROJECT_ID/jobs?per_page=100&page=$page")

  COUNT=$(echo "$JOBS" | jq 'length')
  [ "$COUNT" -eq 0 ] && break

  while IFS=$'\t' read -r JOB_ID FINISHED_AT; do
    JOB_DATE="${FINISHED_AT:0:10}"
    # Conservar si es de hoy
    [[ "$JOB_DATE" == "$TODAY" ]] && continue

    HTTP=$(curl -s -o /dev/null -w "%{http_code}" \
      --request DELETE \
      --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
      "$GITLAB_HOST/api/v4/projects/$PROJECT_ID/jobs/$JOB_ID/artifacts")

    [ "$HTTP" = "204" ] && {
      echo "Eliminado: job $JOB_ID (fecha: $JOB_DATE)"
      deleted=$((deleted + 1))
    }
    sleep 0.1
  done < <(echo "$JOBS" | jq -r '.[] |
    select(.artifacts != null and (.artifacts | length) > 0) |
    select(.finished_at != null) |
    [(.id | tostring), .finished_at] | @tsv')

  page=$((page + 1))
done

echo "Listo. Artefactos eliminados: $deleted"
```

---

## Troubleshooting

### HTTP 403 al hacer DELETE
**Causa:** El token no tiene scope `api` (solo tiene `read_api`).
**Solución:** Crear nuevo token con scope `api`.

```bash
# Verificar qué scopes tiene tu token
curl -s --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  "$GITLAB_HOST/api/v4/personal_access_tokens/self" | jq '{name, scopes, expires_at}'
```

### HTTP 404 al hacer DELETE
**Causa:** El job ya no tiene artefactos (ya fueron eliminados o expiraron).
**Acción:** Ignorar, continuar con el siguiente.

### Rate limit (HTTP 429)
**Causa:** Demasiadas requests por segundo.
**Solución:** Aumentar `SLEEP_BETWEEN_DELETES` a `0.5` o `1`.

```bash
# Verificar headers de rate limit
curl -I --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  "$GITLAB_HOST/api/v4/projects/$PROJECT_ID/jobs?per_page=1" \
  | grep -i "ratelimit"
```

### El script se detiene antes de terminar
**Causa:** `set -e` detiene ante cualquier error.
**Solución:** Ejecutar con logs para ver dónde falló:
```bash
bash -x artifacts_cleanup.sh --dry-run 2>&1 | tee cleanup_debug.log
```

### Ver cuánto espacio ocupan los artefactos antes de limpiar (REST)

```bash
# Estadísticas del proyecto (incluye job_artifacts_size en bytes)
curl -s \
  --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  "$GITLAB_HOST/api/v4/projects/$PROJECT_ID?statistics=true" \
  | jq '.statistics | {
      job_artifacts_size_mb: (.job_artifacts_size / 1048576 | floor),
      repository_size_mb: (.repository_size / 1048576 | floor),
      storage_size_mb: (.storage_size / 1048576 | floor)
    }'
```

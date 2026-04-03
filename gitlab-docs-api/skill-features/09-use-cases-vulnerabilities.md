# Casos de Uso: Vulnerabilidades — Listado y Generación de Reportes

> **Para agentes:** Este archivo contiene flujos paso a paso. Sigue cada paso en orden. No saltes pasos. Usa los comandos exactos indicados.

---

## Variables de entorno requeridas antes de comenzar

```bash
# OBLIGATORIO: definir estas variables antes de cualquier operación
export GITLAB_HOST="https://gitlab.com"          # URL de tu instancia GitLab (sin / al final)
export GITLAB_TOKEN="glpat-xxxxxxxxxxxx"          # Personal Access Token con scope api o read_api
export TARGET_PROJECT_PATH="grupo/proyecto"       # Ej: myorg/backend-api
```

---

## Referencia de estados (VulnerabilityState)

| Estado en GraphQL | Significado |
|-------------------|-------------|
| `DETECTED` | Detectada / "Still detected" — activa, no revisada |
| `CONFIRMED` | Confirmada — revisada y confirmada como real |
| `DISMISSED` | Descartada — marcada como no aplicable o falso positivo |
| `RESOLVED` | Resuelta — ya fue corregida |

> Para el caso de uso "vulnerabilidades activas sin resolución": usar `state: [DETECTED, CONFIRMED]`

---

## Referencia de severidades (VulnerabilitySeverity)

| Valor GraphQL | Descripción |
|---------------|-------------|
| `CRITICAL` | Crítica |
| `HIGH` | Alta |
| `MEDIUM` | Media |
| `LOW` | Baja |
| `INFO` | Informativa |
| `UNKNOWN` | Desconocida |

---

## Referencia de tipos de scanner (VulnerabilityReportType)

| Valor GraphQL | Descripción |
|---------------|-------------|
| `SAST` | Static Application Security Testing |
| `DAST` | Dynamic Application Security Testing |
| `DEPENDENCY_SCANNING` | Escaneo de dependencias |
| `CONTAINER_SCANNING` | Escaneo de contenedores |
| `SECRET_DETECTION` | Detección de secretos en código |
| `COVERAGE_FUZZING` | Fuzzing con cobertura |
| `API_FUZZING` | Fuzzing de APIs |
| `GENERIC` | Genérico |

---

## CASO DE USO 1: Listar vulnerabilidades activas (detected + confirmed, sin resolución)

**Cuándo usar:** el usuario dice "lista las vulnerabilidades activas", "muéstrame las que siguen detected y confirmed", "vulnerabilidades sin resolución", "las que están still detected o confirmed y activas"

### Paso 1 — Verificar conectividad

```bash
curl --silent --show-error --fail \
  --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/metadata" | jq '{version, enterprise}'
```

> Si falla: revisar `GITLAB_HOST` y `GITLAB_TOKEN`. No continuar hasta que esto funcione.

### Paso 2 — Query GraphQL para vulnerabilidades activas paginadas

Este script obtiene TODAS las vulnerabilidades con estado `DETECTED` o `CONFIRMED` y las acumula en `vulns_raw.json`.

```bash
#!/usr/bin/env bash
# Guardar como: fetch_vulns.sh
# Uso: bash fetch_vulns.sh

set -euo pipefail

FULL_PATH="${TARGET_PROJECT_PATH}"
OUTPUT_FILE="vulns_raw.json"
AFTER="null"
ALL_NODES="[]"
PAGE=1

QUERY='query projectVulnerabilities(
  $fullPath: ID!,
  $after: String,
  $first: Int!,
  $state: [VulnerabilityState!]
) {
  project(fullPath: $fullPath) {
    id
    fullPath
    vulnerabilities(
      after: $after
      first: $first
      state: $state
      sort: severity_desc
    ) {
      nodes {
        id
        title
        state
        severity
        reportType
        description
        detectedAt
        confirmedAt
        resolvedAt
        resolvedOnDefaultBranch
        vulnerabilityPath
        webUrl: vulnerabilityPath
        location {
          blobPath
          file
          startLine
          endLine
          image
          operationName
          path
          requestMethod
        }
        scanner {
          id
          name
          vendor {
            name
          }
        }
        identifiers {
          externalId
          externalType
          name
          url
        }
        project {
          fullPath
          name
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
}'

echo "Iniciando extracción de vulnerabilidades para: $FULL_PATH"

while true; do
  echo "  Página $PAGE..."

  PAYLOAD=$(jq -cn \
    --arg q "$QUERY" \
    --arg fp "$FULL_PATH" \
    --argjson after "$AFTER" \
    '{
      query: $q,
      variables: {
        fullPath: $fp,
        after: $after,
        first: 100,
        state: ["DETECTED", "CONFIRMED"]
      }
    }')

  RESPONSE=$(curl --silent --show-error --fail \
    --request POST \
    --url "$GITLAB_HOST/api/graphql" \
    --header "Authorization: Bearer $GITLAB_TOKEN" \
    --header "Content-Type: application/json" \
    --data-binary "$PAYLOAD")

  # Verificar que no hay errores en la respuesta
  ERRORS=$(echo "$RESPONSE" | jq '.errors // empty')
  if [ -n "$ERRORS" ]; then
    echo "ERROR en GraphQL: $ERRORS"
    exit 1
  fi

  NODES=$(echo "$RESPONSE" | jq '.data.project.vulnerabilities.nodes // []')
  COUNT=$(echo "$NODES" | jq 'length')
  echo "  -> $COUNT vulnerabilidades en esta página"

  ALL_NODES=$(jq -cn --argjson a "$ALL_NODES" --argjson b "$NODES" '$a + $b')

  HAS_NEXT=$(echo "$RESPONSE" | jq -r '.data.project.vulnerabilities.pageInfo.hasNextPage // false')
  if [ "$HAS_NEXT" != "true" ]; then
    echo "  -> Sin más páginas."
    break
  fi

  CURSOR=$(echo "$RESPONSE" | jq -r '.data.project.vulnerabilities.pageInfo.endCursor')
  AFTER=$(jq -cn --arg c "$CURSOR" '$c')
  PAGE=$((PAGE + 1))
done

TOTAL=$(echo "$ALL_NODES" | jq 'length')
echo "Total de vulnerabilidades extraídas: $TOTAL"
echo "$ALL_NODES" | jq '.' > "$OUTPUT_FILE"
echo "Guardado en: $OUTPUT_FILE"
```

Ejecutar:
```bash
bash fetch_vulns.sh
```

### Paso 3 — Ver resumen por severidad y estado

```bash
cat vulns_raw.json | jq '
{
  total: length,
  por_severidad: (group_by(.severity) | map({(.[0].severity): length}) | add),
  por_estado: (group_by(.state) | map({(.[0].state): length}) | add),
  por_tipo: (group_by(.reportType) | map({(.[0].reportType): length}) | add)
}'
```

---

## CASO DE USO 2: Generar reporte .txt de vulnerabilidades activas

**Cuándo usar:** el usuario dice "genera un reporte en txt", "guarda las vulnerabilidades en un archivo", "crea un reporte en la carpeta X"

### Paso 1 — Primero obtener los datos (ejecutar CASO DE USO 1)

Asegúrate de tener el archivo `vulns_raw.json` del caso de uso anterior.

### Paso 2 — Generar el archivo .txt

```bash
#!/usr/bin/env bash
# Guardar como: generate_vuln_report.sh
# Uso: bash generate_vuln_report.sh [carpeta_destino]
# Ejemplo: bash generate_vuln_report.sh ./reports

set -euo pipefail

INPUT_FILE="vulns_raw.json"
OUTPUT_DIR="${1:-./vulnerability-reports}"
TIMESTAMP=$(date '+%Y%m%d_%H%M%S')
OUTPUT_FILE="$OUTPUT_DIR/vulnerability_report_${TIMESTAMP}.txt"

# Crear carpeta si no existe
mkdir -p "$OUTPUT_DIR"

# Verificar que el archivo de entrada existe
if [ ! -f "$INPUT_FILE" ]; then
  echo "ERROR: No se encontró $INPUT_FILE. Ejecuta primero fetch_vulns.sh"
  exit 1
fi

TOTAL=$(cat "$INPUT_FILE" | jq 'length')

cat > "$OUTPUT_FILE" << HEADER
================================================================================
REPORTE DE VULNERABILIDADES ACTIVAS (DETECTED + CONFIRMED)
================================================================================
Proyecto:     $TARGET_PROJECT_PATH
Generado:     $(date '+%Y-%m-%d %H:%M:%S')
Total:        $TOTAL vulnerabilidades
Filtros:      Estado = DETECTED, CONFIRMED | Sin resolución
================================================================================

HEADER

# Resumen por severidad
echo "RESUMEN POR SEVERIDAD" >> "$OUTPUT_FILE"
echo "---------------------" >> "$OUTPUT_FILE"
cat "$INPUT_FILE" | jq -r '
  group_by(.severity) |
  sort_by(
    if .[0].severity == "CRITICAL" then 0
    elif .[0].severity == "HIGH" then 1
    elif .[0].severity == "MEDIUM" then 2
    elif .[0].severity == "LOW" then 3
    elif .[0].severity == "INFO" then 4
    else 5 end
  ) |
  .[] |
  "  \(.[0].severity): \(length)"
' >> "$OUTPUT_FILE"

echo "" >> "$OUTPUT_FILE"
echo "RESUMEN POR ESTADO" >> "$OUTPUT_FILE"
echo "------------------" >> "$OUTPUT_FILE"
cat "$INPUT_FILE" | jq -r '
  group_by(.state) |
  .[] |
  "  \(.[0].state): \(length)"
' >> "$OUTPUT_FILE"

echo "" >> "$OUTPUT_FILE"
echo "RESUMEN POR TIPO DE SCANNER" >> "$OUTPUT_FILE"
echo "---------------------------" >> "$OUTPUT_FILE"
cat "$INPUT_FILE" | jq -r '
  group_by(.reportType) |
  .[] |
  "  \(.[0].reportType): \(length)"
' >> "$OUTPUT_FILE"

echo "" >> "$OUTPUT_FILE"
echo "================================================================================" >> "$OUTPUT_FILE"
echo "DETALLE DE VULNERABILIDADES" >> "$OUTPUT_FILE"
echo "================================================================================" >> "$OUTPUT_FILE"
echo "" >> "$OUTPUT_FILE"

# Generar entrada por cada vulnerabilidad, ordenadas por severidad
cat "$INPUT_FILE" | jq -r '
  sort_by(
    if .severity == "CRITICAL" then 0
    elif .severity == "HIGH" then 1
    elif .severity == "MEDIUM" then 2
    elif .severity == "LOW" then 3
    elif .severity == "INFO" then 4
    else 5 end
  ) |
  .[] |
  "--------------------------------------------------------------------------------",
  "TÍTULO:       \(.title)",
  "SEVERIDAD:    \(.severity)",
  "ESTADO:       \(.state)",
  "TIPO SCANNER: \(.reportType)",
  "DETECTADA:    \(.detectedAt // "N/A")",
  "CONFIRMADA:   \(.confirmedAt // "N/A")",
  "RESUELTA:     \(.resolvedAt // "No resuelta")",
  "EN RAMA MAIN: \(if .resolvedOnDefaultBranch then "SÍ — ya no aparece en rama principal" else "NO — sigue activa en rama principal" end)",
  "PATH:         \(.vulnerabilityPath // "N/A")",
  "UBICACIÓN:    \(if .location.file then "\(.location.file)\(if .location.startLine then " (línea \(.location.startLine))" else "" end)" elif .location.path then "\(.location.path)" elif .location.image then "\(.location.image)" else "N/A" end)",
  "SCANNER:      \(.scanner.name // "N/A") — \(.scanner.vendor.name // "N/A")",
  "IDENTIFICADORES:",
  (.identifiers | if length > 0 then .[] | "  - [\(.externalType)] \(.name) — \(.url // "sin URL")" else "  (ninguno)" end),
  "DESCRIPCIÓN:",
  "  \(.description // "(sin descripción)" | gsub("\n"; "\n  "))",
  ""
' >> "$OUTPUT_FILE"

echo "================================================================================" >> "$OUTPUT_FILE"
echo "FIN DEL REPORTE" >> "$OUTPUT_FILE"
echo "================================================================================" >> "$OUTPUT_FILE"

echo "Reporte generado: $OUTPUT_FILE"
echo "Total de vulnerabilidades: $TOTAL"
```

Ejecutar:
```bash
bash generate_vuln_report.sh ./reports
```

### Paso 3 — Verificar el archivo generado

```bash
# Ver primeras 50 líneas del reporte
head -50 reports/vulnerability_report_*.txt

# Ver solo los títulos de vulnerabilidades del reporte
grep "^TÍTULO:" reports/vulnerability_report_*.txt
```

---

## CASO DE USO 3: Filtrar vulnerabilidades con criterios específicos

### Solo CRITICAL y HIGH activas

```bash
QUERY='query($fullPath: ID!, $after: String) {
  project(fullPath: $fullPath) {
    vulnerabilities(
      first: 100
      after: $after
      state: [DETECTED, CONFIRMED]
      severity: [CRITICAL, HIGH]
      sort: severity_desc
    ) {
      nodes {
        id
        title
        state
        severity
        reportType
        detectedAt
        vulnerabilityPath
        location { file startLine }
        scanner { name }
      }
      pageInfo { hasNextPage endCursor }
    }
  }
}'

PAYLOAD=$(jq -cn \
  --arg q "$QUERY" \
  --arg fp "$TARGET_PROJECT_PATH" \
  '{query: $q, variables: {fullPath: $fp, after: null}}')

curl --silent --show-error \
  --request POST \
  --url "$GITLAB_HOST/api/graphql" \
  --header "Authorization: Bearer $GITLAB_TOKEN" \
  --header "Content-Type: application/json" \
  --data-binary "$PAYLOAD" \
  | jq '.data.project.vulnerabilities.nodes'
```

### Solo vulnerabilidades de DEPENDENCY_SCANNING activas

```bash
QUERY='query($fullPath: ID!, $after: String) {
  project(fullPath: $fullPath) {
    vulnerabilities(
      first: 100
      after: $after
      state: [DETECTED, CONFIRMED]
      reportType: [DEPENDENCY_SCANNING]
      sort: severity_desc
    ) {
      nodes {
        id
        title
        state
        severity
        detectedAt
        vulnerabilityPath
        identifiers { externalId externalType name url }
        location { file }
      }
      pageInfo { hasNextPage endCursor }
    }
  }
}'

PAYLOAD=$(jq -cn \
  --arg q "$QUERY" \
  --arg fp "$TARGET_PROJECT_PATH" \
  '{query: $q, variables: {fullPath: $fp, after: null}}')

curl --silent --show-error \
  --request POST \
  --url "$GITLAB_HOST/api/graphql" \
  --header "Authorization: Bearer $GITLAB_TOKEN" \
  --header "Content-Type: application/json" \
  --data-binary "$PAYLOAD" \
  | jq '.data.project.vulnerabilities.nodes'
```

### Solo SECRET_DETECTION activas

```bash
QUERY='query($fullPath: ID!, $after: String) {
  project(fullPath: $fullPath) {
    vulnerabilities(
      first: 100
      after: $after
      state: [DETECTED, CONFIRMED]
      reportType: [SECRET_DETECTION]
    ) {
      nodes {
        id
        title
        state
        severity
        detectedAt
        vulnerabilityPath
        location { file startLine endLine }
        description
      }
      pageInfo { hasNextPage endCursor }
    }
  }
}'

PAYLOAD=$(jq -cn \
  --arg q "$QUERY" \
  --arg fp "$TARGET_PROJECT_PATH" \
  '{query: $q, variables: {fullPath: $fp, after: null}}')

curl --silent --show-error \
  --request POST \
  --url "$GITLAB_HOST/api/graphql" \
  --header "Authorization: Bearer $GITLAB_TOKEN" \
  --header "Content-Type: application/json" \
  --data-binary "$PAYLOAD" \
  | jq '.data.project.vulnerabilities.nodes'
```

---

## CASO DE USO 4: Contar vulnerabilidades por severidad (sin traer todos los datos)

Útil para tener el resumen rápido antes de la descarga completa.

```bash
QUERY='query vulnerabilityCounts($fullPath: ID!, $state: [VulnerabilityState!]) {
  project(fullPath: $fullPath) {
    vulnerabilitySeveritiesCount(state: $state) {
      critical
      high
      medium
      low
      info
      unknown
    }
  }
}'

PAYLOAD=$(jq -cn \
  --arg q "$QUERY" \
  --arg fp "$TARGET_PROJECT_PATH" \
  '{
    query: $q,
    variables: {
      fullPath: $fp,
      state: ["DETECTED", "CONFIRMED"]
    }
  }')

curl --silent --show-error \
  --request POST \
  --url "$GITLAB_HOST/api/graphql" \
  --header "Authorization: Bearer $GITLAB_TOKEN" \
  --header "Content-Type: application/json" \
  --data-binary "$PAYLOAD" \
  | jq '.data.project.vulnerabilitySeveritiesCount'
```

---

## CASO DE USO 5: Flujo completo automatizado (contar → listar → reportar)

Este es el flujo completo cuando el usuario dice algo como:
> "Lista las vulnerabilidades still detected, confirmed y activas, genera un reporte en /tmp/vuln-report"

```bash
#!/usr/bin/env bash
# vuln_full_report.sh
# Uso: bash vuln_full_report.sh /tmp/vuln-report

set -euo pipefail

OUTPUT_DIR="${1:-./vulnerability-reports}"
TIMESTAMP=$(date '+%Y%m%d_%H%M%S')
RAW_FILE="/tmp/vulns_raw_${TIMESTAMP}.json"
REPORT_FILE="$OUTPUT_DIR/vulnerability_report_${TIMESTAMP}.txt"

mkdir -p "$OUTPUT_DIR"

echo "=== PASO 1: Verificar conectividad ==="
curl --silent --show-error --fail \
  --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  --url "$GITLAB_HOST/api/v4/metadata" | jq '{version}' || {
  echo "ERROR: No se puede conectar a $GITLAB_HOST"
  exit 1
}

echo ""
echo "=== PASO 2: Contar vulnerabilidades activas ==="
COUNT_QUERY='query($fullPath: ID!) {
  project(fullPath: $fullPath) {
    vulnerabilitySeveritiesCount(state: [DETECTED, CONFIRMED]) {
      critical high medium low info unknown
    }
  }
}'

COUNT_PAYLOAD=$(jq -cn --arg q "$COUNT_QUERY" --arg fp "$TARGET_PROJECT_PATH" \
  '{query: $q, variables: {fullPath: $fp}}')

COUNT_RESP=$(curl --silent --show-error \
  --request POST "$GITLAB_HOST/api/graphql" \
  --header "Authorization: Bearer $GITLAB_TOKEN" \
  --header "Content-Type: application/json" \
  --data-binary "$COUNT_PAYLOAD")

echo "$COUNT_RESP" | jq '.data.project.vulnerabilitySeveritiesCount'

TOTAL_APPROX=$(echo "$COUNT_RESP" | jq '[.data.project.vulnerabilitySeveritiesCount | to_entries[] | .value] | add // 0')
echo "Total aproximado: $TOTAL_APPROX"

echo ""
echo "=== PASO 3: Extraer todas las vulnerabilidades (paginado) ==="
LIST_QUERY='query($fullPath: ID!, $after: String, $first: Int!) {
  project(fullPath: $fullPath) {
    vulnerabilities(
      after: $after
      first: $first
      state: [DETECTED, CONFIRMED]
      sort: severity_desc
    ) {
      nodes {
        id
        title
        state
        severity
        reportType
        description
        detectedAt
        confirmedAt
        resolvedAt
        resolvedOnDefaultBranch
        vulnerabilityPath
        location {
          blobPath
          file
          startLine
          endLine
          image
          path
        }
        scanner { id name vendor { name } }
        identifiers { externalId externalType name url }
        project { fullPath name }
      }
      pageInfo { hasNextPage endCursor }
    }
  }
}'

AFTER="null"
ALL_NODES="[]"
PAGE=1

while true; do
  echo "  Extrayendo página $PAGE..."

  PAYLOAD=$(jq -cn \
    --arg q "$LIST_QUERY" \
    --arg fp "$TARGET_PROJECT_PATH" \
    --argjson after "$AFTER" \
    '{query: $q, variables: {fullPath: $fp, after: $after, first: 100}}')

  RESP=$(curl --silent --show-error \
    --request POST "$GITLAB_HOST/api/graphql" \
    --header "Authorization: Bearer $GITLAB_TOKEN" \
    --header "Content-Type: application/json" \
    --data-binary "$PAYLOAD")

  ERRORS=$(echo "$RESP" | jq '.errors // empty')
  if [ -n "$ERRORS" ]; then
    echo "ERROR GraphQL: $ERRORS"
    exit 1
  fi

  NODES=$(echo "$RESP" | jq '.data.project.vulnerabilities.nodes // []')
  ALL_NODES=$(jq -cn --argjson a "$ALL_NODES" --argjson b "$NODES" '$a + $b')

  HAS_NEXT=$(echo "$RESP" | jq -r '.data.project.vulnerabilities.pageInfo.hasNextPage // false')
  [ "$HAS_NEXT" != "true" ] && break

  CURSOR=$(echo "$RESP" | jq -r '.data.project.vulnerabilities.pageInfo.endCursor')
  AFTER=$(jq -cn --arg c "$CURSOR" '$c')
  PAGE=$((PAGE + 1))
done

TOTAL=$(echo "$ALL_NODES" | jq 'length')
echo "$ALL_NODES" > "$RAW_FILE"
echo "  Total extraídas: $TOTAL"

echo ""
echo "=== PASO 4: Generar reporte .txt ==="

cat > "$REPORT_FILE" << HEADER
================================================================================
REPORTE DE VULNERABILIDADES ACTIVAS
================================================================================
Proyecto:  $TARGET_PROJECT_PATH
Instancia: $GITLAB_HOST
Generado:  $(date '+%Y-%m-%d %H:%M:%S')
Filtros:   Estado = DETECTED | CONFIRMED (sin resolución)
Total:     $TOTAL vulnerabilidades
================================================================================

RESUMEN POR SEVERIDAD
---------------------
HEADER

jq -r '
  group_by(.severity) |
  sort_by(
    if .[0].severity == "CRITICAL" then 0
    elif .[0].severity == "HIGH" then 1
    elif .[0].severity == "MEDIUM" then 2
    elif .[0].severity == "LOW" then 3
    elif .[0].severity == "INFO" then 4
    else 5 end
  ) |
  .[] |
  "  \(.[0].severity): \(length)"
' "$RAW_FILE" >> "$REPORT_FILE"

printf '\nRESUMEN POR ESTADO\n------------------\n' >> "$REPORT_FILE"
jq -r 'group_by(.state) | .[] | "  \(.[0].state): \(length)"' "$RAW_FILE" >> "$REPORT_FILE"

printf '\nRESUMEN POR TIPO DE SCANNER\n---------------------------\n' >> "$REPORT_FILE"
jq -r 'group_by(.reportType) | .[] | "  \(.[0].reportType): \(length)"' "$RAW_FILE" >> "$REPORT_FILE"

printf '\n================================================================================\nDETALLE VULNERABILIDADES\n================================================================================\n\n' >> "$REPORT_FILE"

jq -r '
  sort_by(
    if .severity == "CRITICAL" then 0
    elif .severity == "HIGH" then 1
    elif .severity == "MEDIUM" then 2
    elif .severity == "LOW" then 3
    elif .severity == "INFO" then 4
    else 5 end
  ) |
  .[] |
  "--------------------------------------------------------------------------------",
  "TÍTULO:       \(.title)",
  "SEVERIDAD:    \(.severity)",
  "ESTADO:       \(.state)",
  "TIPO SCANNER: \(.reportType)",
  "DETECTADA:    \(.detectedAt // "N/A")",
  "CONFIRMADA:   \(.confirmedAt // "N/A")",
  "RESUELTA:     \(.resolvedAt // "No resuelta")",
  "EN RAMA MAIN: \(if .resolvedOnDefaultBranch then "SÍ" else "NO" end)",
  "PATH GITLAB:  \(.vulnerabilityPath // "N/A")",
  "UBICACIÓN:    \(if .location.file then "\(.location.file)\(if .location.startLine then " línea \(.location.startLine)" else "" end)" elif .location.path then "\(.location.path)" elif .location.image then "imagen: \(.location.image)" else "N/A" end)",
  "SCANNER:      \(.scanner.name // "N/A") (\(.scanner.vendor.name // "N/A"))",
  "IDs EXTERNOS:",
  (.identifiers | if length > 0 then .[] | "  [\(.externalType)] \(.name) \(.url // "")" else "  (ninguno)" end),
  "DESCRIPCIÓN:",
  "  \(.description // "(sin descripción)" | gsub("\n"; "\n  "))",
  ""
' "$RAW_FILE" >> "$REPORT_FILE"

printf '================================================================================\nFIN DEL REPORTE\n================================================================================\n' >> "$REPORT_FILE"

# Limpiar archivo temporal
rm -f "$RAW_FILE"

echo ""
echo "=== RESULTADO ==="
echo "Reporte guardado en: $REPORT_FILE"
echo "Total vulnerabilidades: $TOTAL"
echo ""
echo "Primeras líneas del reporte:"
head -30 "$REPORT_FILE"
```

Ejecutar:
```bash
bash vuln_full_report.sh /ruta/donde/guardar/reporte
# Ejemplo:
bash vuln_full_report.sh ./security-reports
```

---

## CASO DE USO 6: Vulnerabilidades a nivel de grupo (todos los proyectos del grupo)

Cuando el usuario quiere vulnerabilidades de **todos los proyectos de un grupo**.

```bash
# Nota: group.vulnerabilities requiere GitLab Ultimate
QUERY='query($fullPath: ID!, $after: String) {
  group(fullPath: $fullPath) {
    vulnerabilities(
      first: 100
      after: $after
      state: [DETECTED, CONFIRMED]
      sort: severity_desc
    ) {
      nodes {
        id
        title
        state
        severity
        reportType
        detectedAt
        vulnerabilityPath
        project { fullPath name }
        location { file startLine image path }
        scanner { name }
      }
      pageInfo { hasNextPage endCursor }
    }
  }
}'

PAYLOAD=$(jq -cn \
  --arg q "$QUERY" \
  --arg fp "$TARGET_GROUP_PATH" \
  '{query: $q, variables: {fullPath: $fp, after: null}}')

curl --silent --show-error \
  --request POST "$GITLAB_HOST/api/graphql" \
  --header "Authorization: Bearer $GITLAB_TOKEN" \
  --header "Content-Type: application/json" \
  --data-binary "$PAYLOAD" \
  | jq '.data.group.vulnerabilities.nodes'
```

> Si recibes `null` en `data.group.vulnerabilities`, puede ser que tu plan de GitLab no incluye esta feature (requiere Ultimate).

---

## Troubleshooting GraphQL para vulnerabilidades

### Error: `null` en `data.project.vulnerabilities`
**Causas posibles:**
1. El token no tiene scope `api` o `read_api`
2. El `fullPath` está mal escrito (case sensitive, usa `/` no `%2F`)
3. El proyecto no tiene security scanning habilitado
4. El plan de GitLab no incluye security dashboard

**Verificar fullPath:**
```bash
curl --silent \
  --header "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  "$GITLAB_HOST/api/v4/projects/$PROJECT_ENC" | jq '.path_with_namespace'
# El resultado debe coincidir EXACTAMENTE con TARGET_PROJECT_PATH
```

### Error: `Field 'vulnerabilities' doesn't exist on type 'Project'`
**Causa:** La instancia de GitLab no tiene el plan que incluye esta feature, o el schema es diferente.

**Verificar que el campo existe:**
```bash
curl --silent --show-error \
  --request POST "$GITLAB_HOST/api/graphql" \
  --header "Authorization: Bearer $GITLAB_TOKEN" \
  --header "Content-Type: application/json" \
  --data '{"query":"{ __type(name: \"Project\") { fields { name } } }"}' \
  | jq '[.data.__type.fields[].name] | map(select(startswith("vuln")))'
```

### Error: HTTP 401
**Causa:** Token inválido o expirado.
**Solución:** Usar `Authorization: Bearer $GITLAB_TOKEN` (no `PRIVATE-TOKEN`) para GraphQL.

### Error: exit code 3 en curl (problema de comillas)
**Regla:** Nunca construir JSON con concatenación de strings. Siempre usar `jq -cn`.

```bash
# MAL — puede fallar con comillas o caracteres especiales:
curl ... --data '{"query":"query { project(fullPath: \"'$PATH'\") { id } }"}'

# BIEN — siempre construir con jq:
QUERY='query($fp: ID!) { project(fullPath: $fp) { id } }'
PAYLOAD=$(jq -cn --arg q "$QUERY" --arg fp "$TARGET_PROJECT_PATH" '{query: $q, variables: {fullPath: $fp}}')
curl ... --data-binary "$PAYLOAD"
```

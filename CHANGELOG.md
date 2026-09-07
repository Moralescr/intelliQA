# Changelog

Todas las novedades y cambios notables del proyecto **IntelliQA RPG Linter** serán documentados en este archivo.

## [1.0.0] - 2026-09-07

### Lanzamiento Inicial (General Availability)

---

### 🔍 Para Revisión y Auditoría de QA (Quality Assurance)

Herramientas diseñadas para certificar entregables, auditar miembros en lote y registrar evidencias de control de calidad:

- **Reporte Interactivo Webview (`RPG: Mostrar reporte de análisis`)**:
  - **Métrica de Puntuación de Calidad (*Quality Score*)**: Indicador porcentual dinámico calculado en base a la cantidad y severidad de los hallazgos en la sesión.
  - **Banner de Proyecto Certificado**: Visualización clara del código de proyecto (`Qxxxx`) y etiqueta de cambio (`CLxx`) auditada para garantizar la trazabilidad del alcance.
  - **Seguimiento de Hallazgos en Sesión**: Tarjetas interactivas con estados de ciclo de vida (*Sin iniciar*, *En revisión*, *Corregido*) y barra de progreso porcentual.
  - **Filtros por Severidad**: Pestañas de filtrado rápido para aislar Errores, Advertencias, Información y Sugerencias.
  - **Navegación al Código**: Clic directo en cualquier hallazgo para abrir el editor y posicionarse exactamente en la línea con incidencia.
- **Exportación de Evidencias a CSV (`RPG: Exportar problemas a CSV`)**:
  - Generación de archivo `.csv` con **14 columnas estructuradas**:
    - `N°`, `Descripción`, `Tipo evento`, `Fuente`, `Fecha reporte`, `Categoría`, `Asignado a:`, `Fecha estimada de respuesta`, `Fecha Respuesta`, `Estado Evento:`, `Respuesta:`, `QA`, `Comentarios QA`, `Evidencia`.
  - **Codificación UTF-8 con BOM**: Diseñada para apertura nativa e inmediata en Microsoft Excel sin problemas de tildes, caracteres especiales o desalineación de columnas.
- **Auditoría Remota de Archivos Fuente de IBM i (`RPG: Analizar miembros del archivo fuente`)**:
  - Análisis por lotes de todos los miembros de un *Source Physical File* (SPF) en IBM i en conjunto con la extensión *Code for IBM i*.
  - Posibilidad de aplicar filtro global o filtro específico por proyecto (`Qxxxx` / `CLxx`) sobre todos los miembros a la vez, identificando solo los cambios del entregable actual.
- **Configuración de Severidades Corporativas**:
  - Posibilidad de personalizar los niveles de severidad (`Error`, `Warning`, `Information`, `Hint`) por regla en `settings.json` para adaptarse a las matrices de riesgo de la organización.

---

### 💻 Para Desarrolladores (Developer Experience)

Herramientas en tiempo de diseño orientadas a la productividad, corrección guiada y modernización de código:

- **Análisis en Tiempo Real en el Editor**:
  - Validación continua con *debounce* de 800 ms durante la escritura y análisis inmediato al guardar (`onSave`) o abrir archivos (`onOpen`).
  - Notificación directa de problemas en la pestaña **Problemas** (*Problems*) de VS Code con navegación inmediata a la línea afectada.
- **Filtrado por Proyecto / Tarea (`Qxxxx` / `CLxx`)**:
  - Menú QuickPick (`RPG: Analizar por Proyecto / Tarea`) para filtrar diagnósticos y enfocarse **únicamente en las líneas modificadas** para su asignación.
  - Detección automática del historial de modificaciones en los comentarios del encabezado (mapeo `CLxx` a `Qxxxx`).
  - Normalización de ceros a la izquierda (e.g. `Q1190` equivale a `Q000001190`).
  - Modo especial `CL00` para analizar la base de creación completa ignorando modificaciones posteriores.
  - Indicador dinámico en la **Barra de Estado** (`StatusBarItem`) que muestra el proyecto activo en todo momento.
- **Validación de Líneas Modificadas en Sesión Activa (`TAG-001`)**:
  - Detección precisa de líneas editadas en la sesión activa; alerta si una línea modificada no cuenta con su etiqueta de cambio (`CLxx`) o si no coincide con el proyecto activo.
- **Asistente de IA Integrado (`@intelliQA`)**:
  - Participante de Chat persistente (*sticky*) especializado en desarrollo y estándares RPGLE.
  - Comando `/explicar`: Explica pedagógicamente la razón de la violación del estándar y sugiere la solución Full Free.
  - Comando `/refactorizar`: Convierte código tradicional (Fixed Format, opcodes obsoletos como `MOVE`, `GOTO`) a RPG Full Free moderno.
  - Comando `/assistant`: Asistente general con enrutamiento inteligente de consultas y resolución de habilidades en Markdown.
- **Acciones Rápidas (QuickFix / 💡)**:
  - Sugerencias rápidas (`Ctrl+.`) para suprimir reglas temporalmente a nivel de archivo (`// intelliqa-ignore: ...`) o por línea.

---

### 📋 Catálogo de Reglas Técnicas (Linter Rulebook)

El motor cuenta con 27 reglas automatizadas que validan estándares de código RPG Full Free para IBM i:

| Código | Descripción | Severidad por Defecto |
| :--- | :--- | :--- |
| `ARI-001` | Prevención de desbordamiento en operaciones aritméticas (`+`, `-`, `*`, `/`, `**`) | Warning |
| `BIF-001` | Asignación de funciones integradas (`%found`, `%eof`, `%equal`) a variables/indicadores | Error |
| `BLK-001` | Límite máximo de líneas por bloque de control de flujo | Warning |
| `CPY-001` | Validación de librerías en directivas `/copy` e `/include` (`*LIBL`, `LIBFTP`) | Error |
| `CPY-002` | Validación de avisos de copyright y formato de encabezado corporativo | Error |
| `CTL-001` | Parámetros obligatorios en directivas `CTL-OPT` (`DFTACTGRP`, `ALWNULL`, etc.) | Error |
| `DEF-001` | Detección de variables, constantes, prototipos o estructuras de datos sin usar | Information |
| `FIL-001` | Validación de operaciones y modos de uso (`USAGE`) contra la declaración de archivos | Warning |
| `FIL-002` | Exigencia de `OPEN` y `CLOSE` explícitos en archivos declarados con `USROPN` | Warning |
| `FMT-001` | Requerir directiva `**FREE` al inicio obligatorio del archivo | Warning |
| `IF-001`  | Requerir cláusula `ELSE` final en cadenas condicionales `IF...ELSEIF` | Warning |
| `IND-002` | Prohibición de literales `'0'` o `'1'` en variables indicadoras (uso de `*OFF`/`*ON`) | Warning |
| `NES-001` | Límite de nivel de anidamiento de estructuras de control (general y bucles) | Warning |
| `NOM-001` | Convención de nombres en mayúsculas para identificadores constantes (`DCL-C`) | Information |
| `OPC-001` | Detección de opcodes obsoletos (`SETON`, `GOTO`, `OCCURS`) y APIs heredadas | Information |
| `OPC-002` | Prohibición de `%KDS` en operaciones de búsqueda de registros | Warning |
| `PRC-001` | Procedimientos (`DCL-PROC`) declarados que nunca son invocados | Information |
| `SEL-001` | Cláusula `OTHER` con lógica ejecutable obligatoria en bloques `SELECT` | Warning |
| `SQL-001` | Detección de posibles vulnerabilidades de inyección SQL | Warning |
| `SQL-002` | Prohibición de `SELECT *` en sentencias SQL embebidas | Warning |
| `SQL-003` | Límite máximo de cláusulas `JOIN` en consultas SQL embebidas | Warning |
| `SQL-004` | Evitar ejecución de SQL dinámico a partir de cadenas (`PREPARE` / `EXECUTE IMMEDIATE`) | Warning |
| `SQL-005` | Requerir `EXEC SQL SET OPTION DATFMT = *ISO;` en programas SQLRPGLE con fechas | Warning |
| `SUB-001` | Subrutinas declaradas que nunca son invocadas | Information |
| `TAG-001` | Exigir etiqueta de control de cambios (`CLxx`) en líneas modificadas | Warning |
| `VAR-001` | Variables independientes sin inicialización explícita mediante `INZ` | Warning |
| `VAR-002` | Prohibición de literales vacíos (`''` o `' '`); exigir `*BLANKS` o `CLEAR` | Information |

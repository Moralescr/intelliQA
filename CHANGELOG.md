# Changelog

Todas las novedades y cambios notables del proyecto **IntelliQA RPG Linter** serán documentados en este archivo.

## [Unreleased]

---

## [1.1.0] - 2026-12-05

### Notas de Actualización (Upgrade Notes)
- **Cambio de publisher (`moralescrDev` → `moralescr`)**: el identificador de la extensión cambia a `moralescr.intelliqa`. Es necesario **desinstalar la versión 1.0.0** antes de instalar la 1.1.0 para evitar diagnósticos duplicados.
- **Reglas nuevas habilitadas por defecto**: `DEF-002` y `C-001` están activas por defecto, por lo que pueden aparecer nuevos hallazgos en fuentes existentes.
- **Exclusiones previas sin efecto**: las entradas de `intelliQA.ignoreList`, los comentarios `// intelliqa-ignore*` y la configuración de `TAG-001` (`requireChangeTag`) ya no son reconocidos.

### Agregado (Added)
- **Soporte para lenguaje C en IBM i (`C-001`)**:
  - Detección de 17 funciones C inseguras o propensas a *buffer overflow* y *format string* (`gets`, `scanf`, `fscanf`, `sscanf`, `vscanf`, `vfscanf`, `vsscanf`, `strcpy`, `strcat`, `wcscpy`, `wcscat`, `sprintf`, `vsprintf`, `printf`, `fprintf`, `vprintf`, `vfprintf`) en archivos `.c`, `.h` y `.sqlc`.
  - Integración de `C-001` y `CPY-002` en análisis individual, exportación CSV, reporte webview y análisis por lotes de miembros IBM i.
- **Regla de subcampos sin usar (`DEF-002`)**:
  - Detección de subcampos declarados en estructuras de datos (`DCL-DS`) internas que no se referencian en la lógica del programa, con salvaguardas para uso global de la estructura, `OVERLAY`, `*N` y arreglos de DS (`dsArr(i).subcampo`).
- **Canal de salida dedicado (`Output → IntelliQA`)**:
  - Reemplazo de `console.log` por un `LogOutputChannel` nativo de VS Code para registrar activación y errores de análisis por lotes en IBM i.

### Modificado y Mejorado (Changed & Improved)
- **Reporte HTML interactivo**:
  - Año dinámico en el pie de página de copyright (`{{currentYear}}`) y actualización del pie de página con crédito de autoría (`Developed by Adrián Morales`).
  - Limpieza de los badges de estado (`Corregido`, `Revisado`, `Pendiente`) eliminando los íconos emoji (`✅`, `🔴`) para una presentación más sobria.
- **Exportación a CSV alineada al filtro activo**:
  - La exportación (`RPG: Exportar problemas a CSV`) respeta el filtro de proyecto/tarea activo (`Qxxxx` / `CLxx`), evitando mezclar hallazgos de otros archivos o proyectos.
- **Interfaz de configuración de reglas**:
  - Agregados los interruptores de las nuevas reglas `DEF-002` (subcampos de DS sin usar) y `C-001` (funciones inseguras en C) en `RPG: Configurar reglas de IntelliQA`.
- **Documentación, empaquetado y metadatos del paquete**:
  - Actualización del `publisher` y URLs del repositorio a `moralescr` en `package.json` y `README.md`, y traducción de `README.md` al español.
  - Agregados metadatos de Marketplace (`bugs`, `galleryBanner`, categoría `Chat`) y validación automática (`typecheck` + `test`) en `vscode:prepublish`.
  - Exclusión de archivos de gramática sin usar (`syntaxes/**`, `language-configuration.json`) del paquete `.vsix` mediante `.vscodeignore`.
  - Actualización de `README.md` y `docs/RULES_MANUAL.md` con el conteo de 28 reglas activas (27 en 1.0.0: +`C-001`, +`DEF-002`, −`TAG-001`) y la documentación del filtro de miembros con `@`.
- **Análisis de archivos de fuentes IBM i**:
  - Exclusión automática de miembros temporales o de respaldo cuyo nombre contenga el carácter `@` al ejecutar el análisis por lotes de un archivo físico de fuentes (*Source Physical File*), preservando la posibilidad de analizar y visualizar errores normalmente cuando un miembro con `@` es abierto de manera individual en el editor.
- **Filtrado por proyecto y aislamiento de reporte**:
  - Aislamiento de diagnósticos y limpieza de filtros previos al ejecutar análisis individual explícito (`startFreshFileAnalysis`).
  - Limpieza selectiva del historial de sesión por alcance (`clearOtherScopes`): conserva el seguimiento de ítems **Revisado** y **Corregido** al reanalizar el mismo archivo/filtro o el mismo archivo físico de fuentes (SPF) + filtro en auditorías por lotes IBM i, limpiando automáticamente alcances anteriores al cambiar de objetivo.
  - Emparejamiento exacto 1 a 1 de hallazgos en historial de sesión (indexado por URI para mayor rendimiento en lotes grandes) para evitar falsos estados de "Corregido" en el reporte.
  - Soporte para reglas de alcance de archivo (`fileScope`: `FMT-001`, `CTL-001`, `CPY-002`, `SQL-005`) bajo filtro de proyecto.
  - Ampliación de lectura del historial de modificaciones de encabezado hasta 500 líneas.
- **Correcciones de precisión y rendimiento en reglas**:
  - Mejoras anti-falsos positivos y optimización de expresiones regulares en `FIL-001`, `FIL-002`, `SQL-001` a `SQL-005`, `VAR-001`, `BIF-001`, `OPC-001`, `BLK-001`, `NES-001`, `IF-001`, `SEL-001`, `DEF-001`, `DEF-002` y `PRC-001`.
- **Alineación de severidad de `OPC-001`**:
  - Alineada la severidad por defecto de `deprecatedOpcodes` a `Warning` en manual, configuración y fallback de motor.

### Eliminado (Removed)
- **Eliminación completa de mecanismos de exclusión por archivo (`intelliqa-ignore`, `ignoreRule` e `ignoreList`)**:
  - Se removieron completamente las directivas `// intelliqa-ignore*`, la supresión temporal en sesión (`intelliQA.ignoreRule`), la lista de exclusiones por archivo (`intelliQA.ignoreList`) y el proveedor de acciones rápidas (`codeActions.ts`). El control de reglas se gestiona exclusivamente desde la configuración global de la extensión (`RPG: Configurar reglas de IntelliQA`).
- **Eliminación de regla `TAG-001` (`requireChangeTag`)**:
  - Se removió la regla `TAG-001`, su configuración en `package.json` y el rastreo de diferencias de sesión (`computeModifiedLines`, `originalDocumentLines`, `sessionModifiedLines`).

---

## [1.0.0] - 2026-09-07

### Lanzamiento Inicial (General Availability)

---

### Para Revisión y Auditoría de QA (Quality Assurance)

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

### Para Desarrolladores (Developer Experience)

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
- **Asistente de IA Integrado (`@intelliQA`)**:
  - Participante de Chat persistente (*sticky*) especializado en desarrollo y estándares RPGLE.
  - Comando `/explicar`: Explica pedagógicamente la razón de la violación del estándar y sugiere la solución Full Free.
  - Comando `/refactorizar`: Convierte código tradicional (Fixed Format, opcodes obsoletos como `MOVE`, `GOTO`) a RPG Full Free moderno.
  - Comando `/assistant`: Asistente general con enrutamiento inteligente de consultas y resolución de habilidades en Markdown.
- **Acciones Rápidas (QuickFix)**:
  - Sugerencias rápidas (`Ctrl+.`) para suprimir temporalmente una regla en la sesión activa.

---

### Catálogo de Reglas Técnicas (Linter Rulebook)

El motor cuenta con 27 reglas automatizadas que validan estándares de código RPG Full Free y CLLE para IBM i:

| Código | Descripción | Severidad por Defecto |
| :--- | :--- | :--- |
| `ARI-001` | Prevención de desbordamiento en operaciones aritméticas (`+`, `-`, `*`, `/`, `**`) | Warning |
| `BIF-001` | Asignación de funciones integradas (`%found`, `%eof`, `%equal`) a variables/indicadores | Error |
| `BLK-001` | Límite máximo de líneas por bloque de control de flujo | Warning |
| `CPY-001` | Validación de librerías en directivas `/copy` e `/include` (`*LIBL`, `LIBFTP`, `CGIDEV2`) | Error |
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
| `OPC-001` | Detección de opcodes obsoletos (`SETON`, `GOTO`, `OCCURS`, `OVERLAY`, `DUMP`, etc.) y APIs heredadas | Warning |
| `OPC-002` | Prohibición de `%KDS` en operaciones de búsqueda de registros | Warning |
| `PRC-001` | Procedimientos (`DCL-PROC`) declarados que nunca son invocados | Information |
| `SEL-001` | Cláusula `OTHER` con lógica ejecutable obligatoria en bloques `SELECT` | Warning |
| `SQL-001` | Detección de posibles vulnerabilidades de inyección SQL | Warning |
| `SQL-002` | Prohibición de `SELECT *` en sentencias SQL embebidas | Warning |
| `SQL-003` | Límite máximo de cláusulas `JOIN` en consultas SQL embebidas | Warning |
| `SQL-004` | Evitar ejecución de SQL dinámico a partir de cadenas (`PREPARE` / `EXECUTE IMMEDIATE`) | Warning |
| `SQL-005` | Requerir `EXEC SQL SET OPTION DATFMT = *ISO;` en programas SQLRPGLE con fechas | Warning |
| `SUB-001` | Subrutinas declaradas que nunca son invocadas | Information |
| `TAG-001` | Líneas modificadas en la sesión activa sin la etiqueta de cambio (`CLxx`) del proyecto activo | Warning |
| `VAR-001` | Variables independientes sin inicialización explícita mediante `INZ` | Warning |
| `VAR-002` | Prohibición de literales vacíos (`''` o `' '`); exigir `*BLANKS` o `CLEAR` | Information |

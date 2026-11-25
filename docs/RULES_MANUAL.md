# Manual de Reglas de Calidad de Código de IntelliQA

**IntelliQA** es una extensión de VS Code diseñada para realizar análisis estático automático y asegurar estándares de calidad de código de **RPGLE (RPG Full Free)**, **CLLE** y **C** en sistemas **IBM i**. 

Este manual describe en detalle las **28 reglas** implementadas en la extensión, organizadas por su categoría e identificador.

---

## Índice de Reglas

| Identificador | Nombre Técnico | Severidad por Defecto | Activa por Defecto | Descripción Corta |
|:---|:---|:---:|:---:|:---|
| [**FMT-001**](#fmt-001---formato-libre-obligatorio) | `requireFree` | Advertencia | No | Exige el uso de formato libre (**FREE) al inicio del archivo. |
| [**CTL-001**](#ctl-001---parámetros-de-compilación-ctl-opt) | `ctlOptAz` | Error | Sí | Valida la presencia de parámetros obligatorios de compilación en `CTL-OPT`. |
| [**NOM-001**](#nom-001---convención-de-nombres-para-constantes) | `namingConvention` | Información | No | Exige que las constantes (`DCL-C`) se definan en mayúsculas. |
| [**IND-002**](#ind-002---literales-en-indicadores) | `indicatorLiteral` | Advertencia | Sí | Evita la asignación de `'0'` y `'1'` a indicadores booleanos. |
| [**CPY-001**](#cpy-001---librerías-en-directivas-de-copia) | `copyLibrary` | Error | Sí | Prohíbe quemar librerías específicas distintas a `*LIBL`, `LIBFTP` o `CGIDEV2` en `/COPY`. |
| [**CPY-002**](#cpy-002---aviso-de-copyright-en-comentarios) | `copyrightComment` | Error | No | Valida producto, razón social oficial y formato corporativo del copyright. |
| [**SQL-001**](#sql-001---inyección-sql) | `sqlInjection` | Advertencia | Sí | Detecta concatenaciones o `EXECUTE IMMEDIATE` propensos a inyección SQL. |
| [**SQL-002**](#sql-002---evitar-select-asterisco) | `selectAsterisk` | Advertencia | Sí | Prohíbe el uso de `SELECT *` o `SELECT alias.*` en sentencias SQL embebidas. |
| [**BIF-001**](#bif-001---asignación-de-funciones-incorporadas-bifs) | `bifAssignment` | Error | Sí | Prohíbe la asignación directa de `%FOUND`, `%EOF` y `%EQUAL` a variables. |
| [**FIL-001**](#fil-001---validación-de-uso-de-archivos) | `fileUsage` | Advertencia | Sí | Comprueba privilegios y uso de archivos (`USAGE`) para evitar privilegios no usados. |
| [**FIL-002**](#fil-002---archivos-con-usropn-requieren-open-y-close-explícitos) | `fileOpenClose` | Advertencia | Sí | Valida que archivos declarados con `USROPN` tengan `OPEN` y `CLOSE` explícitos. |
| [**DEF-001**](#def-001---definiciones-sin-usar) | `unusedDefinitions` | Información | Sí | Detecta variables, constantes, prototipos o estructuras de datos sin usar. |
| [**DEF-002**](#def-002---subcampos-de-estructuras-de-datos-sin-usar) | `unusedSubfields` | Información | Sí | Detecta subcampos de estructuras de datos (DS) declarados que nunca son utilizados. |
| [**SUB-001**](#sub-001---subrutinas-sin-usar) | `unusedSubroutines` | Información | Sí | Detecta subrutinas (`BEGSR`) definidas que nunca son invocadas con `EXSR` ni `INFSR`. |
| [**PRC-001**](#prc-001---procedimientos-sin-usar) | `unusedProcedures` | Información | Sí | Detecta procedimientos (`DCL-PROC`) definidos que nunca son invocados. |
| [**OPC-001**](#opc-001---código-u-opcodes-obsoletos) | `deprecatedOpcodes` | Advertencia | Sí | Identifica opcodes obsoletos y terminología antigua (incluso en comentarios). |
| [**OPC-002**](#opc-002---evitar-kds-en-búsquedas) | `noKds` | Advertencia | Sí | Prohíbe el uso de estructuras de claves de búsqueda (`%KDS`). |
| [**VAR-001**](#var-001---inicialización-explícita-de-variables) | `requireInz` | Advertencia | No | Exige inicialización explícita (`INZ`) para todas las variables declaradas. |
| [**VAR-002**](#var-002---literales-de-espacios-en-blanco) | `blankLiteral` | Información | Sí | Prohíbe el uso de comillas vacías (`''`) o espacios (`' '`); exige `*BLANKS` o `CLEAR`. |
| [**SEL-001**](#sel-001---cláusula-other-obligatoria-con-lógica-en-select) | `requireSelectOther` | Advertencia | Sí | Exige que todo bloque `SELECT` incluya la cláusula `OTHER` con lógica. |
| [**NES-001**](#nes-001---profundidad-máxima-de-anidamiento-de-estructuras-de-control) | `nestingDepth` | Advertencia | No | Limita la profundidad de anidamiento total y de bucles entre sí. |
| [**BLK-001**](#blk-001---máximo-de-líneas-por-bloque-de-control) | `blockLength` | Advertencia | No | Limita la cantidad de líneas de código dentro de bloques de control. |
| [**IF-001**](#if-001---cláusula-else-obligatoria-en-estructuras-ifelseif) | `requireIfElse` | Advertencia | Sí | Exige cláusula `ELSE` en estructuras condicionales que usen `ELSEIF`. |
| [**ARI-001**](#ari-001---prevención-de-desbordamiento-en-operaciones-aritméticas) | `arithmeticOverflow` | Advertencia | No | Detecta riesgo de desbordamiento de búfer/numérico en operaciones (`+`, `-`, `*`, `/`, `**`). |
| [**SQL-003**](#sql-003---límite-de-joins-en-sentencias-sql) | `sqlMaxJoins` | Advertencia | No | Limita el número máximo de JOINs en sentencias SQL embebidas en programas `.sqlrpgle`. |
| [**SQL-004**](#sql-004---evitar-sql-dinámico-desde-charvarchar) | `avoidDynamicSql` | Advertencia | No | Evita la ejecución de SQL dinámico (`PREPARE` / `EXECUTE IMMEDIATE`) desde variables `CHAR`/`VARCHAR`. |
| [**SQL-005**](#sql-005---definir-set-option-datfmt--iso-con-fechas) | `sqlSetOptionDatfmt` | Advertencia | Sí | Exige `EXEC SQL SET OPTION DATFMT = *ISO;` en programas SQLRPGLE que utilicen fechas en SQL. |
| [**C-001**](#c-001---funciones-inseguras-en-programas-c) | `cUnsafeFunctions` | Advertencia | Sí | Detecta llamadas a funciones C inseguras o propensas a *buffer overflow* y *format string* (`gets`, `scanf`, `strcpy`, `sprintf`, `printf`, etc.). |

---

## Detalle Técnico de las Reglas

### FMT-001 - Formato Libre Obligatorio
* **Nombre de configuración:** `intelliQA.rules.requireFree`
* **Severidad:** Advertencia (Warning)
* **Justificación:** El formato fijo en RPG es considerado obsoleto y dificulta el mantenimiento del código por parte de nuevos desarrolladores. Esta regla promueve que todo nuevo código se escriba utilizando el estándar de formato libre completo.
* **Descripción:** Comprueba que la primera línea útil del archivo comience estrictamente con la directiva `**FREE`. Se excluyen los archivos con extensión `.dspf`, `.clle`, `.prtf`, `.pf`, `.lf`, `.txt` y archivos en lenguaje C (`.c`, `.h`, `.sqlc`).
* **Ejemplo Incorrecto:**
  ```rpgle
        ctl-opt dftactgrp(*no);
  ```
* **Ejemplo Correcto:**
  ```rpgle
  **FREE
  ctl-opt dftactgrp(*no);
  ```

---

### CTL-001 - Parámetros de Compilación CTL-OPT
* **Nombre de configuración:** `intelliQA.rules.ctlOptAz`
* **Severidad:** Error
* **Justificación:** Estandarizar las directivas de compilación garantiza que todos los programas se ejecuten en el grupo de activación adecuado, manejen fechas bajo el formato estándar ISO, soporten el depurador con nombres de variables reales, y cumplan con las políticas de licenciamiento corporativo.
* **Descripción:** Aplica a archivos RPG/SQLRPGLE (excluyendo copybooks y archivos `.clle`, `.pf`, `.lf`, `.prtf`, `.dspf`, `.txt` y C). Soporta múltiples bloques `CTL-OPT` acumulados en el archivo y valida que contengan obligatoriamente los siguientes parámetros corporativos:
  1. `DFTACTGRP(*NO)` - Desactiva el grupo de activación por defecto (Nota: Esta validación se omite automáticamente para módulos/programas cuyo nombre inicia con `AM`, como `AM2600`, y para módulos `NOMAIN`).
  2. `ALWNULL(*USRCTL)` - Permite el control de nulos por parte del usuario.
  3. `OPTION(*SRCSTMT)` - Genera números de sentencia usando el número de línea fuente para depuración (debe especificarse estrictamente con este valor, reportando opciones adicionales dentro de `OPTION(...)`).
  4. `DATFMT(*ISO)` - Establece el formato de fecha ISO estándar (exigido únicamente en fuentes `.sqlrpgle`).
  5. `ACTGRP(*CALLER)` o `ACTGRP(*NEW)` - Define el grupo de activación del programa (Nota: Esta validación se omite automáticamente para módulos/programas cuyo nombre inicia con `AM`, como `AM2600`, y para módulos `NOMAIN`).
  6. `COPYRIGHT('AZ7 - Copyright CLAI Payments Technologies.(C) Since 1993.')` - Leyenda de propiedad intelectual obligatoria (se permiten variantes para los productos: EVERYCARD, PAYTESTER, AZ7, RECONPRIME y CRYPTGRID).
* **Ejemplo Incorrecto:**
  ```rpgle
  **FREE
  ctl-opt datfmt(*ymd);
  ```
* **Ejemplo Correcto:**
  ```rpgle
  **FREE
  ctl-opt dftactgrp(*no) alwnull(*usrctl) option(*srcstmt) 
          datfmt(*iso) actgrp(*caller) 
          copyright('AZ7 - Copyright CLAI Payments Technologies.(C) Since 1993.');
  ```

---

### NOM-001 - Convención de Nombres para Constantes
* **Nombre de configuración:** `intelliQA.rules.namingConvention`
* **Severidad:** Información (Info)
* **Justificación:** Diferenciar claramente los valores inmutables (constantes) de las variables ordinarias mejora sustancialmente la legibilidad del código.
* **Descripción:** Exige que los identificadores de constantes definidos mediante la palabra clave `DCL-C` estén escritos íntegramente en letras mayúsculas.
* **Ejemplo Incorrecto:**
  ```rpgle
  dcl-c ivaDefault 0.15;
  ```
* **Ejemplo Correcto:**
  ```rpgle
  dcl-c IVA_DEFAULT 0.15;
  ```

---

### IND-002 - Literales en Indicadores
* **Nombre de configuración:** `intelliQA.rules.indicatorLiteral`
* **Severidad:** Advertencia (Warning)
* **Justificación:** RPG en formato libre soporta valores booleanos nativos de forma limpia. Asignar literales de texto `'0'` o `'1'` a variables indicadoras de tipo `IND` es un antipatrón heredado del formato fijo.
* **Descripción:** Detecta la inicialización o asignación de cadenas `'0'` o `'1'` a variables declaradas como indicadores booleanos (`IND`).
* **Ejemplo Incorrecto:**
  ```rpgle
  dcl-s errorProceso ind inz('0');
  // ...
  errorProceso = '1';
  ```
* **Ejemplo Correcto:**
  ```rpgle
  dcl-s errorProceso ind inz(*off);
  // ...
  errorProceso = *on;
  ```

---

### CPY-001 - Librerías en Directivas de Copia
* **Nombre de configuración:** `intelliQA.rules.copyLibrary`
* **Severidad:** Error
* **Justificación:** Escribir nombres de librerías específicos en el código fuente hace que los programas no sean portables y requieran ser recompilados o modificados al migrar entre ambientes de Desarrollo, Pruebas y Producción.
* **Descripción:** Comprueba que en las directivas de inclusión de código `/COPY` o `/INCLUDE`, el prefijo de librería sea exclusivamente `*LIBL` (Library List) o las librerías corporativas permitidas `LIBFTP` y `CGIDEV2`. Ignora rutas del sistema de archivos integrado (IFS) delimitadas entre comillas (ej. `/copy '/home/inc/defs.rpgle'`) y reconoce prefijos de etiqueta `CLxx` al inicio de la línea.
* **Ejemplo Incorrecto:**
  ```rpgle
  /copy DESARROLLO/qrpglesrc,constantes
  ```
* **Ejemplo Correcto:**
  ```rpgle
  /copy *libl/qrpglesrc,constantes
  ```

---

### CPY-002 - Aviso de Copyright en Comentarios
* **Nombre de configuración:** `intelliQA.rules.copyrightComment`
* **Severidad:** Error
* **Justificación:** Asegurar que los comentarios de copyright cumplan con los estándares corporativos legales, contengan un producto oficial válido, la razón social exacta de la compañía y el año histórico de fundación corporativa (1993).
* **Descripción:** Aplica exclusivamente a programas y archivos fuente de tipo `.clle`, `.txt`, `.prtf`, `.dspf`, `.pf` y `.lf` (en los programas RPG el copyright se valida en las directivas de control mediante `CTL-001`). Comprueba que en los comentarios del archivo:
  1. Exista un comentario de copyright estructurado como: `[PRODUCTO] - Copyright CLAI Payments Technologies.(C) Since 1993.`
  2. El producto sea uno de los permitidos: `EVERYCARD`, `PAYTESTER`, `AZ7`, `RECONPRIME` o `CRYPTGRID`.
  3. El nombre de la empresa sea exactamente `CLAI Payments Technologies`.
  4. El año de fundación corporativa indicado sea obligatoriamente `1993`.
* **Ejemplo Incorrecto (Año incorrecto o razón social incorrecta):**
  ```rpgle
  // AZ7 - Copyright CLAI Payments.(C) since 2019.
  ```
* **Ejemplo Correcto:**
  ```rpgle
  // AZ7 - Copyright CLAI Payments Technologies.(C) Since 1993.
  ```

---

### SQL-001 - Inyección SQL
* **Nombre de configuración:** `intelliQA.rules.sqlInjection`
* **Severidad:** Advertencia (Warning)
* **Justificación:** Concatenar datos de entrada proporcionados por usuarios directamente en cadenas de consulta SQL abre la puerta a ataques de inyección de código SQL y a la fuga o alteración de información confidencial.
* **Descripción:** Identifica la construcción dinámica de sentencias SQL mediante concatenación de texto con el operador `+` (verificando estructura real de cláusula SQL como `SELECT ... FROM`, `INSERT INTO`, `UPDATE ... SET`, `DELETE FROM` para evitar falsos positivos en mensajes de log) o a través de la instrucción `EXECUTE IMMEDIATE`. Ignora coincidencias dentro de comentarios SQL (`--`) y comentarios RPG.
* **Ejemplo Incorrecto:**
  ```rpgle
  querySql = 'select id, nombre from usuarios where username = ''' + inputUser + '''';
  exec sql execute immediate :querySql;
  ```
* **Ejemplo Correcto (SQL Estático con variables host):**
  ```rpgle
  exec sql
    select id, nombre
      into :idUsuario, :nombreUsuario
      from usuarios
     where username = :inputUser;
  ```

---

### SQL-002 - Evitar SELECT Asterisco
* **Nombre de configuración:** `intelliQA.rules.selectAsterisk`
* **Severidad:** Advertencia (Warning)
* **Justificación:** El uso de `SELECT *` obliga al motor a extraer columnas innecesarias, consume más recursos de red/memoria y puede provocar fallas de compilación o runtime si la estructura física de la tabla cambia en la base de datos (adición o eliminación de columnas).
* **Descripción:** Detecta el uso de `SELECT *`, `SELECT alias.*`, `SELECT DISTINCT *` o `SELECT ALL *` dentro de sentencias SQL embebidas. Ignora literales de texto entre comillas, comentarios SQL (`--`) y expresiones RPG como `select *in50;`.
* **Ejemplo Incorrecto:**
  ```rpgle
  exec sql
    select * into :dsCliente from clientes where id = :idCliente;
  end-exec;
  ```
* **Ejemplo Correcto:**
  ```rpgle
  exec sql
    select nombre, direccion, telefono into :nombre, :dir, :tel from clientes where id = :idCliente;
  end-exec;
  ```

---

### BIF-001 - Asignación de Funciones Incorporadas (BIFs)
* **Nombre de configuración:** `intelliQA.rules.bifAssignment`
* **Severidad:** Error
* **Justificación:** Guardar el resultado de indicadores de estado globales e inmediatos de base de datos como `%FOUND` o `%EOF` (así como sus negaciones `NOT %FOUND`, `NOT %EOF`, `NOT %EQUAL`, `not %eof()`, etc.) en variables intermedias añade complejidad innecesaria e induce a errores lógicos de sincronización. Lo recomendable es evaluarlas directamente en sentencias de control.
* **Descripción:** Detecta asignaciones de BIFs de búsqueda (`%FOUND`, `%EOF`, `%EQUAL`) y sus negaciones (`NOT %FOUND`, `NOT %EOF`, `NOT %EQUAL`, `not %eof`, `NOT %EQUAL()`) independientemente de mayúsculas/minúsculas o paréntesis hacia variables de usuario o indicadores.
* **Ejemplo Incorrecto:**
  ```rpgle
  registroEncontrado = %found(archivoClientes);
  finArchivo = not %eof(ADHCPL9);
  indFin = NOT %EOF();
  if registroEncontrado;
    // ...
  endif;
  ```
* **Ejemplo Correcto:**
  ```rpgle
  if %found(archivoClientes);
    // ...
  endif;
  if not %eof(ADHCPL9);
    // ...
  endif;
  ```

---

### FIL-001 - Validación de Uso de Archivos
* **Nombre de configuración:** `intelliQA.rules.fileUsage`
* **Severidad:** Advertencia (Warning)
* **Justificación:** Declarar privilegios de escritura, actualización o borrado en archivos que solo se van a leer viola el principio de mínimo privilegio y puede causar bloqueos innecesarios de registros a nivel de base de datos.
* **Descripción:** Realiza dos análisis automáticos sobre los archivos de datos (`DCL-F`) que no sean de pantalla (`WORKSTN`), impresoras (`PRINTER`) ni plantillas (`TEMPLATE`):
  1. **Privilegios en exceso:** Advierte si se declara un privilegio en `USAGE` (como `*UPDATE`, `*OUTPUT` o `*DELETE`) pero el código fuente jamás realiza una instrucción que lo justifique (como `UPDATE`, `WRITE` o `DELETE`). Reconoce los nombres de formato de registro declarados explícitamente mediante `RENAME`, definiciones externas con `EXTDESC`, nombres convencionales (`R` + nombre de archivo) y archivos lógicos (ej. si se define `ADHCPL9` con `USAGE(*UPDATE)` y se ejecuta `UPDATE RADHCP`, la regla deduce que `RADHCP` es el formato físico base de `ADHCPL9`). También soporta archivos `QUALIFIED` junto con `RENAME`, extensores de operación (`READ(N)`, `CHAIN(E)`, `UPDATE(E)`) y llaves compuestas con paréntesis anidados o arreglos.
  2. **Operación ilegal:** Bloquea operaciones en el código que no estén habilitadas en la declaración `USAGE` (por ejemplo, realizar un `UPDATE` en un archivo con `USAGE(*INPUT)`).
* **Ejemplo Incorrecto (Sobrecarga de Privilegio):**
  ```rpgle
  dcl-f CLIENTES usage(*input:*update); // Se declaró *UPDATE
  // ...
  chain idCliente CLIENTES;
  // Fin del código sin ningún opcode "UPDATE" que justifique el privilegio.
  ```
* **Ejemplo Correcto (Reconocimiento de formato físico en archivo lógico):**
  ```rpgle
  dcl-f ADHCPL9 usage(*update) keyed; // Archivo lógico

  if %found(ADHCPL9);
    update RADHCP; // Actualiza sobre el formato físico base RADHCP correctamente reconocido
  endif;
  ```

---

### FIL-002 - Archivos con USROPN requieren OPEN y CLOSE Explícitos
* **Nombre de configuración:** `intelliQA.rules.fileOpenClose`
* **Severidad:** Advertencia (Warning)
* **Justificación:** Cuando un archivo se declara con la palabra clave `USROPN` (User Open), el sistema RPG **no** lo abre automáticamente al inicio del programa. Esto significa que el programador es responsable de abrir (`OPEN`) y cerrar (`CLOSE`) el archivo de manera explícita. Si se omite el `OPEN`, cualquier operación de lectura/escritura sobre el archivo fallará con un error de runtime. Si se omite el `CLOSE`, pueden quedar registros bloqueados y recursos del sistema sin liberar.
* **Descripción:** Analiza las declaraciones de archivos (`DCL-F`) que contengan la palabra clave `USROPN` y valida que existan instrucciones `OPEN` y `CLOSE` explícitas para cada archivo (incluyendo variantes con extensores `OPEN(E)`, `CLOSE(E)` y cierre global `CLOSE *ALL` / `CLOSE(E) *ALL`). Se excluyen archivos de tipo pantalla (`WORKSTN`), impresora (`PRINTER`) y plantillas (`TEMPLATE`), y se ignoran las sentencias `EXEC SQL OPEN` / `EXEC SQL CLOSE`. Las instrucciones `OPEN` y `CLOSE` dentro de bloques condicionales (`IF`, `MONITOR`, etc.) se consideran válidas. La BIF `%OPEN` referenciando al archivo se reconoce como verificación válida previa al `OPEN`.
* **Ejemplo Incorrecto (USROPN sin OPEN ni CLOSE):**
  ```rpgle
  dcl-f CLIENTES usage(*input) usropn;
  // ...
  chain idCliente CLIENTES;
  // Fin del código sin OPEN ni CLOSE para CLIENTES
  ```
* **Ejemplo Incorrecto (USROPN sin CLOSE):**
  ```rpgle
  dcl-f CLIENTES usage(*input) usropn;
  open CLIENTES;
  chain idCliente CLIENTES;
  // Fin del código sin CLOSE para CLIENTES
  ```
* **Ejemplo Correcto:**
  ```rpgle
  dcl-f CLIENTES usage(*input) usropn;
  open CLIENTES;
  chain idCliente CLIENTES;
  close CLIENTES;
  ```
* **Ejemplo Correcto (OPEN/CLOSE condicionales con %OPEN):**
  ```rpgle
  dcl-f CLIENTES usage(*input) usropn;
  if not %open(CLIENTES);
    open CLIENTES;
  endif;
  chain idCliente CLIENTES;
  close CLIENTES;
  ```

---

### DEF-001 - Definiciones sin Usar
* **Nombre de configuración:** `intelliQA.rules.unusedDefinitions`
* **Severidad:** Información (Info)
* **Justificación:** Las variables y constantes declaradas que no son utilizadas aumentan el peso cognitivo al leer el código y consumen recursos de memoria sin justificación alguna.
* **Descripción:** Escanea todas las declaraciones de variables (`DCL-S`), constantes (`DCL-C`), prototipos (`DCL-PR`) y estructuras de datos (`DCL-DS`) y comprueba que tengan al menos una referencia útil en la lógica del código.
* **Comportamiento en Estructuras de Datos (DS):**
  - **DS No Calificada:** Si cualquiera de sus subcampos se utiliza en el código (ej. `idCliente = 10;`), la estructura de datos se considera **utilizada** y no se reporta.
  - **DS Calificada (`QUALIFIED`):** Se considera utilizada si se accede a través del calificador (ej. `dsCliente.idCliente = 10;`) o si la DS completa se referencia.
  - **DS Externa (`EXTNAME`, `LIKEREC`, `EXT`):** Dado que sus subcampos provienen de archivos externos y son de uso habitual en operaciones de E/S (`READ`, `CHAIN`, `WRITE`), se consideran automáticamente **utilizadas** para prevenir falsos positivos.
* **Exclusiones:**
  - **Copybooks y archivos `.txt`:** No se evalúan para evitar falsos positivos sobre definiciones exportadas hacia otros fuentes.
  - **Definiciones `TEMPLATE`:** Las variables o estructuras de datos plantilla no se marcan como no usadas.
  - **Estructuras `PSDS`:** La estructura de estado de programa no se reporta cuando sus subcampos o la propia DS no se referencian en el código.
  - **Definiciones `EXPORT` en módulos `AM*` / `AW*`:** En programas o módulos de servicio cuyo nombre inicia con `AM` o `AW`, las definiciones con palabra clave `EXPORT` se omiten por estar destinadas a uso externo.
* **Ejemplo Incorrecto:**
  ```rpgle
  dcl-s variableInutil char(50) inz('Prueba');
  // Fin de programa sin referenciar "variableInutil"

  dcl-ds dsInutil;
    campo1 int(10);
    campo2 char(20);
  end-ds;
  // Fin de programa sin referenciar ni "dsInutil" ni ninguno de sus subcampos
  ```
* **Ejemplo Correcto:**
  ```rpgle
  dcl-ds dsCliente;
    idCliente  packed(9:0);
    nomCliente char(50);
  end-ds;

  idCliente = 100; // Al usar un subcampo, DEF-001 reconoce que la DS está en uso
  ```

---

### DEF-002 - Subcampos de Estructuras de Datos sin Usar
* **Nombre de configuración:** `intelliQA.rules.unusedSubfields`
* **Severidad:** Información (Info)
* **Justificación:** Identificar subcampos que nunca son leídos ni asignados ayuda a limpiar estructuras de datos y entender qué información realmente procesa el módulo. Sin embargo, en RPG las estructuras de datos con frecuencia definen el *layout* o mapa de memoria (posiciones y longitudes), por lo que eliminar un subcampo sin precaución puede alterar las posiciones relativas o truncar el tamaño esperado. Por esta razón, la regla emite advertencias únicamente informativas y con validaciones conservadoras.
* **Descripción:** Analiza los subcampos de estructuras de datos internas (`DCL-DS`) y reporta aquellos que nunca se referencian en la lógica del programa.
* **Exclusiones y Salvaguardas:**
  - **Uso global de la DS:** Si la estructura de datos se utiliza como un todo (por ejemplo en `CLEAR ds;`, `READ ARCHIVO ds;`, `EXEC SQL FETCH INTO :ds;`, `EVAL-CORR`, pasada como parámetro a un procedimiento o evaluada con `%SIZE(ds)`), **no se reportan subcampos**, ya que todos los subcampos se consideran implícitamente utilizados.
  - **DS no utilizada:** Si la DS completa no se utiliza en absoluto, no se reportan sus subcampos (la regla `DEF-001` ya reporta la DS completa).
  - **DS externas y del sistema:** Se excluyen estructuras declaradas con `EXTNAME`, `LIKEREC`, `EXT`, `PSDS`, `INFDS`, `DTAARA`, `EXPORT`, `IMPORT`, `BASED` o `TEMPLATE`.
  - **Subcampos de soporte:** Se excluyen los subcampos que sirven como base de directivas `OVERLAY`, así como rellenos sin nombre (`*N`).
  - **Arreglos de DS y literales:** Reconoce accesos con índices o expresiones anidadas (ejemplo: `dsArr(%int(i)).subcampo`) e ignora coincidencias dentro de cadenas de texto entre comillas.
* **Ejemplo Incorrecto:**
  ```rpgle
  dcl-ds dsCliente qualified;
    idCliente  packed(9:0);
    nomCliente char(50); // Subcampo "nomCliente" no se usa en el programa
  end-ds;

  dsCliente.idCliente = 100;
  ```
* **Ejemplo Correcto:**
  ```rpgle
  dcl-ds dsCliente qualified;
    idCliente  packed(9:0);
    nomCliente char(50);
  end-ds;

  clear dsCliente; // La DS se usa completa, por lo que no se marcan subcampos
  ```

---

### SUB-001 - Subrutinas sin Usar
* **Nombre de configuración:** `intelliQA.rules.unusedSubroutines`
* **Severidad:** Información (Info)
* **Justificación:** Las subrutinas declaradas que nunca son llamadas representan código muerto que entorpece la legibilidad y eleva la probabilidad de conservar lógica obsoleta.
* **Descripción:** Identifica todas las declaraciones de subrutinas (`BEGSR` ... `ENDSR`) que no tengan llamadas mediante `EXSR` ni referencias como manejador de errores de archivo mediante `INFSR(nombre)` en `DCL-F`. Se ignoran subrutinas automáticas de sistema como `*INZSR` (inicialización) y `*PSSR` (manejador de errores).
* **Ejemplo Incorrecto:**
  ```rpgle
  begsr calcularTotal;
    total = subtotal * 1.15;
  endsr;
  // Nunca se ejecuta: exsr calcularTotal;
  ```

---

### PRC-001 - Procedimientos sin Usar
* **Nombre de configuración:** `intelliQA.rules.unusedProcedures`
* **Severidad:** Información (Info)
* **Justificación:** Los procedimientos locales definidos en el cuerpo del programa que nunca son llamados generan código muerto que incrementa la complejidad del archivo, el tiempo de mantenimiento y el tamaño del ejecutable.
* **Descripción:** Detecta procedimientos internos (`DCL-PROC nombreProc` ... `END-PROC`) definidos que nunca son invocados en ninguna parte del programa.
* **Excepciones:**
  - **Copybooks y archivos `.txt`:** Se excluyen del análisis.
  - **Módulos de servicio `AM*` / `AW*`:** Cuando el nombre del archivo/fuente inicia con las letras `AM` o `AW` (ejemplo `AM2700.rpgle`, `AW2677.rpgle`) y el procedimiento cuenta con la palabra clave `EXPORT` (`DCL-PROC getname EXPORT;`), no se reporta como problema ya que se considera un módulo de servicio que exporta procedimientos para uso externo.
* **Ejemplo Incorrecto:**
  ```rpgle
  dcl-proc getname;
    // Lógica del procedimiento
  end-proc;
  // El procedimiento solo está definido pero nunca se usa
  ```
* **Ejemplo Correcto:**
  ```rpgle
  dcl-proc getname;
    // Lógica del procedimiento
  end-proc;

  getname(); // Se invoca en el código
  ```

---

### OPC-001 - Código u Opcodes Obsoletos
* **Nombre de configuración:** `intelliQA.rules.deprecatedOpcodes`
* **Severidad:** Advertencia (Warning)
* **Justificación:** Mantener código moderno y libre de opcodes o APIs en desuso facilita las migraciones de sistema, mejora la compatibilidad y ayuda a estandarizar el desarrollo bajo las mejores prácticas modernas de IBM i.
* **Descripción:** Detecta palabras clave u opcodes antiguos obsoletos en la lógica operativa del código, así como ciertas referencias prohibidas en comentarios. Respeta los límites completos de identificadores RPG (incluyendo `$`, `#` y `@`) e ignora cadenas de texto literales y comentarios SQL (`--`) salvo para términos prohibidos en comentarios.
* **Mapeo de elementos obsoletos detectados:**
  * **`SETON` / `SETOF`:** Reemplazar por asignación lógica directa (`*ON` o `*OFF`).
  * **`GOTO`:** Usar estructuras de control estructuradas (`IF`, `DOW`, `FOR`, `ITER`).
  * **`OCCURS`:** Usar arreglos estructurados con la palabra clave `DIM`.
  * **`OVERLAY`:** En estructuras de datos, usar la palabra clave `POS` para posicionar subcampos en lugar de `OVERLAY` *(se excluye en archivos de pantalla `.dspf` y dentro de la función escalar SQL `OVERLAY(... PLACING ...)`).*
  * **`COMP` (solo `.pf` y `.lf`):** No está permitido usar `COMP` en archivos físicos o lógicos.
  * **`DUMP`:** No está permitido usar `DUMP` en programas/archivos.
  * **`DEBUG(*YES)`:** No está permitido usar `DEBUG(*YES)`.
  * **APIs / Programas heredados prohibidos:** `AZ0375` (debe usar BIFs nativos como `%time`, `%date`), `AZ4676`, `AZ0000H`, `AZ0000`, `AZ2633P`, `AZ4501`, `AZ4500`, `AZ2656`, `AZ4507`, `AZ0393`, `AZ4505`.
  * **`AUTORIZA7` (también en comentarios):** Reemplazar por la abreviación oficial `AZ7`.
  * **`AS400` / `AS/400` / `POWER I` (también en comentarios):** Reemplazar por la nomenclatura oficial `IBM i`.
* **Ejemplo Incorrecto:**
  ```rpgle
  // Código que corre en AS400
  seton *in30;
  goto saltarPaso;
  ```
* **Ejemplo Correcto:**
  ```rpgle
  // Código que corre en IBM i
  indEstado = *on;
  // Usar IF/ELSE en lugar de GOTO
  ```

---

### OPC-002 - Evitar %KDS en Búsquedas
* **Nombre de configuración:** `intelliQA.rules.noKds`
* **Severidad:** Advertencia (Warning)
* **Justificación:** Las estructuras de datos de clave `%KDS` ocultan los campos exactos de búsqueda directamente en la instrucción, obligando al desarrollador a inspeccionar la declaración de la DS para entender bajo qué campos se está consultando la tabla.
* **Descripción:** Prohíbe el uso de la función incorporada `%KDS()` en las instrucciones de búsqueda sobre archivos indexados como `CHAIN`, `SETLL`, `SETGT`, `READE`, y `READPE`.
* **Ejemplo Incorrecto:**
  ```rpgle
  chain %kds(dsClaves) tablaClientes;
  ```
* **Ejemplo Correcto:**
  ```rpgle
  chain (idCliente: tipoCliente) tablaClientes;
  ```

---

### VAR-001 - Inicialización Explícita de Variables
* **Nombre de configuración:** `intelliQA.rules.requireInz`
* **Severidad:** Advertencia (Warning)
* **Justificación:** Las variables locales o globales declaradas sin inicializar contienen basura informática o valores por defecto del sistema que pueden provocar comportamientos erráticos no deterministas y difíciles de reproducir en runtime.
* **Descripción:** Exige que todas las declaraciones de variables independientes (`DCL-S`) cuenten con la directiva de inicialización explícita `INZ`.
* **Excepciones:** Se excluyen del requerimiento las variables parametrizadas dentro de Prototipos (`DCL-PR` / `DCL-PI`), constantes, variables de tipo `VARCHAR` (o `VARYING`, las cuales el compilador inicializa por defecto con longitud 0), variables con `TEMPLATE`, `IMPORT`, `EXPORT`, `BASED()`, variables con `DIM`, variables asociadas a datos de tablas en tiempo de compilación (`CTDATA`) o archivos externos (`FROMFILE`), variables declaradas con la estructura clonada `LIKE()`, o variables de tipo `POINTER` u `OBJECT(*JAVA:...)`.
* **Ejemplo Incorrecto:**
  ```rpgle
  dcl-s contador int(10); // Error: valor inicial indefinido
  dcl-s nombre char(50);  // Error: valor inicial indefinido
  ```
* **Ejemplo Correcto:**
  ```rpgle
  dcl-s contador int(10) inz(0);
  dcl-s nombre char(50) inz(*blanks);
  dcl-s texto varchar(50); // Válido: las variables VARCHAR no requieren INZ
  ```

---

### VAR-002 - Literales de Espacios en Blanco y Cadenas Vacías
* **Nombre de configuración:** `intelliQA.rules.blankLiteral`
* **Severidad:** Información (Information)
* **Justificación:** El uso de comillas vacías `''` o con espacios `' '` para blanquear variables de tipo carácter (`CHAR` o `STRING`) o inicializarlas dificulta la legibilidad y viola los estándares de legibilidad corporativos. En RPG IV se debe usar explícitamente `*BLANKS` / `*BLANK` o la instrucción `CLEAR`.
* **Descripción:** Detecta tanto en la declaración (`INZ('')`, `INZ(' ')`) como en asignaciones (`var = ''`, `var = ' '`) el uso de comillas sin contenido o con espacios.
* **Excepción:** La regla **no aplica** a variables de tipo `VARCHAR` (o `VARYING`). Para este tipo de variable es válido usar `''` (cadena vacía de longitud 0) o `CLEAR` (ej. `varcharVariable = '';` o `clear varcharVariable;`). Para variables `CHAR` y `STRING` se sigue aplicando la regla estrictamente.
* **Ejemplo Incorrecto:**
  ```rpgle
  dcl-s wNombre char(50) inz('');
  dcl-s wTexto string inz(' ');
  wNombre = '';
  wTexto = ' ';
  ```
* **Ejemplo Correcto:**
  ```rpgle
  dcl-s wNombre char(50) inz(*blanks);
  dcl-s wApellido varchar(50) inz('');     // Válido para VARCHAR
  wNombre = *blanks;
  wApellido = '';                          // Válido para VARCHAR
  clear wApellido;                         // Válido para VARCHAR
  ```

---

### SEL-001 - Cláusula OTHER Obligatoria con Lógica en SELECT
* **Nombre de configuración:** `intelliQA.rules.requireSelectOther`
* **Severidad:** Advertencia (Warning)
* **Justificación:** Omitir la cláusula `OTHER` en un bloque condicional `SELECT` o dejarla vacía genera código propenso a fallas no contempladas cuando la condición evaluada no coincide con ninguna de las opciones descritas en los bloques `WHEN`. Incluir una cláusula `OTHER` con lógica explicita (como manejo de errores o envío de mensajes) garantiza la robustez y completitud del flujo de control.
* **Descripción:** Verifica que todas las estructuras de control `SELECT` (incluyendo la forma moderna `SELECT expr;` con `WHEN-IS` / `WHEN-IN` y sintaxis compacta `when(cond);`) contengan la cláusula `OTHER` y que dicha cláusula posea instrucciones ejecutables o lógica de control antes de cerrar el bloque con `ENDSL`.
* **Ejemplo Incorrecto:**
  ```rpgle
  Select;
    When cond = 1;
      // logica
    When cond = 2;
      // logica
    When cond = 3;
      // logica
  Endsl;
  ```
* **Ejemplo Correcto:**
  ```rpgle
  Select;
    When cond = 1;
      // logica
    When cond = 2;
      // logica
    When cond = 3;
      // logica
    Other;
      // logica o snd-msg
  Endsl;
  ```

---

### NES-001 - Profundidad Máxima de Anidamiento de Estructuras de Control
* **Nombre de configuración:** `intelliQA.rules.nestingDepth`
* **Severidad:** Advertencia (Warning)
* **Justificación:** El anidamiento excesivo de estructuras de control incrementa drásticamente la complejidad cognitiva del código, dificulta su revisión (según las guías de OWASP para código seguro) y aumenta la probabilidad de errores lógicos ocultos. Adicionalmente, el anidamiento excesivo de bucles genera problemas severos de rendimiento (complejidad O(N³) o superior).
* **Descripción:** Esta regla aplica un **enfoque dual** de evaluación:
  1. **Profundidad Total Combinada (`maxNestingDepth`)**: Cuenta el total de estructuras de control (`IF`, `DOW`, `DOU`, `FOR`, `FOR-EACH`, incluyendo sintaxis compacta como `if(cond);` o `dow(cond);`) abiertas simultáneamente. Si supera el máximo configurado (por defecto **4**), se emite una advertencia. *(Nota: Las estructuras `SELECT...ENDSL` —incluido `SELECT expr;`— y `MONITOR...ENDMON` no computan en este conteo).*
  2. **Profundidad de Bucles (`maxLoopNesting`)**: Cuenta únicamente la cantidad de bucles (`DOW`, `DOU`, `FOR`, `FOR-EACH`) anidados entre sí. Si supera el máximo configurado (por defecto **3**), se emite una advertencia específica de rendimiento.

* **Parámetros Configurables:**
  | Parámetro | Tipo | Default | Descripción |
  |:---|:---:|:---:|:---|
  | `intelliQA.maxNestingDepth` | Entero | **4** | Máximo nivel de anidamiento total combinado (`IF`, `DOW`, `DOU`, `FOR`) |
  | `intelliQA.maxLoopNesting` | Entero | **3** | Máximo nivel de anidamiento de bucles entre sí (`DOW`, `DOU`, `FOR`) |

* **Ejemplo Incorrecto (Profundidad Combinada - 5 niveles):**
  ```rpgle
  for i = 1 to 10;               // Nivel 1
    dow not %eof(ARCHIVO);       // Nivel 2
      if condicionA;             // Nivel 3
        if condicionB;           // Nivel 4
          if condicionC;         // Nivel 5 - Excede el máximo de 4
            // Lógica...
          endif;
        endif;
      endif;
    enddo;
  endfor;
  ```
* **Ejemplo Incorrecto (Bucles Anidados - 4 bucles):**
  ```rpgle
  for i = 1 to 100;              // Bucle 1
    dow condicion1;              // Bucle 2
      dou condicion2;            // Bucle 3
        for j = 1 to 50;         // Bucle 4 - Excede el máximo de 3
          // Lógica O(N⁴)...
        endfor;
      enddo;
    enddo;
  endfor;
  ```
* **Ejemplo Correcto (Refactorizado con procedimiento auxiliar):**
  ```rpgle
  for i = 1 to 10;
    dow not %eof(ARCHIVO);
      if condicionA;
        procesarCliente(tipoCliente);
      endif;
    enddo;
  endfor;

  // Procedimiento separado
  dcl-proc procesarCliente;
    dcl-pi *n;
      tipo char(1) const;
    end-pi;

    select;
      when tipo = 'A';
        if condicionB;
          // Lógica limpia y legible
        endif;
    endsl;
  end-proc;
  ```

---

### BLK-001 - Máximo de Líneas por Bloque de Control
* **Nombre de configuración:** `intelliQA.rules.blockLength`
* **Severidad:** Advertencia (Warning)
* **Justificación:** Los bloques de control excesivamente largos dificultan la comprensión del código, aumentan la carga cognitiva y hacen que las revisiones de código sean más propensas a errores. Es preferible extraer la lógica a procedimientos auxiliares para mantener cada bloque enfocado en una única responsabilidad.
* **Descripción:** Cuenta las líneas de código de cuerpo (excluyendo líneas en blanco, comentarios y líneas de continuación de condiciones multilínea en el encabezado del bloque) dentro de cada sección de un bloque de control (`DOW`, `DOU`, `IF`, `ELSEIF`, `ELSE`, `WHEN`, `WHEN-IS`, `WHEN-IN`, `FOR`, `FOR-EACH`, incluyendo sintaxis compactas como `if(cond);`, `dow(cond);` o `when(cond);`). Si la cantidad supera el máximo configurado (por defecto **15**), se emite una advertencia.
  - Para bloques `IF`/`ELSEIF`/`ELSE`, cada sección se evalúa de forma independiente.
  - Para bloques `SELECT`/`WHEN` (`WHEN`, `WHEN-IS`, `WHEN-IN`), cada rama se evalúa independientemente.

* **Parámetros Configurables:**
  | Parámetro | Tipo | Default | Descripción |
  |:---|:---:|:---:|:---|
  | `intelliQA.maxBlockLines` | Entero | **15** | Máximo de líneas de código por bloque de control |

* **Ejemplo Correcto (15 líneas):**
  ```rpgle
  for i = 1 to 10;
    linea1;
    linea2;
    linea3;
    linea4;
    linea5;
    linea6;
    linea7;
    linea8;
    linea9;
    linea10;
    linea11;
    linea12;
    linea13;
    linea14;
    linea15;
  end-for;
  ```
* **Ejemplo Incorrecto (16 líneas):**
  ```rpgle
  for i = 1 to 10;
    linea1;
    linea2;
    linea3;
    linea4;
    linea5;
    linea6;
    linea7;
    linea8;
    linea9;
    linea10;
    linea11;
    linea12;
    linea13;
    linea14;
    linea15;
    linea16;       // [Incorrecto] Excede el máximo de 15 líneas
  end-for;
  ```
* **Ejemplo Correcto (IF/ELSE evaluados por sección):**
  ```rpgle
  if condicion;
    linea1;
    linea2;
    // ...10 líneas de código...
    linea10;
  else;
    linea1;
    linea2;
    // ...10 líneas de código...
    linea10;
  endif;
  // [Correcto] Válido: cada sección tiene 10 líneas (<= 15)
  ```

---

### IF-001 - Cláusula ELSE Obligatoria en Estructuras IF...ELSEIF
* **Nombre de configuración:** `intelliQA.rules.requireIfElse`
* **Severidad:** Advertencia (Warning)
* **Justificación:** Al utilizar encadenamientos condicionales `IF...ELSEIF`, es una buena práctica de programación defensiva incluir una cláusula `ELSE` al final para manejar explícitamente escenarios no previstos o estados por defecto de la aplicación.
* **Descripción:** Comprueba que cualquier bloque condicional que utilice al menos una rama `ELSEIF` (o `ELSE IF`, incluida sintaxis compacta como `if(cond);` y `elseif(cond);`) finalice con una cláusula `ELSE` antes del `ENDIF`. No aplica a estructuras `IF` simples sin ramas `ELSEIF`.

* **Ejemplo Incorrecto:**
  ```rpgle
  if tipoCliente = 'A';
    descuento = 0.20;
  elseif tipoCliente = 'B';
    descuento = 0.10;
  endif; // [Incorrecto] Falta cláusula ELSE para manejar otros tipos de cliente
  ```
* **Ejemplo Correcto:**
  ```rpgle
  if tipoCliente = 'A';
    descuento = 0.20;
  elseif tipoCliente = 'B';
    descuento = 0.10;
  else;
    descuento = 0.00; // [Correcto] Captura defensiva de cualquier otro tipo
  endif;
  ```
* **Ejemplo Correcto (IF simple sin ELSEIF):**
  ```rpgle
  if esValido;
    procesar();
  endif; // [Correcto] Válido: IF simple no requiere ELSE
  ```

---

### ARI-001 - Prevención de Desbordamiento en Operaciones Aritméticas
* **Nombre de configuración:** `intelliQA.rules.arithmeticOverflow`
* **Severidad:** Advertencia (Warning)
* **Justificación:** Las operaciones aritméticas (`+`, `-`, `*`, `/`, `**`) y la asignación de constantes numéricas pueden superar la capacidad declarada de la variable receptora si no se dimensionan correctamente, ocasionando excepciones numéricas en tiempo de ejecución (`RNX0103 - Target for numeric operation is too small`).
* **Descripción:** Compara de forma determinista la capacidad requerida por los operandos involucrados (variables declaradas en `DCL-S` / `DCL-DS` y literales numéricos explícitos) contra la dimensión de la variable receptora declarada localmente. Excluye de forma inteligente comentarios, cadenas de texto, comparaciones condicionales y sentencias SQL.
* **Ejemplo Incorrecto:**
  ```rpgle
  dcl-s val1 packed(5:2);
  dcl-s val2 packed(5:2);
  dcl-s total packed(5:2); // Insuficiente para guardar la suma máxima (requiere 6:2)
  dcl-s codigo packed(2:0);

  total = val1 + val2; // [Incorrecto] Alerta ARI-001: Riesgo de desbordamiento numérico
  codigo = 1000;       // [Incorrecto] Alerta ARI-001: Literal 1000 (4 dígitos) excede capacidad (2 dígitos)
  ```
* **Ejemplo Correcto:**
  ```rpgle
  dcl-s val1 packed(5:2);
  dcl-s val2 packed(5:2);
  dcl-s total packed(6:2); // [Correcto] Capacidad suficiente para almacenar el resultado máximo
  dcl-s codigo packed(4:0);

  total = val1 + val2;
  codigo = 1000;
  ```

---

### SQL-003 - Límite de JOINs en Sentencias SQL
* **Nombre de configuración:** `intelliQA.rules.sqlMaxJoins`
* **Umbral configurable:** `intelliQA.maxSqlJoins` (por defecto: `3`, rango: 1–20)
* **Severidad:** Advertencia (Warning)
* **Aplica a:** Archivos `.sqlrpgle` únicamente (excluye `.rpgle`, `.clle`, copybooks).
* **Justificación:** Un exceso de cláusulas JOIN en una sola sentencia SQL es una señal de alta complejidad: dificulta la lectura, el mantenimiento y el rendimiento en DB2 for i. Dividir la lógica en vistas, subconsultas o múltiples consultas más simples mejora la trazabilidad y permite al optimizador de consultas actuar de forma más eficiente.
* **Descripción:** Analiza cada bloque `EXEC SQL ... ;` (incluyendo los que se extienden en múltiples líneas) y cuenta las ocurrencias de cualquier variante de JOIN: `JOIN`, `INNER JOIN`, `LEFT JOIN`, `LEFT OUTER JOIN`, `RIGHT JOIN`, `RIGHT OUTER JOIN`, `FULL JOIN`, `FULL OUTER JOIN` y `CROSS JOIN`, excluyendo comentarios SQL (`--`) y literales de texto entre comillas. Si el total supera el valor de `maxSqlJoins`, se emite un diagnóstico apuntando a la primera línea del bloque SQL.
* **Ejemplo Incorrecto** (con `maxSqlJoins = 3`):
  ```sqlrpgle
  exec sql
    select a.campo1, b.campo2, c.campo3, d.campo4
      into :wCampo1, :wCampo2, :wCampo3, :wCampo4
      from tablaA a
      join tablaB b on b.id = a.id   -- JOIN 1
      join tablaC c on c.id = a.id   -- JOIN 2
      join tablaD d on d.id = a.id   -- JOIN 3
      join tablaE e on e.id = a.id;  -- [Incorrecto] JOIN 4 — supera el límite
  ```
* **Ejemplo Correcto** (consulta dividida o usando una vista):
  ```sqlrpgle
  // Opción A: reducir JOINs usando una vista preexistente
  exec sql
    select a.campo1, b.campo2, c.campo3
      into :wCampo1, :wCampo2, :wCampo3
      from tablaA a
      join tablaB b on b.id = a.id
      join vistaCD vc on vc.id = a.id;  // [Correcto] Solo 2 JOINs
  ```

---

### SQL-004 - Evitar SQL Dinámico desde CHAR/VARCHAR
* **Nombre de configuración:** `intelliQA.rules.avoidDynamicSql`
* **Severidad:** Advertencia (Warning)
* **Aplica a:** Archivos `.sqlrpgle` únicamente (excluye `.rpgle`, `.clle`, copybooks).
* **Justificación:** La ejecución de SQL dinámico a partir de variables de caracteres (`CHAR`, `VARCHAR`) o literales mediante `PREPARE` o `EXECUTE IMMEDIATE` degrada el rendimiento de la base de datos (requiere validación, análisis léxico/sintáctico y generación de planes de acceso en tiempo de ejecución), rompe la trazabilidad del sistema de dependencias de objetos en IBM i (`DSPPGMREF`) e incrementa los riesgos de seguridad y desbordamiento de búfer. Se debe priorizar el uso de SQL Estático.
* **Descripción:** Identifica sentencias `EXEC SQL` que ejecuten SQL dinámico mediante las cláusulas `PREPARE ... FROM` o `EXECUTE IMMEDIATE`, excluyendo coincidencias dentro de comentarios SQL (`--`) y literales de texto entre comillas.
* **Ejemplo Incorrecto:**
  ```sqlrpgle
  dcl-s wSql varchar(1000);

  wSql = 'SELECT nombre, saldo FROM clientes WHERE id = ?';
  exec sql prepare stmt1 from :wSql;
  exec sql declare cur1 cursor for stmt1;
  exec sql open cur1 using :wIdCliente;
  ```
* **Ejemplo Correcto (SQL Estático):**
  ```sqlrpgle
  exec sql
    declare cur1 cursor for
      select nombre, saldo
        from clientes
       where id = :wIdCliente;

  exec sql open cur1;
  ```

---

### SQL-005 - Definir SET OPTION DATFMT = *ISO con Fechas
* **Nombre de configuración:** `intelliQA.rules.sqlSetOptionDatfmt`
* **Severidad:** Advertencia (Warning)
* **Aplica a:** Archivos `.sqlrpgle` únicamente (excluye `.rpgle`, `.clle`, copybooks).
* **Justificación:** El precompilador de SQL de IBM i (`CRTSQLRPGI`) no hereda el formato de fecha definido en `CTL-OPT DATFMT(*ISO)` de RPG. Si en las sentencias SQL se utilizan funciones de fecha/hora (`DATE()`, `CURRENT DATE`, `TIMESTAMP()`, etc.), literales `'YYYY-MM-DD'` o variables host tipo `Date`, el precompilador asumirá el formato por defecto del trabajo (`*JOB`, como `*MDY` o `*DMY`). Esto ocasiona fallas críticas en tiempo de ejecución (`SQLCODE -181: The string representation of a datetime value is not valid` / `SQLSTATE 22007`).
* **Descripción:** Comprueba que en los programas `.sqlrpgle` que hagan uso de operaciones, funciones, registros especiales (`CURRENT DATE`, `CURRENT TIMESTAMP`), literales o variables tipo `Date`/`Timestamp` dentro de sentencias `EXEC SQL` (excluyendo comentarios SQL `--` y cadenas de texto no aplicables), exista la directiva `EXEC SQL SET OPTION DATFMT = *ISO;` (o `DATFMT = '*ISO'`) al inicio del programa.
* **Ejemplo Incorrecto (Usa CURRENT_DATE pero no tiene SET OPTION):**
  ```sqlrpgle
  **FREE
  ctl-opt dftactgrp(*no) datfmt(*iso);

  dcl-s wFecha date inz;

  exec sql
    select current_date into :wFecha from sysibm.sysdummy1;
  ```
* **Ejemplo Correcto:**
  ```sqlrpgle
  **FREE
  ctl-opt dftactgrp(*no) datfmt(*iso);

  exec sql set option datfmt = *iso;

  dcl-s wFecha date inz;

  exec sql
    select current_date into :wFecha from sysibm.sysdummy1;
  ```

---

### C-001 - Funciones Inseguras en Programas C
* **Nombre de configuración:** `intelliQA.rules.cUnsafeFunctions`
* **Severidad:** Advertencia (Warning)
* **Aplica a:** Archivos C (`.c`, `.h`, `.sqlc`).
* **Alcance de análisis en C:** Para programas y archivos de cabecera en lenguaje C, IntelliQA ejecuta de forma exclusiva las reglas pertinentes (`C-001` y `CPY-002`), evitando la activación de reglas que son exclusivas del lenguaje RPG o SQLRPGLE.
* **Justificación:** Funciones clásicas de la biblioteca estándar de C que no acotan la longitud del búfer o que reciben cadenas de formato dinámicas representan riesgos críticos de seguridad (*buffer overflow*, corrupción de memoria y vulnerabilidades de *format string*).
* **Descripción:** Detecta llamadas a las 17 funciones inseguras detalladas en la tabla siguiente. La regla ignora comentarios de una sola línea (`//`), comentarios de bloque (`/* ... */`), cadenas de texto y literales de caracteres (`"..."`, `'...'`), así como accesos a miembros de estructuras mediante operadores `.` o `->` (ejemplo: `logger.printf(...)` o `handler->strcpy(...)`).

| Categoría | Función | Recomendación Segura |
|:---|:---|:---|
| Entrada de datos | `gets` | Use `fgets(buf, sizeof buf, stdin)` y quite el salto de línea con `buf[strcspn(buf, "\n")] = '\0'` |
| Entrada de datos | `scanf` | Use `fgets` + `strtol`/`strtoul`/`strtod`, o `sscanf` con ancho máximo (ej. `"%19s"`) validando el valor de retorno |
| Entrada de datos | `fscanf` | Use `fgets` + `strtol`/`strtoul`/`strtod`, o `sscanf` con ancho máximo validando el valor de retorno |
| Entrada de datos | `sscanf` | Use `strtol`/`strtoul`/`strtod` validando `errno` y el puntero final, o `sscanf` con ancho máximo (tamaño del buffer - 1) |
| Entrada de datos | `vscanf`, `vfscanf` | Use `fgets` + parseo manual con `strtol`/`strtod` |
| Entrada de datos | `vsscanf` | Use `strtol`/`strtod` con validación, o parseo manual con límites de longitud |
| Cadenas | `strcpy` | Use `snprintf(dst, sizeof dst, "%s", src)` y valide el retorno para detectar truncamiento |
| Cadenas | `strcat` | Use `snprintf` con el espacio disponible, o `strncat(dst, src, sizeof dst - strlen(dst) - 1)` |
| Cadenas | `wcscpy` | Use `wcsncpy` con terminador manual (`dst[N-1] = L'\0'`), o `swprintf(dst, N, L"%ls", src)` |
| Cadenas | `wcscat` | Use `wcsncat` calculando el espacio restante (`N - wcslen(dst) - 1`) |
| Formateo a buffer | `sprintf` | Use `snprintf(buf, sizeof buf, ...)` y valide que el retorno sea `>= 0` y `< sizeof buf` |
| Formateo a buffer | `vsprintf` | Use `vsnprintf(buf, sizeof buf, fmt, ap)` y valide el retorno |
| Salida con formato | `printf` | El formato debe ser siempre un literal: `printf("%s", txt)`. Para texto simple use `puts` o `fputs` |
| Salida con formato | `fprintf` | El formato debe ser siempre un literal: `fprintf(f, "%s", txt)`. Para texto simple use `fputs` |
| Salida con formato | `vprintf`, `vfprintf` | El formato debe ser un literal o un parámetro fijo no controlado por el usuario; nunca pase datos externos como formato |

* **Ejemplo Incorrecto:**
  ```c
  char buffer[64];
  char destino[64];
  char mensaje[128];

  gets(buffer);                         // [Incorrecto] C-001: función vulnerable a buffer overflow
  strcpy(destino, buffer);              // [Incorrecto] C-001: copia sin límite de longitud
  sprintf(mensaje, "Usuario: %s", buffer); // [Incorrecto] C-001: formateo sin validación de tamaño
  printf(userInput);                    // [Incorrecto] C-001: riesgo crítico de format string
  ```
* **Ejemplo Correcto:**
  ```c
  char buffer[64];
  char destino[64];
  char mensaje[128];

  if (fgets(buffer, sizeof(buffer), stdin) != NULL) {
      buffer[strcspn(buffer, "\n")] = '\0'; // [Correcto] Lectura segura con límite
  }
  snprintf(destino, sizeof(destino), "%s", buffer); // [Correcto] Acotado al tamaño del destino
  snprintf(mensaje, sizeof(mensaje), "Usuario: %s", buffer); // [Correcto] Control estricto de longitud
  printf("%s", userInput);              // [Correcto] Cadena de formato constante literal
  ```

---

## Análisis Masivo de Archivos Fuente y Exportación de Reportes

### 1. Análisis de Archivos Físicos de Fuente Remotos (IBM i)
Desde el explorador de objetos de la extensión **Code for IBM i**, es posible dar clic derecho sobre cualquier archivo físico de fuentes (ejemplo: `QRPGLESRC` o `QTEST`) y seleccionar **`RPG: Analizar miembros del archivo fuente`**.
* Presenta un menú inicial para elegir si se desea analizar el archivo completo o **filtrar por un proyecto/tarea específico (`Qxxxx` / `CLxx`)**.
* Examina todos los miembros remotos soportados (`.rpgle`, `.sqlrpgle`, `.clle`, `.pf`, `.lf`, `.prtf`, `.dspf`, `.txt`, `.c`, `.h`, `.sqlc`) en lotes paralelos.
* Consolida todos los hallazgos en el panel de Problemas de VS Code y emite un resumen interactivo al finalizar.

### 2. Exportación a CSV (`.csv`)
Mediante el comando **`RPG: Exportar problemas a CSV`** o desde el botón **`Exportar CSV`** del reporte interactivo:
* Genera un archivo CSV con codificación UTF-8 BOM para compatibilidad directa con Microsoft Excel.
* Estructurado con 14 columnas corporativas:
  `N°`, `Descripción`, `Tipo evento`, `Fuente`, `Fecha reporte`, `Categoría`, `Asignado a:`, `Fecha estimada de respuesta`, `Fecha Respuesta`, `Estado Evento:`, `Respuesta:`, `QA`, `Comentarios QA`, `Evidencia`.

---

## Filtrado de Análisis por Proyecto / Tarea (`QXXXX` / `CLXX`)

IntelliQA permite acotar el análisis estático a las líneas de código modificadas o creadas por un **proyecto o tarea específica**, evitando que el panel de problemas se llene de advertencias sobre código heredado no relacionado con el cambio actual.

### 1. Detección Automática en Cabecera
El sistema escanea hasta las primeras **500 líneas** del archivo buscando el historial de modificaciones:
```rpgle
//======================================================================
// CL00  Juan Perez          Creación inicial            Q854         //
// CL01  Maria Lopez         Ajuste de validación        Q1190        //
// CL02  Adrian Morales      Módulo de pagos             Q000001190   //
// CL04  Adrian Morales      Ampliación de campos        Q1190        //
//======================================================================
```
* **Formatos y delimitadores flexibles:** Admite bloques de historial con comentarios de estilo libre (`//`, `*`, `A*` DDS) y entre bordes decorativos (`//=======...`).
* **Etiquetas y códigos en cualquier columna:** Soporta cabeceras con etiquetas de formato `CL04 // ... Q1190` o `CL04 * ... Q1190`, así como códigos `Qxxxx` ubicados en cualquier posición de la línea o en líneas continuadas de descripción.
* **Normalización de ceros en códigos Q:** Permite buscar y relacionar proyectos con diferente cantidad de ceros a la izquierda (ej: `Q1190`, `Q000001190` y `Q001190` son identificados como el mismo proyecto).
* **Aislamiento de alias numéricos:** Evita que números de proyecto puros (ej: `10`, `1`, `1190`) colisionen con especificaciones o tipos de datos dentro del código (como `char(10)` frente a `Q010`), previniendo falsos positivos durante el filtrado.
* **Agrupación de múltiples etiquetas CL:** Cuando un mismo proyecto registra varias etiquetas de cambio (ejemplo: `CL01` y `CL04` para `Q1190`), el sistema las agrupa automáticamente en una sola opción en el menú de filtrado.

### 2. Análisis por Proyecto en Archivo Individual
Ejecutando **`RPG: Analizar por Proyecto / Tarea (Qxxxx / CLxx)`** o haciendo clic en el indicador de la **Barra de Estado** (`IntelliQA: Todo` / `IntelliQA: Q1190 (CL01, CL04)`):
* Muestra un menú de selección rápida con:
  - **Todo el archivo (Sin filtro)**
  - **Proyectos detectados en cabecera** (ordenados desde el más reciente y con sus etiquetas agrupadas)
  - **Rangos de cambios** (ej: *"Desde CL01 en adelante"*)
  - **Entrada manual** (permite ingresar un código `Qxxxx` o `CLxx` personalizado)

### 3. Criterio de Filtrado en Líneas
* **Líneas evaluadas:** Se muestran únicamente los problemas generados en líneas asociadas al proyecto o etiqueta `CLxx` seleccionada (ej: `CL01 *in50 = '0';`).
* **Identificación estricta de prefijos de línea:** Si una línea inicia en las columnas 1 a 5 con una etiqueta específica (ej: `CL02`), el análisis respeta dicha pertenencia estricta y no coincide con otra etiqueta (como `CL04`), aun si comentarios posteriores mencionan `CL04`.
* **Directivas y sentencias con prefijo:** Reconoce directivas y código con etiquetas pegadas o separadas por espacios (ejemplo: `CL04   /copy LDADRIANE/QTXTSRC,AZ2778` y `CL04/copy`).
* **Sentencias multilínea continuadas:** En sentencias de múltiples líneas (`DCL-S`, `EXEC SQL`, etc.), si la etiqueta `CLxx` está documentada en una línea de continuación, la sentencia completa se asocia y evalúa dentro del proyecto seleccionado.
* **Regla Especial para `CL00` (Creación Inicial):**
  - Al filtrar por `CL00` o por el proyecto de creación inicial:
    - **Se incluyen:** Todas las líneas base sin etiqueta y las marcadas con `CL00`.
    - **Se excluyen:** Todas las líneas marcadas con etiquetas de cambios posteriores (`CL01`, `CL02`, `CL03`, etc.).
* **Reglas globales de archivo (`fileScope: true`):** Las reglas de alcance general (`CTL-001`, `FMT-001`, `CPY-002` y `SQL-005`) se conservan siempre visibles y se reportan independientemente del filtro activo, para asegurar que el archivo cumpla con los estándares obligatorios de compilación, copyright y directivas de formato.
* **Aislamiento de análisis y cambio de contexto:** Al analizar un archivo con filtro de proyecto o al abrir un fuente de otro proyecto y solicitar su análisis, IntelliQA limpia de inmediato los diagnósticos anteriores (`startFreshFileAnalysis()`), asegurando que no se arrastren problemas del archivo o proyecto anterior y enfocándose al 100% en el fuente actual.
* **Trazabilidad 1-a-1 en Historial de Sesión:** El reporte interactivo y la exportación a CSV realizan el seguimiento de incidencias mediante emparejamiento exacto por archivo, línea y columna. Esto previene que variaciones en mensajes dinámicos marquen falsos estados de "Corregido" y evita colapsar múltiples infracciones de una misma regla en una sola línea.
* **Diagnósticos Directos (Modo Plano):** Todos los problemas se reportan directamente línea por línea en el panel de Problemas de VS Code, facilitando la navegación inmediata y las acciones de corrección rápida (QuickFix).
* **Persistencia:** El filtro se mantiene activo durante la edición del archivo y se limpia al cerrarlo.
* **Reporte HTML:** Si se genera el reporte interactivo con un filtro activo, incluye un **banner destacado** con el nombre y código del proyecto filtrado.

---

## Mecanismos de Exclusión e Ignorado de Reglas

Para situaciones donde una regla no deba aplicar a un archivo o contexto específico, IntelliQA provee mecanismos limpios y controlados que no contaminan el código fuente.

### 1. Eliminación de Directivas en Código Fuente (Comentarios Ignorados)
Se ha **eliminado completamente** del motor de análisis el soporte de directivas de exclusión mediante comentarios en el código fuente:
* `// intelliqa-ignore`
* `// intelliqa-ignore-line`
* `// intelliqa-ignore-next-line`
* `// intelliqa-ignore-file`

**Justificación:** Esta eliminación garantiza la limpieza y estandarización del código fuente en los repositorios corporativos de IBM i y Git, evitando comentarios propietarios o marcas no estándar en programas de producción compartidos.

### 2. Mecanismos Oficiales Vigentes

#### A. Acción Rápida de Corrección (QuickFix en Sesión)
Al situar el cursor sobre cualquier advertencia o error en el editor y presionar `Ctrl+.` (o clic en el ícono de la bombilla de corrección), se ofrece la opción **`Ignorar regla [REGLA] temporalmente para este archivo`**.
* Esta acción silencia la regla exclusivamente durante la sesión de trabajo activa en memoria.
* **No modifica ni altera el código fuente**, manteniendo el archivo completamente limpio.

#### B. Configuración Permanente por Archivo (`settings.json`)
Es posible definir exclusiones persistentes y controladas por archivo a través del archivo de configuración de VS Code (`.vscode/settings.json` o configuración de usuario):
```json
"intelliQA.ignoreList": {
  "src/AM2600.rpgle": ["DEF-001", "OPC-001"]
}
```

---

## Panel de Configuración y Severidades

Es posible habilitar, deshabilitar o ajustar los niveles de severidad de cada una de las 28 reglas a través del archivo de configuración `settings.json` de VS Code o mediante el comando interactivo **`RPG: Configurar reglas de IntelliQA`**.

### Ejemplo de Configuración Personalizada (`settings.json`):
```json
{
  "intelliQA.enable": true,
  "intelliQA.severity.indicatorLiteral": "error",
  "intelliQA.severity.namingConvention": "warning",
  "intelliQA.maxNestingDepth": 4,
  "intelliQA.maxBlockLines": 15
}
```

---

## Asistente de IA Integrado (`@intelliQA`)

IntelliQA incluye un **Participante de Chat de VS Code** impulsado por Modelos de Lenguaje para asistir a los desarrolladores directamente dentro del IDE.

### Habilidades y Comandos Disponibles
| Comando | Habilidad | Descripción |
|---|---|---|
| `/assistant` | Asistente General | Enrutador principal para consultas generales sobre RPGLE, estándares corporativos, directivas y sintaxis. |
| `/explicar` | Explicar Infracción | Analiza el código seleccionado, explica la justificación técnica de la regla violada y propone la solución en Full Free. |
| `/refactorizar` | Modernizar a Full Free | Convierte código heredado (especificaciones fijas C/D, opcodes como `MOVE`, `MOVEL`, `GOTO`) a formato Full Free limpio y óptimo. |

### Modos de Uso
1. **Comandos de barra:** `@intelliQA /explicar`
2. **Mención directa:** `@intelliQA refactorizar a full free`
3. **Consultas abiertas:** `@intelliQA ¿Cuál es la sintaxis recomendada para DCL-DS de tipo template?`
4. **Mención persistente:** Una vez mencionado `@intelliQA`, el chat mantiene el participante anclado para consultas de seguimiento.
5. **Conciencia de contexto:** Si hay código seleccionado en el editor, el asistente lo utiliza como contexto; si no hay selección, analiza el archivo activo completo; si no hay archivos abiertos, responde consultas teóricas de forma autónoma.


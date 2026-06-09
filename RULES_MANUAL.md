# Manual de Reglas de Calidad de Código de IntelliQA

**IntelliQA** es una extensión de VS Code diseñada para realizar análisis estático automático y asegurar estándares de calidad de código de **RPGLE (RPG Full Free)** y **CLLE** en sistemas **IBM i (AS/400)**. 

Este manual describe en detalle las **19 reglas** implementadas en la extensión, organizadas por su categoría e identificador.

---

## Índice de Reglas

| Identificador | Nombre Técnico | Severidad por Defecto | Descripción Corta | Auto-Fix |
|:---|:---|:---:|:---|:---:|
| [**FMT-001**](#fmt-001---formato-libre-obligatorio) | `requireFree` | Advertencia | Exige el uso de formato libre (**FREE) al inicio del archivo. | No |
| [**CTL-001**](#ctl-001---parámetros-de-compilación-ctl-opt) | `ctlOptAz` | Error | Valida la presencia de parámetros obligatorios de compilación en `CTL-OPT`. | No |
| [**DATE-001**](#date-001---variables-de-fecha-declaradas-como-char) | `dateAsChar` | Error | Evita declarar variables de fecha como `CHAR` si se usan en BIFs de fecha. | Sí |
| [**DATE-002**](#date-002---timestamps-declarados-como-char) | `timestampAsChar` | Error | Evita declarar variables de fecha/hora como `CHAR` si se usan con `%TIME` o `%TIMESTAMP`. | Sí |
| [**DATE-003**](#date-003---conversiones-de-fecha-en-sql) | `sqlDateFunctions` | Error | Evita la conversión forzada de campos de fecha a `CHAR` dentro de sentencias SQL. | No |
| [**NOM-001**](#nom-001---convención-de-nombres-para-constantes) | `namingConvention` | Información | Exige que las constantes (`DCL-C`) se definan en mayúsculas. | No |
| [**NUM-001**](#num-001---evitar-números-mágicos) | `magicNumbers` | Información | Detecta números hardcodeados (números mágicos) en la lógica de negocio. | No |
| [**NULL-001**](#null-001---manejo-de-valores-nulos) | `nullableFields` | Advertencia | Valida que los programas con `ALWNULL` controlen los valores nulos con `%NULLIND`. | No |
| [**IND-002**](#ind-002---literales-en-indicadores) | `indicatorLiteral` | Advertencia | Evita la asignación de `'0'` y `'1'` a indicadores booleanos. | Sí |
| [**CPY-001**](#cpy-001---librerías-en-directivas-de-copia) | `copyLibrary` | Error | Prohíbe quemar librerías específicas distintas a `*LIBL` o `LIBFTP` en `/COPY`. | Sí |
| [**SQL-001**](#sql-001---inyección-sql) | `sqlInjection` | Advertencia | Detecta concatenaciones o `EXECUTE IMMEDIATE` propensos a inyección SQL. | No |
| [**SQL-002**](#sql-002---evitar-select-asterisco) | `selectAsterisk` | Advertencia | Prohíbe el uso de `SELECT *` en sentencias SQL embebidas. | No |
| [**BIF-001**](#bif-001---asignación-de-funciones-incorporadas-bifs) | `bifAssignment` | Error | Prohíbe la asignación directa de `%FOUND`, `%EOF` y `%EQUAL` a variables. | No |
| [**FIL-001**](#fil-001---validación-de-uso-de-archivos) | `fileUsage` | Advertencia | Comprueba privilegios y uso de archivos (`USAGE`) para evitar privilegios no usados. | No |
| [**DEF-001**](#def-001---definiciones-sin-usar) | `unusedDefinitions` | Información | Detecta variables, constantes o prototipos declarados que no se utilizan. | No |
| [**SUB-001**](#sub-001---subrutinas-sin-usar) | `unusedSubroutines` | Información | Detecta subrutinas (`BEGSR`) definidas que nunca son invocadas con `EXSR`. | No |
| [**OPC-001**](#opc-001---código-u-opcodes-obsoletos) | `deprecatedOpcodes` | Información | Identifica opcodes obsoletos y terminología antigua (incluso en comentarios). | No |
| [**OPC-002**](#opc-002---evitar-kds-en-búsquedas) | `noKds` | Advertencia | Prohíbe el uso de estructuras de claves de búsqueda (`%KDS`). | No |
| [**VAR-001**](#var-001---inicialización-explícita-de-variables) | `requireInz` | Advertencia | Exige inicialización explícita (`INZ`) para todas las variables declaradas. | No |

---

## Detalle Técnico de las Reglas

### FMT-001 - Formato Libre Obligatorio
* **Nombre de configuración:** `intelliQA.rules.requireFree`
* **Severidad:** Advertencia (Warning)
* **Justificación:** El formato fijo en RPG es considerado obsoleto y dificulta el mantenimiento del código por parte de nuevos desarrolladores. Esta regla promueve que todo nuevo código se escriba utilizando el estándar de formato libre completo.
* **Descripción:** Comprueba que la primera línea útil del archivo comience estrictamente con la directiva `**FREE`.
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
* **Descripción:** Aplica a archivos RPG (excluyendo scripts `.clle`). Valida que exista un bloque de directivas de control (`CTL-OPT`) y que contenga obligatoriamente los siguientes parámetros corporativos:
  1. `DFTACTGRP(*NO)` - Desactiva el grupo de activación por defecto.
  2. `ALWNULL(*USRCTL)` - Permite el control de nulos por parte del usuario.
  3. `OPTION(*NODEBUGIO:*SRCSTMT)` - Mejora el soporte de depuración.
  4. `DATFMT(*ISO)` - Establece el formato de fecha ISO estándar.
  5. `ACTGRP(*CALLER)` - Define que el programa herede el grupo de activación del llamador.
  6. `COPYRIGHT('AZ7 - Copyright CLAI Payments Technologies.(C) Since 1993.')` - Leyenda de propiedad intelectual obligatoria (se permiten variantes para los productos: EVERYCARD, PAYTESTER, AZ7, RECONPRIME y CRYPTGRID).
* **Ejemplo Incorrecto:**
  ```rpgle
  **FREE
  ctl-opt datfmt(*ymd);
  ```
* **Ejemplo Correcto:**
  ```rpgle
  **FREE
  ctl-opt dftactgrp(*no) alwnull(*usrctl) option(*nodebugio:*srcstmt) 
          datfmt(*iso) actgrp(*caller) 
          copyright('AZ7 - Copyright CLAI Payments Technologies.(C) Since 1993.');
  ```

---

### DATE-001 - Variables de Fecha Declaradas como CHAR
* **Nombre de configuración:** `intelliQA.rules.dateAsChar`
* **Severidad:** Error
* **Justificación:** El uso de tipos primitivos de fecha (`DATE`) asegura la integridad de los datos, previene errores de conversión en runtime y optimiza el rendimiento del sistema al interactuar con la base de datos DB2.
* **Descripción:** Identifica variables declaradas como `CHAR`, `VARCHAR` o `VARYING` mediante `DCL-S` que posteriormente son utilizadas en funciones incorporadas de conversión de fecha (`%DATE`, `%TIME` o `%TIMESTAMP`).
* **Auto-Fix:** Sí. Modifica automáticamente la declaración a tipo `DATE`.
* **Ejemplo Incorrecto:**
  ```rpgle
  dcl-s fechaTrans char(10);
  // ...
  fechaTrans = %date(campoOrigen); // Error: declarada como CHAR
  ```
* **Ejemplo Correcto:**
  ```rpgle
  dcl-s fechaTrans date;
  // ...
  fechaTrans = %date(campoOrigen);
  ```

---

### DATE-002 - Timestamps Declarados como CHAR
* **Nombre de configuración:** `intelliQA.rules.timestampAsChar`
* **Severidad:** Error
* **Justificación:** Al igual que en `DATE-001`, las variables destinadas a almacenar marcas de tiempo o campos de hora deben tener el tipo de dato nativo apropiado (`TIME` o `TIMESTAMP`) para evitar pérdidas de precisión y conversiones innecesarias.
* **Descripción:** Detecta variables declaradas como caracteres (`CHAR`/`VARCHAR`) que luego se emplean en funciones incorporadas de marca de tiempo (`%TIME` o `%TIMESTAMP`).
* **Auto-Fix:** Sí. Modifica automáticamente la declaración al tipo BIF correspondiente (`TIME` o `TIMESTAMP`).
* **Ejemplo Incorrecto:**
  ```rpgle
  dcl-s horaInicio char(8);
  // ...
  horaInicio = %time(campoOrigen);
  ```
* **Ejemplo Correcto:**
  ```rpgle
  dcl-s horaInicio time;
  // ...
  horaInicio = %time(campoOrigen);
  ```

---

### DATE-003 - Conversiones de Fecha en SQL
* **Nombre de configuración:** `intelliQA.rules.sqlDateFunctions`
* **Severidad:** Error
* **Justificación:** Las conversiones de columnas a tipos de caracteres dentro de sentencias SQL anulan el uso de índices (Index SARGability) y degradan drásticamente el rendimiento del motor de base de datos DB2.
* **Descripción:** Dentro de bloques de SQL embebido (`EXEC SQL` a `END-EXEC`), detecta el uso de la función SQL `CHAR()` sobre columnas de tablas cuyos nombres contengan patrones que indiquen campos de fecha (como `fecha`, `fec`, `date`, o `dt`).
* **Ejemplo Incorrecto:**
  ```rpgle
  exec sql
    select * from transacciones where char(fec_trans) = '2026-06-01';
  end-exec;
  ```
* **Ejemplo Correcto:**
  ```rpgle
  exec sql
    select * from transacciones where fec_trans = date('2026-06-01');
  end-exec;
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

### NUM-001 - Evitar Números Mágicos
* **Nombre de configuración:** `intelliQA.rules.magicNumbers`
* **Severidad:** Información (Info)
* **Justificación:** Los números hardcodeados dentro de sentencias condicionales u operativas carecen de contexto semántico. Al convertirlos en constantes con nombre, el código se vuelve autodocumentado y mucho más fácil de modificar centralizadamente en el futuro.
* **Descripción:** Detecta la aparición de números literales de 3 o más dígitos (o números mayores a 999 en el caso de 4 dígitos) fuera de declaraciones (`DCL-S`, `DCL-C`, `DCL-DS`).
* **Ejemplo Incorrecto:**
  ```rpgle
  if statusTrans = 404; // ¿Qué significa 404?
    exsr procesarError;
  endif;
  ```
* **Ejemplo Correcto:**
  ```rpgle
  dcl-c ERR_TRANS_NOT_FOUND 404;
  // ...
  if statusTrans = ERR_TRANS_NOT_FOUND;
    exsr procesarError;
  endif;
  ```

---

### NULL-001 - Manejo de Valores Nulos
* **Nombre de configuración:** `intelliQA.rules.nullableFields`
* **Severidad:** Advertencia (Warning)
* **Justificación:** Si un archivo contiene campos con capacidad de ser nulos y el programa no lo valida explícitamente, se generará una excepción grave de runtime de base de datos cuando se intente leer un registro que contenga un nulo.
* **Descripción:** Si el código fuente hace referencia al parámetro `ALWNULL` (permitir nulos), comprueba que también contenga referencias al indicador de nulos nativo `%NULLIND` o a la constante `SQL_NULL`.
* **Ejemplo Incorrecto:**
  ```rpgle
  // El archivo tiene soporte de nulos, pero en ninguna parte del código
  // se valida %NULLIND, exponiendo el programa a fallos.
  chain idCliente tablaClientes;
  nombreCliente = campoNombre; 
  ```
* **Ejemplo Correcto:**
  ```rpgle
  chain idCliente tablaClientes;
  if not %nullind(campoNombre);
    nombreCliente = campoNombre;
  else;
    nombreCliente = *blanks;
  endif;
  ```

---

### IND-002 - Literales en Indicadores
* **Nombre de configuración:** `intelliQA.rules.indicatorLiteral`
* **Severidad:** Advertencia (Warning)
* **Justificación:** RPG en formato libre soporta valores booleanos nativos de forma limpia. Asignar literales de texto `'0'` o `'1'` a variables indicadoras de tipo `IND` es un antipatrón heredado del formato fijo.
* **Descripción:** Detecta la inicialización o asignación de cadenas `'0'` o `'1'` a variables declaradas como indicadores booleanos (`IND`).
* **Auto-Fix:** Sí. Reemplaza automáticamente `'1'` por `*ON` y `'0'` por `*OFF`.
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
* **Descripción:** Comprueba que en las directivas de inclusión de código `/COPY` o `/INCLUDE`, el prefijo de librería sea exclusivamente `*LIBL` (Library List) o la librería permitida corporativa `LIBFTP`.
* **Auto-Fix:** Sí. Cambia el prefijo de la librería quemada a `*LIBL`.
* **Ejemplo Incorrecto:**
  ```rpgle
  /copy DESARROLLO/qrpglesrc,constantes
  ```
* **Ejemplo Correcto:**
  ```rpgle
  /copy *libl/qrpglesrc,constantes
  ```

---

### SQL-001 - Inyección SQL
* **Nombre de configuración:** `intelliQA.rules.sqlInjection`
* **Severidad:** Advertencia (Warning)
* **Justificación:** Concatenar datos de entrada proporcionados por usuarios directamente en cadenas de consulta SQL abre la puerta a ataques de inyección de código SQL y a la fuga o alteración de información confidencial.
* **Descripción:** Identifica la construcción dinámica de sentencias SQL mediante concatenación de texto con el operador `+` o a través del uso de la instrucción directa de alto riesgo `EXECUTE IMMEDIATE`.
* **Ejemplo Incorrecto:**
  ```rpgle
  querySql = 'select * from usuarios where username = ''' + inputUser + '''';
  exec sql execute immediate querySql;
  ```
* **Ejemplo Correcto:**
  ```rpgle
  exec sql prepare stmt from 'select * from usuarios where username = ?';
  exec sql execute stmt using :inputUser;
  ```

---

### SQL-002 - Evitar SELECT Asterisco
* **Nombre de configuración:** `intelliQA.rules.selectAsterisk`
* **Severidad:** Advertencia (Warning)
* **Justificación:** El uso de `SELECT *` obliga al motor a extraer columnas innecesarias, consume más recursos de red/memoria y puede provocar fallas de compilación o runtime si la estructura física de la tabla cambia en la base de datos (adición o eliminación de columnas).
* **Descripción:** Detecta el uso explícito de la palabra clave `SELECT *` dentro de sentencias SQL embebidas.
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
* **Justificación:** Guardar el resultado de indicadores de estado globales e inmediatos de base de datos como `%FOUND` o `%EOF` en variables intermedias añade complejidad innecesaria e induce a errores lógicos de sincronización. Lo recomendable es evaluarlas directamente en sentencias de control.
* **Descripción:** Detecta asignaciones de BIFs de búsqueda (`%FOUND`, `%EOF`, `%EQUAL`) a variables de usuario o indicadores.
* **Ejemplo Incorrecto:**
  ```rpgle
  registroEncontrado = %found(archivoClientes);
  if registroEncontrado;
    // ...
  endif;
  ```
* **Ejemplo Correcto:**
  ```rpgle
  if %found(archivoClientes);
    // ...
  endif;
  ```

---

### FIL-001 - Validación de Uso de Archivos
* **Nombre de configuración:** `intelliQA.rules.fileUsage`
* **Severidad:** Advertencia (Warning)
* **Justificación:** Declarar privilegios de escritura, actualización o borrado en archivos que solo se van a leer viola el principio de mínimo privilegio y puede causar bloqueos innecesarios de registros a nivel de base de datos.
* **Descripción:** Realiza dos análisis automáticos sobre los archivos de datos (`DCL-F`) que no sean de pantalla (`WORKSTN`) ni impresoras (`PRINTER`):
  1. **Privilegios en exceso:** Advierte si se declara un privilegio en `USAGE` (como `*UPDATE`, `*OUTPUT` o `*DELETE`) pero el código fuente jamás realiza una instrucción que lo justifique (como `UPDATE`, `WRITE` o `DELETE`).
  2. **Operación ilegal:** Bloquea operaciones en el código que no estén habilitadas en la declaración `USAGE` (por ejemplo, realizar un `UPDATE` en un archivo con `USAGE(*INPUT)`).
* **Ejemplo Incorrecto (Sobrecarga de Privilegio):**
  ```rpgle
  dcl-f CLIENTES usage(*input:*update); // Se declaró *UPDATE
  // ...
  chain idCliente CLIENTES;
  // Fin del código sin ningún opcode "UPDATE" que justifique el privilegio.
  ```
* **Ejemplo Correcto:**
  ```rpgle
  dcl-f CLIENTES usage(*input); // Solo lectura
  // ...
  chain idCliente CLIENTES;
  ```

---

### DEF-001 - Definiciones sin Usar
* **Nombre de configuración:** `intelliQA.rules.unusedDefinitions`
* **Severidad:** Información (Info)
* **Justificación:** Las variables y constantes declaradas que no son utilizadas aumentan el peso cognitivo al leer el código y consumen recursos de memoria sin justificación alguna.
* **Descripción:** Escanea todas las declaraciones de variables (`DCL-S`), constantes (`DCL-C`), prototipos (`DCL-PR`) y estructuras de datos (`DCL-DS`) y comprueba que tengan al menos una referencia útil en la lógica del código.
* **Ejemplo Incorrecto:**
  ```rpgle
  dcl-s variableInutil char(50) inz('Prueba');
  // Fin de programa sin referenciar "variableInutil"
  ```

---

### SUB-001 - Subrutinas sin Usar
* **Nombre de configuración:** `intelliQA.rules.unusedSubroutines`
* **Severidad:** Información (Info)
* **Justificación:** Las subrutinas declaradas que nunca son llamadas representan código muerto que entorpece la legibilidad y eleva la probabilidad de conservar lógica obsoleta.
* **Descripción:** Identifica todas las declaraciones de subrutinas (`BEGSR` ... `ENDSR`) que no tengan llamadas mediante `EXSR`. Se ignoran subrutinas automáticas de sistema como `*INZSR` (inicialización) y `*PSSR` (manejador de errores).
* **Ejemplo Incorrecto:**
  ```rpgle
  begsr calcularTotal;
    total = subtotal * 1.15;
  endsr;
  // Nunca se ejecuta: exsr calcularTotal;
  ```

---

### OPC-001 - Código u Opcodes Obsoletos
* **Nombre de configuración:** `intelliQA.rules.deprecatedOpcodes`
* **Severidad:** Información (Info)
* **Justificación:** Mantener código moderno y libre de opcodes o APIs en desuso facilita las migraciones de sistema, mejora la compatibilidad y ayuda a estandarizar el desarrollo bajo las mejores prácticas modernas de IBM i.
* **Descripción:** Detecta palabras clave u opcodes antiguos obsoletos en la lógica operativa del código, así como ciertas referencias prohibidas en comentarios.
* **Mapeo de elementos obsoletos detectados:**
  * **`SETON` / `SETOF`:** Reemplazar por asignación lógica directa (`*ON` o `*OFF`).
  * **`GOTO`:** Usar estructuras de control estructuradas (`IF`, `DOW`, `FOR`, `ITER`).
  * **`OCCURS`:** Usar arreglos estructurados con la palabra clave `DIM`.
  * **`OVERLAY`:** En estructuras de datos, usar la palabra clave `POS` para posicionar subcampos en lugar de `OVERLAY`.
  * **APIs / Programas heredados prohibidos:** `AZ0375` (debe usar BIFs nativos como `%time`, `%date`), `AZ4676`, `AZ0000H`, `AZ0000`, `AZ2633P`, `AZ4501`, `AZ4500`, `AZ2656`, `AZ4507`, `AZ0393`, `AZ4505`.
  * **`AUTORIZA7`:** Reemplazar por la abreviación oficial `AZ7`.
  * **`AZ4TST`:** No está permitido referenciar librerías de prueba quemadas.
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
* **Excepciones:** Se excluyen del requerimiento las variables parametrizadas dentro de Prototipos (`DCL-PR` / `DCL-PI`), constantes, variables con `TEMPLATE`, `IMPORT`, `EXPORT`, `BASED()`, variables asociadas a datos de tablas en tiempo de compilación (`CTDATA`) o variables declaradas con la estructura clonada `LIKE()`.
* **Ejemplo Incorrecto:**
  ```rpgle
  dcl-s contador int(10); // Error: valor inicial indefinido
  ```
* **Ejemplo Correcto:**
  ```rpgle
  dcl-s contador int(10) inz(0);
  ```

---

## Panel de Configuración y Control

Es posible habilitar, deshabilitar o cambiar los niveles de severidad de cada una de las reglas listadas anteriormente a través del archivo de configuración `settings.json` de VS Code o ejecutando el comando **"RPG: Configurar reglas de IntelliQA"**.

### Ejemplo de Configuración Personalizada (`settings.json`):
```json
{
  "intelliQA.enable": true,
  "intelliQA.rules.magicNumbers": false,
  "intelliQA.severity.indicatorLiteral": "error",
  "intelliQA.severity.namingConvention": "warning"
}
```

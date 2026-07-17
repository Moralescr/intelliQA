# Estándares de Arquitectura y Nomenclatura para Archivos (.PF y .LF)

## 1. Archivos Físicos (Physical Files - .PF)

### 5.1.3. Formato de Registro (`RAXXXX`)
- **Regla:** El formato de registro debe llamarse con el prefijo **`R`** seguido del nombre completo del archivo físico asignado (`RAXXXX`).
- **Ejemplo:** Para un archivo físico llamado **`AZMSG`**, el nombre del formato de registro DEBE ser **`RAZMSG`**.

### 5.1.4. Nomenclatura de Campos (`XXXZZZ`)
- **Regla:** Los nombres de los campos deben estar compuestos por **6 caracteres** (`XXXZZZ`), donde:
  - **`XXX`**: Son las **tres últimas letras del nombre del archivo físico**.
  - **`ZZZ`**: Son **tres letras que describen a lo que se refiere el campo**.
- **Ejemplo:** Para un archivo físico llamado **`AZMSG`**:
  - `MSGFEC`: Fecha del mensaje (`MSG` + `FEC`).
  - `MSGHOR`: Hora del mensaje (`MSG` + `HOR`).
  - `MSGCOD`: Código del mensaje (`MSG` + `COD`).
  - `MSGTXT`: Texto del mensaje (`MSG` + `TXT`).

### Reglas de Calidad y Restricciones
- **Valores Nulos:** No se permite el uso de campos nulos (`ALWNULL`) en bases de datos relacionales sin justificación técnica explícita y aprobación de QA.
- **Palabras Reservadas / Prohibiciones:**
  - No se permite el uso de la palabra "COMP" en los archivos físicos y lógicos. Como alternativa para el COMP (select/omit) el archivo debe tener en la llave el campo equivalente al COMP, y desde el programa indicarle el valor.
- Todos los archivos físicos deben tener `UNIQUE`

---

## 2. Archivos Lógicos (Logical Files - .LF)
 
### Nomenclatura
- **Nombre de Archivo Lógico:** Debe utilizar el nombre del archivo físico base seguido de un sufijo de índice `L1`, `L2`, `L3`... (ejemplo: `AZMSGL1`, `AZMSGL2`).
- **Formato de Registro:** PONDERAR el mismo nombre de formato de registro `RAXXXX` declarado en el archivo físico.

### Claves y Selección
- **Claves Únicas (UNIQUE):** Los archivos físicos que garanticen unicidad deben incluir la palabra clave `UNIQUE` a nivel de archivo.
- **Select / Omit:** Mantener las condiciones simples para evitar bloqueos en el motor de base de datos.

## Ejemplo de definición de un .LF

```dds
      * =============================================================
      * ARCHIVO LOGICO: AZMSGL1 (.LF)
      * BASADO EN: AZMSG (.PF)
      * =============================================================
                R RAZMSG                    PFILE(AZMSG)
                K MSGAPL                                
                K MSGFEC                                
                K MSGHOR                                
                K MSGMIL                                
```
---

## 3. Ejemplo de Referencia Cumpliendo Estándares

```dds
      * =============================================================
      * ARCHIVO FISICO: AZMSG (.PF)
      * REGISTRO: RAZMSG (Regla 5.1.3: R + AZMSG = RAZMSG)
      * CAMPOS: MSGxxx (Regla 5.1.4: Tres últimas letras MSG + tres letras función)
      * =============================================================
                                            UNIQUE
                R RAZMSG                    TEXT('MAESTRO DE MENSAJES AZ7')
                  MSGCOD         6A         TEXT('CODIGO DE MENSAJE')
                  MSGTXT       100A         TEXT('TEXTO EXPLICATIVO')
                  MSGFEC         8S 0       TEXT('FECHA DE REGISTRO')
                  MSGHOR         6S 0       TEXT('HORA DE REGISTRO')
                  MSGUSR        10A         TEXT('USUARIO DE REGISTRO')
                K MSGCOD
```

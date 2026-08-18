# IntelliQA Linter

VS Code extension for automatic code standards review of **RPGLE** for IBM i.

---

## Features

### Implemented Rules

| Rule        | Description | Default Severity |
|-------------|-------------|----------------------|
| `BIF-001`   | Assigning `%found`, `%eof`, `%equal` built-in functions (and negated forms like `not %eof`, `NOT %FOUND`) to variables or indicators | Error |
| `CPY-001`   | Use of libraries other than `*LIBL` or `LIBFTP` in `/copy` and `/include` directives | Error |
| `CPY-002`   | Copyright notice format, company name, and year validation against historical CL00 comment line | Error |
| `CTL-001`   | Required CTL-OPT compile parameters (DFTACTGRP, ALWNULL, option, datfmt, actgrp, copyright) | Error |
| `DEF-001`   | Defined standalone variables, constants, prototypes, or data structures that are never used | Information |
| `FIL-001`   | File usage validation (INPUT, OUTPUT, UPDATE, DELETE) against declaration, unused privileges, and record format resolution | Warning |
| `FIL-002`   | Ensure files declared with `USROPN` have explicit `OPEN` and `CLOSE` operations in code | Warning |
| `FMT-001`   | Missing `**FREE` directive at the beginning of the file | Warning |
| `IND-002`   | Assignment of '0' or '1' literals to indicator variables instead of *OFF or *ON | Warning |
| `NOM-001`   | Constant identifiers not declared in UPPERCASE | Information |
| `OPC-001`   | Use of deprecated opcodes (SETON, SETOF, GOTO, OCCURS, OVERLAY) or legacy APIs | Information |
| `OPC-002`   | Use of key data structures (%KDS) in record search operations (CHAIN, SETLL, etc.) | Warning |
| `PRC-001`   | Defined procedures (DCL-PROC) that are never invoked in the program | Information |
| `SQL-001`   | Possible SQL injection vulnerabilities (string concatenation or EXECUTE IMMEDIATE) | Warning |
| `SQL-002`   | Use of `SELECT *` inside SQL statements instead of explicit columns | Warning |
| `SQL-003`   | Excessive JOINs in a single embedded SQL statement (`.sqlrpgle` only, configurable max, default 3) | Warning |
| `SQL-004`   | Avoid dynamic SQL execution from CHAR/VARCHAR or literals (`PREPARE`, `EXECUTE IMMEDIATE`) | Warning |
| `SQL-005`   | Require `EXEC SQL SET OPTION DATFMT = *ISO;` in SQLRPGLE programs using dates in SQL | Warning |
| `SUB-001`   | Declared subroutines that are never invoked in the program | Information |
| `VAR-001`   | Standalone variables defined without explicit initialization using INZ | Warning |
| `VAR-002`   | Use of empty string ('') or blank space (' ') literals; must use *BLANKS or CLEAR | Information |
| `SEL-001`   | Require OTHER clause containing executable logic in all SELECT blocks | Warning |
| `NES-001`   | Control flow nesting depth limit (total combined max 4, loop-specific max 3) | Warning |
| `BLK-001`   | Control flow block length limit (maximum code lines inside blocks, default 15) | Warning |
| `IF-001`    | Require final ELSE clause in all IF...ELSEIF conditional chains | Warning |
| `ARI-001`   | Prevent numeric overflow in arithmetic expressions (`+`, `-`, `*`, `/`, `**`) | Warning |

---

## Usage

### Automatic analysis
Activates automatically when:
- Opening an RPG/CL source file (`.rpgle`, `.sqlrpgle`, `.clle`, `.pf`, `.lf`, `.prtf`, `.dspf`, `.txt`)
- Saving the file
- Modifying the content (after 800ms)

### Available commands
| Command | Description |
|---------|-------------|
| `RPG: Analyze standards of current file` | Run manual analysis of the open file |
| `RPG: Analyze members of source physical file` | Analyze all remote members within an IBM i Source Physical File |
| `RPG: Show analysis report` | View interactive HTML report for single file or entire source physical file |
| `RPG: Export problems to CSV` | Export active problems to a formatted CSV file (`.csv`) with structured columns |
| `RPG: Configure IntelliQA rules` | Open configuration UI to activate/deactivate rules and define severity levels |

Access: `Ctrl+Shift+P` → search "RPG:" or right-click a Source Physical File in the IBM i Object Browser.

---

### IBM i Source File Analysis & Exporting

1. **Remote Source Physical File Analysis**:
   - Right-click any Source Physical File (e.g. `QRPGLESRC`) in the **Code for IBM i** Object Browser and select **`RPG: Analyze members of source physical file`**.
   - Analyzes all RPGLE, SQLRPGLE, CLLE, PF, LF, PRTF, DSPF members in parallel.
2. **Formatted CSV Export**:
   - Generates a CSV file (`.csv`) with UTF-8 BOM encoding for Excel compatibility.
   - Includes 14 structured columns:
     - `N°`, `Descripción`, `Tipo evento`, `Fuente`, `Fecha reporte`, `Categoría`, `Asignado a:`, `Fecha estimada de respuesta`, `Fecha Respuesta`, `Estado Evento:`, `Respuesta:`, `QA`, `Comentarios QA`, `Evidencia`

---

### AI Assistant (`@intelliQA`)

IntelliQA includes a built-in **VS Code Chat Participant** powered by Language Models.

#### Available Skills & Commands
| Slash Command | Description |
|---------------|-------------|
| `/assistant` | Default assistant skill for open queries, RPGLE best practices, corporate rules, and automatic intent routing. |
| `/explicar` | Explains why the selected code violates standards and provides modern Full Free solutions. |
| `/refactorizar` | Modernizes legacy RPGLE (fixed-format, obsolete opcodes like MOVE/GOTO) to Full Free. |

#### Usage Modes
1. **Slash Commands:** `@intelliQA /explicar`
2. **First-Word Mention:** `@intelliQA refactorizar a full free`
3. **Open Queries (Router):** `@intelliQA ¿Cuál es la sintaxis de DCL-DS?` *(Automatically routes your intent using the default skill `assistant.md`)*

> **Persistent Mention (Sticky Participant):** Once `@intelliQA` is mentioned, VS Code automatically pins the `@intelliQA` tag in the chat input box for seamless follow-up queries.
>
> **Context Awareness:** If an editor is open with code selected, `@intelliQA` analyzes the selection. If no text is selected, it includes the entire open file. If no editor is open, `@intelliQA` processes your query as a general consultation without requiring open code.

---
# Enjoy it the extension!
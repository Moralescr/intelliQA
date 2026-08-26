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
| `TAG-001`   | Require change control tag (e.g. `CLxx`) on modified lines (checks active project tag or warns generic un-tagged change) | Warning |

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
| `RPG: Analyze standards of current file` | Run manual immediate analysis of the open file |
| `RPG: Analyze by Project / Task (Qxxxx / CLxx)` | Filter diagnostics by project code or change tag (QuickPick selection) |
| `RPG: Analyze members of source physical file` | Analyze remote members within an IBM i Source Physical File (with optional project filter) |
| `RPG: Show analysis report` | View interactive HTML report for single file or entire source physical file |
| `RPG: Export problems to CSV` | Export active problems to a formatted CSV file (`.csv`) with structured columns |
| `RPG: Configure IntelliQA rules` | Open configuration UI to activate/deactivate rules and define severity levels |

Access: `Ctrl+Shift+P` → search "RPG:" or use the editor title bar buttons and context menus.

---

### Project & Task Filtering (`Qxxxx` / `CLxx`)

IntelliQA allows filtering quality analysis and diagnostics to focus **only on changes introduced by a specific project or task**:

1. **Header Parsing**: Automatically extracts modification history from comments in the top 250 lines (mapping `CLxx` change tags to `Qxxxx` project codes and descriptions).
2. **Date-Independent & Zero-Normalized Matching**:
   - Filtering is strictly based on project codes (`Qxxxx`) and change control tags (`CLxx`).
   - Project codes with variable zero-padding are matched seamlessly (e.g. `Q1190`, `Q000001190`, `Q001190`, and `1190` are treated as equivalent).
3. **Special Rule for `CL00` (Initial Creation)**:
   - When filtering by `CL00` (or `0` or the project code associated with `CL00`), IntelliQA analyzes the entire base creation:
     - **Included:** All untagged lines and lines tagged with `CL00`.
     - **Excluded:** Any line tagged with a subsequent change (`CL01`, `CL02`, `CL03`, etc.).
4. **Single File Analysis**: Run `RPG: Analyze by Project / Task (Qxxxx / CLxx)` or click the Status Bar item (`$(shield) IntelliQA: Todo` / `$(filter) IntelliQA: Q1190 (CL01)`). Select a detected project, change range, or enter a custom tag.
5. **Direct Flat Diagnostics**: Diagnostics are reported directly line-by-line in the Problems tab, providing immediate code navigation, inline annotations, and instant QuickFix lightbulb actions.
6. **IBM i Source Physical File Batch Analysis**: When analyzing a source file from IBM i, you can choose to analyze all members globally or filter across all members by a project code (`Qxxxx` / `CLxx`).
7. **Interactive HTML Report with Project Banner**: When generating a report under an active filter, the report features a prominent project banner displaying the target project code and change tag.

---

### Ignoring Rules (Code Comments & QuickFix)

You can exclude specific rules using in-code comments or VS Code QuickFix actions:

* **File-level ignore:**
  ```rpgle
  // intelliqa-ignore: DEF-001, VAR-001
  // intelliqa-ignore (ignores all rules for the file)
  ```
* **Next-line ignore:**
  ```rpgle
  // intelliqa-ignore-next-line: IND-002
  *in50 = '0';
  ```
* **Current-line ignore:**
  ```rpgle
  oldVar = ''; // intelliqa-ignore-line: VAR-002
  ```
* **QuickFix Action:** Place your cursor on any highlighted diagnostic, click the Lightbulb 💡 (or press `Ctrl+.`), and select `Ignorar regla ... temporalmente para este archivo`.

---

### IBM i Source File Analysis & Exporting

1. **Remote Source Physical File Analysis**:
   - Right-click any Source Physical File (e.g. `QRPGLESRC`) in the **Code for IBM i** Object Browser and select **`RPG: Analyze members of source physical file`**.
   - Prompts whether to analyze all members globally or filter by project (`Qxxxx` / `CLxx`).
   - Analyzes all RPGLE, SQLRPGLE, CLLE, PF, LF, PRTF, DSPF members in parallel.
2. **Interactive HTML Report**:
   - Quality score calculated dynamically based on severity distribution.
   - Project filter banner displaying active project scope.
   - Severity toggle filters (Errors, Warnings, Suggestions) and direct click-to-line code navigation.
3. **Formatted CSV Export**:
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
# Enjoy the extension!
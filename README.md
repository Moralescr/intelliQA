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
| `FMT-001`   | Missing `**FREE` directive at the beginning of the file | Warning |
| `IND-002`   | Assignment of '0' or '1' literals to indicator variables instead of *OFF or *ON | Warning |
| `NOM-001`   | Constant identifiers not declared in UPPERCASE | Information |
| `OPC-001`   | Use of deprecated opcodes (SETON, SETOF, GOTO, OCCURS, OVERLAY) or legacy APIs | Information |
| `OPC-002`   | Use of key data structures (%KDS) in record search operations (CHAIN, SETLL, etc.) | Warning |
| `PRC-001`   | Defined procedures (DCL-PROC) that are never invoked in the program | Information |
| `SQL-001`   | Possible SQL injection vulnerabilities (string concatenation or EXECUTE IMMEDIATE) | Warning |
| `SQL-002`   | Use of `SELECT *` inside SQL statements instead of explicit columns | Warning |
| `SUB-001`   | Declared subroutines that are never invoked in the program | Information |
| `VAR-001`   | Standalone variables defined without explicit initialization using INZ | Warning |
| `VAR-002`   | Use of empty string ('') or blank space (' ') literals; must use *BLANKS or CLEAR | Information |
| `SEL-001`   | Require OTHER clause containing executable logic in all SELECT blocks | Warning |
| `NES-001`   | Control flow nesting depth limit (total combined max 4, loop-specific max 3) | Warning |
| `BLK-001`   | Control flow block length limit (maximum code lines inside blocks, default 15) | Warning |
| `IF-001`    | Require final ELSE clause in all IF...ELSEIF conditional chains | Warning |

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
| `RPG: Export problems to Excel` | Export active problems to a formatted Excel file (`.xlsx`) with custom columns |
| `RPG: Configure IntelliQA rules` | Open configuration UI to activate/deactivate rules and define severity levels |

Access: `Ctrl+Shift+P` → search "RPG:" or right-click a Source Physical File in the IBM i Object Browser.

---

### IBM i Source File Analysis & Exporting

1. **Remote Source Physical File Analysis**:
   - Right-click any Source Physical File (e.g. `QRPGLESRC`) in the **Code for IBM i** Object Browser and select **`RPG: Analyze members of source physical file`**.
   - Analyzes all RPGLE, SQLRPGLE, CLLE, PF, LF, PRTF, DSPF members in parallel.
2. **Formatted Excel Export**:
   - Generates an Excel Spreadsheet (`.xls`/`.xlsx`) with custom header formatting and 4 structured columns:
     - `Nombre del Tipo Error` (e.g. Error (CTL-001))
     - `Programa` (e.g. AZXXXX.RPGLE)
     - `Línea` (e.g. 66)
     - `Descripción` (e.g. REGLA CTL-001: ...)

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

## Adding new rules

Thanks to the modular architecture, adding a new rule is very simple.
1. Create a new file in the `src/rules/` folder.
2. Implement the `Rule` interface defining `checkLine` (for line-by-line validations) or `checkDocument` (if you need to collect variables across the entire document).

```typescript
// src/rules/myNewRule.ts
import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from '../types';

export const myNewRule: Rule = {
  name: 'XXX-001',
  configKey: 'rules.myNewRule',
  checkLine(line: LineMetadata, config: vscode.WorkspaceConfiguration): LintResult[] {
    const results: LintResult[] = [];
    if (line.isComment) return results; // Ignore comments

    // Detection logic on line.text or line.upperText...
    if (line.text.includes('SOMETHING WRONG')) {
      results.push({
        line: line.index,
        column: 0,
        endColumn: line.text.length,
        message: 'RULE XXX-001: Description of the problem.',
        rule: 'XXX-001',
        severity: vscode.DiagnosticSeverity.Warning
      });
    }
    return results;
  }
};
```

3. Import your rule in `src/intelliQA.ts` and add it to the `allRules` array:
```typescript
import { myNewRule } from './rules/myNewRule';

private allRules: Rule[] = [
  // ... other rules
  myNewRule
];
```

---

## Project Structure

```text
intelliQA/
├── src/
│   ├── rules/                # Individual rule modules (21 rules)
│   │   ├── sqlInjection.ts
│   │   └── ...
│   ├── services/             # Dedicated external services
│   │   └── ibmiService.ts    # IBM i connection & remote member analysis
│   ├── test/                 # Unit tests and VS Code mock
│   │   ├── mockVscode.ts
│   │   └── runTests.ts
│   ├── extension.ts          # Entry point, command registration
│   ├── intelliQA.ts          # Main orchestrator (Single-Pass Engine)
│   ├── exporter.ts           # Excel export logic
│   ├── reportProvider.ts     # HTML Report in WebView
│   ├── settingsUI.ts         # Configuration panel WebView
│   ├── codeActions.ts        # Quick Fix code actions
│   ├── chatParticipant.ts    # VS Code Chat Participant integration
│   ├── types.ts              # Global interfaces (LineMetadata, Rule)
│   └── helpers.ts            # Utility functions
├── resources/
│   ├── skills/               # Chat participant skill prompts
│   │   ├── assistant.md      # Default skill (Intent Router)
│   │   ├── explicar.md       # Violation explanation skill
│   │   └── refactorizar.md   # Modernization skill
│   └── webviews/             # Extracted HTML/CSS/JS UI templates
│       ├── report.html
│       └── settings.html
├── syntaxes/
│   └── rpgle.tmLanguage.json # RPG syntax highlighting
├── language-configuration.json
├── package.json
└── README.md
```

---

## ENJOY IT

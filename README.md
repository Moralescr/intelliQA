# IntelliQA Linter

VS Code extension for automatic code standards review of **RPGLE** for IBM i.

---

## Features

### Implemented Rules

| Rule        | Description | Default Severity |
|-------------|-------------|----------------------|
| `BIF-001`   | Assigning `%found`, `%eof`, `%equal` built-in functions to variables or indicators | Error |
| `CPY-001`   | Use of libraries other than `*LIBL` or `LIBFTP` in `/copy` and `/include` directives | Error |
| `CTL-001`   | Required CTL-OPT compile parameters (DFTACTGRP, ALWNULL, option, datfmt, actgrp, copyright) | Error |
| `DATE-003`  | Inefficient conversion of date fields using CHAR() inside SQL blocks | Error |
| `DEF-001`   | Defined standalone variables, constants, prototypes, or data structures that are never used | Information |
| `FIL-001`   | File usage validation (INPUT, OUTPUT, UPDATE, DELETE) against declaration and unused privileges | Warning |
| `FMT-001`   | Missing `**FREE` directive at the beginning of the file | Warning |
| `IND-002`   | Assignment of '0' or '1' literals to indicator variables instead of *OFF or *ON | Warning |
| `NOM-001`   | Constant identifiers not declared in UPPERCASE | Information |
| `NULL-001`  | Program uses nullable fields (ALWNULL) but doesn't handle null indicators (%NULLIND) | Warning |
| `NUM-001`   | Magic numbers (numeric literal constants of 3 or more digits) detected in code | Information |
| `OPC-001`   | Use of deprecated opcodes (SETON, SETOF, GOTO, OCCURS, OVERLAY) or legacy APIs | Information |
| `OPC-002`   | Use of key data structures (%KDS) in record search operations (CHAIN, SETLL, etc.) | Warning |
| `SQL-001`   | Possible SQL injection vulnerabilities (string concatenation or EXECUTE IMMEDIATE) | Warning |
| `SQL-002`   | Use of `SELECT *` inside SQL statements instead of explicit columns | Warning |
| `SUB-001`   | Declared subroutines that are never invoked in the program | Information |
| `VAR-001`   | Standalone variables defined without explicit initialization using INZ | Warning |

---

## Installation

### Option 1: From VSIX (recommended)
```bash
# Package the extension
npm install
npm run package

# Install in VS Code
code --install-extension intelliqa-1.0.0.vsix
```

### Option 2: Local development
```bash
# Clone/copy the project
cd intelliQA
npm install
npm run compile

# Open in VS Code and press F5 for debug mode
code .
```
---

## Usage

### Automatic analysis
Activates automatically when:
- Opening a `.rpgle`, `.sqlrpgle`, or `.clle` file
- Saving the file
- Modifying the content (after 800ms)

### Available commands
| Command | Description |
|---------|-------------|
| `RPG: Analyze standards of current file` | Run manual analysis of the open file |
| `RPG: Show analysis report` | View detailed HTML report in a WebView |
| `RPG: Configure IntelliQA rules` | Open configuration UI to activate/deactivate rules and define severity levels (Error, Warning, Info, Hint) for each rule |

Access: `Ctrl+Shift+P` → search "RPG:"

---

### AI Assistant (`@intelliQA`)

IntelliQA includes a built-in **VS Code Chat Participant** powered by Language Models.

#### Available Skills & Commands
| Slash Command | Description |
|---------------|-------------|
| `/explicar` | Explains why the selected code violates standards and provides modern Full Free solutions. |
| `/documentar` | Generates technical documentation, file/header comments, and inline descriptions. |
| `/refactorizar` | Modernizes legacy RPGLE (fixed-format, obsolete opcodes like MOVE/GOTO) to Full Free. |
| `/assistant` | Default assistant skill for open queries, RPGLE best practices, and automatic intent routing. |

#### Usage Modes
1. **Slash Commands:** `@intelliQA /documentar`
2. **First-Word Mention:** `@intelliQA refactorizar a full free`
3. **Open Queries (Router):** `@intelliQA ¿Cuál es la sintaxis de DCL-DS?` *(Automatically routes your intent using the default skill `assistant.md`)*

> **Context Awareness:** If code is selected in the active editor, `@intelliQA` analyzes only the selection. Otherwise, it processes the entire open file.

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
│   ├── rules/                # Individual rule modules (17 rules)
│   │   ├── sqlInjection.ts
│   │   └── ...
│   ├── test/                 # Unit tests and VS Code mock
│   │   ├── mockVscode.ts
│   │   └── runTests.ts
│   ├── extension.ts          # Entry point, command registration
│   ├── intelliQA.ts          # Main orchestrator (Single-Pass Engine)
│   ├── reportProvider.ts     # HTML Report in WebView
│   ├── settingsUI.ts         # Configuration panel WebView
│   ├── codeActions.ts        # Quick Fix code actions
│   ├── chatParticipant.ts    # VS Code Chat Participant integration
│   ├── types.ts              # Global interfaces (LineMetadata, Rule)
│   └── helpers.ts            # Utility functions
├── resources/
│   └── skills/               # Chat participant skill prompts
│       ├── assistant.md      # Default skill (Intent Router)
│       ├── documentar.md     # Documentation skill
│       ├── explicar.md       # Violation explanation skill
│       └── refactorizar.md   # Modernization skill
├── syntaxes/
│   └── rpgle.tmLanguage.json # RPG syntax highlighting
├── language-configuration.json
├── package.json
└── README.md
```

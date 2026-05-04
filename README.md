# IntelliQA Linter 🔍

VS Code extension for automatic code standards review of **RPGLE** for IBM i.

---

## ✨ Features

### Implemented Rules

| Rule        | Description | Default Severity |
|-------------|-------------|----------------------|
| `DATE-001`  | Date variables declared as CHAR/VARCHAR | 🔴 Error |
| `DATE-002`  | Timestamp variables declared as CHAR | 🔴 Error |
| `NOM-001`   | Constants not declared in UPPERCASE | 🔵 Information |
| `IND-002`   | Assignment of '0' or '1' literals to indicators | 🟡 Warning |
| `CPY-001`   | Use of libraries other than `*LIBL` in `/copy` and `/include` directives | 🟡 Warning |
| `SQL-001`   | Possible SQL injections (concatenation or `EXECUTE IMMEDIATE`) | 🟡 Warning |
| `SQL-002`   | Use of `SELECT *` instead of explicit columns | 🟡 Warning |
| `BIF-001`   | Assigning `%found`, `%eof`, `%equal` to variables or indicators | 🔴 Error |
| `CTL-001`   | Required CTL-OPT compile parameters (DFTACTGRP, ALWNULL, etc.) | 🔴 Error |
| `FIL-001`   | File usage validation (INPUT, OUTPUT, UPDATE, DELETE) against declaration | 🟡 Warning |
| `OPC-002`   | Use of `%KDS` in search operations (CHAIN, SETLL, etc.) | 🟡 Warning |
| `VAR-001`   | Required explicit initialization with `INZ` for `DCL-S` | 🟡 Warning |

---

## 🚀 Installation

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

## 📋 Usage

### Automatic analysis
Activates automatically when:
- Opening a `.rpgle`, `.sqlrpgle`, or `.clle` file
- Saving the file
- Modifying the content (after 800ms)

### Available commands
| Command | Description |
|---------|-------------|
| `RPG: Analyze standards of current file` | Run manual analysis |
| `RPG: Show analysis report` | View detailed HTML report |

Access: `Ctrl+Shift+P` → search "RPG:"

---

## 🔧 Adding new rules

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
        message: '⚠️ RULE XXX-001: Description of the problem.',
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

## 📦 Project Structure

```text
intelliQA/
├── src/
│   ├── rules/                # Individual rule modules
│   │   ├── dateAsChar.ts
│   │   ├── sqlInjection.ts
│   │   └── ...
│   ├── extension.ts          # Entry point, command registration
│   ├── intelliQA.ts          # Main orchestrator (Single-Pass Engine)
│   ├── reportProvider.ts     # HTML Report in WebView
│   ├── types.ts              # Global interfaces (LineMetadata, Rule)
│   └── helpers.ts            # Utility functions
├── syntaxes/
│   └── rpgle.tmLanguage.json # RPG syntax highlighting
├── test/
├── language-configuration.json
├── package.json
└── README.md
```

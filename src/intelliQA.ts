import * as vscode from 'vscode';
import { LintResult, AutoFix, Rule, LineMetadata } from './types';
import { isComment } from './helpers';

// Rules
import { dateAsCharRule } from './rules/dateAsChar';
import { timestampAsCharRule } from './rules/timestampAsChar';
import { sqlDateFunctionsRule } from './rules/sqlDateFunctions';
import { requireFreeRule } from './rules/requireFree';
import { namingConventionsRule } from './rules/namingConventions';
import { deprecatedOpcodesRule } from './rules/deprecatedOpcodes';
import { magicNumbersRule } from './rules/magicNumbers';
import { nullableFieldsRule } from './rules/nullableFields';
import { indicatorLiteralRule } from './rules/indicatorLiteral';
import { copyLibraryRule } from './rules/copyLibrary';
import { sqlInjectionRule } from './rules/sqlInjection';
import { ctlOptAzRule } from './rules/ctlOptAz';
import { fileUsageRule } from './rules/fileUsage';
import { unusedDefinitionsRule } from './rules/unusedDefinitions';
import { selectAsteriskRule } from './rules/selectAsterisk';
import { bifAssignmentRule } from './rules/bifAssignment';
import { unusedSubroutinesRule } from './rules/unusedSubroutines';
import { noKdsRule } from './rules/noKds';
import { requireInzRule } from './rules/requireInz';

export { LintResult, AutoFix };

export const sessionIgnores = new Map<string, Set<string>>();

export class IntelliQA {
  private diagnosticCollection: vscode.DiagnosticCollection;
  private config!: vscode.WorkspaceConfiguration;

  private allRules: Rule[] = [
    dateAsCharRule,
    timestampAsCharRule,
    sqlDateFunctionsRule,
    requireFreeRule,
    namingConventionsRule,
    deprecatedOpcodesRule,
    magicNumbersRule,
    nullableFieldsRule,
    indicatorLiteralRule,
    copyLibraryRule,
    sqlInjectionRule,
    ctlOptAzRule,
    fileUsageRule,
    unusedDefinitionsRule,
    selectAsteriskRule,
    bifAssignmentRule,
    unusedSubroutinesRule,
    noKdsRule,
    requireInzRule
  ];

  constructor(diagnosticCollection: vscode.DiagnosticCollection) {
    this.diagnosticCollection = diagnosticCollection;
    this.updateConfig();
    vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration('intelliQA')) {
        this.updateConfig();
        // Re-analyze visible RPG editors to update diagnostics immediately
        vscode.window.visibleTextEditors.forEach(editor => {
          const doc = editor.document;
          const rpgExtensions = ['.rpgle', '.sqlrpgle', '.clle', '.RPGLE', '.SQLRPGLE', '.CLLE'];
          const fileName = doc.fileName.toLowerCase();
          const isRpg = rpgExtensions.some(ext => fileName.endsWith(ext)) || doc.languageId === 'rpgle';
          if (isRpg) {
            this.analyze(doc);
          }
        });
      }
    });
  }

  private updateConfig() {
    this.config = vscode.workspace.getConfiguration('intelliQA');
  }

  analyze(document: vscode.TextDocument): void {
    if (!this.config.get<boolean>('enable', true)) {
      return;
    }

    const results: LintResult[] = [];
    const linesMetadata: LineMetadata[] = [];

    // Filter active rules and separate by type
    const activeRules = this.allRules.filter(rule => this.config.get<boolean>(rule.configKey, true));
    if (activeRules.length === 0) return;

    const lineRules = activeRules.filter(r => r.checkLine);
    const documentRules = activeRules.filter(r => r.checkDocument);


    const filename = vscode.workspace.asRelativePath(document.uri);
    for (let i = 0; i < document.lineCount; i++) {
      const text = document.lineAt(i).text;
      linesMetadata.push({
        index: i,
        text,
        isComment: isComment(text, filename),
        upperText: text.toUpperCase()
      });
    }

    // Parse ignore comments and configuration
    const fileIgnoredRules = new Set<string>();
    const lineIgnoredRules = new Map<number, Set<string>>();

    // Load ignores from configuration settings
    const ignoreList = this.config.get<Record<string, string[]>>('ignoreList', {});
    const fileIgnores = ignoreList[filename] || [];
    for (const item of fileIgnores) {
      if (!item.includes(':')) {
        fileIgnoredRules.add(item.toUpperCase());
      }
    }

    // Load ignores from temporary session ignores
    const tempIgnores = sessionIgnores.get(filename) || new Set<string>();
    for (const item of tempIgnores) {
      if (!item.includes(':')) {
        fileIgnoredRules.add(item.toUpperCase());
      }
    }

    for (let i = 0; i < linesMetadata.length; i++) {
      const line = linesMetadata[i];
      if (line.isComment) {
        // 1. File-level ignore: // intelliqa-ignore: rule-1, rule-2
        const fileMatch = line.text.match(/^\/\/(\s*)intelliqa-ignore(?::\s*([a-z0-9_,\s*-]+))?/i);
        if (fileMatch) {
          if (fileMatch[2]) {
            const parts = fileMatch[2].split(',').map(s => s.trim().toUpperCase());
            for (const part of parts) {
              if (part.includes('-')) {
                fileIgnoredRules.add(part);
              }
            }
          } else {
            fileIgnoredRules.add('*');
          }
        }

        // 2. Next-line ignore: // intelliqa-ignore-next-line: rule-1, rule-2
        const nextLineMatch = line.text.match(/^\/\/(\s*)intelliqa-ignore-next-line(?::\s*([a-z0-9_,\s*-]+))?/i);
        if (nextLineMatch) {
          const ignored = lineIgnoredRules.get(i + 1) || new Set<string>();
          if (nextLineMatch[2]) {
            const parts = nextLineMatch[2].split(',').map(s => s.trim().toUpperCase());
            for (const part of parts) {
              ignored.add(part);
            }
          } else {
            ignored.add('*');
          }
          lineIgnoredRules.set(i + 1, ignored);
        }

        // 3. Current-line ignore: // intelliqa-ignore-line: rule-1, rule-2
        const inlineMatch = line.text.match(/\/\/(\s*)intelliqa-ignore-line(?::\s*([a-z0-9_,\s*-]+))?/i);
        if (inlineMatch) {
          const ignored = lineIgnoredRules.get(i) || new Set<string>();
          if (inlineMatch[2]) {
            const parts = inlineMatch[2].split(',').map(s => s.trim().toUpperCase());
            for (const part of parts) {
              ignored.add(part);
            }
          } else {
            ignored.add('*');
          }
          lineIgnoredRules.set(i, ignored);
        }
      }
    }

    for (const rule of documentRules) {
      if (rule.checkDocument) {
        results.push(...rule.checkDocument(linesMetadata, this.config, filename));
      }
    }

    if (lineRules.length > 0) {
      for (const line of linesMetadata) {
        for (const rule of lineRules) {
          if (rule.checkLine) {
            results.push(...rule.checkLine(line, this.config, filename));
          }
        }
      }
    }

    // Filter results using ignore maps
    const filteredResults = results.filter(result => {
      const ruleName = result.rule.toUpperCase();
      const line = result.line;

      if (fileIgnoredRules.has('*') || fileIgnoredRules.has(ruleName)) {
        return false;
      }

      const ignoredOnLine = lineIgnoredRules.get(line);
      if (ignoredOnLine) {
        if (ignoredOnLine.has('*') || ignoredOnLine.has(ruleName)) {
          return false;
        }
      }

      return true;
    });

    const diagnostics: vscode.Diagnostic[] = filteredResults.map(result => {
      const range = new vscode.Range(
        new vscode.Position(result.line, result.column),
        new vscode.Position(result.line, result.endColumn)
      );
      const diagnostic = new vscode.Diagnostic(range, result.message, result.severity);
      diagnostic.source = 'IntelliQA';
      diagnostic.code = result.rule;
      return diagnostic;
    });

    this.diagnosticCollection.set(document.uri, diagnostics);
  }

  async applyAutoFixes(editor: vscode.TextEditor): Promise<void> {
    const document = editor.document;
    const fixable = Array.from(
      this.diagnosticCollection.get(document.uri) || []
    ).filter(d => d.code === 'DATE-001');

    if (fixable.length === 0) {
      vscode.window.showInformationMessage('No hay correcciones automáticas disponibles.');
      return;
    }

    const workspaceEdit = new vscode.WorkspaceEdit();

    for (const diag of fixable) {
      const line = document.lineAt(diag.range.start.line);
      const text = line.text;
      const fixedText = text
        .replace(/CHAR\s*\(\s*\d+\s*\)/gi, 'DATE')
        .replace(/VARCHAR\s*\(\s*\d+\s*\)/gi, 'DATE');

      if (fixedText !== text) {
        workspaceEdit.replace(document.uri, line.range, fixedText);
      }
    }

    await vscode.workspace.applyEdit(workspaceEdit);
  }
}

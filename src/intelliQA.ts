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


    const filename = document.uri.path.split('/').pop() ?? '';
    for (let i = 0; i < document.lineCount; i++) {
      const text = document.lineAt(i).text;
      linesMetadata.push({
        index: i,
        text,
        isComment: isComment(text, filename),
        upperText: text.toUpperCase()
      });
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

    const diagnostics: vscode.Diagnostic[] = results.map(result => {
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

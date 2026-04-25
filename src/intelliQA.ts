import * as vscode from 'vscode';
import { LintResult, AutoFix, Rule, LineMetadata } from './types';
import { isComment } from './helpers';

// ── Reglas ────────────────────────────────────────────────────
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

// Re-exportar para uso externo si se necesita
export { LintResult, AutoFix };

// ─────────────────────────────────────────────────────────────
// Orquestador principal del linter RPG
// ─────────────────────────────────────────────────────────────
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
    sqlInjectionRule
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

    // ── 1. Filtrar reglas activas y separar por tipo ───────────────
    const activeRules = this.allRules.filter(rule => this.config.get<boolean>(rule.configKey, true));
    if (activeRules.length === 0) return;

    const lineRules = activeRules.filter(r => r.checkLine);
    const documentRules = activeRules.filter(r => r.checkDocument);

    // ── 2. Pre-calcular metadatos de las líneas (Pase único I) ──────
    for (let i = 0; i < document.lineCount; i++) {
      const text = document.lineAt(i).text;
      linesMetadata.push({
        index: i,
        text,
        isComment: isComment(text),
        upperText: text.toUpperCase()
      });
    }

    // ── 3. Ejecutar reglas globales de documento ────────────────────
    for (const rule of documentRules) {
      if (rule.checkDocument) {
        results.push(...rule.checkDocument(linesMetadata, this.config));
      }
    }

    // ── 4. Ejecutar reglas de línea (Pase único II) ──────────────────
    if (lineRules.length > 0) {
      for (const line of linesMetadata) {
        for (const rule of lineRules) {
          if (rule.checkLine) {
            results.push(...rule.checkLine(line, this.config));
          }
        }
      }
    }

    // ── 5. Convertir a diagnósticos de VS Code ────────────────────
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

  // ─────────────────────────────────────────────────────────────
  // Aplicar correcciones automáticas disponibles
  // ─────────────────────────────────────────────────────────────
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
        .replace(/CHAR\s*\(\s*(?:6|7|8|10)\s*\)/gi, 'DATE')
        .replace(/VARCHAR\s*\(\s*(?:6|7|8|10)\s*\)/gi, 'DATE');

      if (fixedText !== text) {
        workspaceEdit.replace(document.uri, line.range, fixedText);
      }
    }

    await vscode.workspace.applyEdit(workspaceEdit);
  }
}

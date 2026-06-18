import * as vscode from 'vscode';
import { LintResult, Rule, LineMetadata } from './types';
import { isComment } from './helpers';

// Rules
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
import { copyrightCommentRule } from './rules/copyrightComment';

export { LintResult };

export const sessionIgnores = new Map<string, Set<string>>();

export class IntelliQA {
  private diagnosticCollection: vscode.DiagnosticCollection;
  private config!: vscode.WorkspaceConfiguration;

  private allRules: Rule[] = [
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
    requireInzRule,
    copyrightCommentRule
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
          const rpgExtensions = ['.rpgle', '.sqlrpgle', '.clle', '.pf', '.lf', '.prtf', '.RPGLE', '.SQLRPGLE', '.CLLE', '.PF', '.LF', '.PRTF'];
          const fileName = doc.fileName.toLowerCase();
          const isRpg = rpgExtensions.some(ext => fileName.endsWith(ext)) || doc.languageId === 'rpgle';
          if (isRpg) {
            const existing = this.diagnosticCollection.get(doc.uri);
            const shouldGroup = existing && existing.length > 0 && existing.some(d => d.relatedInformation && d.relatedInformation.length > 0);
            this.analyze(doc, shouldGroup);
          }
        });
      }
    });
  }

  private updateConfig() {
    this.config = vscode.workspace.getConfiguration('intelliQA');
  }

  analyze(document: vscode.TextDocument, groupByRule: boolean = false): void {
    this.updateConfig();

    if (!this.config.get<boolean>('enable', true)) {
      this.diagnosticCollection.delete(document.uri);
      return;
    }

    const results: LintResult[] = [];
    const linesMetadata: LineMetadata[] = [];

    // Filter active rules and separate by type
    const activeRules = this.allRules.filter(rule => this.config.get<boolean>(rule.configKey, true));
    if (activeRules.length === 0) {
      this.diagnosticCollection.delete(document.uri);
      return;
    }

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

    const diagnostics: vscode.Diagnostic[] = [];

    if (groupByRule) {
      // Group filteredResults by rule to avoid flooding the VS Code Problems panel
      const groupedByRule: Record<string, LintResult[]> = {};
      filteredResults.forEach(r => {
        const rule = r.rule;
        if (!groupedByRule[rule]) groupedByRule[rule] = [];
        groupedByRule[rule].push(r);
      });

      Object.entries(groupedByRule).forEach(([_ruleCode, resultsList]) => {
        if (resultsList.length === 0) return;

        const first = resultsList[0];
        const range = new vscode.Range(
          new vscode.Position(first.line, first.column),
          new vscode.Position(first.line, first.endColumn)
        );
        const diagnostic = new vscode.Diagnostic(range, first.message, first.severity);
        diagnostic.source = 'IntelliQA';
        diagnostic.code = first.rule;

        if (resultsList.length > 1) {
          const related: vscode.DiagnosticRelatedInformation[] = [];
          for (let i = 1; i < resultsList.length; i++) {
            const res = resultsList[i];
            const resRange = new vscode.Range(
              new vscode.Position(res.line, res.column),
              new vscode.Position(res.line, res.endColumn)
            );
            related.push(new vscode.DiagnosticRelatedInformation(
              new vscode.Location(document.uri, resRange),
              `Línea ${res.line + 1}: ${res.message}`
            ));
          }
          diagnostic.relatedInformation = related;
        }

        diagnostics.push(diagnostic);
      });
    } else {
      // Flat list of diagnostics (default behavior for single files)
      filteredResults.forEach(result => {
        const range = new vscode.Range(
          new vscode.Position(result.line, result.column),
          new vscode.Position(result.line, result.endColumn)
        );
        const diagnostic = new vscode.Diagnostic(range, result.message, result.severity);
        diagnostic.source = 'IntelliQA';
        diagnostic.code = result.rule;
        diagnostics.push(diagnostic);
      });
    }

    this.diagnosticCollection.set(document.uri, diagnostics);
  }

}

import * as vscode from 'vscode';
import * as path from 'path';

export interface DiagnosticItem {
  uri: vscode.Uri;
  fileName: string;
  line: number;
  column: number;
  severityText: string;
  severity: vscode.DiagnosticSeverity;
  rule: string;
  message: string;
}

/**
 * Extracts all diagnostics currently registered in the DiagnosticCollection.
 */
export function getAllDiagnostics(diagnosticCollection: vscode.DiagnosticCollection): DiagnosticItem[] {
  const items: DiagnosticItem[] = [];

  diagnosticCollection.forEach((uri, diagnostics) => {
    diagnostics.forEach(d => {
      const severityText =
        d.severity === vscode.DiagnosticSeverity.Error ? 'Error' :
          d.severity === vscode.DiagnosticSeverity.Warning ? 'Advertencia' :
            d.severity === vscode.DiagnosticSeverity.Information ? 'Información' : 'Sugerencia';

      items.push({
        uri,
        fileName: path.basename(uri.fsPath || uri.path),
        line: d.range.start.line + 1,
        column: d.range.start.character + 1,
        severityText,
        severity: d.severity,
        rule: String(d.code || 'REGLA'),
        message: d.message
      });
    });
  });

  // Sort by filename then line number
  items.sort((a, b) => {
    if (a.fileName !== b.fileName) {
      return a.fileName.localeCompare(b.fileName);
    }
    return a.line - b.line;
  });

  return items;
}

export async function exportDiagnosticsToExcel(items: DiagnosticItem[]): Promise<boolean> {
  const { doExportToExcel } = require('./excelExporter');
  return await doExportToExcel(items);
}

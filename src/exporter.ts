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

      if (d.relatedInformation && d.relatedInformation.length > 0) {
        for (const rel of d.relatedInformation) {
          const relUri = rel.location?.uri || uri;
          const relLine = rel.location?.range ? rel.location.range.start.line + 1 : d.range.start.line + 1;
          const relCol = rel.location?.range ? rel.location.range.start.character + 1 : d.range.start.character + 1;
          const cleanMsg = rel.message.replace(/^Línea\s+\d+:\s*/i, '');

          items.push({
            uri: relUri,
            fileName: path.basename(relUri.fsPath || relUri.path),
            line: relLine,
            column: relCol,
            severityText,
            severity: d.severity,
            rule: String(d.code || 'REGLA'),
            message: cleanMsg
          });
        }
      }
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

/**
 * Wraps a value in double quotes and escapes any inner double quotes (RFC 4180).
 */
function csvCell(val: string): string {
  return `"${val.replace(/"/g, '""')}"`;
}

/**
 * Returns today's date formatted as DD/MM/YYYY.
 */
function todayDDMMYYYY(): string {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getFullYear()}`;
}

/**
 * Prompts user for a save location and exports diagnostic items as a .csv file.
 * Format: N°, Descripción, Tipo evento, Fuente, Fecha reporte, Categoría,
 *         Asignado a:, Fecha estimada de respuesta, Fecha Respuesta,
 *         Estado Evento:, Respuesta:, QA, Comentarios QA, Evidencia
 */
export async function exportDiagnosticsToCSV(items: DiagnosticItem[]): Promise<boolean> {
  if (items.length === 0) {
    vscode.window.showWarningMessage('No hay problemas en la pestaña Problemas para exportar.');
    return false;
  }

  const defaultFileName = items.length === 1
    ? `${items[0].fileName.split('.')[0]}_errores.csv`
    : 'reporte_errores_intelliQA.csv';

  const defaultFolder = vscode.workspace.workspaceFolders?.[0]?.uri;
  const defaultUri = defaultFolder
    ? vscode.Uri.file(path.join(defaultFolder.fsPath, defaultFileName))
    : undefined;

  const saveUri = await vscode.window.showSaveDialog({
    defaultUri,
    filters: {
      'Archivo CSV (*.csv)': ['csv'],
      'Todos los archivos': ['*']
    },
    saveLabel: 'Guardar Reporte CSV'
  });

  if (!saveUri) { return false; }

  try {
    const dateStr = todayDDMMYYYY();

    const header = [
      'N°',
      csvCell('Descripción'),
      csvCell('Tipo evento'),
      csvCell('Fuente'),
      csvCell('Fecha reporte'),
      csvCell('Categoría'),
      csvCell('Asignado a:'),
      csvCell('Fecha estimada de respuesta'),
      csvCell('Fecha Respuesta'),
      csvCell('Estado Evento:'),
      csvCell('Respuesta:'),
      csvCell('QA'),
      csvCell('Comentarios QA'),
      csvCell('Evidencia')
    ].join(',');

    const rows = items.map((item, idx) => [
      idx + 1,                       // N°
      csvCell(item.message),         // Descripción
      csvCell(item.severityText),    // Tipo evento
      csvCell(item.fileName),        // Fuente
      csvCell(dateStr),              // Fecha reporte
      '""',                          // Categoría (vacío)
      '""',                          // Asignado a: (vacío)
      '""',                          // Fecha estimada de respuesta (vacío)
      '""',                          // Fecha Respuesta (vacío)
      csvCell('Sin iniciar'),        // Estado Evento:
      '""',                          // Respuesta: (vacío)
      '""',                          // QA (vacío)
      '""',                          // Comentarios QA (vacío)
      '""'                           // Evidencia (vacío)
    ].join(','));

    const csvContent = [header, ...rows].join('\r\n');

    // Write UTF-8 with BOM so Excel opens it correctly without encoding issues
    const bom = '\uFEFF';
    const encoder = new TextEncoder();
    await vscode.workspace.fs.writeFile(saveUri, encoder.encode(bom + csvContent));

    vscode.window.showInformationMessage(
      `Reporte CSV exportado exitosamente con ${items.length} problema(s): ${saveUri.fsPath}`
    );
    return true;
  } catch (err: any) {
    vscode.window.showErrorMessage(`Error al guardar el archivo CSV: ${err.message || err}`);
    return false;
  }
}

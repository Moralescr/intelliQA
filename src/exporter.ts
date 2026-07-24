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

/**
 * Prompts user for location and exports diagnostic items into a modern styled Excel (.xlsx) file.
 * Columns: Nombre del Tipo Error | Programa | Línea | Descripción
 */
export async function exportDiagnosticsToExcel(items: DiagnosticItem[]): Promise<boolean> {
  if (items.length === 0) {
    vscode.window.showWarningMessage('No hay problemas en la pestaña Problemas para exportar.');
    return false;
  }

  const defaultFileName = items.length === 1
    ? `${items[0].fileName.split('.')[0]}_errores.xlsx`
    : 'reporte_errores_intelliQA.xlsx';

  const defaultFolder = vscode.workspace.workspaceFolders?.[0]?.uri;
  const defaultUri = defaultFolder ? vscode.Uri.file(path.join(defaultFolder.fsPath, defaultFileName)) : undefined;

  const saveUri = await vscode.window.showSaveDialog({
    defaultUri,
    filters: {
      'Excel Spreadsheet (*.xlsx)': ['xlsx'],
      'Todos los archivos': ['*']
    },
    saveLabel: 'Guardar Reporte Excel'
  });

  if (!saveUri) return false;

  try {
    const ExcelJS = require('exceljs');
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'IntelliQA Linter';
    workbook.created = new Date();

    const worksheet = workbook.addWorksheet('Errores_IntelliQA');

    worksheet.columns = [
      { header: 'Tipo de error', key: 'typeError', width: 28 },
      { header: 'Programa', key: 'program', width: 28 },
      { header: 'Línea', key: 'line', width: 12 },
      { header: 'Descripción', key: 'description', width: 70 }
    ];

    // Header Row Styling
    const headerRow = worksheet.getRow(1);
    headerRow.height = 26;
    headerRow.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF4F46E5' }
    };
    headerRow.alignment = { horizontal: 'center', vertical: 'middle' };

    // Data Rows
    items.forEach(item => {
      const typeError = `${item.severityText} (${item.rule})`;
      const row = worksheet.addRow({
        typeError,
        program: item.fileName,
        line: item.line,
        description: item.message
      });

      row.height = 20;

      // Color mapping per severity (Light blue #D0E8FF for Information / Suggestion)
      let fgColor = 'FFD0E8FF'; // Light Blue
      let fontColor = 'FF003366'; // Dark Blue

      if (item.severity === vscode.DiagnosticSeverity.Error) {
        fgColor = 'FFFFD2D2'; // Soft Red
        fontColor = 'FF990000'; // Dark Red
      } else if (item.severity === vscode.DiagnosticSeverity.Warning) {
        fgColor = 'FFFFEAA7'; // Soft Yellow
        fontColor = 'FF996600'; // Dark Gold/Brown
      }

      // Apply style to First cell (Nombre del Tipo Error)
      const typeCell = row.getCell('typeError');
      typeCell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: fontColor } };
      typeCell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: fgColor }
      };
      typeCell.alignment = { vertical: 'middle' };

      // Other cells alignment & font
      const progCell = row.getCell('program');
      progCell.font = { name: 'Calibri', size: 11 };
      progCell.alignment = { vertical: 'middle' };

      const lineCell = row.getCell('line');
      lineCell.font = { name: 'Calibri', size: 11 };
      lineCell.alignment = { horizontal: 'center', vertical: 'middle' };

      const descCell = row.getCell('description');
      descCell.font = { name: 'Calibri', size: 11 };
      descCell.alignment = { vertical: 'middle' };
    });

    const buffer = await workbook.xlsx.writeBuffer();
    await vscode.workspace.fs.writeFile(saveUri, Buffer.from(buffer as ArrayBuffer));

    vscode.window.showInformationMessage(`Reporte Excel (.xlsx) exportado exitosamente con ${items.length} problema(s):\n${saveUri.fsPath}`);
    return true;
  } catch (err: any) {
    vscode.window.showErrorMessage(`Error al guardar el archivo de Excel: ${err.message || err}`);
    return false;
  }
}

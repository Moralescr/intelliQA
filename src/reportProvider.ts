import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { DiagnosticItem, exportDiagnosticsToCSV, getAllDiagnostics } from './exporter';
import { FilterScope } from './projectFilter';

export class RpgReportProvider {
  private panel: vscode.WebviewPanel | undefined;

  async showReport(
    document: vscode.TextDocument | undefined,
    diagnostics: vscode.Diagnostic[],
    extensionPath: string,
    diagnosticCollection?: vscode.DiagnosticCollection,
    activeFilter?: FilterScope
  ): Promise<void> {
    if (this.panel) {
      this.panel.dispose();
    }

    const title = document
      ? `📋 Reporte RPG: ${path.basename(document.fileName)}`
      : `📋 Reporte Global de Problemas`;

    this.panel = vscode.window.createWebviewPanel(
      'intelliQAReport',
      title,
      vscode.ViewColumn.Beside,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.file(path.join(extensionPath, 'resources'))]
      }
    );

    const itemsToReport: DiagnosticItem[] = document
      ? diagnostics.flatMap(d => {
        const severityText =
          d.severity === vscode.DiagnosticSeverity.Error ? 'Error' :
            d.severity === vscode.DiagnosticSeverity.Warning ? 'Advertencia' :
              d.severity === vscode.DiagnosticSeverity.Information ? 'Información' : 'Sugerencia';

        const mainItem: DiagnosticItem = {
          uri: document.uri,
          fileName: path.basename(document.fileName),
          line: d.range.start.line + 1,
          column: d.range.start.character + 1,
          severityText,
          severity: d.severity,
          rule: String(d.code || 'REGLA'),
          message: d.message
        };

        return [mainItem];
      })
      : (diagnosticCollection ? getAllDiagnostics(diagnosticCollection) : []);

    const nonce = this.getNonce();
    try {
      this.panel.webview.html = await this.generateHtml(document, itemsToReport, nonce, extensionPath, activeFilter);
    } catch (err) {
      this.panel.webview.html = `<h3>Error al cargar el reporte: ${(err as Error).message}</h3>`;
    }

    this.panel.webview.onDidReceiveMessage(async (msg) => {
      if (msg.command === 'goToLine') {
        const line = Number(msg.line);
        const col = Number(msg.col || 0);
        const uriStr = msg.uri;
        if (!isNaN(line) && line >= 0 && !isNaN(col) && col >= 0) {
          try {
            const targetUri = uriStr ? vscode.Uri.parse(uriStr) : document?.uri;
            if (targetUri && ['file', 'member', 'untitled'].includes(targetUri.scheme)) {
              const doc = await vscode.workspace.openTextDocument(targetUri);
              const editor = await vscode.window.showTextDocument(doc);
              const pos = new vscode.Position(line, col);
              editor.selection = new vscode.Selection(pos, pos);
              editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
            }
          } catch (e) {
            console.error('Error al abrir ubicación en el reporte:', e);
          }
        }
      } else if (msg.command === 'exportExcel' || msg.command === 'exportCSV') {
        await exportDiagnosticsToCSV(itemsToReport);
      }
    });
  }

  async showGlobalReport(
    diagnosticCollection: vscode.DiagnosticCollection,
    extensionPath: string,
    activeFilter?: FilterScope
  ): Promise<void> {
    await this.showReport(undefined, [], extensionPath, diagnosticCollection, activeFilter);
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  private getNonce(): string {
    let text = '';
    const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    for (let i = 0; i < 32; i++) {
      text += possible.charAt(Math.floor(Math.random() * possible.length));
    }
    return text;
  }

  private async generateHtml(
    document: vscode.TextDocument | undefined,
    items: DiagnosticItem[],
    nonce: string,
    extensionPath: string,
    activeFilter?: FilterScope
  ): Promise<string> {
    const htmlPath = path.join(extensionPath, 'resources', 'webviews', 'report.html');
    let htmlContent = await fs.promises.readFile(htmlPath, 'utf8');

    let filterBanner = '';

    if (activeFilter && activeFilter.type !== 'ALL') {
      const projectLabel = activeFilter.label || activeFilter.projectId || [...activeFilter.tags].join(', ');
      const tagDisplay = activeFilter.projectId || [...activeFilter.tags][0] || projectLabel;

      filterBanner = `
        <div class="filter-banner">
          <div class="filter-banner-info">
            <div>
              <div style="font-size: 0.75rem; color: var(--text-dim); text-transform: uppercase; font-weight: 700; letter-spacing: 0.5px;">Filtro de Proyecto Aplicado</div>
              <div class="filter-banner-text">Mostrando únicamente problemas asociados a: <strong style="color: #fff;">${this.escapeHtml(projectLabel)}</strong></div>
            </div>
          </div>
          <div class="filter-banner-tag">${this.escapeHtml(tagDisplay)}</div>
        </div>`;
    }

    const fileName = document
      ? this.escapeHtml(path.basename(document.fileName))
      : `Todos los archivos en la pestaña Problemas (${items.length})`;

    const errors = items.filter(d => d.severity === vscode.DiagnosticSeverity.Error);
    const warnings = items.filter(d => d.severity === vscode.DiagnosticSeverity.Warning);
    const infos = items.filter(d => d.severity === vscode.DiagnosticSeverity.Information || d.severity === vscode.DiagnosticSeverity.Hint);

    const ruleGroups: Record<string, DiagnosticItem[]> = {};
    items.forEach(d => {
      const code = d.rule || 'OTHER';
      if (!ruleGroups[code]) ruleGroups[code] = [];
      ruleGroups[code].push(d);
    });

    const score = Math.max(0, 100 - (errors.length * 10) - (warnings.length * 3) - (infos.length * 1));
    const scoreClass = score >= 80 ? 'score-good' : score >= 60 ? 'score-warn' : 'score-bad';

    const showFileCol = !document || new Set(items.map(i => i.fileName)).size > 1;

    const diagnosticRows = items.map(d => {
      const icon = d.severity === vscode.DiagnosticSeverity.Error ? '🔴' :
        d.severity === vscode.DiagnosticSeverity.Warning ? '🟡' : '🔵';
      const line = d.line;
      const col = d.column;
      const fileTd = showFileCol ? `<td><strong>${this.escapeHtml(d.fileName)}</strong></td>` : '';

      return `
        <tr class="diag-row" data-severity="${d.severityText.toLowerCase()}" data-uri="${this.escapeHtml(d.uri.toString())}" data-line="${line - 1}" data-col="${col - 1}">
          <td>${icon} <span class="sev-${d.severityText.toLowerCase()}">${d.severityText}</span></td>
          ${fileTd}
          <td><code>${this.escapeHtml(d.rule)}</code></td>
          <td>Línea ${line}:${col}</td>
          <td class="msg-cell">${this.escapeHtml(d.message)}</td>
        </tr>`;
    }).join('');

    const tableHeader = showFileCol
      ? `<thead><tr><th>Tipo</th><th>Archivo</th><th>Regla</th><th>Ubicación</th><th>Descripción</th></tr></thead>`
      : `<thead><tr><th>Tipo</th><th>Regla</th><th>Ubicación</th><th>Descripción</th></tr></thead>`;

    const rulesSummary = Object.entries(ruleGroups).map(([rule, diags]) => {
      const count = diags.length;
      const sev = diags[0].severity;
      const color = sev === vscode.DiagnosticSeverity.Error ? '#f44336' :
        sev === vscode.DiagnosticSeverity.Warning ? '#f5a623' : '#2196F3';
      return `<div class="rule-chip" style="border-left: 3px solid ${color}">${this.escapeHtml(rule)} <span class="badge">${count}</span></div>`;
    }).join('');

    let problemsDetail = '';
    if (items.length === 0) {
      problemsDetail = '<div class="clean">✅ ¡Excelente! No se encontraron violaciones de estándares.</div>';
    } else {
      problemsDetail = `
        <div class="view-toggle-container">
          <div class="filter-bar">
            <button class="filter-btn active" data-filter="all">Todos (${items.length})</button>
            <button class="filter-btn" data-filter="error" style="border-bottom: 2px solid var(--error);">Errores (${errors.length})</button>
            <button class="filter-btn" data-filter="advertencia" style="border-bottom: 2px solid var(--warning);">Advertencias (${warnings.length})</button>
            <button class="filter-btn" data-filter="información" style="border-bottom: 2px solid var(--info);">Sugerencias (${infos.length})</button>
          </div>
        </div>

        <div id="list-view-container" style="display: block;">
          <table>
            ${tableHeader}
            <tbody>${diagnosticRows}</tbody>
          </table>
        </div>`;
    }

    htmlContent = htmlContent
      .replace(/\{\{nonce\}\}/g, nonce)
      .replace(/\{\{fileName\}\}/g, fileName)
      .replace(/\{\{filterBanner\}\}/g, filterBanner)
      .replace(/\{\{currentDate\}\}/g, new Date().toLocaleString('es-CR'))
      .replace(/\{\{scoreClass\}\}/g, scoreClass)
      .replace(/\{\{score\}\}/g, score.toString())
      .replace(/\{\{errorsCount\}\}/g, errors.length.toString())
      .replace(/\{\{warningsCount\}\}/g, warnings.length.toString())
      .replace(/\{\{infosCount\}\}/g, infos.length.toString())
      .replace(/\{\{rulesSummary\}\}/g, rulesSummary || '<span style="color: var(--text-dim)">Sin violaciones detectadas</span>')
      .replace(/\{\{problemsDetail\}\}/g, problemsDetail);

    return htmlContent;
  }
}

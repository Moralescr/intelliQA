import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';

export class RpgReportProvider {
  private panel: vscode.WebviewPanel | undefined;

  async showReport(document: vscode.TextDocument, diagnostics: vscode.Diagnostic[], extensionPath: string): Promise<void> {
    if (this.panel) {
      this.panel.dispose();
    }

    this.panel = vscode.window.createWebviewPanel(
      'intelliQAReport',
      `📋 Reporte RPG: ${path.basename(document.fileName)}`,
      vscode.ViewColumn.Beside,
      { enableScripts: true }
    );

    const nonce = this.getNonce();
    try {
      this.panel.webview.html = await this.generateHtml(document, diagnostics, nonce, extensionPath);
    } catch (err) {
      this.panel.webview.html = `<h3>Error al cargar el reporte: ${(err as Error).message}</h3>`;
    }

    this.panel.webview.onDidReceiveMessage((msg) => {
      if (msg.command === 'goToLine') {
        const line = Number(msg.line);
        const col = Number(msg.col || 0);
        if (!isNaN(line) && line >= 0 && !isNaN(col) && col >= 0) {
          const editor = vscode.window.activeTextEditor;
          if (editor) {
            const pos = new vscode.Position(line, col);
            editor.selection = new vscode.Selection(pos, pos);
            editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
            vscode.window.showTextDocument(editor.document);
          }
        }
      }
    });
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

  private async generateHtml(document: vscode.TextDocument, diagnostics: vscode.Diagnostic[], nonce: string, extensionPath: string): Promise<string> {
    const htmlPath = path.join(extensionPath, 'resources', 'webviews', 'report.html');
    let htmlContent = await fs.promises.readFile(htmlPath, 'utf8');

    const fileName = this.escapeHtml(path.basename(document.fileName));
    const errors = diagnostics.filter(d => d.severity === vscode.DiagnosticSeverity.Error);
    const warnings = diagnostics.filter(d => d.severity === vscode.DiagnosticSeverity.Warning);
    const infos = diagnostics.filter(d => d.severity === vscode.DiagnosticSeverity.Information);

    const ruleGroups: Record<string, vscode.Diagnostic[]> = {};
    diagnostics.forEach(d => {
      const code = String(d.code || 'OTHER');
      if (!ruleGroups[code]) ruleGroups[code] = [];
      ruleGroups[code].push(d);
    });

    const score = Math.max(0, 100 - (errors.length * 10) - (warnings.length * 3) - (infos.length * 1));
    const scoreColor = score >= 80 ? '#00c48c' : score >= 60 ? '#f5a623' : '#f44336';

    const diagnosticRows = diagnostics.map(d => {
      const icon = d.severity === vscode.DiagnosticSeverity.Error ? '🔴' :
        d.severity === vscode.DiagnosticSeverity.Warning ? '🟡' : '🔵';
      const severityText = d.severity === vscode.DiagnosticSeverity.Error ? 'Error' :
        d.severity === vscode.DiagnosticSeverity.Warning ? 'Advertencia' : 'Información';
      const line = d.range.start.line + 1;
      const col = d.range.start.character + 1;

      return `
        <tr class="diag-row" data-severity="${severityText.toLowerCase()}" data-line="${d.range.start.line}" data-col="${d.range.start.character}">
          <td>${icon} <span class="sev-${severityText.toLowerCase()}">${severityText}</span></td>
          <td><code>${this.escapeHtml(String(d.code))}</code></td>
          <td>Línea ${line}:${col}</td>
          <td class="msg-cell">${this.escapeHtml(d.message)}</td>
        </tr>`;
    }).join('');

    const rulesSummary = Object.entries(ruleGroups).map(([rule, diags]) => {
      const count = diags.length;
      const sev = diags[0].severity;
      const color = sev === vscode.DiagnosticSeverity.Error ? '#f44336' :
        sev === vscode.DiagnosticSeverity.Warning ? '#f5a623' : '#2196F3';
      return `<div class="rule-chip" style="border-left: 3px solid ${color}">${this.escapeHtml(rule)} <span class="badge">${count}</span></div>`;
    }).join('');

    const groupedHtml = Object.entries(ruleGroups).map(([rule, diags]) => {
      const count = diags.length;
      const firstDiag = diags[0];
      const icon = firstDiag.severity === vscode.DiagnosticSeverity.Error ? '🔴' :
        firstDiag.severity === vscode.DiagnosticSeverity.Warning ? '🟡' : '🔵';
      const severityText = firstDiag.severity === vscode.DiagnosticSeverity.Error ? 'Error' :
        firstDiag.severity === vscode.DiagnosticSeverity.Warning ? 'Advertencia' : 'Información';
      const severityClass = severityText.toLowerCase();

      const occurrencesRows = diags.map(d => {
        const line = d.range.start.line + 1;
        const col = d.range.start.character + 1;
        return `
          <tr class="diag-subrow" data-line="${d.range.start.line}" data-col="${d.range.start.character}">
            <td style="padding-left: 20px;">Línea ${line}:${col}</td>
            <td class="msg-cell">${this.escapeHtml(d.message)}</td>
          </tr>`;
      }).join('');

      return `
        <div class="rule-group" data-severity="${severityClass}">
          <div class="rule-header" onclick="toggleRuleGroup(this)">
            <span class="rule-title">${icon} <strong>${this.escapeHtml(rule)}</strong> - ${severityText}</span>
            <span class="rule-count">${count} ocurrencia${count > 1 ? 's' : ''} <span class="arrow">▼</span></span>
          </div>
          <div class="rule-body" style="display: none;">
            <table class="subtable">
              <thead><tr><th style="width: 120px; padding-left: 20px;">Ubicación</th><th>Descripción específica</th></tr></thead>
              <tbody>${occurrencesRows}</tbody>
            </table>
          </div>
        </div>`;
    }).join('');

    let problemsDetail = '';
    if (diagnostics.length === 0) {
      problemsDetail = '<div class="clean">✅ ¡Excelente! No se encontraron violaciones de estándares.</div>';
    } else {
      problemsDetail = `
        <div class="view-toggle-container">
          <div class="filter-bar">
            <button class="filter-btn active" data-filter="all">Todos (${diagnostics.length})</button>
            <button class="filter-btn" data-filter="error" style="border-bottom: 2px solid var(--error);">Errores (${errors.length})</button>
            <button class="filter-btn" data-filter="advertencia" style="border-bottom: 2px solid var(--warning);">Advertencias (${warnings.length})</button>
            <button class="filter-btn" data-filter="información" style="border-bottom: 2px solid var(--info);">Sugerencias (${infos.length})</button>
          </div>
          <div class="view-options">
            <button class="view-btn active" id="view-list">📋 Lista</button>
            <button class="view-btn" id="view-grouped">🗂️ Agrupado por Regla</button>
          </div>
        </div>

        <!-- List View Container -->
        <div id="list-view-container" style="display: block;">
          <table>
            <thead><tr><th>Tipo</th><th>Regla</th><th>Ubicación</th><th>Descripción</th></tr></thead>
            <tbody>${diagnosticRows}</tbody>
          </table>
        </div>

        <!-- Grouped View Container -->
        <div id="grouped-view-container" style="display: none;">
          ${groupedHtml}
        </div>`;
    }

    htmlContent = htmlContent
      .replace(/\{\{nonce\}\}/g, nonce)
      .replace(/\{\{fileName\}\}/g, fileName)
      .replace(/\{\{currentDate\}\}/g, new Date().toLocaleString('es-CR'))
      .replace(/\{\{scoreColor\}\}/g, scoreColor)
      .replace(/\{\{score\}\}/g, score.toString())
      .replace(/\{\{errorsCount\}\}/g, errors.length.toString())
      .replace(/\{\{warningsCount\}\}/g, warnings.length.toString())
      .replace(/\{\{infosCount\}\}/g, infos.length.toString())
      .replace(/\{\{rulesSummary\}\}/g, rulesSummary || '<span style="color: var(--text-dim)">Sin violaciones detectadas</span>')
      .replace(/\{\{problemsDetail\}\}/g, problemsDetail);

    return htmlContent;
  }
}

import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { DiagnosticItem, exportDiagnosticsToCSV, getAllDiagnostics } from './exporter';
import { FilterScope } from './projectFilter';

export type IssueStatus = 'ACTIVE' | 'REVIEWED' | 'RESOLVED';

export interface ReportItem extends DiagnosticItem {
  status: IssueStatus;
  key: string;
  scopeKey: string;
}

export class RpgReportProvider {
  private panel: vscode.WebviewPanel | undefined;
  private sessionHistory = new Map<string, ReportItem>();

  private getDiagnosticKey(item: DiagnosticItem): string {
    return `${item.uri.toString()}::${item.rule}::${item.message}`;
  }

  clearSessionHistory(): void {
    this.sessionHistory.clear();
  }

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

    const filterTag = activeFilter ? `${activeFilter.type}::${activeFilter.projectId || activeFilter.label || ''}` : 'ALL';
    const scopeKey = document ? `${document.uri.toString()}::${filterTag}` : `__global__::${filterTag}`;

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

    const currentActiveItems: DiagnosticItem[] = document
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

    // 1. Sync current active items with session history under this exact scopeKey
    const activeKeys = new Set<string>();
    for (const item of currentActiveItems) {
      const itemKey = `${scopeKey}::${this.getDiagnosticKey(item)}`;
      activeKeys.add(itemKey);

      if (this.sessionHistory.has(itemKey)) {
        const existing = this.sessionHistory.get(itemKey)!;
        existing.line = item.line;
        existing.column = item.column;
        if (existing.status === 'RESOLVED') {
          existing.status = 'ACTIVE';
          existing.statusText = 'Sin iniciar';
        }
      } else {
        this.sessionHistory.set(itemKey, {
          ...item,
          status: 'ACTIVE',
          statusText: 'Sin iniciar',
          key: itemKey,
          scopeKey
        });
      }
    }

    // 2. Mark items in history that no longer appear in active diagnostics as RESOLVED (Fixed in code) strictly for this scope
    for (const [key, item] of this.sessionHistory.entries()) {
      if (item.scopeKey === scopeKey && !activeKeys.has(key)) {
        item.status = 'RESOLVED';
        item.statusText = 'Corregido';
      }
    }

    // 3. Gather all items in scope for this report
    const itemsToReport: ReportItem[] = Array.from(this.sessionHistory.values()).filter(item => item.scopeKey === scopeKey);

    // Sort by filename then line number
    itemsToReport.sort((a, b) => {
      if (a.fileName !== b.fileName) {
        return a.fileName.localeCompare(b.fileName);
      }
      return a.line - b.line;
    });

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
        const diagMessage = msg.message || '';
        const diagRule = msg.rule || '';
        if (!isNaN(line) && line >= 0 && !isNaN(col) && col >= 0) {
          try {
            const targetUri = uriStr ? vscode.Uri.parse(uriStr) : document?.uri;
            if (targetUri && ['file', 'member', 'untitled'].includes(targetUri.scheme)) {
              // Reuse an already-visible editor if available
              let editor = vscode.window.visibleTextEditors.find(
                e => e.document.uri.toString() === targetUri.toString()
              );
              if (!editor) {
                const doc = await vscode.workspace.openTextDocument(targetUri);
                editor = await vscode.window.showTextDocument(doc, {
                  viewColumn: vscode.ViewColumn.One,
                  preserveFocus: false,
                  preview: false
                });
              } else {
                // Bring the existing editor into focus
                await vscode.window.showTextDocument(editor.document, {
                  viewColumn: editor.viewColumn,
                  preserveFocus: false,
                  preview: false
                });
              }

              // Smart position validation: verify the diagnostic still exists at the reported line
              let targetLine = line;
              if (diagMessage && editor.document.lineCount > 0) {
                const currentLineText = targetLine < editor.document.lineCount
                  ? editor.document.lineAt(targetLine).text
                  : '';

                // Check if the current diagnostics still have a match at the original position
                const currentDiags = vscode.languages.getDiagnostics(targetUri);
                const exactMatch = currentDiags.find(d =>
                  d.range.start.line === targetLine &&
                  d.message === diagMessage &&
                  String(d.code || '') === diagRule
                );

                if (!exactMatch) {
                  // Search in nearby lines (±20) for the same diagnostic
                  const searchRadius = 20;
                  const startSearch = Math.max(0, targetLine - searchRadius);
                  const endSearch = Math.min(editor.document.lineCount - 1, targetLine + searchRadius);

                  const nearbyMatch = currentDiags.find(d =>
                    d.range.start.line >= startSearch &&
                    d.range.start.line <= endSearch &&
                    d.message === diagMessage &&
                    String(d.code || '') === diagRule
                  );

                  if (nearbyMatch) {
                    targetLine = nearbyMatch.range.start.line;
                  }
                }
              }

              const pos = new vscode.Position(targetLine, col);
              editor.selection = new vscode.Selection(pos, pos);
              editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
            }
          } catch (e) {
            console.error('Error al abrir ubicación en el reporte:', e);
          }
        }
      } else if (msg.command === 'toggleReview') {
        if (msg.key && this.sessionHistory.has(msg.key)) {
          const item = this.sessionHistory.get(msg.key)!;
          if (item.status !== 'RESOLVED') {
            item.status = msg.reviewed ? 'REVIEWED' : 'ACTIVE';
            item.statusText = msg.reviewed ? 'Revisado' : 'Sin iniciar';
          }
        }
      } else if (msg.command === 'resetReviews') {
        for (const item of itemsToReport) {
          if (item.status === 'REVIEWED') {
            item.status = 'ACTIVE';
            item.statusText = 'Sin iniciar';
          }
        }
      } else if (msg.command === 'clearHistory') {
        this.clearSessionHistory();
        if (this.panel) {
          this.showReport(document, diagnostics, extensionPath, diagnosticCollection, activeFilter);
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
    items: ReportItem[],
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

    const errors = items.filter(d => d.severity === vscode.DiagnosticSeverity.Error && d.status !== 'RESOLVED');
    const warnings = items.filter(d => d.severity === vscode.DiagnosticSeverity.Warning && d.status !== 'RESOLVED');
    const infos = items.filter(d => (d.severity === vscode.DiagnosticSeverity.Information || d.severity === vscode.DiagnosticSeverity.Hint) && d.status !== 'RESOLVED');

    const ruleGroups: Record<string, ReportItem[]> = {};
    items.forEach(d => {
      const code = d.rule || 'OTHER';
      if (!ruleGroups[code]) ruleGroups[code] = [];
      ruleGroups[code].push(d);
    });

    const score = Math.max(0, 100 - (errors.length * 10) - (warnings.length * 3) - (infos.length * 1));
    const scoreClass = score >= 80 ? 'score-good' : score >= 60 ? 'score-warn' : 'score-bad';

    const showFileCol = !document || new Set(items.map(i => i.fileName)).size > 1;

    let resolvedCount = 0;
    let reviewedCount = 0;

    const diagnosticRows = items.map(d => {
      const isResolved = d.status === 'RESOLVED';
      const isReviewed = d.status === 'REVIEWED';
      if (isResolved) resolvedCount++;
      if (isReviewed) reviewedCount++;

      const isChecked = isResolved || isReviewed;

      let statusBadge = '';
      if (isResolved) {
        statusBadge = '<span class="status-pill pill-resolved">✅ Corregido</span>';
      } else if (isReviewed) {
        statusBadge = '<span class="status-pill pill-reviewed">☑️ Revisado</span>';
      } else {
        statusBadge = '<span class="status-pill pill-pending">🔴 Pendiente</span>';
      }

      const icon = d.severity === vscode.DiagnosticSeverity.Error ? '🔴' :
        d.severity === vscode.DiagnosticSeverity.Warning ? '🟡' : '🔵';
      const line = d.line;
      const col = d.column;
      const fileTd = showFileCol ? `<td><strong>${this.escapeHtml(d.fileName)}</strong></td>` : '';
      const key = d.key || this.getDiagnosticKey(d);

      return `
        <tr class="diag-row ${isResolved ? 'is-resolved' : ''} ${isChecked ? 'is-reviewed' : ''}" data-severity="${d.severityText.toLowerCase()}" data-status="${d.status.toLowerCase()}" data-reviewed="${isChecked ? 'true' : 'false'}" data-uri="${this.escapeHtml(d.uri.toString())}" data-line="${line - 1}" data-col="${col - 1}" data-message="${this.escapeHtml(d.message)}" data-rule="${this.escapeHtml(d.rule)}">
          <td class="chk-cell"><input type="checkbox" class="review-chk" data-key="${this.escapeHtml(key)}" ${isChecked ? 'checked' : ''} ${isResolved ? 'disabled' : ''} title="${isResolved ? 'Corregido en el código fuente' : 'Marcar como revisado'}" /></td>
          <td>${icon} <span class="sev-${d.severityText.toLowerCase()}">${d.severityText}</span></td>
          <td>${statusBadge}</td>
          ${fileTd}
          <td><code>${this.escapeHtml(d.rule)}</code></td>
          <td>Línea ${line}:${col}</td>
          <td class="msg-cell">${this.escapeHtml(d.message)}</td>
        </tr>`;
    }).join('');

    const tableHeader = showFileCol
      ? `<thead><tr><th style="width: 38px; text-align: center;">✓</th><th>Tipo</th><th>Estado</th><th>Archivo</th><th>Regla</th><th>Ubicación</th><th>Descripción</th></tr></thead>`
      : `<thead><tr><th style="width: 38px; text-align: center;">✓</th><th>Tipo</th><th>Estado</th><th>Regla</th><th>Ubicación</th><th>Descripción</th></tr></thead>`;

    const rulesSummary = Object.entries(ruleGroups).map(([rule, diags]) => {
      const count = diags.length;
      const sev = diags[0].severity;
      const color = sev === vscode.DiagnosticSeverity.Error ? '#f44336' :
        sev === vscode.DiagnosticSeverity.Warning ? '#f5a623' : '#2196F3';
      return `<div class="rule-chip" style="border-left: 3px solid ${color}">${this.escapeHtml(rule)} <span class="badge">${count}</span></div>`;
    }).join('');

    const totalCount = items.length;
    const totalDone = resolvedCount + reviewedCount;
    const donePercent = totalCount > 0 ? Math.round((totalDone / totalCount) * 100) : 100;
    const pendingCount = totalCount - totalDone;

    let reviewProgress = '';
    if (totalCount > 0) {
      reviewProgress = `
        <div class="review-progress-card">
          <div class="review-progress-header">
            <div class="review-progress-title">
              <span>Progreso de Sesión: <strong id="reviewed-count-text">${totalDone} de ${totalCount} atendidos (${donePercent}%)</strong></span>
              <span class="progress-details" id="progress-subtext">(<strong style="color: var(--success);">${resolvedCount} corregidos en código</strong>, <strong>${pendingCount} pendientes</strong>)</span>
            </div>
            <div class="progress-actions">
              <button class="small-action-btn" id="btn-reset-reviews" title="Desmarcar revisiones manuales">Desmarcar checks</button>
              <button class="small-action-btn" id="btn-clear-history" title="Reiniciar sesión y borrar historial de corregidos">Reiniciar sesión</button>
            </div>
          </div>
          <div class="progress-bar-bg">
            <div class="progress-bar-fill" id="progress-fill" style="width: ${donePercent}%;"></div>
          </div>
        </div>`;
    }

    let problemsDetail = '';
    if (items.length === 0) {
      problemsDetail = '<div class="clean">¡Excelente! No se encontraron violaciones de estándares.</div>';
    } else {
      problemsDetail = `
        ${reviewProgress}
        <div class="view-toggle-container">
          <div class="filter-bar">
            <button class="filter-btn active" data-filter="all">Todos (${items.length})</button>
            <button class="filter-btn" data-filter="error" style="border-bottom: 2px solid var(--error);">Errores (${errors.length})</button>
            <button class="filter-btn" data-filter="advertencia" style="border-bottom: 2px solid var(--warning);">Advertencias (${warnings.length})</button>
            <button class="filter-btn" data-filter="información" style="border-bottom: 2px solid var(--info);">Sugerencias (${infos.length})</button>
          </div>
          <div class="review-filter-bar">
            <span class="review-filter-label">Estado:</span>
            <button class="filter-btn review-btn active" data-review="all">Todos (${totalCount})</button>
            <button class="filter-btn review-btn" data-review="pending">Pendientes (${pendingCount})</button>
            <button class="filter-btn review-btn" data-review="resolved">Corregidos (${resolvedCount})</button>
            <button class="filter-btn review-btn" data-review="reviewed">Revisados (${reviewedCount})</button>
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

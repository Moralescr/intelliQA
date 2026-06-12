import * as vscode from 'vscode';
import * as path from 'path';

export class RpgReportProvider {
  private panel: vscode.WebviewPanel | undefined;

  showReport(document: vscode.TextDocument, diagnostics: vscode.Diagnostic[]): void {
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
    this.panel.webview.html = this.generateHtml(document, diagnostics, nonce);

    this.panel.webview.onDidReceiveMessage((msg) => {
      if (msg.command === 'goToLine') {
        const editor = vscode.window.activeTextEditor;
        if (editor) {
          const pos = new vscode.Position(msg.line, msg.col || 0);
          editor.selection = new vscode.Selection(pos, pos);
          editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
          vscode.window.showTextDocument(editor.document);
        }
      }
    });
  }

  private getNonce(): string {
    let text = '';
    const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    for (let i = 0; i < 32; i++) {
      text += possible.charAt(Math.floor(Math.random() * possible.length));
    }
    return text;
  }

  private generateHtml(document: vscode.TextDocument, diagnostics: vscode.Diagnostic[], nonce: string): string {
    const fileName = path.basename(document.fileName);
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
        <tr class="diag-row" onclick="goTo(${d.range.start.line}, ${d.range.start.character})">
          <td>${icon} <span class="sev-${severityText.toLowerCase()}">${severityText}</span></td>
          <td><code>${d.code}</code></td>
          <td>Línea ${line}:${col}</td>
          <td class="msg-cell">${d.message}</td>
        </tr>`;
    }).join('');

    const rulesSummary = Object.entries(ruleGroups).map(([rule, diags]) => {
      const count = diags.length;
      const sev = diags[0].severity;
      const color = sev === vscode.DiagnosticSeverity.Error ? '#f44336' :
        sev === vscode.DiagnosticSeverity.Warning ? '#f5a623' : '#2196F3';
      return `<div class="rule-chip" style="border-left: 3px solid ${color}">${rule} <span class="badge">${count}</span></div>`;
    }).join('');

    return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Reporte RPG Linter</title>
<style>
  :root {
    --bg: #1e1e2e;
    --surface: #2a2a3e;
    --surface2: #313145;
    --accent: #7c6af7;
    --text: #cdd6f4;
    --text-dim: #6c7086;
    --error: #f38ba8;
    --warning: #fab387;
    --info: #89b4fa;
    --success: #a6e3a1;
    --border: #45475a;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Segoe UI', system-ui, sans-serif; background: var(--bg); color: var(--text); padding: 20px; }
  h1 { font-size: 1.4rem; color: var(--accent); margin-bottom: 4px; }
  .subtitle { color: var(--text-dim); font-size: 0.85rem; margin-bottom: 20px; }
  .stats-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 20px; }
  .stat-card { background: var(--surface); border-radius: 10px; padding: 16px; text-align: center; border: 1px solid var(--border); }
  .stat-num { font-size: 2rem; font-weight: 700; }
  .stat-label { font-size: 0.75rem; color: var(--text-dim); margin-top: 4px; }
  .score { font-size: 2.5rem; font-weight: 800; }
  .section { background: var(--surface); border-radius: 10px; padding: 16px; margin-bottom: 16px; border: 1px solid var(--border); }
  .section h2 { font-size: 1rem; margin-bottom: 12px; color: var(--accent); display: flex; align-items: center; gap: 8px; }
  table { width: 100%; border-collapse: collapse; font-size: 0.82rem; }
  th { text-align: left; padding: 8px 10px; color: var(--text-dim); border-bottom: 1px solid var(--border); font-weight: 500; }
  .diag-row { cursor: pointer; transition: background 0.15s; }
  .diag-row:hover { background: var(--surface2); }
  td { padding: 8px 10px; border-bottom: 1px solid var(--border); vertical-align: top; }
  code { background: var(--surface2); padding: 2px 6px; border-radius: 4px; font-family: 'Cascadia Code', monospace; font-size: 0.8rem; color: var(--accent); }
  .sev-error { color: var(--error); font-weight: 600; }
  .sev-advertencia { color: var(--warning); font-weight: 600; }
  .sev-información { color: var(--info); }
  .msg-cell { line-height: 1.4; }
  .rules-grid { display: flex; flex-wrap: wrap; gap: 8px; }
  .rule-chip { background: var(--surface2); padding: 6px 12px; border-radius: 6px; font-size: 0.8rem; display: flex; align-items: center; gap: 8px; }
  .badge { background: var(--accent); color: white; padding: 1px 7px; border-radius: 999px; font-size: 0.75rem; font-weight: 700; }
  .empty { text-align: center; color: var(--text-dim); padding: 30px; }
  .clean { color: var(--success); font-size: 1.1rem; text-align: center; padding: 20px; }
</style>
</head>
<body>
<h1>📋 Reporte de Estándares RPG</h1>
<p class="subtitle">Archivo: <strong>${fileName}</strong> · Generado: ${new Date().toLocaleString('es-CR')}</p>

<div class="stats-grid">
  <div class="stat-card">
    <div class="score" style="color: ${scoreColor}">${score}</div>
    <div class="stat-label">Puntuación de calidad</div>
  </div>
  <div class="stat-card">
    <div class="stat-num" style="color: var(--error)">${errors.length}</div>
    <div class="stat-label">🔴 Errores</div>
  </div>
  <div class="stat-card">
    <div class="stat-num" style="color: var(--warning)">${warnings.length}</div>
    <div class="stat-label">🟡 Advertencias</div>
  </div>
  <div class="stat-card">
    <div class="stat-num" style="color: var(--info)">${infos.length}</div>
    <div class="stat-label">🔵 Sugerencias</div>
  </div>
</div>

<div class="section">
  <h2>📌 Reglas activadas</h2>
  <div class="rules-grid">${rulesSummary || '<span style="color: var(--text-dim)">Sin violaciones detectadas</span>'}</div>
</div>

<div class="section">
  <h2>🔍 Detalle de problemas</h2>
  ${diagnostics.length === 0
        ? '<div class="clean">✅ ¡Excelente! No se encontraron violaciones de estándares.</div>'
        : `<table>
    <thead><tr><th>Tipo</th><th>Regla</th><th>Ubicación</th><th>Descripción</th></tr></thead>
    <tbody>${diagnosticRows}</tbody>
  </table>`}
</div>

<script nonce="${nonce}">
const vscode = acquireVsCodeApi();
function goTo(line, col) {
  vscode.postMessage({ command: 'goToLine', line, col });
}
</script>
</body>
</html>`;
  }
}

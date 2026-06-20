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

  private generateHtml(document: vscode.TextDocument, diagnostics: vscode.Diagnostic[], nonce: string): string {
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
  
  /* View Toggle & Filter styles */
  .view-toggle-container {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 16px;
    border-bottom: 1px solid var(--border);
    padding-bottom: 8px;
    flex-wrap: wrap;
    gap: 12px;
  }
  .filter-bar {
    display: flex;
    gap: 8px;
  }
  .filter-btn {
    background: transparent;
    border: none;
    color: var(--text-dim);
    padding: 6px 12px;
    font-size: 0.8rem;
    font-weight: 500;
    cursor: pointer;
    border-radius: 4px;
    transition: all 0.2s;
    outline: none;
  }
  .filter-btn:hover {
    color: var(--text);
    background: var(--surface2);
  }
  .filter-btn.active {
    color: var(--text);
    background: var(--surface2);
    font-weight: 600;
  }
  .view-options {
    display: flex;
    gap: 4px;
    background: var(--surface2);
    padding: 3px;
    border-radius: 6px;
    border: 1px solid var(--border);
  }
  .view-btn {
    background: transparent;
    border: none;
    color: var(--text-dim);
    padding: 6px 12px;
    font-size: 0.8rem;
    font-weight: 500;
    cursor: pointer;
    border-radius: 4px;
    transition: all 0.15s;
    outline: none;
  }
  .view-btn.active {
    background: var(--accent);
    color: white;
    font-weight: 600;
  }
  
  /* Grouped Accordion styles */
  .rule-group {
    background: var(--surface2);
    border: 1px solid var(--border);
    border-radius: 8px;
    margin-bottom: 10px;
    overflow: hidden;
  }
  .rule-header {
    padding: 12px 16px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    cursor: pointer;
    user-select: none;
    transition: background 0.15s;
  }
  .rule-header:hover {
    background: var(--surface);
  }
  .rule-title {
    font-size: 0.85rem;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .rule-count {
    font-size: 0.75rem;
    color: var(--text-dim);
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .arrow {
    display: inline-block;
    transition: transform 0.2s;
  }
  .rule-group.expanded .arrow {
    transform: rotate(180deg);
  }
  .rule-body {
    border-top: 1px solid var(--border);
    background: var(--surface);
  }
  .subtable {
    width: 100%;
    border-collapse: collapse;
  }
  .diag-subrow {
    cursor: pointer;
    transition: background 0.15s;
  }
  .diag-subrow:hover {
    background: var(--surface2);
  }
  .diag-subrow td {
    padding: 8px 10px;
    border-bottom: 1px solid var(--border);
    vertical-align: top;
  }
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
        : `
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
        </div>
        `}
</div>

<script nonce="${nonce}">
const vscode = acquireVsCodeApi();

// Toggle rule group body
window.toggleRuleGroup = function(header) {
  const group = header.parentElement;
  const body = group.querySelector('.rule-body');
  const isExpanded = group.classList.toggle('expanded');
  body.style.display = isExpanded ? 'block' : 'none';
};

// Setup navigation event listeners on rows
document.querySelectorAll('.diag-row').forEach(row => {
  row.addEventListener('click', () => {
    const line = parseInt(row.getAttribute('data-line') || '0', 10);
    const col = parseInt(row.getAttribute('data-col') || '0', 10);
    vscode.postMessage({ command: 'goToLine', line, col });
  });
});

// Setup navigation event listeners on sub-rows (Grouped View)
document.querySelectorAll('.diag-subrow').forEach(row => {
  row.addEventListener('click', () => {
    const line = parseInt(row.getAttribute('data-line') || '0', 10);
    const col = parseInt(row.getAttribute('data-col') || '0', 10);
    vscode.postMessage({ command: 'goToLine', line, col });
  });
});

// View switching and filtering logic
let currentView = 'list';
let currentSeverityFilter = 'all';

const btnList = document.getElementById('view-list');
const btnGrouped = document.getElementById('view-grouped');
const listContainer = document.getElementById('list-view-container');
const groupedContainer = document.getElementById('grouped-view-container');

if (btnList && btnGrouped) {
  btnList.addEventListener('click', () => {
    currentView = 'list';
    btnList.classList.add('active');
    btnGrouped.classList.remove('active');
    listContainer.style.display = 'block';
    groupedContainer.style.display = 'none';
    applyFilters();
  });

  btnGrouped.addEventListener('click', () => {
    currentView = 'grouped';
    btnGrouped.classList.add('active');
    btnList.classList.remove('active');
    listContainer.style.display = 'none';
    groupedContainer.style.display = 'block';
    applyFilters();
  });
}

// Setup click event listeners on filter buttons
document.querySelectorAll('.filter-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    currentSeverityFilter = btn.getAttribute('data-filter') || 'all';
    
    const buttons = document.querySelectorAll('.filter-btn');
    buttons.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    
    applyFilters();
  });
});

function applyFilters() {
  let visibleListCount = 0;
  let visibleGroupedCount = 0;

  // 1. Filter list rows
  const rows = document.querySelectorAll('.diag-row');
  rows.forEach(row => {
    const rowSeverity = row.getAttribute('data-severity');
    if (currentSeverityFilter === 'all' || rowSeverity === currentSeverityFilter) {
      row.style.display = '';
      visibleListCount++;
    } else {
      row.style.display = 'none';
    }
  });

  // 2. Filter grouped cards
  const groups = document.querySelectorAll('.rule-group');
  groups.forEach(group => {
    const groupSeverity = group.getAttribute('data-severity');
    if (currentSeverityFilter === 'all' || groupSeverity === currentSeverityFilter) {
      group.style.display = '';
      visibleGroupedCount++;
    } else {
      group.style.display = 'none';
    }
  });

  // 3. Show empty messages if needed
  updateEmptyMessages(visibleListCount, visibleGroupedCount);
}

function updateEmptyMessages(visibleList, visibleGrouped) {
  const emptyListMessage = document.getElementById('empty-list-message');
  if (visibleList === 0) {
    if (!emptyListMessage) {
      const tbody = document.querySelector('#list-view-container tbody');
      if (tbody) {
        const tr = document.createElement('tr');
        tr.id = 'empty-list-message';
        tr.innerHTML = \`<td colspan="4" class="empty">No hay problemas que coincidan con este filtro.</td>\`;
        tbody.appendChild(tr);
      }
    }
  } else {
    if (emptyListMessage) emptyListMessage.remove();
  }

  const emptyGroupedMessage = document.getElementById('empty-grouped-message');
  if (visibleGrouped === 0) {
    if (!emptyGroupedMessage) {
      const container = document.getElementById('grouped-view-container');
      if (container) {
        const div = document.createElement('div');
        div.id = 'empty-grouped-message';
        div.className = 'empty';
        div.innerText = 'No hay problemas que coincidan con este filtro.';
        container.appendChild(div);
      }
    }
  } else {
    if (emptyGroupedMessage) emptyGroupedMessage.remove();
  }
}
</script>
</body>
</html>`;
  }
}

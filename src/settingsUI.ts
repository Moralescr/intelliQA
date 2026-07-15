import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';

const RULES = [
  { id: 'requireFree', label: 'Requerir formato FREE' },
  { id: 'namingConvention', label: 'Convenciones de nombres' },
  { id: 'deprecatedOpcodes', label: 'Opcodes obsoletos' },
  { id: 'magicNumbers', label: 'Números mágicos' },
  { id: 'copyLibrary', label: 'Librerías en /copy' },
  { id: 'copyrightComment', label: 'Aviso de copyright en comentarios' },
  { id: 'sqlInjection', label: 'Prevención de inyección SQL' },
  { id: 'nullableFields', label: 'Campos ALWNULL sin indicadores' },
  { id: 'indicatorLiteral', label: 'Literales en indicadores' },
  { id: 'ctlOptAz', label: 'Parámetros CTL-OPT' },
  { id: 'fileUsage', label: 'Uso de archivos (USAGE)' },
  { id: 'unusedDefinitions', label: 'Definiciones sin usar' },
  { id: 'selectAsterisk', label: 'Uso de SELECT *' },
  { id: 'bifAssignment', label: 'Asignación de %FOUND/%EOF/%EQUAL' },
  { id: 'unusedSubroutines', label: 'Subrutinas sin usar' },
  { id: 'noKds', label: 'Uso de %KDS en búsquedas' },
  { id: 'requireInz', label: 'Inicialización con INZ' }
];

export async function showSettingsUI(context: vscode.ExtensionContext) {
  const panel = vscode.window.createWebviewPanel(
    'intelliQASettings',
    'Configuración IntelliQA',
    vscode.ViewColumn.One,
    { enableScripts: true, retainContextWhenHidden: true }
  );

  try {
    const htmlPath = path.join(context.extensionPath, 'resources', 'webviews', 'settings.html');
    let htmlContent = await fs.promises.readFile(htmlPath, 'utf8');

    const config = vscode.workspace.getConfiguration('intelliQA');
    const nonce = Array.from({ length: 32 }, () =>
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 62)]
    ).join('');

    const cards = RULES.map(rule => {
      const checked = config.get<boolean>(`rules.${rule.id}`, true) ? 'checked' : '';
      const severity = config.get<string>(`severity.${rule.id}`, 'warning');

      return `
      <div class="rule-card">
        <div class="rule-header">
          <label class="switch-container">
            <input type="checkbox" id="${rule.id}-enable" ${checked} />
            <span class="slider"></span>
          </label>
          <span class="rule-label">${rule.label}</span>
        </div>
        <div class="rule-severity">
          <label for="${rule.id}-severity">Severidad</label>
          <select id="${rule.id}-severity" class="severity-select">
            <option value="error" ${severity === 'error' ? 'selected' : ''}>Error</option>
            <option value="warning" ${severity === 'warning' ? 'selected' : ''}>Warning</option>
            <option value="information" ${severity === 'information' ? 'selected' : ''}>Info</option>
            <option value="hint" ${severity === 'hint' ? 'selected' : ''}>Hint</option>
          </select>
        </div>
      </div>`;
    }).join('');

    htmlContent = htmlContent
      .replace(/\{\{nonce\}\}/g, nonce)
      .replace('{{cards}}', cards);

    panel.webview.html = htmlContent;
  } catch (err) {
    vscode.window.showErrorMessage(`Error al cargar la interfaz de configuración: ${(err as Error).message}`);
  }

  panel.webview.onDidReceiveMessage(
    async message => {
      if (message.command !== 'saveConfig') { return; }

      try {
        const { rules: rulesData, severities: severitiesData } = message.data;
        const config = vscode.workspace.getConfiguration('intelliQA');

        const validRuleIds = new Set(RULES.map(r => r.id));

        for (const key of Object.keys(rulesData)) {
          if (validRuleIds.has(key)) {
            await config.update(`rules.${key}`, !!rulesData[key], vscode.ConfigurationTarget.Global);
          }
        }
        for (const key of Object.keys(severitiesData)) {
          if (validRuleIds.has(key)) {
            const severityVal = severitiesData[key];
            if (['error', 'warning', 'information', 'hint'].includes(severityVal)) {
              await config.update(`severity.${key}`, severityVal, vscode.ConfigurationTarget.Global);
            }
          }
        }

        vscode.window.showInformationMessage('Configuración de IntelliQA guardada exitosamente.');
      } catch {
        vscode.window.showErrorMessage('Error al guardar la configuración.');
      }
    },
    undefined,
    context.subscriptions
  );
}

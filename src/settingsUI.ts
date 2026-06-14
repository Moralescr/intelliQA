import * as vscode from 'vscode';

export function showSettingsUI(context: vscode.ExtensionContext) {
  const panel = vscode.window.createWebviewPanel(
    'intelliQASettings',
    'Configuración IntelliQA',
    vscode.ViewColumn.One,
    {
      enableScripts: true,
      retainContextWhenHidden: true
    }
  );

  const rules = [
    { id: 'requireFree', label: 'Requerir formato FREE' },
    { id: 'namingConvention', label: 'Convenciones de nombres' },
    { id: 'deprecatedOpcodes', label: 'Opcodes obsoletos' },
    { id: 'magicNumbers', label: 'Números mágicos' },
    { id: 'copyLibrary', label: 'Librerías en /copy' },
    { id: 'copyrightComment', label: 'Aviso de copyright en comentarios' },
    { id: 'sqlInjection', label: 'Prevención de inyección SQL' },
    { id: 'nullableFields', label: 'Campos ALWNULL sin indicadores' },
    { id: 'sqlDateFunctions', label: 'Uso de funciones de fecha SQL' },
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

  const config = vscode.workspace.getConfiguration('intelliQA');
  const nonce = getNonce();

  panel.webview.html = getWebviewContent(rules, config, nonce);

  panel.webview.onDidReceiveMessage(
    async message => {
      switch (message.command) {
        case 'saveConfig':
          try {
            const { rules: rulesData, severities: severitiesData } = message.data;
            
            // Save active/inactive states only if changed
            for (const key of Object.keys(rulesData)) {
              const currentValue = config.get<boolean>(`rules.${key}`);
              if (currentValue !== rulesData[key]) {
                await config.update(`rules.${key}`, rulesData[key], vscode.ConfigurationTarget.Global);
              }
            }
            
            // Save severity levels only if changed
            for (const key of Object.keys(severitiesData)) {
              const currentValue = config.get<string>(`severity.${key}`);
              if (currentValue !== severitiesData[key]) {
                await config.update(`severity.${key}`, severitiesData[key], vscode.ConfigurationTarget.Global);
              }
            }
            
            vscode.window.showInformationMessage('Configuración de IntelliQA guardada exitosamente.');
          } catch (e) {
            vscode.window.showErrorMessage('Error al guardar la configuración.');
          }
          return;
      }
    },
    undefined,
    context.subscriptions
  );
}

function getNonce() {
  let text = '';
  const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  for (let i = 0; i < 32; i++) {
    text += possible.charAt(Math.floor(Math.random() * possible.length));
  }
  return text;
}

function getWebviewContent(rules: any[], config: vscode.WorkspaceConfiguration, nonce: string) {
  const cards = rules.map(rule => {
    const isChecked = config.get<boolean>(`rules.${rule.id}`, true);
    const severity = config.get<string>(`severity.${rule.id}`, 'warning');
    
    return `
      <div class="rule-card">
        <div class="rule-header">
          <label class="switch-container">
            <input type="checkbox" id="${rule.id}-enable" ${isChecked ? 'checked' : ''} />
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
      </div>
    `;
  }).join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Configuración IntelliQA</title>
    <style>
        body {
            font-family: var(--vscode-font-family, 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif);
            color: var(--vscode-editor-foreground, #cccccc);
            background-color: var(--vscode-editor-background, #1e1e1e);
            padding: 24px;
            margin: 0;
        }
        .container {
            max-width: 650px;
            margin: 0 auto;
        }
        h1 {
            color: var(--vscode-textLink-foreground, #3794ff);
            border-bottom: 1px solid var(--vscode-panel-border, #3c3c3c);
            padding-bottom: 12px;
            font-size: 24px;
            font-weight: 600;
            margin-top: 0;
            margin-bottom: 8px;
        }
        .subtitle {
            color: var(--vscode-descriptionForeground, #858585);
            font-size: 13px;
            margin-bottom: 24px;
        }
        .rule-card {
            display: flex;
            align-items: center;
            justify-content: space-between;
            margin: 10px 0;
            padding: 12px 16px;
            background: var(--vscode-textCodeBlock-background, rgba(130, 130, 130, 0.08));
            border: 1px solid var(--vscode-widget-border, rgba(130, 130, 130, 0.15));
            border-radius: 6px;
            transition: all 0.25s cubic-bezier(0.25, 0.8, 0.25, 1);
        }
        .rule-card:hover {
            border-color: var(--vscode-focusBorder, #007acc);
            background: var(--vscode-editor-inactiveSelectionBackground, rgba(130, 130, 130, 0.12));
        }
        .rule-header {
            display: flex;
            align-items: center;
            gap: 12px;
            flex-grow: 1;
        }
        .rule-label {
            font-size: 13.5px;
            font-weight: 500;
            color: var(--vscode-foreground, #cccccc);
        }
        
        /* Toggle Switch Styling */
        .switch-container {
            position: relative;
            display: inline-block;
            width: 36px;
            height: 18px;
            flex-shrink: 0;
        }
        .switch-container input {
            opacity: 0;
            width: 0;
            height: 0;
        }
        .slider {
            position: absolute;
            cursor: pointer;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            background-color: var(--vscode-button-secondaryBackground, #3c3c3c);
            transition: .25s;
            border-radius: 18px;
        }
        .slider:before {
            position: absolute;
            content: "";
            height: 12px;
            width: 12px;
            left: 3px;
            bottom: 3px;
            background-color: var(--vscode-foreground, #ffffff);
            transition: .25s;
            border-radius: 50%;
        }
        input:checked + .slider {
            background-color: var(--vscode-button-background, #0e639c);
        }
        input:checked + .slider:before {
            transform: translateX(18px);
            background-color: var(--vscode-button-foreground, #ffffff);
        }
        
        /* Severity Dropdown */
        .rule-severity {
            display: flex;
            align-items: center;
            gap: 8px;
            flex-shrink: 0;
        }
        .rule-severity label {
            font-size: 12px;
            color: var(--vscode-descriptionForeground, #858585);
            font-weight: 500;
        }
        .severity-select {
            background-color: var(--vscode-dropdown-background, #3c3c3c);
            color: var(--vscode-dropdown-foreground, #f0f0f0);
            border: 1px solid var(--vscode-dropdown-border, #3c3c3c);
            border-radius: 3px;
            padding: 3px 6px;
            font-size: 12px;
            outline: none;
            cursor: pointer;
            transition: border-color 0.2s ease;
        }
        .severity-select:focus {
            border-color: var(--vscode-focusBorder, #007acc);
        }
        
        .btn-save {
            background-color: var(--vscode-button-background, #0e639c);
            color: var(--vscode-button-foreground, #ffffff);
            border: none;
            padding: 10px 20px;
            font-size: 13px;
            cursor: pointer;
            border-radius: 3px;
            margin-top: 20px;
            width: 100%;
            font-weight: 600;
            transition: background-color 0.2s ease;
        }
        .btn-save:hover {
            background-color: var(--vscode-button-hoverBackground, #1177bb);
        }
    </style>
</head>
<body>
    <div class="container">
        <h1>Reglas de IntelliQA</h1>
        <div class="subtitle">Habilita/deshabilita las reglas de análisis y define el nivel de severidad de cada una para tu código RPG.</div>
        
        <form id="configForm">
            ${cards}
            <button type="button" class="btn-save" onclick="save()">Guardar Configuración</button>
        </form>
    </div>

    <script nonce="${nonce}">
        const vscode = acquireVsCodeApi();
        
        function save() {
            const rulesData = {};
            const severitiesData = {};
            
            const ruleCards = document.querySelectorAll('.rule-card');
            ruleCards.forEach(card => {
                const enableInput = card.querySelector('input[type="checkbox"]');
                const severitySelect = card.querySelector('.severity-select');
                
                // Get the rule ID by stripping '-enable'
                const ruleId = enableInput.id.replace('-enable', '');
                
                rulesData[ruleId] = enableInput.checked;
                severitiesData[ruleId] = severitySelect.value;
            });
            
            vscode.postMessage({
                command: 'saveConfig',
                data: {
                    rules: rulesData,
                    severities: severitiesData
                }
            });
            
            // Animación del botón
            const btn = document.querySelector('.btn-save');
            const originalText = btn.innerText;
            btn.innerText = 'Guardando...';
            setTimeout(() => {
                btn.innerText = originalText;
            }, 1000);
        }
    </script>
</body>
</html>`;
}

import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';

interface Skill {
  command: string;
  prompt: string;
}

function parseMarkdownSkills(mdContent: string): Skill[] {
  const skills: Skill[] = [];
  // Split by headings starting with # or ## (supporting both single and double hashtags)
  const sections = mdContent.split(/(?:^|\n)#+\s+/);
  
  for (const section of sections) {
    const lines = section.split('\n');
    const title = lines[0].trim();
    if (!title) continue;
    
    const prompt = lines.slice(1).join('\n').trim();
    skills.push({
      command: title.toLowerCase(),
      prompt
    });
  }
  
  return skills;
}

export function registerChatParticipant(context: vscode.ExtensionContext) {
  // Create the chat participant
  const participant = vscode.chat.createChatParticipant('intelliQA', async (request, contextChat, response, token) => {
    // 1. Load skills.md dynamically so changes are applied instantly without reloading the extension
    let skills: Skill[] = [];
    try {
      const skillsPath = path.join(context.extensionPath, 'skills.md');
      if (fs.existsSync(skillsPath)) {
        const rawData = fs.readFileSync(skillsPath, 'utf8');
        skills = parseMarkdownSkills(rawData);
      }
    } catch (err) {
      response.markdown(`Error al leer el archivo de habilidades \`skills.md\`: ${(err as Error).message}`);
      return;
    }

    // 2. Match the skill
    // Can be triggered via a slash command (e.g. /explicar) or by typing the command directly (e.g. @intelliQA documentar)
    let matchedSkill: Skill | undefined;
    let userMessage = request.prompt.trim();

    const reqCommand = request.command;
    if (reqCommand) {
      matchedSkill = skills.find(s => s.command === reqCommand.toLowerCase());
    } else {
      const words = userMessage.split(/\s+/);
      const firstWord = words[0].toLowerCase();
      matchedSkill = skills.find(s => s.command === firstWord);
      if (matchedSkill) {
        userMessage = words.slice(1).join(' ').trim();
      }
    }

    // 3. Fallback if no skill is matched
    if (!matchedSkill) {
      const availableCommands = skills.map(s => `- \`/${s.command}\` o escribiendo \`@intelliQA ${s.command}\``).join('\n');
      response.markdown(`¡Hola! Soy el asistente inteligente de **IntelliQA**.\n\nNo he detectado un comando o habilidad válida en tu consulta.\n\n**Habilidades disponibles en \`skills.md\`**:\n${availableCommands}`);
      return;
    }

    // 4. Get active editor selection or full document content
    const activeEditor = vscode.window.activeTextEditor;
    if (!activeEditor) {
      response.markdown('Abre un archivo RPG en el editor antes de enviar la consulta al asistente.');
      return;
    }

    const document = activeEditor.document;
    const selection = activeEditor.selection;
    const codeSnippet = selection.isEmpty ? document.getText() : document.getText(selection);

    response.progress(`Ejecutando habilidad *${matchedSkill.command}* con Copilot...`);

    try {
      // Query the available chat models
      const models = await vscode.lm.selectChatModels({ family: 'gpt-4' });
      if (models.length === 0) {
        response.markdown('No se encontró ningún modelo de lenguaje GPT-4 activo en VS Code. Asegúrate de tener habilitado GitHub Copilot.');
        return;
      }
      const model = models[0];

      // Prepend the skill prompt context inside the user query
      const userContent = `${matchedSkill.prompt}\n\nCódigo fuente RPG:\n\`\`\`rpgle\n${codeSnippet}\n\`\`\`\n\nInstrucción adicional del usuario: ${userMessage || 'Ninguna'}`;
      const messages = [
        new vscode.LanguageModelChatMessage(
          vscode.LanguageModelChatMessageRole.User,
          userContent
        )
      ];

      const chatResponse = await model.sendRequest(messages, {}, token);
      for await (const fragment of chatResponse.text) {
        response.markdown(fragment);
      }
    } catch (err) {
      response.markdown(`Error al procesar la respuesta de IA: ${(err as Error).message}`);
    }
  });

  // Load the icon of the extension for the chat participant
  const iconPath = path.join(context.extensionPath, 'icon.png');
  if (fs.existsSync(iconPath)) {
    participant.iconPath = vscode.Uri.file(iconPath);
  }
  
  context.subscriptions.push(participant);
}

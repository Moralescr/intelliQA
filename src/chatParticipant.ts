import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';

interface Skill {
  command: string;
  description: string;
  prompt: string;
}

// Skills Cache 

const DEFAULT_SKILL_NAME = 'assistant';
let cachedSkills: Skill[] | null = null;
let cachedSkillsFolder: string = '';

/**
 * Loads skills from the resources/skills/ folder.
 * Uses an in-memory cache so disk I/O only happens once per session.
 */
async function loadSkills(skillsFolder: string): Promise<Skill[]> {
  if (cachedSkills && cachedSkillsFolder === skillsFolder) {
    return cachedSkills;
  }

  const skills: Skill[] = [];

  if (!fs.existsSync(skillsFolder)) {
    return skills;
  }

  const files = await fs.promises.readdir(skillsFolder);
  for (const file of files) {
    if (!file.endsWith('.md')) {
      continue;
    }

    const filePath = path.join(skillsFolder, file);
    let content = (await fs.promises.readFile(filePath, 'utf8')).trim();
    const command = path.basename(file, '.md').toLowerCase();

    if (!content) {
      continue;
    }

    // Extract description from YAML frontmatter if present
    let description = '';
    const frontmatterMatch = content.match(/^---\s*\n([\s\S]*?)\n---/);
    if (frontmatterMatch) {
      const descMatch = frontmatterMatch[1].match(/description:\s*>?\s*\n?([\s\S]*?)(?=\n\w|\n---)/);
      if (descMatch) {
        description = descMatch[1].trim().replace(/\s+/g, ' ');
      }
    }

    // Resolve references (e.g., `references/file.md`, [text](file.md), <!-- ref: file.md -->)
    content = await resolveSkillReferences(content, skillsFolder);

    skills.push({ command, description, prompt: content });
  }

  cachedSkills = skills;
  cachedSkillsFolder = skillsFolder;
  return skills;
}

/**
 * Clears the skills cache, forcing a reload on next access.
 */
export function invalidateSkillsCache(): void {
  cachedSkills = null;
}

// Skill Matching

/**
 * Matches the user's request to a skill.
 * Falls back to the default "assistant" skill if no explicit match is found.
 */
function matchSkill(
  skills: Skill[],
  request: vscode.ChatRequest
): { skill: Skill | undefined; userMessage: string } {
  let userMessage = request.prompt.trim();

  // Try explicit slash command match (e.g., /explicar)
  if (request.command) {
    const skill = skills.find(s => s.command === request.command!.toLowerCase());
    if (skill) {
      return { skill, userMessage };
    }
  }

  // Try first-word match (e.g., "explicar ¿por qué falla?")
  const words = userMessage.split(/\s+/);
  const firstWord = words[0]?.toLowerCase();
  const wordMatch = skills.find(s => s.command === firstWord);
  if (wordMatch) {
    return { skill: wordMatch, userMessage: words.slice(1).join(' ').trim() };
  }

  // Fallback to default skill
  const defaultSkill = skills.find(s => s.command === DEFAULT_SKILL_NAME);
  return { skill: defaultSkill, userMessage };
}

//  Message Building 

/**
 * Builds the chat message array with proper separation:
 * - First message: Skill prompt as system context
 * - Middle messages: Conversation history
 * - Last message: User's current question + code snippet
 */
function buildChatMessages(
  skill: Skill,
  codeSnippet: string,
  userMessage: string,
  history: readonly (vscode.ChatRequestTurn | vscode.ChatResponseTurn)[]
): vscode.LanguageModelChatMessage[] {
  const messages: vscode.LanguageModelChatMessage[] = [];

  // Helper to append text while maintaining strict role alternation (User/Assistant)
  const appendMessage = (role: vscode.LanguageModelChatMessageRole, text: string) => {
    if (!text || !text.trim()) {
      return;
    }

    if (messages.length > 0 && messages[messages.length - 1].role === role) {
      const lastMsg = messages[messages.length - 1];
      const prevText = getMessageText(lastMsg);
      const mergedText = `${prevText}\n\n${text}`;
      messages[messages.length - 1] = role === vscode.LanguageModelChatMessageRole.User
        ? vscode.LanguageModelChatMessage.User(mergedText)
        : vscode.LanguageModelChatMessage.Assistant(mergedText);
    } else {
      messages.push(
        role === vscode.LanguageModelChatMessageRole.User
          ? vscode.LanguageModelChatMessage.User(text)
          : vscode.LanguageModelChatMessage.Assistant(text)
      );
    }
  };

  // Initial System Context (Skill prompt)
  appendMessage(vscode.LanguageModelChatMessageRole.User, `[SYSTEM INSTRUCTIONS AND RULES]\n${skill.prompt}`);

  // Conversation History
  for (const turn of history) {
    if (turn instanceof vscode.ChatRequestTurn) {
      appendMessage(vscode.LanguageModelChatMessageRole.User, turn.prompt);
    } else if (turn instanceof vscode.ChatResponseTurn) {
      const responseText = turn.response
        .filter((part): part is vscode.ChatResponseMarkdownPart => part instanceof vscode.ChatResponseMarkdownPart)
        .map(part => part.value.value)
        .join('');

      appendMessage(vscode.LanguageModelChatMessageRole.Assistant, responseText);
    }
  }

  // Current Turn (Code snippet + user question)
  const userContent = codeSnippet && codeSnippet.trim()
    ? `[RPG SOURCE CODE]\n\`\`\`rpgle\n${codeSnippet}\n\`\`\`\n\n[USER QUERY]\n${userMessage || 'Analyze the provided code.'}`
    : `[USER QUERY]\n${userMessage || 'Respond to the user query.'}`;

  appendMessage(vscode.LanguageModelChatMessageRole.User, userContent);

  return messages;
}

function getMessageText(msg: vscode.LanguageModelChatMessage): string {
  const content = msg.content as unknown;
  if (typeof content === 'string') {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .map(part => (typeof part === 'string' ? part : (part && typeof part === 'object' && 'value' in part ? String(part.value) : '')))
      .join('');
  }
  return '';
}

// AI Response Streaming 

/**
 * Streams the AI model response fragment by fragment to the chat panel.
 */
async function streamAIResponse(
  model: vscode.LanguageModelChat,
  messages: vscode.LanguageModelChatMessage[],
  token: vscode.CancellationToken,
  response: vscode.ChatResponseStream
): Promise<void> {
  const chatResponse = await model.sendRequest(messages, {}, token);
  for await (const fragment of chatResponse.text) {
    if (token.isCancellationRequested) {
      break;
    }
    response.markdown(fragment);
  }
}

// Reference Resolution 

/**
 * Automatically resolves relative markdown file references inside skills.
 * Supports:
 * - Backtick paths: `references/arquitectura.md`
 * - Markdown links: [text](references/arquitectura.md)
 * - HTML comments: <!-- ref: references/arquitectura.md --> or <!-- include: references/arquitectura.md -->
 */
async function resolveSkillReferences(content: string, baseFolder: string): Promise<string> {
  let resolvedContent = content;

  const refRegex = /(?:`([^`\n]+\.md)`|\[[^\]]+\]\(([^)\n]+\.md)\)|<!--\s*(?:ref|include):\s*(.+?\.md)\s*-->)/gi;
  const matches = Array.from(resolvedContent.matchAll(refRegex));
  const appendedDocs: string[] = [];

  for (const match of matches) {
    const relativePath = match[1] || match[2] || match[3];
    if (relativePath) {
      const cleanPath = relativePath.trim();
      const fullPath = path.resolve(baseFolder, cleanPath);
      if (fs.existsSync(fullPath)) {
        try {
          const docText = await fs.promises.readFile(fullPath, 'utf8');
          appendedDocs.push(`\n\n---\n### Documento de Referencia Adjunto (\`${cleanPath}\`):\n${docText.trim()}\n---`);
        } catch (e) {
          console.error(`Error al leer archivo referenciado ${cleanPath}:`, e);
        }
      }
    }
  }

  if (appendedDocs.length > 0) {
    resolvedContent += '\n' + appendedDocs.join('\n');
  }

  return resolvedContent;
}

// Main Registration 

export function registerChatParticipant(context: vscode.ExtensionContext) {
  // Check if Chat API is supported in the current environment
  if (typeof vscode.chat === 'undefined') {
    console.warn('El API de Chat de VS Code no está disponible en este entorno.');
    return;
  }

  const skillsFolder = path.join(context.extensionPath, 'resources', 'skills');

  // Create the chat participant
  const participant = vscode.chat.createChatParticipant('intelliQA', async (request, _contextChat, response, token) => {
    // Load skills (cached after first call)
    let skills: Skill[];
    try {
      skills = await loadSkills(skillsFolder);
    } catch (err) {
      response.markdown(`Error al leer la carpeta de habilidades \`resources/skills\`: ${(err as Error).message}`);
      return;
    }

    if (skills.length === 0) {
      response.markdown('No se encontraron habilidades en la carpeta `resources/skills/`. Agrega archivos `.md` para habilitar el asistente.');
      return;
    }

    // Match skill (with fallback to default)
    const { skill: matchedSkill, userMessage } = matchSkill(skills, request);

    if (!matchedSkill) {
      const availableCommands = skills.map(s => `- \`/${s.command}\` — ${s.description || s.command}`).join('\n');
      response.markdown(`¡Hola! Soy el asistente inteligente de **IntelliQA**.\n\nNo encontré una habilidad por defecto. Usa uno de los siguientes comandos:\n\n${availableCommands}`);
      return;
    }

    // Get active editor code context (optional)
    const activeEditor = vscode.window.activeTextEditor;
    let codeSnippet = '';
    if (activeEditor) {
      const document = activeEditor.document;
      const selection = activeEditor.selection;
      codeSnippet = selection.isEmpty ? document.getText() : document.getText(selection);
    }

    response.progress(`Ejecutando habilidad *${matchedSkill.command}*...`);

    try {
      // Query available chat models
      const models = await vscode.lm.selectChatModels();
      if (models.length === 0) {
        response.markdown('No se encontró ningún modelo de lenguaje activo en VS Code. Asegúrate de tener habilitado un proveedor de modelos de IA (como GitHub Copilot, Gemini u otros).');
        return;
      }

      const messages = buildChatMessages(
        matchedSkill,
        codeSnippet,
        userMessage,
        _contextChat?.history ?? []
      );

      await streamAIResponse(models[0], messages, token, response);
    } catch (err) {
      response.markdown(`Error al procesar la respuesta de IA: ${(err as Error).message}`);
    }
  });



  // Make @intelliQA sticky in the chat input box so follow-up messages stay routed to this participant
  (participant as unknown as { isSticky: boolean }).isSticky = true;

  // Load the icon of the extension for the chat participant
  const iconPath = path.join(context.extensionPath, 'icon.png');
  if (fs.existsSync(iconPath)) {
    participant.iconPath = vscode.Uri.file(iconPath);
  }

  context.subscriptions.push(participant);
}

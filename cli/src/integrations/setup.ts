import readline from "node:readline/promises";
import chalk from "chalk";
import { agentNames, completeOnboarding, configureAgent, detectAgents, integrationStatus, loadPreferences } from "./configuration.js";
import type { AgentInfo } from "./configuration.js";

export type Question = (prompt: string) => Promise<string>;
export async function selectIntegrations(infos: AgentInfo[], question: Question, remove = false,
    write = (text: string) => { process.stdout.write(text); }, directory?: string): Promise<void> {
  write(chalk.blueBright(`\n${remove ? "DISCONNECT AGENTS" : "AGENT INTEGRATION"}\n`));
  write(remove ? "Remove only hooks added by Terminal Invaders.\n" :
    "Get notified in the game when your AI agents finish responding.\n" +
    "With your permission, selected local agent settings will be updated and backed up.\n");
  infos.forEach((info, index) => write(`${index + 1}. ${agentNames[info.agent]} — ${info.detected ? "Detected" : "Not detected"}\n`));
  const answer = (await question("Select agent numbers (e.g. 1,2), or Enter to skip: ")).trim();
  if (!answer) return;
  const numbers = answer.split(/[\s,]+/);
  if (numbers.some(number => !/^\d+$/.test(number) || !infos[Number(number) - 1])) {
    write("Invalid selection. Settings left unchanged; run terminal-invaders setup to retry.\n");
    return;
  }
  const selected = [...new Set(numbers.map(Number))].map(number => infos[number - 1]!);
  write(selected.map(info => `${agentNames[info.agent]}: ${info.file}\n`).join(""));
  if ((await question(`${remove ? "Remove" : "Enable"} these integrations? [y/N] `)).trim().toLowerCase() !== "y") return;
  for (const info of selected) {
    try { write(`${agentNames[info.agent]}: ${await configureAgent(info, remove, directory)}\n`); }
    catch (error) { write(`${agentNames[info.agent]}: ${(error as Error).message}\n`); }
  }
}

export async function runSetup(command: "setup" | "disconnect" | "onboarding"): Promise<void> {
  try {
    const preferences = await loadPreferences();
    if (command === "onboarding" && preferences.onboardingCompleted) return;
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
      if (command !== "onboarding") process.stdout.write("Run this command in an interactive terminal.\n");
      return;
    }
    let infos = await detectAgents();
    if (command === "disconnect") {
      infos = infos.map(info => ({ ...info, file: preferences.integrations[info.agent]?.file ?? preferences.pending?.[info.agent]?.file ?? info.file }))
        .filter(info => preferences.integrations[info.agent] || preferences.pending?.[info.agent]);
    } else if (command === "onboarding") infos = infos.filter(info => info.detected);
    if (infos.length) {
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      try { await selectIntegrations(infos, prompt => rl.question(prompt), command === "disconnect"); }
      finally { rl.close(); }
    } else if (command === "disconnect") process.stdout.write("No Terminal Invaders integrations to disconnect.\n");
    if (command !== "disconnect") await completeOnboarding();
  } catch (error) {
    process.stdout.write(`Agent integration setup unavailable: ${(error as Error).message}\nRun terminal-invaders setup to retry.\n`);
  }
}

export async function showStatus(): Promise<void> {
  const infos = await detectAgents();
  for (const info of infos) {
    process.stdout.write(`${agentNames[info.agent]}: ${await integrationStatus(info)}\n  ${info.file}\n`);
  }
}

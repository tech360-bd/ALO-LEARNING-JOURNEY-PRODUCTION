import { AGENTS, type AIAgent } from "@/lib/agents";

/**
 * Resolve prompts from the canonical 40-agent roster.
 * This keeps Production OS execution tied to the existing agent definitions
 * instead of maintaining a second set of role prompts.
 */
export function getCoreAgent(agentId: string): AIAgent {
  const agent = AGENTS.find((candidate) => candidate.id === agentId);
  if (!agent) throw new Error(`Unknown Core Agent: ${agentId}`);
  return agent;
}

export function composeCoreAgentPrompt(agentIds: string[], taskInstructions: string): string {
  const definitions = agentIds.map((id) => getCoreAgent(id));
  const rolePrompts = definitions
    .map((agent) => `## ${agent.name} (${agent.id})\n${agent.systemPrompt}`)
    .join("\n\n");
  return [
    "You are executing an existing ALO Learning Journey Core Agent workflow.",
    "Use the canonical roster roles below; do not invent agents or claim external actions.",
    rolePrompts,
    "## Production task contract",
    taskInstructions,
  ].join("\n\n");
}

export function getCoreAgentIdsForProductionStage(): string[] {
  return [
    "trend_research",
    "topic_ideation",
    "research",
    "content_writer",
    "bn_brand_voice",
    "safety_guardian",
    "fact_check",
    "hook_optimizer",
    "seo",
    "video_director",
    "quality_critic",
    "approval_preparer",
    "publisher",
    "analytics",
    "weekly_learning",
  ];
}

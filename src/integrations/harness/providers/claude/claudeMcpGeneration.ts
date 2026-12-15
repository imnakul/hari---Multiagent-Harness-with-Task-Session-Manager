/**
 * Fork (L-517): Claude reads its MCP servers, and the deny list in its own
 * settings.json, only when it starts. Settings → MCP bumps this count after
 * every switch, add or delete; a running conversation that started on an older
 * count restarts on the same conversation (resume) at its next message.
 */
let generation = 0;

export function claudeMcpGeneration(): number {
  return generation;
}

export function noteClaudeMcpChanged(): void {
  generation += 1;
}

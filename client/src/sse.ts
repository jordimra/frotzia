export interface SseEvent {
  readonly event: string;
  readonly data: string;
}

/**
 * Separa un buffer de Server-Sent Events en eventos completos y devuelve el resto incompleto.
 * Función pura: no conoce la red ni el DOM.
 */
export function splitSseEvents(buffer: string): {
  readonly events: readonly SseEvent[];
  readonly rest: string;
} {
  const normalized = buffer.replace(/\r\n/g, "\n");
  const blocks = normalized.split("\n\n");
  const rest = blocks.pop() ?? "";
  const events: SseEvent[] = [];
  for (const block of blocks) {
    let event = "message";
    const data: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
    }
    if (data.length > 0) events.push({ event, data: data.join("\n") });
  }
  return { events, rest };
}

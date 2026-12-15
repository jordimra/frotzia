// LLM simulado para E2E: API compatible con OpenAI (POST /v1/chat/completions).
// Devuelve JSON válido para los dos esquemas que usa frotzia: "translation" (eco del comando,
// confianza alta, sin ambigüedad) y "styled_turn" (texto sin cambios, sin mappings). Con
// stream=true emite SSE de chat/completions. No llama a ningún proveedor externo.
import http from "node:http";

const PORT = Number(process.env.PORT ?? 4010);

function entradaDe(messages) {
  const user = messages.find((m) => m.role === "user")?.content ?? "";
  const m = /Entrada:\s*(.*)/.exec(user);
  return (m?.[1] ?? "").trim();
}

function contenidoPara(schemaName, messages) {
  if (schemaName === "translation") {
    return JSON.stringify({
      command: entradaDe(messages),
      sourceLanguage: "en",
      confidence: 0.95,
      ambiguous: false,
      alternatives: [],
    });
  }
  // styled_turn: el texto crudo se devuelve tal cual; así la validación de hechos pasa siempre.
  const user = messages.find((m) => m.role === "user")?.content ?? "";
  const raw = /Salida cruda:\n([\s\S]*?)\nGlosario:/.exec(user)?.[1] ?? "";
  return JSON.stringify({ text: raw, mappings: [] });
}

function enviarJson(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

const server = http.createServer((req, res) => {
  if (req.method === "GET" && req.url === "/health") return enviarJson(res, 200, { ok: true });
  if (req.method !== "POST" || req.url !== "/v1/chat/completions") {
    return enviarJson(res, 404, { error: "not_found" });
  }
  let data = "";
  req.on("data", (chunk) => (data += chunk));
  req.on("end", () => {
    let body;
    try {
      body = JSON.parse(data);
    } catch {
      return enviarJson(res, 400, { error: "json" });
    }
    const schemaName = body.response_format?.json_schema?.name ?? "";
    const content = contenidoPara(schemaName, body.messages ?? []);
    const usage = { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 };

    if (body.stream) {
      res.writeHead(200, { "content-type": "text/event-stream" });
      const mitad = Math.ceil(content.length / 2);
      for (const piece of [content.slice(0, mitad), content.slice(mitad)]) {
        res.write(
          `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: piece } }] })}\n\n`,
        );
      }
      res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: {} }], usage })}\n\n`);
      res.write("data: [DONE]\n\n");
      return res.end();
    }
    return enviarJson(res, 200, {
      id: "e2e",
      object: "chat.completion",
      choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
      usage,
    });
  });
});

server.listen(PORT, "0.0.0.0", () => console.log(`LLM simulado escuchando en ${PORT}`));

import { ciApiKey, ciRequest, ciTextModel } from "@/lib/cheaperInference";
import { looksCorrupted } from "@/lib/textQuality";

export type TextProvider = "cheaperinference";

// Para lotes se prefiere Claude en Cheaper Inference (más cálido en español); se puede cambiar con CI_BATCH_MODEL.
const ciBatchModel = () => (process.env.CI_BATCH_MODEL || process.env.CI_TEXT_MODEL || "claude-sonnet-5.5").trim() || ciTextModel();

export function availableProviders() {
  return [
    { id: "cheaperinference" as const, label: "Cheaper Inference", model: ciBatchModel(), ready: Boolean(ciApiKey()) },
  ];
}

async function readError(response: Response, name: string) {
  const data = await response.json().catch(() => ({}));
  const message = data?.error?.message || data?.message || (typeof data?.error === "string" ? data.error : "");
  return Object.assign(new Error(`${name} respondió ${response.status}${message ? `: ${String(message).slice(0, 240)}` : "."}`), { status: 502 });
}

// El límite es alto porque algunos modelos gastan buena parte en razonar antes de responder.
export async function generateText(system: string, user: string, maxTokens = 16000) {
  const r = await ciRequest("/chat/completions", {
    model: ciBatchModel(), max_tokens: maxTokens, temperature: .8, reasoning_effort: "low",
    messages: [{ role: "system", content: system }, { role: "user", content: user }],
  }, 170_000);
  if (!r.ok) throw await readError(r, "Cheaper Inference");
  const d = await r.json(); return String(d?.choices?.[0]?.message?.content || "");
}

// Pide JSON y lo valida. Si el proveedor elegido responde con texto dañado o fuera de formato, reintenta una vez
// Devuelve el modelo que respondió.
export async function generateChecked<T>(system: string, user: string, parse: (raw: string) => T, maxTokens = 4000) {
  const [provider] = availableProviders();
  if (!provider.ready) throw Object.assign(new Error("Falta CHEAPERINFERENCE_API_KEY."), { status: 501 });
  const startedAt = Date.now(); let lastError: unknown = null;
  for (let i = 0; i < 2; i++) {
    // El reintento con el mismo proveedor solo si queda tiempo (las funciones de Vercel tienen límite).
    if (i === 1 && Date.now() - startedAt > 70_000) continue;
    try {
      const raw = await generateText(system, user, maxTokens);
      if (looksCorrupted(raw)) throw new Error(`${provider.label} devolvió texto dañado.`);
      return { value: parse(raw), provider: provider.id, model: provider.model, fallback: "" };
    } catch (error) { lastError = error; }
  }
  throw lastError;
}

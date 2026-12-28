import { afterEach, expect, it, vi } from "vitest";
import { ciStructured } from "@/lib/cheaperInference";
import { availableProviders } from "@/lib/textProviders";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("offers only Cheaper Inference when a legacy production key is configured", () => {
  vi.stubEnv("CHEAPERINFERENCE_API_KEY", "");
  vi.stubEnv("CHEAPESTINFERENCE_API_KEY", "test-key");
  expect(availableProviders()).toEqual([
    expect.objectContaining({ id: "cheaperinference", ready: true }),
  ]);
});

it("sends the text, image and editorial schema to the configured chat endpoint", async () => {
  vi.stubEnv("CHEAPERINFERENCE_BASE_URL", "https://test.invalid/v1/");
  vi.stubEnv("CHEAPERINFERENCE_API_KEY", "test-key");
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ choices: [] }));
  vi.stubGlobal("fetch", fetcher);
  const messages = [{ role: "user", content: [
    { type: "text", text: "Transcribe" },
    { type: "image_url", image_url: { url: "data:image/png;base64,AA==" } },
  ] }];
  const schema = { type: "object", properties: { text: { type: "string" } } };
  await ciStructured("test-model", messages, schema);
  const [url, init] = fetcher.mock.calls[0];
  expect(url).toBe("https://test.invalid/v1/chat/completions");
  expect(JSON.parse(String(init?.body))).toEqual({
    model: "test-model", messages,
    response_format: { type: "json_schema", json_schema: { name: "editorial_result", schema } },
  });
});

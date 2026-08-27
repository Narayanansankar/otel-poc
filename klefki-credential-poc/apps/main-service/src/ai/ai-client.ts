/**
 * Thin OpenAI-compatible client for Groq (primary) and NVIDIA NIM (fallback).
 */
import axios, { AxiosError } from 'axios';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AiResponse {
  content: string;
  provider: 'groq' | 'nvidia';
  model: string;
}

interface OpenAiChatPayload {
  model: string;
  messages: ChatMessage[];
  temperature: number;
  max_tokens: number;
  response_format?: { type: 'json_object' };
}

function groqApiKey(): string | undefined {
  return process.env.GROQ_API_KEY?.trim();
}

function groqModels(): { model: string; miniModel: string } {
  return {
    model: process.env.GROQ_MODEL?.trim() || 'openai/gpt-oss-120b',
    miniModel: process.env.GROQ_MINI_MODEL?.trim() || 'openai/gpt-oss-20b',
  };
}

const PROVIDERS = {
  groq: {
    baseUrl: 'https://api.groq.com/openai/v1',
    envKey: 'GROQ_API_KEY',
  },
  nvidia: {
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    model: 'meta/llama-3.1-8b-instruct',
    miniModel: 'meta/llama-3.1-8b-instruct',
    envKey: 'NVIDIA_API_KEY',
  },
} as const;

type ProviderName = keyof typeof PROVIDERS;

function resolveProvider(): { name: ProviderName; apiKey: string; cfg: (typeof PROVIDERS)[ProviderName] } | null {
  const groq = groqApiKey();
  if (groq) {
    return { name: 'groq', apiKey: groq, cfg: PROVIDERS.groq };
  }
  const nvidia = process.env.NVIDIA_API_KEY?.trim();
  if (nvidia) {
    return { name: 'nvidia', apiKey: nvidia, cfg: PROVIDERS.nvidia };
  }
  return null;
}

export async function chatComplete(
  messages: ChatMessage[],
  opts: { json?: boolean; maxTokens?: number; timeoutMs?: number; mini?: boolean } = {},
): Promise<AiResponse | null> {
  const provider = resolveProvider();
  if (!provider) return null;

  const { name, apiKey, cfg } = provider;
  const groqIds = groqModels();
  const model =
    name === 'groq'
      ? opts.mini
        ? groqIds.miniModel
        : groqIds.model
      : opts.mini
        ? PROVIDERS.nvidia.miniModel
        : PROVIDERS.nvidia.model;
  const attempts = 3;

  const payload: OpenAiChatPayload = {
    model,
    messages,
    temperature: 0,
    max_tokens: opts.maxTokens ?? 512,
    ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
  };

  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await axios.post<{ choices: { message: { content: string } }[] }>(
        `${cfg.baseUrl}/chat/completions`,
        payload,
        {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          timeout: opts.timeoutMs ?? 15000,
        },
      );
      const content = res.data?.choices?.[0]?.message?.content?.trim() ?? '';
      if (!content) {
        console.warn(`[ai-client] ${name} empty content (attempt ${i}/${attempts}) model=${model}`);
        continue;
      }
      return { content, provider: name, model };
    } catch (err) {
      const ax = err as AxiosError;
      const body = ax.response?.data;
      console.warn(
        `[ai-client] ${name} failed attempt ${i}/${attempts} model=${model}: ${ax.message}`,
        typeof body === 'string' ? body : JSON.stringify(body ?? ''),
      );
      if (i < attempts) {
        await new Promise((r) => setTimeout(r, 250 * i));
      }
    }
  }
  return null;
}

export function isAiConfigured(): boolean {
  return resolveProvider() !== null;
}

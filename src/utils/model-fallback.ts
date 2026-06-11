/**
 * Automatic LLM-provider fallback.
 *
 * Routing in `getChatModel` is purely model-name-prefix based (see `resolveProvider`),
 * so the stored `provider` setting is ignored for routing. These helpers decide a usable
 * model id whose provider key is actually present, so a fresh install (or a provider whose
 * key stops working) self-heals instead of throwing `OPENAI_API_KEY not found`.
 */
import { PROVIDERS, resolveProvider } from '@/providers';
import { checkApiKeyExistsForProvider } from '@/utils/env';
import { getDefaultModelForProvider } from '@/utils/model';
import { getSetting, setSetting } from '@/utils/config';
import { DEFAULT_MODEL } from '@/model/llm';

export interface ProviderChoice {
  providerId: string;
  modelId: string;
}

/**
 * First registry-ordered provider that is key-based (has an `apiKeyEnvVar` — skips Ollama),
 * has a selectable default model (skips OpenRouter), has its key present, and is not excluded.
 */
export function findAvailableProvider(exclude: Set<string> = new Set()): ProviderChoice | null {
  for (const p of PROVIDERS) {
    if (exclude.has(p.id)) continue;
    if (!p.apiKeyEnvVar) continue; // skip keyless/local providers (Ollama)
    const modelId = getDefaultModelForProvider(p.id);
    if (!modelId) continue; // skip providers without a default model (OpenRouter)
    if (!checkApiKeyExistsForProvider(p.id)) continue;
    return { providerId: p.id, modelId };
  }
  return null;
}

export interface UsableModel {
  provider: string;
  modelId: string;
  /** True when the configured model was unusable and a fallback was chosen. */
  changed: boolean;
  /** True when no provider has a usable key (configured or fallback). */
  noKeyAvailable: boolean;
}

/**
 * Decide the model to use this session based on the ROUTED provider of the configured model id
 * (routing ignores the stored `provider` field). Explicit local/OpenRouter choices are preserved.
 */
export function resolveUsableModel(): UsableModel {
  const storedModel = getSetting('modelId', null) as string | null;

  // Honor explicit keyless/local or OpenRouter selections — never auto-switch these away.
  if (storedModel && (storedModel.startsWith('ollama:') || storedModel.startsWith('openrouter:'))) {
    const provider = resolveProvider(storedModel).id;
    return { provider, modelId: storedModel, changed: false, noKeyAvailable: false };
  }

  const effectiveModel = storedModel ?? DEFAULT_MODEL;
  const routed = resolveProvider(effectiveModel);

  // Current config is usable when the routed provider's key is present.
  if (checkApiKeyExistsForProvider(routed.id)) {
    return { provider: routed.id, modelId: effectiveModel, changed: false, noKeyAvailable: false };
  }

  const fallback = findAvailableProvider();
  if (!fallback) {
    return { provider: routed.id, modelId: effectiveModel, changed: false, noKeyAvailable: true };
  }
  return { provider: fallback.providerId, modelId: fallback.modelId, changed: true, noKeyAvailable: false };
}

/** Persist the chosen provider + model to settings.json so the next session is fixed. */
export function persistModelChoice(provider: string, modelId: string): void {
  setSetting('provider', provider);
  setSetting('modelId', modelId);
}

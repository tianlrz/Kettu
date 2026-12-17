// What a Bot's tools (list_agents, start_session) see of an agent that runs on bound Model API
// providers: the same readiness and model list as New session, which never asks for the harness's
// own sign-in when a bound provider can serve the session.

import type { AgentOptions, AgentStatus } from '@shared/agent-host'
import {
  encodeProviderModelChoice,
  hasUsableBoundProvider,
  resolveProviderRoute,
  supportsModelProviders,
  type AgentProvidersConfig,
} from '@shared/agent-providers'
import type { ModelProvider } from '@shared/providers'
import type { ConfigOption } from '@shared/thread'
import { fallbackOptionIds, modelOption } from '../workflow/host-agents'

type Choice = NonNullable<ConfigOption['choices']>[number]

/** `status` without the sign-in demand when a bound provider can serve a session instead. */
export function withProviderReadiness(
  status: AgentStatus,
  config: AgentProvidersConfig | null | undefined,
  providers: readonly ModelProvider[],
): AgentStatus {
  if (status.signIn !== 'required') return status
  return hasUsableBoundProvider(status.harnessId, config, providers)
    ? { ...status, signIn: 'signed-in' }
    : status
}

/** The models of every routable bound provider, as New session's model menu lists them. */
function providerChoices(
  harnessId: AgentStatus['harnessId'],
  config: AgentProvidersConfig,
  providers: readonly ModelProvider[],
): Choice[] {
  const byId = new Map(providers.map((provider) => [provider.id, provider]))
  const choices: Choice[] = []
  for (const binding of config.bindings) {
    const provider = byId.get(binding.providerId)
    if (!provider || resolveProviderRoute(harnessId, provider, binding).kind === 'unavailable') {
      continue
    }
    const available = provider.models.filter((model) => !model.missingUpstream)
    const enabled = available.filter((model) => model.enabled)
    const listed = enabled.length > 0 ? enabled : available
    const main = binding.mainModel?.trim()
    const models: { id: string; name?: string }[] =
      listed.length > 0
        ? listed.map((m) => ({ id: m.id, name: m.name }))
        : main
          ? [{ id: main }]
          : []
    for (const model of models) {
      const value = encodeProviderModelChoice(provider.id, model.id)
      if (choices.some((choice) => choice.value === value)) continue
      choices.push({ value, name: model.name?.trim() || model.id, group: provider.name })
    }
  }
  return choices
}

/**
 * `options` with the bound providers' models in its model list, and without the harness's own
 * models when its official source is off, even with no usable provider to replace them.
 */
export function withProviderModels(
  agentId: AgentStatus['id'],
  harnessId: AgentStatus['harnessId'],
  options: AgentOptions | null,
  config: AgentProvidersConfig | null | undefined,
  providers: readonly ModelProvider[],
): AgentOptions | null {
  if (!supportsModelProviders(harnessId) || !config) return options
  const officialDisabled = config.officialDisabled === true
  const added = providerChoices(harnessId, config, providers)
  if (added.length === 0 && (!officialDisabled || !options)) return options
  const own = modelOption(options)
  const kept = officialDisabled ? [] : (own?.choices ?? [])
  const choices = [...kept, ...added.filter((a) => !kept.some((k) => k.value === a.value))]
  const merged: ConfigOption = {
    id: own?.id ?? fallbackOptionIds(agentId).model,
    name: own?.name ?? 'Model',
    category: 'model',
    type: 'select',
    value:
      own && kept.length > 0 && typeof own.value === 'string'
        ? own.value
        : (choices[0]?.value ?? ''),
    choices,
  }
  const rest = (options?.config ?? []).filter((option) => option.id !== merged.id)
  return {
    agentId,
    levels: {},
    remembered: {},
    observedAt: 0,
    ...options,
    config: [merged, ...rest],
  }
}

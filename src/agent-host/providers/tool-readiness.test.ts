import { describe, expect, it } from 'vitest'
import type { AgentOptions, AgentStatus } from '@shared/agent-host'
import { encodeProviderModelChoice, type AgentProvidersConfig } from '@shared/agent-providers'
import type { ModelProvider } from '@shared/providers'
import { offered, pickedValues } from '../started-options'
import { toolAgentStatus } from '../session-tools'
import { withProviderModels, withProviderReadiness } from './tool-readiness'

function provider(overrides: Partial<ModelProvider> = {}): ModelProvider {
  return {
    id: 'p-minimax',
    name: 'MiniMax Gateway',
    icon: 'openai',
    kind: 'custom',
    presetId: null,
    followPresetUpdates: false,
    endpoints: { chat: 'https://gateway.example.com/v1' },
    authKind: 'bearer',
    headers: {},
    isLocal: false,
    key: { set: true, last4: '1234' },
    currency: null,
    balanceSpec: null,
    balance: null,
    budget: null,
    models: [
      {
        id: 'MiniMax-M4',
        name: 'MiniMax-M4',
        contextWindow: 200_000,
        price: null,
        enabled: true,
        source: 'custom',
      },
      {
        id: 'MiniMax-M3',
        name: 'MiniMax-M3',
        contextWindow: 200_000,
        price: null,
        enabled: false,
        source: 'custom',
      },
    ],
    status: { state: 'connected', checkedAt: 1, latencyMs: 10, error: null },
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  }
}

function piStatus(overrides: Partial<AgentStatus> = {}): AgentStatus {
  return {
    id: 'pi',
    harnessId: 'pi',
    harnessName: 'Pi',
    name: 'Pi',
    state: 'ready',
    signIn: 'required',
    registered: true,
    limits: [],
    capabilities: {
      loadSession: true,
      closeSession: true,
      prompt: { image: false, audio: false, embeddedContext: false },
    },
    ...overrides,
  } as AgentStatus
}

function piOptions(): AgentOptions {
  return {
    agentId: 'pi',
    config: [
      {
        id: 'model',
        name: 'Model',
        category: 'model',
        type: 'select',
        value: 'official-1',
        choices: [{ value: 'official-1', name: 'Official 1' }],
      },
    ],
    levels: {},
    remembered: {},
    observedAt: 0,
  }
}

const M4 = encodeProviderModelChoice('p-minimax', 'MiniMax-M4')

/** What list_agents and start_session see of Pi, as the host hands them. */
function botView(
  config: AgentProvidersConfig | null,
  providers: ModelProvider[],
  options: AgentOptions | null = null,
) {
  const status = withProviderReadiness(piStatus(), config, providers)
  const merged = withProviderModels('pi', 'pi', options, config, providers)
  return { state: toolAgentStatus(status), models: offered(merged).models, options: merged }
}

describe('Bot view of Pi with a bound Model API provider', () => {
  const bound: AgentProvidersConfig = {
    officialDisabled: true,
    bindings: [{ providerId: 'p-minimax', mainModel: 'MiniMax-M4' }],
  }

  it('is ready and lists only the provider models when the official source is off', () => {
    const view = botView(bound, [provider()], piOptions())
    expect(view.state).toBe('ready')
    expect(view.models?.map((m) => m.id)).toEqual([M4])
    expect(view.models?.[0]?.name).toBe('MiniMax-M4')
  })

  it('lets a Bot start a session on the provider model without the official sign-in', () => {
    const { options } = botView(bound, [provider()])
    const pick = pickedValues(options, {}, { model: M4 }, { id: 'pi', name: 'Pi' })
    expect(pick).toEqual({ values: { model: M4 } })
    expect(
      pickedValues(options, {}, { model: 'official-1' }, { id: 'pi', name: 'Pi' }),
    ).toHaveProperty('error')
  })

  it('keeps the official models beside the provider ones while the official source is on', () => {
    const view = botView({ bindings: bound.bindings }, [provider()], piOptions())
    expect(view.state).toBe('ready')
    expect(view.models?.map((m) => m.id)).toEqual(['official-1', M4])
  })

  it('still asks for sign-in when no provider is bound', () => {
    const view = botView({ officialDisabled: true, bindings: [] }, [provider()], piOptions())
    expect(view.state).toBe('needs_sign_in')
    expect(view.models).toBeNull()
    expect(botView(null, [], null).state).toBe('needs_sign_in')
    expect(botView({ bindings: [] }, [provider()], piOptions()).models?.map((m) => m.id)).toEqual([
      'official-1',
    ])
  })

  it('strips official models while the official source is off, even when signed in', () => {
    const signedIn = withProviderReadiness(piStatus({ signIn: 'signed-in' }), bound, [])
    expect(toolAgentStatus(signedIn)).toBe('ready')
    const options = withProviderModels('pi', 'pi', piOptions(), bound, [])
    expect(offered(options).models).toBeNull()
    expect(
      pickedValues(options, {}, { model: 'official-1' }, { id: 'pi', name: 'Pi' }),
    ).toHaveProperty('error')
    expect(withProviderModels('pi', 'pi', null, bound, [])).toBeNull()
  })

  it('still asks for sign-in when the bound provider no longer exists or has no route', () => {
    expect(botView(bound, []).state).toBe('needs_sign_in')
    expect(botView(bound, [provider({ endpoints: {} })]).state).toBe('needs_sign_in')
  })

  it('lists a provider whose models are all disabled by its available models', () => {
    const models = provider().models.map((m) => ({ ...m, enabled: false }))
    const view = botView(bound, [provider({ models })])
    expect(view.state).toBe('ready')
    expect(view.models?.map((m) => m.id)).toEqual([
      M4,
      encodeProviderModelChoice('p-minimax', 'MiniMax-M3'),
    ])
  })

  it('leaves an agent that is not installed or hidden as it was', () => {
    const missing = withProviderReadiness(piStatus({ state: 'not-installed' }), bound, [provider()])
    expect(toolAgentStatus(missing)).toBe('not_installed')
    const hidden = withProviderReadiness(piStatus({ hidden: true }), bound, [provider()])
    expect(toolAgentStatus(hidden)).toBeNull()
  })

  it('does not touch a harness that takes no Model API provider', () => {
    const status = piStatus({ id: 'cursor', harnessId: 'cursor' })
    expect(withProviderReadiness(status, bound, [provider()])).toBe(status)
    expect(withProviderModels('cursor', 'cursor', null, bound, [provider()])).toBeNull()
  })
})

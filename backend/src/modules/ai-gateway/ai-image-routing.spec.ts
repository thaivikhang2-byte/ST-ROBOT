import { ConfigService } from '@nestjs/config';
import { AiRegistryService } from './ai-registry.service';

describe('Image route readiness from encrypted configuration', () => {
  const model = { id: 'authorized-image-model', provider_id: 'woku', model_id: 'claude-haiku-4-5-20251001' };
  function fixture() {
    const provider = { id: 'woku', enabled: true, models: [model.model_id],
      endpoints: [
        { id: 'text', enabled: true, baseUrl: 'https://llm.wokushop.com/v1', capabilities: ['chat'] },
        { id: 'images', enabled: true, baseUrl: 'https://llm.wokushop.com/v1', capabilities: ['chat', 'vision'] },
      ], credentials: [{ enabled: true, endpointIds: ['text', 'images'], encryptedKey: 'fixture-only-private-value' }] };
    const read = jest.fn().mockResolvedValue({ providers: [provider] });
    const vault = { read, config: { allowedEndpoints: ['https://llm.wokushop.com/v1'] } };
    const registry = new AiRegistryService({} as never, {} as never, new ConfigService(), vault as never);
    return { provider, registry, read };
  }
  it('recognizes an explicitly declared image endpoint linked to a credential without contacting the provider', async () => {
    const { registry, read } = fixture();
    const result = await registry.imageRouteReadiness([model]);
    expect([...result]).toEqual([[model.id, 'configured']]);
    expect(read).toHaveBeenCalledTimes(1);
    expect(JSON.stringify([...result])).not.toContain('fixture-only-private-value');
  });
  it.each(['disabled', 'text-only', 'unlinked', 'unapproved', 'lookalike-origin'])('rejects an image endpoint that is %s', async state => {
    const { registry, provider } = fixture();
    if (state === 'disabled') provider.endpoints[1].enabled = false;
    if (state === 'text-only') provider.endpoints[1].capabilities = ['chat'];
    if (state === 'unlinked') provider.credentials[0].endpointIds = ['text'];
    if (state === 'unapproved') provider.endpoints[1].baseUrl = 'https://other.fixture.invalid/v1';
    if (state === 'lookalike-origin') provider.endpoints[1].baseUrl = 'https://llm.wokushop.com/v1.evil';
    await expect(registry.imageRouteReadiness([model])).resolves.toEqual(new Map([[model.id, 'image_endpoint_not_configured']]));
  });
  it('requires the exact configured model rather than inferring support from a Claude name', async () => {
    const { registry, provider } = fixture();
    provider.models = ['a-different-model'];
    await expect(registry.imageRouteReadiness([model])).resolves.toEqual(new Map([[model.id, 'image_model_not_configured']]));
  });
  it.each(['provider-disabled', 'credential-disabled', 'vault-unavailable'])('reports %s without exposing the underlying vault error', async state => {
    const { registry, provider, read } = fixture();
    if (state === 'provider-disabled') provider.enabled = false;
    if (state === 'credential-disabled') provider.credentials[0].enabled = false;
    if (state === 'vault-unavailable') read.mockRejectedValue(new Error('fixture-only-private-value'));
    await expect(registry.imageRouteReadiness([model])).resolves.toEqual(new Map([[model.id, 'provider_not_configured']]));
  });
});

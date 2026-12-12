import { AAProvider } from './provider';
import { SetuSandboxConfig, SetuSandboxProvider } from './setuProvider';

export function createAAProvider(config?: { provider?: string; setu?: SetuSandboxConfig }): AAProvider {
  const selected = (config?.provider ?? process.env.AA_PROVIDER ?? 'setu').trim().toLowerCase();
  switch (selected) {
    case 'setu':
    default:
      return new SetuSandboxProvider(config?.setu);
  }
}

export type { AAProvider } from './provider';
export * from './provider';

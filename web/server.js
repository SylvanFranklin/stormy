// Compatibility entry point for existing scripts and deployments.
import { register } from 'tsx/esm/api';
register();
await import('./server.ts');

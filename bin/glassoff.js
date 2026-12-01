#!/usr/bin/env node
// Lanzador: ejecuta la CLI en TypeScript sin paso de compilación (vía tsx).
import { register } from 'tsx/esm/api';
register();
await import('../src/cli/main.ts');

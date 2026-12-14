import type { FastifyInstance } from 'fastify';
import { resolveLicense } from '../../lib/auth.js';
import {
  generateScripts,
  museStatus,
  resetTokens,
  rewriteScene,
  tokenSummary
} from './scripts.service.js';

export async function scriptRoutes(app: FastifyInstance) {
  app.addHook('preHandler', async (req) => {
    req.license = await resolveLicense(req);
  });

  // Trạng thái nguồn kịch bản duy nhất: Muse AI (pool tài khoản + proxy)
  app.get('/muse-status', async () => museStatus());

  app.post('/generate', async (req) => {
    return generateScripts(req.body, req.license);
  });

  app.post('/rewrite-scene', async (req) => {
    return rewriteScene(req.body, req.license);
  });
}

export async function tokenRoutes(app: FastifyInstance) {
  app.addHook('preHandler', async (req) => {
    req.license = await resolveLicense(req);
  });

  app.get('/', async (req) => tokenSummary(req.license!.id));

  app.delete('/', async (req) => resetTokens(req.license!.id));
}

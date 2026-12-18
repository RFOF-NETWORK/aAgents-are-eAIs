import { handleApiRequest } from '../core/router.ts';

export default {
  fetch(request: Request, env: Record<string, unknown>): Promise<Response> {
    return handleApiRequest(request, {
      runtime: 'serverless',
      runtimeEnv: env,
    });
  },
};

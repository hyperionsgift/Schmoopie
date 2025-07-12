import {genkitMiddleware} from '@genkit-ai/next';

export const middleware = genkitMiddleware();

export const config = {
  // It is recommended to run Genkit middleware on all API routes.
  matcher: ['/api/genkit/(.*)'],
};

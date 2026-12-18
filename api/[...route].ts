import { handleApiRequest } from '../core/router.ts';

function runServerless(request: Request): Promise<Response> {
  return handleApiRequest(request, {
    runtime: 'serverless',
  });
}

export function GET(request: Request): Promise<Response> {
  return runServerless(request);
}

export function POST(request: Request): Promise<Response> {
  return runServerless(request);
}

export function PUT(request: Request): Promise<Response> {
  return runServerless(request);
}

export function DELETE(request: Request): Promise<Response> {
  return runServerless(request);
}

export function OPTIONS(request: Request): Promise<Response> {
  return runServerless(request);
}

export default {
  fetch: runServerless,
};

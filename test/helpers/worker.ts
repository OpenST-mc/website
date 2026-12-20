import { pathToFileURL } from 'node:url';

const workerUrl = pathToFileURL(`${process.cwd()}/workers/src/index.js`).href;

/** Execute real Worker routes with isolated runtime bindings. */
export const { default: worker } = (await import(/* @vite-ignore */ workerUrl)) as {
  default: { fetch(request: Request, env: Record<string, unknown>): Promise<Response> };
};

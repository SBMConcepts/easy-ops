import { httpServerHandler } from 'cloudflare:node'

interface WorkerEnv {
  [key: string]: unknown
}

type WorkerFetchHandler = ReturnType<typeof httpServerHandler>
type WorkerExecutionContext = Parameters<WorkerFetchHandler['fetch']>[2]

let serverReady: Promise<WorkerFetchHandler> | null = null

function hydrateProcessEnv(env: WorkerEnv | undefined): void {
  if (!env || typeof env !== 'object') return
  for (const [key, value] of Object.entries(env)) {
    if (typeof value === 'string' && !process.env[key]) {
      process.env[key] = value
    }
  }
}
function getSessionSecret(env: { AUTH0_SESSION_SECRET?: string }): string {
  const secret = env.AUTH0_SESSION_SECRET?.trim()
  if (!secret) {
    throw new Error('AUTH0_SESSION_SECRET must be set in production')
  }
  return secret
}

async function getHandler(env: WorkerEnv | undefined): Promise<WorkerFetchHandler> {
  hydrateProcessEnv(env)
  if (!serverReady) {
    serverReady = (async () => {
      const { default: app } = await import('../server/app.js')
      // Workers expose the Express app through a virtual port; no real socket is opened.
      app.listen(3000)
      return httpServerHandler({ port: 3000 })
    })().catch((err) => {
      serverReady = null
      throw err
    })
  }
  return serverReady
}

export default {
  async fetch(request: Request, env: WorkerEnv, ctx: WorkerExecutionContext): Promise<Response> {
    const handler = await getHandler(env)
    return handler.fetch(request, env, ctx)
  },
}

import { httpServerHandler } from 'cloudflare:node'
import { env as processEnv } from 'process'

type WorkerFetchHandler = ReturnType<typeof httpServerHandler>
type WorkerExecutionContext = Parameters<WorkerFetchHandler['fetch']>[2]

interface WorkerEnv {
  AUTH0_SESSION_SECRET?: string
  [key: string]: unknown
}

const VIRTUAL_PORT = 3000

let serverReady: Promise<WorkerFetchHandler> | null = null

function hydrateProcessEnv(workerEnv: WorkerEnv | undefined): void {
  if (!workerEnv || typeof workerEnv !== 'object') return
  const target = (globalThis.process?.env ?? processEnv) as Record<string, string | undefined>
  for (const [key, value] of Object.entries(workerEnv)) {
    if (typeof value === 'string' && value.length > 0 && !target[key]) {
      target[key] = value
    }
  }
}

async function getHandler(workerEnv: WorkerEnv | undefined): Promise<WorkerFetchHandler> {
  hydrateProcessEnv(workerEnv)

  if (!serverReady) {
    serverReady = (async () => {
      const { default: app } = await import('../server/app.js')
      // Workers expose the Express app through a virtual port; no real socket is opened.
      app.listen(VIRTUAL_PORT)
      return httpServerHandler({ port: VIRTUAL_PORT })
    })().catch((err) => {
      serverReady = null
      throw err
    })
  }

  return serverReady
}

export default {
  async fetch(
    request: Request,
    workerEnv: WorkerEnv,
    ctx: WorkerExecutionContext
  ): Promise<Response> {
    const handler = await getHandler(workerEnv)
    return handler.fetch(request, workerEnv, ctx)
  },
}

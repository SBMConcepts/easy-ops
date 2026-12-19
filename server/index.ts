import http from 'http'
import app from './app.js'

const parsedPort = Number.parseInt(process.env.PORT || '3000', 10)
const PORT = Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : 3000
const HOST = process.env.HOST || '0.0.0.0'

const server = http.createServer(app)
server.keepAliveTimeout = 65_000
server.headersTimeout = 66_000

server.on('error', (err: NodeJS.ErrnoException) => {
  console.error(`[server] Failed to bind ${HOST}:${PORT}:`, err.message)
  process.exit(1)
})

server.listen(PORT, HOST, () => {
  console.log('=======================================================')
  console.log(' EasyOps Backend Server Running')
  console.log(` Environment : ${process.env.NODE_ENV || 'development'}`)
  console.log(` Target Host : http://${HOST}:${PORT}`)
  console.log(` App Base URL: ${process.env.APP_BASE_URL || 'https://app.easyops.co.za'}`)
  console.log('=======================================================')
})

// -----------------------------------------------------------------------------
// Graceful Shutdown Handlers (SIGINT / SIGTERM)
// -----------------------------------------------------------------------------
let shuttingDown = false

const handleShutdown = (signal: string) => {
  if (shuttingDown) return
  shuttingDown = true

  console.log(`\n[${signal}] Initiating graceful server shutdown...`)

  const forceTimer = setTimeout(() => {
    console.error('Forced shutdown timeout reached. Terminating process.')
    process.exit(1)
  }, 10_000)
  forceTimer.unref()

  server.close((err) => {
    clearTimeout(forceTimer)
    if (err) {
      console.error('Error closing HTTP server:', err)
      process.exit(1)
    }
    console.log('HTTP server closed. Exiting process cleanly.')
    process.exit(0)
  })

  // Close idle keep-alive sockets immediately in Node 18.2+ / 24
  server.closeIdleConnections?.()
}

process.on('SIGINT', () => handleShutdown('SIGINT'))
process.on('SIGTERM', () => handleShutdown('SIGTERM'))

export default server

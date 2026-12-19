import { Request, Response, NextFunction } from 'express'

export interface HttpError extends Error {
  status?: number
  statusCode?: number
  type?: string
}

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({
    error: 'Endpoint Not Found',
    status: 404,
    path: req.originalUrl,
    timestamp: new Date().toISOString(),
  })
}

export function errorHandler(err: unknown, _req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) {
    return next(err)
  }

  const httpErr = (typeof err === 'object' && err !== null ? err : {}) as HttpError
  const rawStatus =
    typeof httpErr.statusCode === 'number'
      ? httpErr.statusCode
      : typeof httpErr.status === 'number'
        ? httpErr.status
        : 500

  const statusCode = rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500
  const isProd = process.env.NODE_ENV === 'production'

  console.error('[Unhandled API Error]:', err)

  const message =
    isProd && statusCode === 500
      ? 'Internal Server Error'
      : httpErr.message || 'An unexpected server error occurred.'

  return res.status(statusCode).json({
    error: message,
    status: statusCode,
  })
}

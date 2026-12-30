// Vercel serverless entry. vercel.json rewrites every /api/* path here; Hono routes on the original URL.
import app from '../server/app.js'

const handler = (request: Request) => app.fetch(request)

export const GET = handler
export const POST = handler
export const PATCH = handler
export const PUT = handler
export const DELETE = handler

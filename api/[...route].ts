// Vercel serverless entry: every /api/* request is handled by the Hono app.
import app from '../server/app.js'

const handler = (request: Request) => app.fetch(request)

export const GET = handler
export const POST = handler
export const PATCH = handler
export const DELETE = handler

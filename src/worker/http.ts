export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

export function errorResponse(status: number, code: string, message: string): Response {
  return json({ error: { code, message } }, status)
}

/** Adds the headers every response should carry. Custom HTML frames set stricter ones themselves. */
export function secure(response: Response, contentSecurityPolicy: string | null): Response {
  const secured = new Response(response.body, response)
  secured.headers.set('X-Content-Type-Options', 'nosniff')
  secured.headers.set('Referrer-Policy', 'no-referrer')
  if (secured.headers.has('Content-Security-Policy')) return secured
  secured.headers.set('X-Frame-Options', 'DENY')
  if (contentSecurityPolicy) {
    secured.headers.set('Content-Security-Policy', contentSecurityPolicy)
  }
  return secured
}

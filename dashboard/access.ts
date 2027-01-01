import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'

export const issuer = 'https://swarmolish.cloudflareaccess.com'
export const keys = createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer))

export interface Access {
  ACCESS_AUD: string
  OWNER_EMAIL: string
}

export async function authorized(request: Request, env: Access, getKey: JWTVerifyGetKey) {
  const token = request.headers.get('Cf-Access-Jwt-Assertion')
  if (new URL(request.url).origin !== 'https://analytics.swarmolish.com' ||
      !token || !env.ACCESS_AUD || !env.OWNER_EMAIL) return false
  try {
    const { payload } = await jwtVerify(token, getKey, {
      issuer, audience: env.ACCESS_AUD, algorithms: ['RS256'], requiredClaims: ['exp', 'email'],
    })
    return payload.type === 'app' && payload.email === env.OWNER_EMAIL
  } catch (error) {
    console.warn('Access verification failed', { reason: error instanceof Error ? error.name : 'unknown' })
    return false
  }
}

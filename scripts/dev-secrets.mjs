// scripts/dev-secrets.mjs
// Creates the local-only secret files docker-compose.yml expects.
// Idempotent: existing files are never overwritten, so re-running cannot
// rotate a password out from under an existing database volume.
//
// Usage: npm run db:up (runs this automatically)
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'

const secretsDir = join(process.cwd(), 'secrets')
mkdirSync(secretsDir, { recursive: true })

function ensureSecret(file, value) {
  const target = join(secretsDir, file)
  if (existsSync(target)) {
    console.log(`secrets/${file} already exists, leaving it untouched.`)
    return
  }
  writeFileSync(target, `${value}\n`, { encoding: 'utf8', mode: 0o600 })
  console.log(`created secrets/${file}`)
}

// Must match DATABASE_URL in .env (postgres:postgres@127.0.0.1:55433/time_table).
ensureSecret('db_password.txt', process.env.DB_PASSWORD || 'postgres')
ensureSecret('nextauth_secret.txt', randomBytes(32).toString('hex'))
ensureSecret('sms_api_key.txt', 'local-dev-noop')

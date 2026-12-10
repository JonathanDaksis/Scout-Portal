// One-time setup: creates starting data and your admin account in MongoDB.
// Usage: npm run setup -- you@example.com "your-password" "Your Name"
import { closeDb } from '../server/db.js'
import { seedIfEmpty, upsertAdmin } from '../server/seed.js'

try { process.loadEnvFile('.env') } catch { /* env may come from the shell instead */ }

const [email, password, ...nameParts] = process.argv.slice(2)
if (!email || !password) {
  console.error('Usage: npm run setup -- you@example.com "your-password" "Your Name"')
  process.exit(1)
}
if (password.length < 8) {
  console.error('Password must be at least 8 characters.')
  process.exit(1)
}

try {
  await seedIfEmpty()
  const result = await upsertAdmin(email, password, nameParts.join(' '))
  console.log(`✔ Starting data ready. Admin account ${result}: ${email.toLowerCase()}`)
} catch (err) {
  console.error('✖ Setup failed:', err instanceof Error ? err.message : err)
  process.exitCode = 1
} finally {
  await closeDb()
}

import { loadBootstrap, readSecrets } from './infisical.mjs'
loadBootstrap()
try {
  const names = ['HEVY-CLIENT-ID', 'HEVY-CLIENT-SECRET']
  await readSecrets(names)
  for (const name of names) console.log(`${name}: available`)
} catch (error) { console.error(error.message); process.exitCode = 1 }

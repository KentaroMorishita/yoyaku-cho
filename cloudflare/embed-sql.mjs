import { readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const names = [
  "db/migrations/001_init.sql",
  "db/migrations/002_seat.sql",
  "db/seed.sql",
]
const files = Object.fromEntries(
  names.map((name) => [name, readFileSync(join(root, name), "utf8")])
)
const out = join(root, "cloudflare/generated/sql-bundle.ts")
writeFileSync(
  out,
  `// embed-sql.mjs が db/ の SQL から生成する。手で編集しない。\nexport const sqlFiles: Readonly<Record<string, string>> = ${JSON.stringify(files, null, 2)}\n`
)
console.log(`wrote ${out}`)

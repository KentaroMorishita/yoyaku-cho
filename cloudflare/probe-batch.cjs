// ローカルの D1（miniflare）で、batch の巻き戻しと ALTER+INSERT を見る。
// 予約帖のデータベースとは別の置き場を使う。デプロイはしない。
const path = require("node:path")
const { getPlatformProxy } = require("wrangler")

async function main() {
  const proxy = await getPlatformProxy({
    configPath: path.join(__dirname, "wrangler.jsonc"),
    persist: { path: "/tmp/yoyaku-d1-probe" },
  })
  const db = proxy.env.DB
  await db.prepare("CREATE TABLE IF NOT EXISTS probe (id INTEGER PRIMARY KEY, name TEXT)").run()
  await db.prepare("DELETE FROM probe").run()

  let batchError = ""
  try {
    await db.batch([
      db.prepare("INSERT INTO probe (id, name) VALUES (?1, ?2)").bind(1, "first"),
      db.prepare("INSERT INTO probe (id, name) VALUES (?1, ?2)").bind(1, "duplicate"),
    ])
  } catch (error) {
    batchError = error instanceof Error ? error.message : String(error)
  }
  const after = await db.prepare("SELECT id, name FROM probe").all()

  await db.prepare("CREATE TABLE IF NOT EXISTS people (id INTEGER PRIMARY KEY, name TEXT)").run()
  let alterError = ""
  try {
    await db.batch([
      db.prepare("ALTER TABLE people ADD COLUMN seat TEXT NOT NULL DEFAULT ''"),
      db.prepare("INSERT INTO people (name, seat) VALUES (?1, ?2)").bind("青木", "window"),
    ])
  } catch (error) {
    alterError = error instanceof Error ? error.message : String(error)
  }
  const people = await db.prepare("SELECT name, seat FROM people").all()
  console.log(JSON.stringify({
    batchRolledBack: after.results.length === 0,
    batchError,
    alterAndInsert: alterError === "" && people.results.length === 1,
    alterError,
  }, null, 2))
  await proxy.dispose()
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

import process from "node:process"
import { run } from "../generated/node_modules/@seseragi/runtime/src/effect.js"
import { liveProcess } from "../generated/node_modules/@seseragi/runtime/src/process.js"
import { serviceSuccess } from "../generated/node_modules/@seseragi/runtime/src/service.js"
import { handle } from "../generated/dist/packages/yoyaku-cho/0.1.0/http/serve.js"
import { prepare } from "../generated/dist/packages/yoyaku-cho/0.1.0/db/store.js"
import { stamped } from "../generated/dist/packages/yoyaku-cho/0.1.0/http/today.js"
import { dateProcesses, tokyoClock } from "./clock.ts"
import { createD1Sqlite, databaseHandle, type D1Database, type SqlStats } from "./d1.ts"
import { sqlFileSystem } from "./files.ts"
import { assetRequest, fromFetch, toFetch, type SeseragiResponse } from "./http.ts"

type Env = {
  DB: D1Database
  ASSETS: { fetch: (request: Request) => Promise<Response> }
  YOYAKU_TODAY?: string
}

const consoleService = {
  print: async (value: string) => {
    console.log(value)
    return serviceSuccess(undefined)
  },
  println: async (value: string) => {
    console.log(value)
    return serviceSuccess(undefined)
  },
  error: async (value: string) => {
    console.error(value)
    return serviceSuccess(undefined)
  },
  errorLine: async (value: string) => {
    console.error(value)
    return serviceSuccess(undefined)
  },
  flush: async () => serviceSuccess(undefined),
}

function freshStats(): SqlStats {
  return { queries: 0, executes: 0, batches: 0, rowsRead: 0, rowsWritten: 0, sqlMs: 0 }
}

function host(db: D1Database, stats: SqlStats) {
  return {
    sqlite: createD1Sqlite(db, stats),
    console: consoleService,
    fileSystem: sqlFileSystem,
    process: liveProcess,
    childProcesses: dateProcesses,
  }
}

function publishToday(override: string | undefined) {
  const clock = tokyoClock()
  const today = override !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(override) ? override : clock.date
  process.env.YOYAKU_TODAY = today
  return today
}

let ready: Promise<void> | undefined

async function ensureSchema(env: Env, today: string) {
  if (ready !== undefined) {
    await ready
    return
  }
  const stats = freshStats()
  const pending = (async () => {
    const environment = host(env.DB, stats)
    const database = databaseHandle()
    const stamp = await run(stamped(undefined), environment)
    if (stamp.kind === "failure") throw new Error(String(stamp.error))
    const prepared = await run(prepare(database)(stamp.value), environment)
    if (prepared.kind === "failure") throw new Error(String(prepared.error))
  })()
  ready = pending
  try {
    await pending
    console.log(JSON.stringify({ event: "schema", today, ...stats }))
  } catch (cause) {
    ready = undefined
    throw cause
  }
}

function text(status: number, body: string): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8" },
  })
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const asset = assetRequest(request)
    if (asset !== undefined) return env.ASSETS.fetch(asset)

    const started = performance.now()
    const url = new URL(request.url)
    try {
      const today = publishToday(env.YOYAKU_TODAY)
      await ensureSchema(env, today)
      const stats = freshStats()
      const environment = host(env.DB, stats)
      const incoming = await fromFetch(request)
      const outcome = await run(handle(databaseHandle())(incoming), environment)
      const ms = Math.round((performance.now() - started) * 10) / 10
      stats.sqlMs = Math.round(stats.sqlMs * 10) / 10
      if (outcome.kind === "failure") {
        console.log(JSON.stringify({ event: "effect-failure", path: url.pathname, ms, error: String(outcome.error) }))
        return text(500, "台帳を開けませんでした")
      }
      const response = outcome.value as SeseragiResponse
      console.log(JSON.stringify({
        event: "request",
        method: request.method,
        path: url.pathname,
        status: response.status,
        ms,
        ...stats,
      }))
      return toFetch(response, request.method)
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "台帳を開けませんでした"
      console.error(JSON.stringify({ event: "defect", path: url.pathname, message }))
      return text(500, message)
    }
  },
}

// Seseragi の sqlite Effect は、実行時に environment.sqlite の非同期メソッドを待つ。
// 公式の bun ドライバ（createSqliteProvider の DriverDatabase）は query も
// execute も同期関数なので、Promise を返す D1 をそこへ渡すと行ではなく
// Promise 自体を行として扱ってしまう。ここではドライバを使わず、
// Effect が待つサービスそのものを D1 で実装する。

export type SqlStats = {
  queries: number
  executes: number
  batches: number
  rowsRead: number
  rowsWritten: number
  sqlMs: number
}

export type D1Meta = {
  changes?: number
  last_row_id?: number
  rows_read?: number
  rows_written?: number
}

export type D1Prepared = {
  bind: (...values: ReadonlyArray<string | number | null>) => D1Prepared
  all: () => Promise<{ results?: ReadonlyArray<unknown>; meta?: D1Meta }>
  run: () => Promise<{ meta?: D1Meta }>
}

export type D1Database = {
  prepare: (sql: string) => D1Prepared
  batch: (statements: ReadonlyArray<D1Prepared>) => Promise<ReadonlyArray<{ meta?: D1Meta }>>
}

type Statement = { sql: string; values: ReadonlyArray<unknown> }
type ExecuteResult = { changes: number; lastInsertRowId: number }
type Queued = { statements: D1Prepared[] }

const databaseToken = Object.freeze({ kind: "yoyaku-d1" })

export function databaseHandle(): object {
  return databaseToken
}

function success<T>(value: T) {
  return { kind: "success" as const, value }
}

function failure(operation: string, cause: unknown) {
  const error = cause as { code?: unknown; message?: unknown }
  return {
    kind: "failure" as const,
    error: {
      tag: "DriverFailure" as const,
      value: {
        operation,
        code: typeof error?.code === "string" ? error.code : "D1_ERROR",
        message: cause instanceof Error ? cause.message : "D1 の呼び出しに失敗しました",
      },
    },
  }
}

function oneStatement(sql: string): string {
  const trimmed = sql.trim()
  return trimmed.endsWith(";") ? trimmed.slice(0, -1).trim() : trimmed
}

function bound(db: D1Database, statement: Statement): D1Prepared {
  const prepared = db.prepare(oneStatement(statement.sql))
  const values = statement.values.map(bindValue)
  return values.length === 0 ? prepared : prepared.bind(...values)
}

function bindValue(value: unknown): string | number | null {
  if (value === null || typeof value === "string") return value
  if (typeof value === "number" && Number.isFinite(value)) return value
  if (typeof value === "bigint") return Number(value)
  if (value instanceof Uint8Array) {
    throw new TypeError("D1 のこの経路はバイト列のバインドを使っていません")
  }
  throw new TypeError("D1 に渡せない値です")
}

function cell(value: unknown): string | number | null {
  if (value === null || typeof value === "string") return value
  if (typeof value === "bigint") return Number(value)
  if (typeof value === "number" && Number.isFinite(value)) return value
  if (typeof value === "boolean") return value ? 1 : 0
  return null
}

function plainRow(value: unknown): Record<string, string | number | null> {
  if (typeof value !== "object" || value === null) return {}
  const row: Record<string, string | number | null> = {}
  for (const key of Object.keys(value)) {
    row[key] = cell((value as Record<string, unknown>)[key])
  }
  return row
}

function note(stats: SqlStats, meta: D1Meta | undefined, started: number) {
  stats.rowsRead += meta?.rows_read ?? 0
  stats.rowsWritten += meta?.rows_written ?? 0
  stats.sqlMs += performance.now() - started
}

function executed(meta: D1Meta | undefined): ExecuteResult {
  return {
    changes: meta?.changes ?? 0,
    lastInsertRowId: meta?.last_row_id ?? 0,
  }
}

function asStatement(value: unknown): Statement {
  if (typeof value !== "object" || value === null) {
    throw new TypeError("SQL の形が不正です")
  }
  const statement = value as { sql?: unknown; values?: unknown }
  if (typeof statement.sql !== "string" || !Array.isArray(statement.values)) {
    throw new TypeError("SQL の形が不正です")
  }
  return { sql: statement.sql, values: statement.values }
}

export function createD1Sqlite(db: D1Database, stats: SqlStats) {
  const open = new WeakSet<object>()
  open.add(databaseToken)

  return {
    async openMemory() {
      return failure("openMemory", new Error("D1 はメモリ上の別データベースを開きません"))
    },
    async openFile() {
      return success(databaseToken)
    },
    async query(_database: object, statement: unknown) {
      try {
        stats.queries += 1
        const started = performance.now()
        const result = await bound(db, asStatement(statement)).all()
        note(stats, result.meta, started)
        return success({ rows: (result.results ?? []).map(plainRow) })
      } catch (cause) {
        return failure("query", cause)
      }
    },
    async execute(_database: object, statement: unknown) {
      try {
        stats.executes += 1
        const started = performance.now()
        const result = await bound(db, asStatement(statement)).run()
        note(stats, result.meta, started)
        return success(executed(result.meta))
      } catch (cause) {
        return failure("execute", cause)
      }
    },
    // 途中の結果を見ない一連の文は、COMMIT まで貯めて db.batch に渡す。
    // D1 に BEGIN / COMMIT を送っても、呼び出しのあいだでトランザクションは続かない。
    async begin(database: object) {
      if (!open.has(database)) {
        return failure("begin", new Error("D1 のデータベースハンドルではありません"))
      }
      const queued: Queued = { statements: [] }
      return success(queued)
    },
    async transactionQuery() {
      return failure("transactionQuery", new Error("トランザクションの途中の SELECT は D1 の batch では読めません"))
    },
    async transactionExecute(transaction: object, statement: unknown) {
      try {
        const queued = transaction as Queued
        if (!Array.isArray(queued.statements)) {
          return failure("transactionExecute", new Error("トランザクションが開いていません"))
        }
        queued.statements.push(bound(db, asStatement(statement)))
        return success({ changes: 0, lastInsertRowId: 0 })
      } catch (cause) {
        return failure("transactionExecute", cause)
      }
    },
    async commit(transaction: object) {
      const queued = transaction as Queued
      if (!Array.isArray(queued.statements)) {
        return failure("commit", new Error("トランザクションが開いていません"))
      }
      const statements = queued.statements.splice(0)
      if (statements.length === 0) return success(undefined)
      try {
        stats.batches += 1
        stats.executes += statements.length
        const started = performance.now()
        const results = await db.batch(statements)
        const finished = performance.now()
        for (const result of results) {
          stats.rowsRead += result.meta?.rows_read ?? 0
          stats.rowsWritten += result.meta?.rows_written ?? 0
        }
        stats.sqlMs += finished - started
        return success(undefined)
      } catch (cause) {
        return failure("commit", cause)
      }
    },
    async rollback(transaction: object) {
      const queued = transaction as Queued
      if (Array.isArray(queued.statements)) queued.statements.splice(0)
      return success(undefined)
    },
    async close() {
      return success(undefined)
    },
  }
}

import { render } from "../generated/node_modules/@seseragi/runtime/src/path.js"
import { sqlFiles } from "../generated/sql-bundle.ts"

type OpenFile = { bytes: Uint8Array; offset: number }

const encoder = new TextEncoder()
const opens = new WeakMap<object, OpenFile>()

function success<T>(value: T) {
  return { kind: "success" as const, value }
}

function missing(path: string) {
  return {
    kind: "failure" as const,
    error: {
      tag: "FileAccessFailed" as const,
      operation: "openRead",
      code: "ENOENT",
      message: `ファイルがありません: ${path}`,
    },
  }
}

function unused(operation: string) {
  return {
    kind: "failure" as const,
    error: {
      tag: "FileAccessFailed" as const,
      operation,
      code: "ENOTSUP",
      message: `このファイル操作は Worker では使っていません: ${operation}`,
    },
  }
}

function keyOf(path: object): string {
  return render(path).replace(/^\.\//, "")
}

// prepare が読む SQL だけを持つ。CSS とフォントは Worker が静的アセットとして配る。
export const sqlFileSystem = {
  async openRead(path: object) {
    const key = keyOf(path)
    const text = sqlFiles[key]
    if (text === undefined) return missing(key)
    const handle = Object.freeze({ path: key })
    opens.set(handle, { bytes: encoder.encode(text), offset: 0 })
    return success(handle)
  },
  async read(handle: object, limit: number) {
    const open = opens.get(handle)
    if (open === undefined) return missing("?")
    const end = Math.min(open.offset + limit, open.bytes.length)
    const chunk = open.bytes.subarray(open.offset, end)
    open.offset = end
    return success(new Uint8Array(chunk))
  },
  async closeFile(handle: object) {
    opens.delete(handle)
    return success(undefined)
  },
  async exists(path: object) {
    return success(sqlFiles[keyOf(path)] !== undefined)
  },
  async createDirectories() {
    return success(undefined)
  },
  async createDirectory() {
    return success(undefined)
  },
  async openWrite() {
    return unused("openWrite")
  },
  async write() {
    return unused("write")
  },
  async flush() {
    return success(undefined)
  },
  async openDirectory() {
    return unused("openDirectory")
  },
  async readDirectory() {
    return unused("readDirectory")
  },
  async closeDirectory() {
    return success(undefined)
  },
  async metadata() {
    return unused("metadata")
  },
  async symlinkMetadata() {
    return unused("symlinkMetadata")
  },
  async canonicalize(path: object) {
    return success(path)
  },
  async removeFile() {
    return unused("removeFile")
  },
  async removeDirectory() {
    return unused("removeDirectory")
  },
  async move() {
    return unused("move")
  },
  async writeAtomic() {
    return unused("writeAtomic")
  },
  async createTemporary() {
    return unused("createTemporary")
  },
  async temporaryPath() {
    return unused("temporaryPath")
  },
  async cleanupTemporary() {
    return success(undefined)
  },
}

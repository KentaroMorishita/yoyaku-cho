import {
  ChildExited,
  ChildSpawnFailed,
} from "../generated/node_modules/@seseragi/runtime/src/child-process.js"
import { serviceFailure, serviceSuccess } from "../generated/node_modules/@seseragi/runtime/src/service.js"

const encoder = new TextEncoder()

export type TokyoClock = {
  date: string
  time: string
  iso: string
}

export function tokyoClock(now = new Date()): TokyoClock {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now)
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "00"
  const hour = pick("hour") === "24" ? "00" : pick("hour")
  const date = `${pick("year")}-${pick("month")}-${pick("day")}`
  const time = `${hour}:${pick("minute")}`
  return { date, time, iso: `${date}T${hour}:${pick("minute")}:${pick("second")}+09:00` }
}

function output(text: string) {
  return serviceSuccess({
    status: ChildExited(0),
    stdout: encoder.encode(`${text}\n`),
    stderr: new Uint8Array(),
  })
}

// Workers はプロセスを起動できない。Seseragi は date を子プロセスとして呼ぶので、
// その Effect に対して東京の壁時計だけを返す。
export const dateProcesses = {
  async runCaptured(command: {
    executable: { tag: string; value: string }
    arguments: ReadonlyArray<string>
  }) {
    const name = command.executable.tag === "search-path" ? command.executable.value : ""
    const argument = command.arguments[0] ?? ""
    if (name !== "date") {
      return serviceFailure(ChildSpawnFailed("Workers では date 以外を起動できません"))
    }
    const clock = tokyoClock()
    if (argument === "+%F") return output(clock.date)
    if (argument === "+%H:%M") return output(clock.time)
    if (argument === "-Iseconds") return output(clock.iso)
    return serviceFailure(ChildSpawnFailed(`未対応の date 引数です: ${argument}`))
  },
  async runInherited() {
    return serviceFailure(ChildSpawnFailed("Workers では子プロセスを起動できません"))
  },
  async openStreaming() {
    throw new Error("Workers では子プロセスを起動できません")
  },
}

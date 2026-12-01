type Header = { name: string; value: string }

export type SeseragiRequest = {
  method: string
  url: string
  headers: Header[]
  body: Uint8Array
}

export type SeseragiResponse = {
  status: number
  headers: ReadonlyArray<Header>
  body: Uint8Array | { kind: string }
}

export async function fromFetch(request: Request): Promise<SeseragiRequest> {
  const bytes = new Uint8Array(await request.arrayBuffer())
  const headers: Header[] = []
  request.headers.forEach((value, name) => {
    headers.push({ name, value })
  })
  return {
    method: request.method,
    url: request.url,
    headers,
    body: bytes,
  }
}

export function toFetch(response: SeseragiResponse, method: string): Response {
  const headers = new Headers()
  for (const header of response.headers) headers.append(header.name, header.value)
  const body = method === "HEAD" || response.status === 303 || response.status === 204
    ? null
    : response.body instanceof Uint8Array
      ? response.body
      : null
  return new Response(body, { status: response.status, headers })
}

export function assetRequest(request: Request): Request | undefined {
  const url = new URL(request.url)
  const path = url.pathname
  let asset = ""
  if (path === "/favicon.ico" || path === "/assets/favicon.svg") asset = "/favicon.svg"
  else if (path === "/assets/app.css") asset = "/app.css"
  else if (path === "/assets/keys.js") asset = "/keys.js"
  else if (path.startsWith("/assets/fonts/")) {
    const name = path.slice("/assets/fonts/".length)
    if (!/^[\w.-]+$/.test(name)) return undefined
    asset = `/fonts/${name}`
  } else return undefined
  return new Request(new URL(asset, url.origin), request)
}

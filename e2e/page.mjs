// The page of Obsidian that a test works in, through the debugging port of the app.
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** What can be debugged behind a port of this computer */
export const targets = async (port) => (await fetch(`http://127.0.0.1:${port}/json/list`)).json();

/** The page that `find` gives, asked for until it is there. Told to look `tries` times, `every` ms apart. */
export async function connect(find, tries, every) {
  for (let i = 0; i < tries; i++) {
    try {
      const page = await find();
      if (page?.webSocketDebuggerUrl) return await attach(page);
    } catch {
      // not yet
    }
    await sleep(every);
  }
  throw new Error("no page of Obsidian");
}

export async function attach(target) {
  // Android tells of its port by a name that may stand for another address here
  const ws = new WebSocket(target.webSocketDebuggerUrl.replace("localhost", "127.0.0.1"));
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let id = 0;
  const waiting = new Map();
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    waiting.get(msg.id)?.(msg);
    waiting.delete(msg.id);
  };
  const send = async (method, params) => {
    const n = ++id;
    const answer = new Promise((r) => waiting.set(n, r));
    ws.send(JSON.stringify({ id: n, method, params }));
    const msg = await answer;
    if (msg.error) throw new Error(JSON.stringify(msg.error));
    return msg.result;
  };
  return {
    send,
    async eval(expression) {
      const ask = () => send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      // The page may load once more at the start
      const result = await ask().catch((error) => (String(error).includes("context was destroyed") ? sleep(1000).then(ask) : Promise.reject(error)));
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? JSON.stringify(result.exceptionDetails));
      return result.result.value;
    },
    /** A picture of the page, as PNG */
    async screenshot() {
      return Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64");
    },
    close: () => ws.close(),
  };
}

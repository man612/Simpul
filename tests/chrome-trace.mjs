import { open } from 'node:fs/promises';
import { once } from 'node:events';

export async function startChromeTrace(browser, file) {
  const session = await browser.newBrowserCDPSession();
  await session.send('Tracing.start', {
    categories: 'devtools.timeline,disabled-by-default-devtools.timeline,v8,blink.user_timing',
    transferMode: 'ReturnAsStream',
  });
  return async function finish() {
    const completed = once(session, 'Tracing.tracingComplete');
    await session.send('Tracing.end');
    const [{ stream }] = await completed;
    try {
      const output = await open(file, 'wx');
      try {
        let chunk;
        do {
          chunk = await session.send('IO.read', { handle: stream });
          await output.writeFile(Buffer.from(chunk.data, chunk.base64Encoded ? 'base64' : 'utf8'));
        } while (!chunk.eof);
      } finally {
        await output.close();
      }
    } finally {
      await session.send('IO.close', { handle: stream });
      await session.detach();
    }
  };
}

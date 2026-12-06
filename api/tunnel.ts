import { spawn, ChildProcess } from 'node:child_process';
import { createInterface } from 'node:readline';
import { readFile, writeFile, rename, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';

export function startTunnel(port: number, onAddress: (url: URL) => Promise<void>) {
  let stopped = false,
    child: ChildProcess | undefined,
    timer: NodeJS.Timeout | undefined;
  let queue = Promise.resolve();
  function connect() {
    child = spawn(
      'ssh',
      [
        '-F',
        '/dev/null',
        '-T',
        '-o',
        'BatchMode=yes',
        '-o',
        'IdentityAgent=none',
        '-o',
        'IdentityFile=none',
        '-o',
        'StrictHostKeyChecking=accept-new',
        '-o',
        'UserKnownHostsFile=' + resolve(tmpdir(), 'secret-santa-lhr-known-hosts'),
        '-o',
        'ConnectTimeout=12',
        '-o',
        'ServerAliveInterval=20',
        '-o',
        'ServerAliveCountMax=3',
        '-o',
        'ExitOnForwardFailure=yes',
        '-R',
        '80:127.0.0.1:' + port,
        'nokey@localhost.run',
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );
    const lines = createInterface({ input: child.stdout! });
    child.stderr?.resume();
    lines.on('line', (line) => {
      const match = line.match(
        /tunneled with tls termination, (https:\/\/[a-z\d-]+\.app\.lhr\.life)\b/i
      );
      if (!match) return;
      queue = queue
        .then(async () => {
          if (stopped) return;
          const url = new URL(match[1]);
          const path = resolve('.env');
          const env = await readFile(path, 'utf8');
          const entry = 'MINI_APP_URL=' + url.origin;
          const updated = /^MINI_APP_URL=.*$/m.test(env)
            ? env.replace(/^MINI_APP_URL=.*$/m, entry)
            : env.trimEnd() + '\n' + entry + '\n';
          const temp = resolve('.env.local.' + randomUUID());
          try {
            await writeFile(temp, updated, { flag: 'wx', mode: 0o600 });
            await rename(temp, path);
          } finally {
            await rm(temp, { force: true });
          }
          await onAddress(url);
          console.log('Mini App HTTPS', url.origin);
        })
        .catch((e) =>
          console.error(
            'Не удалось обновить адрес туннеля',
            e instanceof Error ? e.name : 'unknown'
          )
        );
    });
    child.on('error', () => console.error('Не удалось запустить ssh для dev-туннеля'));
    child.on('close', () => {
      lines.close();
      if (!stopped) timer = setTimeout(connect, 5000);
    });
  }
  connect();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    child?.kill();
  };
}

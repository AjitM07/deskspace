import { spawn } from 'node:child_process';
import { createServer } from 'vite';
import electronPath from 'electron';
import { buildMainAndPreload } from './build-main.mjs';

async function start() {
  const viteServer = await createServer({
    configFile: 'vite.config.ts',
  });
  await viteServer.listen();
  const port = viteServer.config.server.port;
  const devUrl = `http://localhost:${port}`;
  console.log(`[DESKSPACE] Vite dev server ready at ${devUrl}`);

  await buildMainAndPreload();

  const cleanEnv = { ...process.env, DESKSPACE_DEV_URL: devUrl };
  delete cleanEnv.ELECTRON_RUN_AS_NODE;

  const child = spawn(String(electronPath), ['.'], {
    stdio: 'inherit',
    env: cleanEnv,
  });

  child.on('close', async (code) => {
    await viteServer.close();
    process.exit(code ?? 0);
  });
}

start().catch((err) => {
  console.error(err);
  process.exit(1);
});

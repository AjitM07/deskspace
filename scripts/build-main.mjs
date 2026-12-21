import esbuild from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const sharedOptions = {
  bundle: true,
  platform: 'node',
  target: 'node22',
  external: ['electron', 'better-sqlite3', 'koffi'],
  sourcemap: true,
  logLevel: 'info',
};

export async function buildMainAndPreload() {
  await Promise.all([
    esbuild.build({
      ...sharedOptions,
      entryPoints: [path.join(root, 'src/main/index.ts')],
      outfile: path.join(root, 'dist/main/index.js'),
      format: 'cjs',
    }),
    esbuild.build({
      ...sharedOptions,
      entryPoints: [path.join(root, 'src/preload/index.ts')],
      outfile: path.join(root, 'dist/preload/index.js'),
      format: 'cjs',
    }),
  ]);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildMainAndPreload().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

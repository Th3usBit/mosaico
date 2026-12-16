// Monta o site estático como no ar: compila a tela e gera os dados com o exportador Java,
// em modo de exemplo (dados fixos, sem internet). Usa o JAVA_HOME do ambiente; sem ele, o `java` do PATH.
import { spawnSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const isWin = process.platform === 'win32';
const dist = resolve(root, 'frontend/dist');

function run(cwd, cmd, args, env = {}) {
  // No Linux, o mvnw vai pelo bash: o git no Windows não guarda a permissão de execução.
  const [c, a] = isWin ? ['cmd.exe', ['/c', cmd, ...args]] : cmd.endsWith('mvnw') ? ['bash', [cmd, ...args]] : [cmd, args];
  const r = spawnSync(c, a, { cwd, stdio: 'inherit', env: { ...process.env, ...env } });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

run(resolve(root, 'frontend'), 'npm', ['run', 'build']);
run(resolve(root, 'backend'), isWin ? '.\\mvnw.cmd' : './mvnw',
  // A pasta vai por variável de ambiente: um caminho com espaço quebraria a linha de argumentos.
  ['-q', 'spring-boot:run'], { MOSAICO_SOURCE: 'fixture', MOSAICO_EXPORT_DIR: dist });

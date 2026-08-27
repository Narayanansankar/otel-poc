import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';
import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export type ManagedServiceName =
  | 'template-service'
  | 'monarcha-service'
  | 'notify-service'
  | 'onchain-service';

export interface ManagedService {
  name: ManagedServiceName;
  port: number;
  dir: string;
  healthPath: string;
}

export const MANAGED_SERVICES: ManagedService[] = [
  { name: 'template-service', port: 4001, dir: 'template-service', healthPath: '/health' },
  { name: 'monarcha-service', port: 4002, dir: 'monarcha-service', healthPath: '/health' },
  { name: 'notify-service',   port: 4003, dir: 'notify-service',   healthPath: '/health' },
  { name: 'onchain-service',  port: 4004, dir: 'onchain-service',  healthPath: '/health' },
];

@Injectable()
export class ServiceControlService {
  private readonly log = new Logger(ServiceControlService.name);
  // __dirname = .../apps/main-service/src  →  go up 3 levels to klefki-credential-poc root
  private readonly repoRoot = join(__dirname, '..', '..', '..');
  private readonly children = new Map<string, ChildProcess>();

  async status(): Promise<{ name: ManagedServiceName; port: number; up: boolean }[]> {
    return Promise.all(
      MANAGED_SERVICES.map(async (svc) => ({
        name: svc.name,
        port: svc.port,
        up: await this.isUp(svc),
      })),
    );
  }

  async stop(name: ManagedServiceName): Promise<{ ok: true; stopped: boolean }> {
    const svc = this.require(name);
    const child = this.children.get(name);
    if (child?.pid) {
      this.killPid(child.pid);
      this.children.delete(name);
    }
    const pids = await this.pidsOnPort(svc.port);
    for (const pid of pids) {
      this.killPid(pid);
    }
    this.log.warn(`stopped ${name} (port ${svc.port})`);
    return { ok: true, stopped: pids.length > 0 || Boolean(child) };
  }

  async start(
    name: ManagedServiceName,
    waitMs = 10000,
  ): Promise<{ ok: true; alreadyUp?: boolean; started?: boolean; up: boolean }> {
    const svc = this.require(name);
    if (await this.isUp(svc)) {
      this.log.log(`${name} already up`);
      return { ok: true, alreadyUp: true, up: true };
    }

    const cwd = join(this.repoRoot, 'apps', svc.dir);
    const tsxCjs = join(this.repoRoot, 'node_modules', 'tsx', 'dist', 'cjs.cjs');
    if (!existsSync(join(cwd, 'src', 'main.ts'))) {
      this.log.error(`cannot start ${name}: missing ${cwd}/src/main.ts`);
      return { ok: true, started: false, up: false };
    }

    const pathSep = process.platform === 'win32' ? ';' : ':';
    this.log.warn(`auto-starting ${name} via ${process.execPath} -r tsx/cjs (cwd ${cwd})`);
    const child = spawn(
      process.execPath,
      ['-r', existsSync(tsxCjs) ? tsxCjs : 'tsx/cjs', 'src/main.ts'],
      {
        cwd,
        env: {
          ...process.env,
          PATH: `${join(this.repoRoot, 'node_modules', '.bin')}${pathSep}${process.env.PATH ?? ''}`,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: true,
      },
    );
    child.stdout?.on('data', (buf: Buffer) => {
      this.log.log(`[${name}] ${buf.toString().trim()}`);
    });
    child.stderr?.on('data', (buf: Buffer) => {
      this.log.error(`[${name}] ${buf.toString().trim()}`);
    });
    child.on('exit', (code, signal) => {
      this.log.warn(`${name} exited code=${code} signal=${signal}`);
      this.children.delete(name);
    });
    child.unref();
    this.children.set(name, child);

    const deadline = Date.now() + waitMs;
    while (Date.now() < deadline) {
      if (await this.isUp(svc)) {
        this.log.log(`${name} is up after restart`);
        return { ok: true, started: true, up: true };
      }
      await new Promise((r) => setTimeout(r, 300));
    }
    this.log.error(`${name} still down after ${waitMs}ms (pid ${child.pid ?? '?'})`);
    return { ok: true, started: true, up: false };
  }

  async isUpByName(name: ManagedServiceName): Promise<boolean> {
    const svc = MANAGED_SERVICES.find((s) => s.name === name);
    if (!svc) return false;
    return this.isUp(svc);
  }

  private killPid(pid: number): void {
    if (process.platform === 'win32') {
      // taskkill /F /T kills the process and its children
      execFile('taskkill', ['/F', '/T', '/PID', String(pid)], () => {});
      return;
    }
    try {
      process.kill(-pid, 'SIGTERM');
    } catch {
      try {
        process.kill(pid, 'SIGTERM');
      } catch {
        /* already gone */
      }
    }
  }

  private require(name: ManagedServiceName): ManagedService {
    const svc = MANAGED_SERVICES.find((s) => s.name === name);
    if (!svc) throw new Error(`unknown service ${name}`);
    return svc;
  }

  private async isUp(svc: ManagedService): Promise<boolean> {
    try {
      const res = await axios.get(`http://127.0.0.1:${svc.port}${svc.healthPath}`, {
        timeout: 800,
        validateStatus: () => true,
      });
      return res.status >= 200 && res.status < 300;
    } catch {
      return false;
    }
  }

  private async pidsOnPort(port: number): Promise<number[]> {
    if (process.platform === 'win32') {
      try {
        // netstat -ano lists all connections; grep for the port in LISTENING state
        const { stdout } = await execFileAsync('netstat', ['-ano']);
        const regex = new RegExp(`:${port}\\s+.*LISTENING\\s+(\\d+)`, 'gm');
        const pids: number[] = [];
        let m: RegExpExecArray | null;
        while ((m = regex.exec(stdout)) !== null) {
          const pid = Number(m[1]);
          if (Number.isFinite(pid) && pid > 0) pids.push(pid);
        }
        return [...new Set(pids)];
      } catch {
        return [];
      }
    }
    // POSIX
    try {
      const { stdout } = await execFileAsync('lsof', ['-tiTCP:' + String(port), '-sTCP:LISTEN']);
      return stdout
        .split('\n')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isFinite(n) && n > 0);
    } catch {
      return [];
    }
  }
}

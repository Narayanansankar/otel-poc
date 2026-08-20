import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export type ManagedServiceName =
  | 'inventory-service'
  | 'payment-service'
  | 'notification-service'
  | 'chain-service'
  | 'chain-rpc-node'
  | 'smtp-sink';

export interface ManagedService {
  name: ManagedServiceName;
  port: number;
  dir: string;
  healthPath: string;
}

export const MANAGED_SERVICES: ManagedService[] = [
  {
    name: 'inventory-service',
    port: 4001,
    dir: 'inventory-service',
    healthPath: '/health',
  },
  {
    name: 'payment-service',
    port: 4002,
    dir: 'payment-service',
    healthPath: '/health',
  },
  {
    name: 'notification-service',
    port: 4003,
    dir: 'notification-service',
    healthPath: '/health',
  },
  {
    name: 'chain-service',
    port: 4004,
    dir: 'chain-service',
    healthPath: '/health',
  },
  {
    name: 'chain-rpc-node',
    port: 4104,
    dir: 'chain-rpc-node',
    healthPath: '/health',
  },
  {
    name: 'smtp-sink',
    port: 2526,
    dir: 'smtp-sink',
    healthPath: '/health',
  },
];

@Injectable()
export class ServiceControlService {
  private readonly log = new Logger(ServiceControlService.name);
  private readonly repoRoot = join(__dirname, '..', '..', '..');
  private readonly children = new Map<string, ChildProcess>();

  async status(): Promise<{ name: ManagedServiceName; port: number; up: boolean }[]> {
    const rows = await Promise.all(
      MANAGED_SERVICES.map(async (svc) => ({
        name: svc.name,
        port: svc.port,
        up: await this.isUp(svc),
      })),
    );
    return rows;
  }

  async stop(name: ManagedServiceName): Promise<{ ok: true; stopped: boolean }> {
    const svc = this.require(name);
    const child = this.children.get(name);
    if (child?.pid) {
      this.killTree(child.pid);
      this.children.delete(name);
    }
    const pids = await this.pidsOnPort(svc.port);
    for (const pid of pids) {
      this.killTree(pid);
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
    const tsxCli = join(this.repoRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs');
    if (!existsSync(tsxCli) || !existsSync(join(cwd, 'src', 'main.ts'))) {
      this.log.error(`cannot start ${name}: missing ${tsxCli} or ${cwd}/src/main.ts`);
      return { ok: true, started: false, up: false };
    }

    this.log.warn(`auto-starting ${name} via ${process.execPath} ${tsxCli} (cwd ${cwd})`);
    const child = spawn(
      process.execPath,
      [tsxCli, '--tsconfig', 'tsconfig.json', 'src/main.ts'],
      {
        cwd,
        env: {
          ...process.env,
          PATH: `${join(this.repoRoot, 'node_modules', '.bin')}:${process.env.PATH ?? ''}`,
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

  private killTree(pid: number): void {
    try {
      process.kill(-pid, 'SIGTERM');
    } catch {
      try {
        process.kill(pid, 'SIGTERM');
      } catch {
        /* gone */
      }
    }
  }

  private require(name: ManagedServiceName): ManagedService {
    const svc = MANAGED_SERVICES.find((s) => s.name === name);
    if (!svc) {
      throw new Error(`unknown service ${name}`);
    }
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

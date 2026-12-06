import { CanActivate, ExecutionContext, INestApplication, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import type { AddressInfo } from 'node:net';
import { setupHttp } from '../../config/setup-http';
import { MetricsService } from '../../metrics/metrics.service';
import { TransformInterceptor } from '../../shared/sdk';
import { GlobalExceptionFilter } from '../../shared/sdk/errors/filters/global-exception.filter';
import { HardwareController } from './hardware.controller';
import { HardwareException } from './hardware.errors';
import { HardwareService } from './hardware.service';
import {EventEmitter} from 'node:events';
import type {Response} from 'express';

@Injectable()
class HardwareFixtureSession implements CanActivate {
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest();
    if (request.headers.authorization !== 'Bearer fixture-student') throw new UnauthorizedException();
    request.user = {id: 'confirmed-session-owner'}; return true;
  }
}

describe('Hardware API identity, DTO and public error envelopes', () => {
  let app: INestApplication, base: string;
  const hardware = {status: jest.fn(), prepare: jest.fn(), compile: jest.fn()};
  const headers = {'Content-Type': 'application/json', Authorization: 'Bearer fixture-student'};
  beforeAll(async () => {
    const module = await Test.createTestingModule({controllers: [HardwareController], providers: [
      {provide: HardwareService, useValue: hardware},
      {provide: ConfigService, useValue: new ConfigService({app: {corsOrigin: 'https://school.example.test', nodeEnv: 'test'}, logging: {level: 'error', httpSampleRate: 0}, storage: {provider: 'disabled'}, video: {cloudEnabled: false}})},
      {provide: MetricsService, useValue: {active: {inc: jest.fn(), dec: jest.fn()}, record: jest.fn()}},
    ]}).compile();
    app = module.createNestApplication({logger: false}); setupHttp(app);
    app.useGlobalGuards(new HardwareFixtureSession()); app.useGlobalInterceptors(new TransformInterceptor()); app.useGlobalFilters(new GlobalExceptionFilter());
    await app.listen(0, '127.0.0.1');
    base = 'http://127.0.0.1:' + (app.getHttpServer().address() as AddressInfo).port + '/api/v1/hardware';
  });
  afterAll(async () => { await app?.close(); });
  beforeEach(() => {
    Object.values(hardware).forEach(mock => mock.mockReset());
    hardware.status.mockResolvedValue({compiler: {configured: false, verification: 'not-probed'}});
    hardware.prepare.mockResolvedValue({ready: true});
    hardware.compile.mockResolvedValue({compiled: true});
  });
  it('requires a session for metadata and compilation and never accepts owner or worker URL injection', async () => {
    expect((await fetch(base + '/status')).status).toBe(401);
    expect((await fetch(base + '/prepare', {method: 'POST'})).status).toBe(401);
    expect((await fetch(base + '/compile', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{}'})).status).toBe(401);
    const injected = await fetch(base + '/compile', {method: 'POST', headers, body: JSON.stringify({board: 'arduino-uno-r3', source: 'void setup(){}', ownerId: 'another-account', url: 'https://attacker.invalid'})});
    expect(injected.status).toBe(400); expect(hardware.compile).not.toHaveBeenCalled();
    const wrongBoard = await fetch(base + '/compile', {method: 'POST', headers, body: JSON.stringify({board: 'arduino-uno-r4', source: 'code'})});
    expect(wrongBoard.status).toBe(400);
    const large = await fetch(base + '/compile', {method: 'POST', headers, body: JSON.stringify({board: 'arduino-uno-r3', source: 'x'.repeat(32769)})});
    expect(large.status).toBe(400); expect(hardware.compile).not.toHaveBeenCalled();
  });
  it('metadata only calls status and compilation uses the confirmed owner', async () => {
    const status = await fetch(base + '/status', {headers});
    expect(status.status).toBe(200); expect(status.headers.get('cache-control')).toContain('no-store');
    expect(hardware.status).toHaveBeenCalledWith({id: 'confirmed-session-owner'});
    expect(hardware.compile).not.toHaveBeenCalled(); expect(hardware.prepare).not.toHaveBeenCalled();
    const body = {board: 'arduino-uno-r3', source: 'void setup(){}\nvoid loop(){}'};
    expect((await fetch(base + '/compile', {method: 'POST', headers, body: JSON.stringify(body)})).status).toBe(201);
    expect(hardware.compile).toHaveBeenCalledWith({id: 'confirmed-session-owner'}, body, expect.any(AbortSignal));
  });
  it('explicit preparation uses the confirmed owner, no source body and a private uncached response', async () => {
    const response = await fetch(base + '/prepare', {method: 'POST', headers: {Authorization: 'Bearer fixture-student'}});
    expect(response.status).toBe(200); expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.json()).toMatchObject({success: true, data: {ready: true}});
    expect(hardware.prepare).toHaveBeenCalledWith({id: 'confirmed-session-owner'}, expect.any(AbortSignal));
    expect(hardware.compile).not.toHaveBeenCalled();
  });
  it('closing the preparation response aborts work and removes its close listener', async () => {
    const response = Object.assign(new EventEmitter(), {writableEnded: false});
    let signal: AbortSignal | undefined, finish: (() => void) | undefined;
    hardware.prepare.mockImplementation((_actor, activeSignal: AbortSignal) => {
      signal = activeSignal;
      return new Promise(resolve => { finish = () => resolve({ready: true}); });
    });
    const pending = new HardwareController(hardware as unknown as HardwareService).prepare({id: 'confirmed-session-owner'} as never, response as unknown as Response);
    expect(signal?.aborted).toBe(false); response.emit('close'); expect(signal?.aborted).toBe(true);
    finish?.(); await pending;
    expect(response.listenerCount('close')).toBe(0);
  });
  it('retains the hardware code and safe diagnostics through the application exception filter', async () => {
    const diagnostics = [{line: 4, column: 2, severity: 'error', message: 'expected semicolon'}];
    hardware.compile.mockRejectedValue(new HardwareException('HARDWARE_COMPILE_FAILED', 'Mã chưa biên dịch được.', 422, {diagnostics}));
    const response = await fetch(base + '/compile', {method: 'POST', headers, body: JSON.stringify({board: 'arduino-uno-r3', source: 'bad code'})});
    expect(response.status).toBe(422);
    const body = await response.json();
    expect(body).toMatchObject({success: false, error: {code: 'HARDWARE_COMPILE_FAILED', details: {diagnostics}}});
    expect(JSON.stringify(body)).not.toMatch(/fixture-student|confirmed-session-owner|bad code/);
  });
});

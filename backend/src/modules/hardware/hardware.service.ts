import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../redis/redis.service';
import { RequestUser } from '../../shared/sdk';
import { LearningAccessService } from '../progress/learning-access.service';
import { HardwareException } from './hardware.errors';
import { CompileHardwareDto } from './hardware.dto';
import { compilerDiagnostics, compilerFailure, HARDWARE_SOURCE_BYTES, UNO_BOARD, unoFirmwareBytes, validateHardwareSource } from './hardware.policy';
import { hardwareCompilerConfig, HardwareCompilerTransport } from './hardware-transport';

const acquire = `
if redis.call('EXISTS', KEYS[2]) == 1 then return -2 end
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], 60000) end
if count > 6 then return -1 end
redis.call('SET', KEYS[2], ARGV[1], 'PX', 100000)
return count`;
const release = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0`;
const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);

@Injectable()
export class HardwareService {
  constructor(private readonly config: ConfigService, private readonly prisma: PrismaService,
    private readonly access: LearningAccessService, private readonly redis: RedisService,
    private readonly transport: HardwareCompilerTransport) {}

  private compiler() {
    const rawLocal = this.config.get<boolean | string>('HARDWARE_COMPILER_ALLOW_LOCAL_HTTP');
    const local = (rawLocal === true || rawLocal === 'true')
      && (this.config.get('app.nodeEnv') || this.config.get('NODE_ENV')) !== 'production';
    return hardwareCompilerConfig(this.config.get('HARDWARE_COMPILER_URL'), this.config.get('HARDWARE_COMPILER_SECRET'), local);
  }
  private requireCompiler() {
    const config = this.compiler();
    if (!config) throw new HardwareException('HARDWARE_COMPILER_UNAVAILABLE', 'Máy chủ chưa được cấu hình biên dịch Arduino. Quản trị viên cần kết nối dịch vụ biên dịch một lần để mọi người dán mã và nạp trực tiếp trên web. Mã chưa được nạp vào bo.', HttpStatus.SERVICE_UNAVAILABLE, {setupRequired: true});
    return config;
  }
  private currentActor(actor: RequestUser) {
    return this.prisma.$transaction(tx => this.access.actor(tx, actor, 'learning:read'));
  }
  async status(actor: RequestUser) {
    await this.currentActor(actor);
    const configured = Boolean(this.compiler());
    return {sourceBytes: HARDWARE_SOURCE_BYTES, compiler: {configured, status: configured ? 'configured' : 'not-configured', verification: 'not-probed'},
      boards: [
        {id: UNO_BOARD, name: 'Arduino Uno / ATmega328P', language: 'Arduino C/C++', transport: 'web-serial', compilerConfigured: configured},
        {id: 'microbit-v1', name: 'micro:bit V1', language: 'MicroPython', transport: 'web-usb', compiler: 'browser'},
        {id: 'microbit-v2', name: 'micro:bit V2', language: 'MicroPython', transport: 'web-usb', compiler: 'browser'},
      ]};
  }
  async prepare(actor: RequestUser, externalSignal?: AbortSignal) {
    await this.currentActor(actor);
    const config = this.requireCompiler();
    const timeout = AbortSignal.timeout(90000);
    const signal = externalSignal ? AbortSignal.any([timeout, externalSignal]) : timeout;
    const checkSignal = () => {
      if (externalSignal?.aborted) throw new HardwareException('HARDWARE_REQUEST_CANCELLED', 'Đã hủy chuẩn bị bộ biên dịch.', HttpStatus.REQUEST_TIMEOUT);
      if (timeout.aborted) throw new HardwareException('HARDWARE_COMPILER_TIMEOUT', 'Máy chủ biên dịch chưa sẵn sàng trong thời hạn cho phép. Mã của bạn vẫn được giữ.', HttpStatus.GATEWAY_TIMEOUT);
    };
    try { checkSignal(); await this.transport.ready(config, signal); }
    catch (error) {
      checkSignal();
      if (error instanceof HardwareException) throw error;
      throw new HardwareException('HARDWARE_COMPILER_UNAVAILABLE', 'Chưa kết nối được bộ biên dịch Arduino. Mã của bạn vẫn được giữ; hãy thử lại sau.', HttpStatus.SERVICE_UNAVAILABLE);
    }
    checkSignal();
    await this.currentActor(actor);
    checkSignal();
    return {ready: true};
  }
  async compile(actor: RequestUser, dto: CompileHardwareDto, externalSignal?: AbortSignal) {
    const source = validateHardwareSource(dto.board, dto.source);
    await this.currentActor(actor);
    const config = this.requireCompiler();
    const lockToken = randomUUID(), lockKey = 'hardware:compile:flight:' + actor.id;
    let acquired: number;
    try { acquired = Number(await this.redis.getClient().eval(acquire, 2, 'hardware:compile:minute:' + actor.id, lockKey, lockToken)); }
    catch { throw new HardwareException('HARDWARE_RATE_LIMIT_UNAVAILABLE', 'Chưa kiểm tra được hạn mức biên dịch. Vui lòng thử lại sau.', HttpStatus.SERVICE_UNAVAILABLE); }
    if (acquired === -2) throw new HardwareException('HARDWARE_COMPILER_BUSY', 'Tài khoản đang có một yêu cầu biên dịch. Chờ hoàn tất hoặc hủy rồi thử lại.', HttpStatus.CONFLICT);
    if (!Number.isInteger(acquired) || acquired < 1 || acquired > 6) throw new HardwareException('HARDWARE_COMPILE_RATE_LIMIT', 'Mỗi tài khoản biên dịch tối đa 6 lần trong một phút. Vui lòng chờ rồi thử lại.', HttpStatus.TOO_MANY_REQUESTS);
    const timeout = AbortSignal.timeout(90000);
    const signal = externalSignal ? AbortSignal.any([timeout, externalSignal]) : timeout;
    try {
      if (signal.aborted) throw new HardwareException('HARDWARE_REQUEST_CANCELLED', 'Đã hủy yêu cầu biên dịch.', HttpStatus.REQUEST_TIMEOUT);
      let response: {status: number; body: unknown};
      try { response = await this.transport.compile(config, source, signal); }
      catch (error) {
        if (error instanceof HardwareException) throw error;
        if (externalSignal?.aborted) throw new HardwareException('HARDWARE_REQUEST_CANCELLED', 'Đã hủy yêu cầu biên dịch.', HttpStatus.REQUEST_TIMEOUT);
        if (timeout.aborted) throw new HardwareException('HARDWARE_COMPILER_TIMEOUT', 'Bộ biên dịch phản hồi quá lâu. Dịch vụ có thể đang khởi động; hãy thử lại sau.', HttpStatus.GATEWAY_TIMEOUT);
        throw new HardwareException('HARDWARE_COMPILER_UNAVAILABLE', 'Chưa kết nối được bộ biên dịch Arduino. Vui lòng thử lại sau.', HttpStatus.SERVICE_UNAVAILABLE);
      }
      const body = object(response.body) ? response.body : {};
      if (response.status === 401 || response.status === 403) throw new HardwareException('HARDWARE_COMPILER_AUTH_FAILED', 'Kết nối bộ biên dịch cần được quản trị viên kiểm tra.', HttpStatus.SERVICE_UNAVAILABLE);
      const diagnostics = compilerDiagnostics(body.diagnostics, [config.secret]);
      if (response.status === 503 && body.code === 'HARDWARE_COMPILER_FAILED') throw compilerFailure(body.code, diagnostics, body.stage);
      if ([429, 502, 503, 504].includes(response.status)) throw new HardwareException('HARDWARE_COMPILER_BUSY', 'Bộ biên dịch đang bận hoặc chưa sẵn sàng. Mã của bạn vẫn được giữ; hãy thử lại sau.', HttpStatus.SERVICE_UNAVAILABLE);
      if (response.status === 422 || response.status === 400) throw compilerFailure(body.code, diagnostics, body.stage);
      const sourceHash = createHash('sha256').update(source, 'utf8').digest('hex');
      if (response.status !== 200 || body.board !== UNO_BOARD || body.sourceHash !== sourceHash || typeof body.hex !== 'string') {
        throw new HardwareException('HARDWARE_COMPILER_RESPONSE_INVALID', 'Kết quả biên dịch không khớp mã hoặc bo đã chọn. Chưa nạp vào thiết bị.', HttpStatus.BAD_GATEWAY);
      }
      const byteLength = unoFirmwareBytes(body.hex);
      await this.currentActor(actor);
      return {board: UNO_BOARD, hex: body.hex, sourceHash, diagnostics, byteLength, compiled: true};
    } finally {
      try { await this.redis.getClient().eval(release, 1, lockKey, lockToken); } catch { /* The bounded lease expires without deleting another request's lock. */ }
    }
  }
}

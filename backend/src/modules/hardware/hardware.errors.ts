import { HttpStatus } from '@nestjs/common';
import { BaseException } from '../../shared/sdk/errors/base.exception';
import { ErrorCode } from '../../shared/sdk/errors/error-codes.enum';

export type HardwareErrorCode =
  | 'HARDWARE_BOARD_UNSUPPORTED' | 'HARDWARE_SOURCE_INVALID' | 'HARDWARE_COMPILE_FAILED'
  | 'HARDWARE_COMPILER_UNAVAILABLE' | 'HARDWARE_COMPILER_AUTH_FAILED' | 'HARDWARE_COMPILER_BUSY'
  | 'HARDWARE_COMPILER_TIMEOUT' | 'HARDWARE_COMPILER_RESPONSE_INVALID'
  | 'HARDWARE_COMPILE_RATE_LIMIT' | 'HARDWARE_RATE_LIMIT_UNAVAILABLE' | 'HARDWARE_REQUEST_CANCELLED';

/** Stable hardware codes are independent of provider/AI errors and spending. */
export class HardwareException extends BaseException {
  constructor(code: HardwareErrorCode, message: string, status: HttpStatus, details?: unknown) {
    super(message, ErrorCode[code], status, details);
  }
}

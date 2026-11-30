import { Body, Controller, Get, Header, Post, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { CurrentUser, Permissions, RequestUser } from '../../shared/sdk';
import { CompileHardwareDto } from './hardware.dto';
import { HardwareService } from './hardware.service';

@ApiTags('Physical kit compilation')
@ApiBearerAuth('access-token')
@Controller('v1/hardware')
export class HardwareController {
  constructor(private readonly hardware: HardwareService) {}

  @Get('status')
  @Header('Cache-Control', 'private, no-store')
  @Permissions('learning:read')
  status(@CurrentUser() actor: RequestUser) { return this.hardware.status(actor); }

  @Post('compile')
  @Header('Cache-Control', 'private, no-store')
  @Permissions('learning:read')
  @Throttle({default: {limit: 6, ttl: 60000}})
  async compile(@CurrentUser() actor: RequestUser, @Body() dto: CompileHardwareDto, @Res({passthrough: true}) response: Response) {
    const controller = new AbortController();
    const closed = () => { if (!response.writableEnded) controller.abort(); };
    response.once('close', closed);
    try { return await this.hardware.compile(actor, dto, controller.signal); }
    finally { response.removeListener('close', closed); }
  }
}

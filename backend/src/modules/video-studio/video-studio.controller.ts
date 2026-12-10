import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { CurrentUser, Permissions, RequestUser } from '../../shared/sdk';
import { AuthorizeVideoStudioPlanDto, CreateVideoStudioJobDto, VideoStudioPlanDto } from './video-studio.dto';
import { VideoStudioService } from './video-studio.service';

@ApiTags('Educational video studio')
@ApiBearerAuth('access-token')
@Permissions('learning:read')
@Controller('v1/video-studio')
export class VideoStudioController {
  constructor(private readonly studio: VideoStudioService) {}

  private async connected<T>(response: Response, run: (signal: AbortSignal) => Promise<T>) {
    const controller = new AbortController();
    const close = () => { if (!response.writableEnded) controller.abort(); };
    response.once('close', close);
    try { return await run(controller.signal); }
    finally { response.removeListener('close', close); }
  }
  @Get('status') @Header('Cache-Control', 'private, no-store')
  status(@CurrentUser() actor: RequestUser) { return this.studio.status(actor); }

  @Post('plans') @HttpCode(200) @Header('Cache-Control', 'private, no-store')
  @Throttle({default: {limit: 20, ttl: 60000}})
  plan(@CurrentUser() actor: RequestUser, @Body() dto: VideoStudioPlanDto, @Res({passthrough:true}) response: Response) {
    return this.connected(response, signal => this.studio.plan(actor, dto, signal));
  }
  @Post('plans/authorize') @HttpCode(200) @Header('Cache-Control', 'private, no-store')
  @Throttle({default: {limit: 12, ttl: 60000}})
  authorize(@CurrentUser() actor: RequestUser, @Body() dto: AuthorizeVideoStudioPlanDto) {
    return this.studio.authorize(actor, dto.plan);
  }
  @Get('jobs') @Header('Cache-Control', 'private, no-store')
  list(@CurrentUser() actor: RequestUser) { return this.studio.list(actor); }

  @Post('jobs') @Header('Cache-Control', 'private, no-store')
  @Throttle({default: {limit: 20, ttl: 60000}})
  create(@CurrentUser() actor: RequestUser, @Body() dto: CreateVideoStudioJobDto, @Res({passthrough:true}) response: Response) {
    return this.connected(response, signal => this.studio.create(actor, dto, signal));
  }
  @Get('jobs/:id') @Header('Cache-Control', 'private, no-store')
  @Throttle({default: {limit: 40, ttl: 60000}})
  job(@CurrentUser() actor: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Res({passthrough:true}) response: Response) {
    return this.connected(response, signal => this.studio.job(actor, id, signal));
  }
  @Get('jobs/:id/plan') @Header('Cache-Control', 'private, no-store')
  jobPlan(@CurrentUser() actor: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Res({passthrough:true}) response: Response) {
    return this.connected(response, signal => this.studio.jobPlan(actor, id, signal));
  }
  @Get('jobs/:id/video') @Throttle({default: {limit: 10, ttl: 60000}})
  async video(@CurrentUser() actor: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Res() response: Response) {
    const value = await this.connected(response, signal => this.studio.video(actor, id, signal));
    response.set({'Content-Type':'video/mp4', 'Content-Length':String(value.buffer.length),
      'Content-Disposition':`attachment; filename="${value.filename}"`, 'Cache-Control':'private, no-store',
      'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer'});
    response.send(value.buffer);
  }
  @Get('jobs/:id/captions')
  async captions(@CurrentUser() actor: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Res() response: Response) {
    const value = await this.connected(response, signal => this.studio.captions(actor, id, signal));
    response.set({'Content-Type':'text/vtt; charset=utf-8', 'Cache-Control':'private, no-store',
      'Content-Disposition':'attachment; filename="strobot-captions.vtt"', 'X-Content-Type-Options':'nosniff'}).send(value);
  }
  @Delete('jobs/:id') @Header('Cache-Control', 'private, no-store')
  cancel(@CurrentUser() actor: RequestUser, @Param('id', ParseUUIDPipe) id: string) { return this.studio.cancel(actor, id); }

  @Post('tts')
  @Throttle({default: {limit: 90, ttl: 60000}})
  @ApiOperation({summary: 'Synthesize offline neural Vietnamese speech for live Video Studio preview'})
  async tts(@Body() body: { text?: string }, @Res() response: Response) {
    const audio = await this.connected(response, signal => this.studio.synthesizePreviewSpeech(body?.text ?? '', signal));
    response.setHeader('Content-Type', audio.contentType);
    response.setHeader('Content-Length', String(audio.buffer.length));
    response.setHeader('Cache-Control', 'private, max-age=3600');
    response.send(audio.buffer);
  }

}

import { Module } from '@nestjs/common';
import { AiGatewayModule } from '../ai-gateway/ai-gateway.module';
import { LearningAccessService } from '../progress/learning-access.service';
import { VideoStudioCatalog } from './video-studio.catalog';
import { VideoStudioController } from './video-studio.controller';
import { VideoStudioService } from './video-studio.service';
import { VideoStudioTransport } from './video-studio.transport';

@Module({ imports:[AiGatewayModule], controllers:[VideoStudioController],
  providers:[VideoStudioCatalog, VideoStudioService, VideoStudioTransport, LearningAccessService] })
export class VideoStudioModule {}

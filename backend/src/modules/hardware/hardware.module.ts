import { Module } from '@nestjs/common';
import { LearningAccessService } from '../progress/learning-access.service';
import { HardwareController } from './hardware.controller';
import { HardwareService } from './hardware.service';
import { HardwareCompilerTransport } from './hardware-transport';

@Module({controllers: [HardwareController], providers: [HardwareService, HardwareCompilerTransport, LearningAccessService]})
export class HardwareModule {}

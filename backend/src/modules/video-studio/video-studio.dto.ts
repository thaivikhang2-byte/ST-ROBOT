import { IsIn, IsNumber, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

export class VideoStudioPlanDto {
  @IsIn(['arduino-led', 'arduino-distance', 'microbit-led']) topicId!: string;
  @IsOptional() @IsString() @MaxLength(1000) description?: string;
  @IsOptional() @IsNumber() @Min(15) @Max(300) durationSeconds?: number;
  @IsIn(['beginner', 'intermediate']) level!: string;
  @IsIn(['guided', 'concise']) style!: string;
  @IsOptional() @IsIn(['auto', 'overview', 'wiring', 'code', 'testing', 'wiring-code', 'wiring-testing', 'code-testing']) focus?: string;
  @IsIn(['catalog', 'ai']) mode!: string;
}

export class AuthorizeVideoStudioPlanDto {
  @IsObject() plan!: Record<string, unknown>;
}

export class CreateVideoStudioJobDto extends AuthorizeVideoStudioPlanDto {
  @IsUUID('4') requestId!: string;
  @IsOptional() @IsString() @MaxLength(2048) planToken?: string;
}

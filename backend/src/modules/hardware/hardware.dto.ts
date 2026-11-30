import { Equals, IsString, MaxLength, MinLength } from 'class-validator';
import { HARDWARE_SOURCE_BYTES, UNO_BOARD } from './hardware.policy';

export class CompileHardwareDto {
  @Equals(UNO_BOARD)
  board!: typeof UNO_BOARD;

  @IsString() @MinLength(1) @MaxLength(HARDWARE_SOURCE_BYTES)
  source!: string;
}

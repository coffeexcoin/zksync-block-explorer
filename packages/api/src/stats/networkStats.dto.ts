import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsOptional, IsString, Matches } from "class-validator";

const dayRegExp = /^\d{4}-\d{2}-\d{2}$/;

export class DateRangeDto {
  @ApiPropertyOptional({
    description: "Inclusive start of the range as YYYY-MM-DD (UTC). Defaults to 30 days before 'to'.",
    example: "2024-01-01",
    type: "string",
  })
  @IsOptional()
  @IsString()
  @Matches(dayRegExp, { message: "'from' must be in YYYY-MM-DD format" })
  public readonly from?: string;

  @ApiPropertyOptional({
    description: "Inclusive end of the range as YYYY-MM-DD (UTC). Defaults to today.",
    example: "2024-01-31",
    type: "string",
  })
  @IsOptional()
  @IsString()
  @Matches(dayRegExp, { message: "'to' must be in YYYY-MM-DD format" })
  public readonly to?: string;
}

export class TpsDto {
  @ApiProperty({ type: Number, description: "Transactions per second over the sampled window", example: 12.34 })
  public readonly tps: number;

  @ApiProperty({ type: Number, description: "Length of the sampling window in seconds", example: 120 })
  public readonly windowSeconds: number;

  @ApiProperty({ type: Number, description: "Number of blocks sampled", example: 100 })
  public readonly blocks: number;
}

export class TotalDto {
  @ApiProperty({ type: Number, description: "Current cumulative total", example: 123456 })
  public readonly total: number;
}

export class DailyCountDto {
  @ApiProperty({ type: String, description: "Day in YYYY-MM-DD (UTC)", example: "2024-01-15" })
  public readonly day: string;

  @ApiProperty({ type: Number, description: "Count for the day", example: 42 })
  public readonly count: number;
}

export class DailyCumulativeDto {
  @ApiProperty({ type: String, description: "Day in YYYY-MM-DD (UTC)", example: "2024-01-15" })
  public readonly day: string;

  @ApiProperty({ type: Number, description: "Cumulative total at the end of the day", example: 12345 })
  public readonly cumulative: number;
}

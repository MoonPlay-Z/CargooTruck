import { IsBoolean, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class UpdateTrackingConfigDto {
  @IsOptional()
  @IsBoolean()
  trackingEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  shareLiveLocation?: boolean;

  @IsOptional()
  @IsBoolean()
  showAffiliation?: boolean;

  @IsOptional()
  @IsBoolean()
  showTruckAvailability?: boolean;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(300)
  refreshIntervalSec?: number;
}

export class UpdateCarrierOfficeDto {
  @IsOptional()
  @IsString()
  @MaxLength(240)
  officeAddress?: string | null;

  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng?: number | null;
}

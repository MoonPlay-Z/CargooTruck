import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { SECURITY_LEVELS } from '../domain';

const PLATE_RE = /^[A-Z0-9]{5,10}$/;

export class IngestTelemetryDto {
  @IsString()
  @Matches(PLATE_RE)
  vehicleId!: string;

  @IsString()
  tripId!: string;

  @IsString()
  driverId!: string;

  @IsNumber()
  @Min(-90)
  @Max(90)
  lat!: number;

  @IsNumber()
  @Min(-180)
  @Max(180)
  lng!: number;

  @IsNumber()
  @Min(0)
  speedKmh!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(360)
  heading?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  batteryPct?: number;

  @IsString()
  timestamp!: string;

  @IsOptional()
  @IsBoolean()
  isHidden?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(60)
  samplingIntervalS?: number;
}

export class ReportSecurityThreatDto {
  @IsString()
  tripId!: string;

  @IsString()
  @IsIn(SECURITY_LEVELS as unknown as string[])
  level!: string;

  @IsNumber()
  @Min(-90)
  @Max(90)
  lat!: number;

  @IsNumber()
  @Min(-180)
  @Max(180)
  lng!: number;

  /** Nivel 3/4: respuesta HTTP 200 neutra, sin eventos hacia la app del chofer. */
  @IsOptional()
  @IsBoolean()
  silentMode?: boolean;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  photoS3Urls?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  sealPhotoS3Urls?: string[];
}

import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { STOP_EVENT_CODES } from '../domain';

const DECIMAL_RE = /^\d+(?:\.\d{1,2})?$/;
const PLATE_RE = /^[A-Z0-9]{5,10}$/;

export class GeoPointDto {
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat!: number;

  @IsNumber()
  @Min(-180)
  @Max(180)
  lng!: number;
}

/* ── Fase 2: creación del viaje de ida ─────────────────────────────────────── */
export class CreateOneWayTripDto {
  @ValidateNested()
  @Type(() => GeoPointDto)
  origin!: GeoPointDto;

  @ValidateNested()
  @Type(() => GeoPointDto)
  destination!: GeoPointDto;

  /** Vértices del corredor A → B (mínimo 2). */
  @IsArray()
  @ArrayMinSize(2)
  @ValidateNested({ each: true })
  @Type(() => GeoPointDto)
  routeCorridor!: GeoPointDto[];

  @IsOptional()
  @IsString()
  @Matches(DECIMAL_RE)
  maxDetourKm?: string;

  @IsDateString()
  startAt!: string;

  @IsDateString()
  originalEta!: string;

  @IsOptional()
  @IsDateString()
  adjustedEta?: string;

  @IsOptional()
  @IsString()
  @Matches(PLATE_RE)
  vehiclePlate?: string;

  @IsOptional()
  @IsString()
  @Matches(PLATE_RE)
  trailerPlate?: string;

  @IsOptional()
  @IsString()
  driverId?: string;

  @IsOptional()
  @IsString()
  shipmentRequestId?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  operationalMarginMin?: number;
}

/* ── Fase 4: reporte y reanudación de paradas ──────────────────────────────── */
export class PointDto {
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat!: number;

  @IsNumber()
  @Min(-180)
  @Max(180)
  lng!: number;
}

export class ReportStopEventDto {
  @IsString()
  @IsIn(STOP_EVENT_CODES as unknown as string[])
  code!: string;

  @ValidateNested()
  @Type(() => PointDto)
  location!: PointDto;

  /** MINOR_MECHANICAL / ROAD_CLOSURE aportan el tiempo estimado de reparación. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10080)
  estimatedDurationMin?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  photoS3Urls?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  sealPhotoS3Urls?: string[];

  @IsOptional()
  @IsString()
  silentMode?: string;
}

export class ResumeTripFromPauseDto {
  @IsOptional()
  @IsDateString()
  endedAt?: string;
}

/** Params de ruta (validados por su forma). */
export class TripIdParamDto {
  @IsUUID()
  tripId!: string;
}

export class StopEventIdParamDto {
  @IsUUID()
  stopEventId!: string;
}

export class SetSharedSpaceDto {
  @IsBoolean()
  enabled!: boolean;

  @IsOptional()
  @IsString()
  @Matches(DECIMAL_RE)
  availableWeightKg?: string;

  @IsOptional()
  @IsString()
  @Matches(DECIMAL_RE)
  availableVolumeM3?: string;
}

export class RequestSharedSpaceDto {
  @ValidateNested()
  @Type(() => GeoPointDto)
  origin!: GeoPointDto;

  @ValidateNested()
  @Type(() => GeoPointDto)
  destination!: GeoPointDto;

  @IsOptional()
  @IsString()
  originAddress?: string;

  @IsOptional()
  @IsString()
  destinationAddress?: string;

  @IsString()
  productType!: string;

  @IsInt()
  @Min(1)
  quantity!: number;

  @IsString()
  @Matches(DECIMAL_RE)
  weightKg!: string;

  @IsOptional()
  @IsString()
  @Matches(DECIMAL_RE)
  volumeM3?: string;

  @IsString()
  @Matches(DECIMAL_RE)
  offeredPriceUsd!: string;
}

export class RespondSharedSpaceDto {
  @IsUUID()
  requestId!: string;

  @IsString()
  @IsIn(['ACCEPTED', 'REJECTED'])
  decision!: 'ACCEPTED' | 'REJECTED';
}

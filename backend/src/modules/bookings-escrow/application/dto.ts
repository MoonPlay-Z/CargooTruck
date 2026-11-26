import { Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { BookingMode, VehicleBodyType } from '@shared/domain';

const DECIMAL_RE = /^\d+(?:\.\d{1,2})?$/;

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

export class PublishShipmentRequestDto {
  @ValidateNested()
  @Type(() => PointDto)
  origin!: PointDto;

  @ValidateNested()
  @Type(() => PointDto)
  destination!: PointDto;

  @IsString()
  @IsIn(Object.values(VehicleBodyType))
  requiredBodyType!: VehicleBodyType;

  @IsString()
  @Matches(DECIMAL_RE)
  weightKg!: string;

  @IsOptional()
  @IsString()
  @Matches(DECIMAL_RE)
  volumeM3?: string;

  @IsDateString()
  pickupWindowStart!: string;

  @IsDateString()
  pickupWindowEnd!: string;

  @IsString()
  @Matches(DECIMAL_RE)
  offeredPriceUsd!: string;
}

export class ConfirmBackhaulBookingDto {
  @IsString()
  @MinLength(1)
  shipmentRequestId!: string;

  @IsString()
  @MinLength(1)
  tripId!: string;

  @IsString()
  @IsIn(Object.values(BookingMode))
  confirmationMode!: BookingMode;
}

export class ReleaseOperationalAdvanceDto {
  @IsString()
  @MinLength(1)
  bookingId!: string;

  @ValidateNested()
  @Type(() => PointDto)
  currentLocation!: PointDto;
}

export class CompleteDeliveryWithPodDto {
  @IsString()
  @MinLength(1)
  bookingId!: string;

  @IsString()
  @MinLength(1)
  signedGuideS3Url!: string;

  /** PIN de 6 dígitos entregado al receptor fuera de banda. */
  @IsString()
  @Matches(/^[0-9]{6}$/)
  receiverPin!: string;

  @IsString()
  @MinLength(2)
  receiverName!: string;

  @IsOptional()
  @IsString()
  receiverTaxId?: string;
}

export class WithdrawBalanceDto {
  @IsString()
  @Matches(DECIMAL_RE)
  amountUsd!: string;
}

export class DeadlineConfigDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  minutes?: number;
}

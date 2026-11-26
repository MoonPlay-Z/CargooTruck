import { IsIn, IsOptional, IsString, IsUUID, Matches } from 'class-validator';
import { AssignmentReason } from '@shared/domain';

const PLATE_RE = /^[A-Z0-9]{5,10}$/;

export class AssignFleetUnitDto {
  @IsUUID()
  tripId!: string;

  @IsString()
  @Matches(PLATE_RE)
  vehiclePlate!: string;

  @IsOptional()
  @IsString()
  @Matches(PLATE_RE)
  trailerPlate?: string;

  /** Si se omite y el vehículo tiene default_driver_id, se pre-asigna automáticamente. */
  @IsOptional()
  @IsUUID()
  driverId?: string;
}

export class ReassignFleetUnitDto extends AssignFleetUnitDto {
  @IsOptional()
  @IsString()
  @IsIn([
    AssignmentReason.FLEET_SWAP_MECHANICAL,
    AssignmentReason.DRIVER_SHIFT_ROTATION,
  ])
  reason?: AssignmentReason;
}

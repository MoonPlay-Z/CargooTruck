import { Inject, Injectable } from '@nestjs/common';
import { ActorContext, requireCompanyRole, requireTenant } from '@shared/application/actor-context';
import { UseCase } from '@shared/application/use-case';
import { ITransactionManager, TRANSACTION_MANAGER } from '@shared/application/ports/transaction-manager.interface';
import {
  CLOCK,
  DOMAIN_EVENT_BUS,
  IClock,
  ID_GENERATOR,
  IIdGenerator,
} from '@shared/application/ports/ports';
import {
  ITripOperations,
  TRIP_OPERATIONS,
} from '@shared/application/ports/trip-operations.interface';
import {
  IIncidentCoordination,
  INCIDENT_COORDINATION,
} from '@shared/application/ports/incident-coordination.interface';
import {
  CompanyMismatchDomainError,
  CompanyRole,
  DomainEvent,
  DomainEventBus,
  EntityNotFoundError,
  GeoPoint,
  Rif,
  TripEvent,
  TripStatus,
} from '@shared/domain';
import { TripStateMachine, TRIP_STATE_MACHINE } from '@modules/trips/domain';
import { ReportSecurityThreatDto } from '../dto';
import {
  IRealtimeEmitter,
  ISecurityRepository,
  REALTIME_EMITTER,
  SECURITY_REPOSITORY,
  TELEMETRY_CONFIG,
  TelemetryConfig,
} from '../ports';
import {
  CorridorBlockedEvent,
  CriticalSecurityAlertEvent,
  RiskZoneMarkedEvent,
  ruleFor,
  SamplingRateChangedEvent,
  SecurityThreatReportedEvent,
  SilentModeNotAllowedError,
  UnknownSecurityLevelError,
} from '../../domain';

export interface ReportSecurityThreatInput {
  readonly tripId: string;
  readonly dto: ReportSecurityThreatDto;
  readonly actor: ActorContext;
}
export interface ReportSecurityThreatResult {
  readonly neutral: boolean;
  readonly level: string;
  readonly severity: number;
  readonly resultState: string;
  readonly silentMode: boolean;
  readonly emittedEvents: readonly string[];
  readonly backhaulReleased: boolean;
}

/**
 * Protocolo de seguridad física por 4 niveles.
 *
 * Nivel 3 con `silentMode`: el controlador devuelve HTTP 200 `{status:'ok'}`
 * neutro y AQUÍ se omiten TODOS los eventos hacia `trip:{tripId}` (app del
 * chofer), manteniendo telemetría oculta de alta frecuencia y las alertas
 * internas a Torre de Control / empresa / industria.
 */
@Injectable()
export class ReportSecurityThreatUseCase
  implements UseCase<ReportSecurityThreatInput, ReportSecurityThreatResult>
{
  constructor(
    @Inject(TRANSACTION_MANAGER) private readonly transactions: ITransactionManager,
    @Inject(DOMAIN_EVENT_BUS) private readonly events: DomainEventBus,
    @Inject(ID_GENERATOR) private readonly ids: IIdGenerator,
    @Inject(CLOCK) private readonly clock: IClock,
    @Inject(TRIP_OPERATIONS) private readonly trips: ITripOperations,
    @Inject(SECURITY_REPOSITORY) private readonly security: ISecurityRepository,
    @Inject(INCIDENT_COORDINATION) private readonly coordination: IIncidentCoordination,
    @Inject(REALTIME_EMITTER) private readonly realtime: IRealtimeEmitter,
    @Inject(TRIP_STATE_MACHINE) private readonly stateMachine: TripStateMachine,
    @Inject(TELEMETRY_CONFIG) private readonly config: TelemetryConfig,
  ) {}

  public async execute(
    input: ReportSecurityThreatInput,
  ): Promise<ReportSecurityThreatResult> {
    requireCompanyRole(input.actor, [
      CompanyRole.COMPANY_OWNER,
      CompanyRole.FLEET_DISPATCHER,
      CompanyRole.COMPANY_DRIVER,
    ]);
    const companyRif = Rif.create(requireTenant(input.actor));
    const rule = ruleFor(input.dto.level);
    if (rule === null) throw new UnknownSecurityLevelError(input.dto.level);
    const silentMode = input.dto.silentMode === true;
    if (silentMode && !rule.silentModeSupported) {
      throw new SilentModeNotAllowedError(input.dto.level);
    }
    const location = new GeoPoint(input.dto.lat, input.dto.lng);
    const locationWkt = location.toWkt();

    return this.transactions.runInTransaction(async (tx) => {
      await tx.lock('trips', [input.tripId], 'id');
      const trip = await this.trips.findTripById(tx, input.tripId);
      if (trip === null) throw new EntityNotFoundError('Trip');
      if (trip.carrierCompanyRif !== companyRif.value) {
        throw new CompanyMismatchDomainError('Trip');
      }

      const resultState = this.resolveState(trip.status, rule.targetState, rule.intermediateState);
      await this.trips.updateTripStatus(tx, trip.id, resultState);

      const now = this.clock.now();
      await this.security.insertSecurityEvent(tx, {
        id: this.ids.newId(),
        tripId: trip.id,
        vehiclePlate: trip.vehiclePlate ?? 'UNKNOWN',
        companyRif: trip.carrierCompanyRif,
        code: input.dto.level,
        severity: rule.severity,
        silentMode,
        startedAt: now,
        locationWkt,
        resultState,
        photoS3Urls: input.dto.photoS3Urls ?? [],
        sealPhotoS3Urls: input.dto.sealPhotoS3Urls ?? [],
      });

      const domainEvents: DomainEvent[] = [
        new SecurityThreatReportedEvent(trip.id, input.dto.level, rule.severity, silentMode),
      ];
      const sampling = new SamplingRateChangedEvent(
        trip.id,
        trip.vehiclePlate ?? 'UNKNOWN',
        rule.samplingIntervalS,
      );
      domainEvents.push(sampling);

      // Muestreo 30s -> 3s: en silencioso NO se envía a la app del chofer.
      if (!silentMode) {
        await this.realtime.emitToTrip(trip.id, 'telemetry.sampling', {
          intervalSeconds: rule.samplingIntervalS,
        });
      }
      await this.realtime.emitToControlTower('telemetry.sampling', {
        tripId: trip.id,
        intervalSeconds: rule.samplingIntervalS,
        silentMode,
      });

      // Nivel 1: marca tramo de riesgo y alerta camiones cercanos del corredor.
      if (rule.marksRiskZone) {
        await this.security.insertRiskZone(
          tx,
          this.ids.newId(),
          trip.id,
          locationWkt,
          this.config.riskZoneRadiusM,
          rule.severity,
          input.dto.level,
          now,
        );
        domainEvents.push(
          new RiskZoneMarkedEvent(
            trip.id,
            location.latitude,
            location.longitude,
            this.config.riskZoneRadiusM,
          ),
        );
        if (rule.alertsNearbyTrucks) {
          const nearby = await this.security.findNearbyCompanies(
            tx,
            locationWkt,
            this.config.riskZoneRadiusM,
          );
          for (const nearbyRif of nearby) {
            await this.realtime.emitToCompany(nearbyRif, 'security.risk-zone', {
              tripId: trip.id,
              lat: location.latitude,
              lng: location.longitude,
              radiusM: this.config.riskZoneRadiusM,
            });
          }
        }
      }

      // Nivel 4: bloquea el corredor y despacha coordenadas exactas.
      if (rule.blocksCorridor) {
        await this.security.insertCorridorBlock(
          tx,
          this.ids.newId(),
          trip.id,
          locationWkt,
          this.config.corridorBlockRadiusM,
          input.dto.level,
          now,
        );
        domainEvents.push(
          new CorridorBlockedEvent(
            trip.id,
            location.latitude,
            location.longitude,
            this.config.corridorBlockRadiusM,
          ),
        );
      }

      let backhaulReleased = false;
      if (rule.releasesBackhaul) {
        const child = await this.coordination.findChildBackhaul(tx, trip.id);
        if (child !== null) {
          await this.coordination.releaseBackhaul(tx, child.tripId, input.dto.level);
          backhaulReleased = true;
        }
        if (rule.freezesEscrow && child?.bookingId) {
          await this.coordination.freezeEscrowForSecurity(
            tx,
            child.bookingId,
            input.dto.level,
          );
        }
      }

      // Alertas críticas: Torre de Control, OWNER/DISPATCHER e Industria.
      // En silencioso se mantienen (no van a la app del chofer).
      if (rule.notifiesControlTower) {
        domainEvents.push(
          new CriticalSecurityAlertEvent(
            trip.id,
            input.dto.level,
            location.latitude,
            location.longitude,
            companyRif.value,
            silentMode,
          ),
        );
        await this.realtime.emitToControlTower('security.critical', {
          tripId: trip.id,
          level: input.dto.level,
          lat: location.latitude,
          lng: location.longitude,
          silentMode,
        });
        await this.realtime.emitToCompany(companyRif.value, 'security.critical', {
          tripId: trip.id,
          level: input.dto.level,
        });
        await this.realtime.notifyRoles(
          companyRif.value,
          ['COMPANY_OWNER', 'FLEET_DISPATCHER'],
          'Alerta de seguridad crítica',
          `Nivel ${rule.level} en viaje ${trip.id}`,
        );
        await this.realtime.notifyShipper(
          trip.id,
          'Alerta de seguridad en su carga',
          `Incidente nivel ${rule.level}`,
        );
      }

      await this.events.publish(domainEvents, companyRif.value);
      return {
        neutral: silentMode,
        level: input.dto.level,
        severity: rule.severity,
        resultState,
        silentMode,
        emittedEvents: domainEvents.map((e) => e.eventName),
        backhaulReleased,
      };
    }, companyRif.value);
  }

  private resolveState(
    current: TripStatus,
    target: TripStatus,
    intermediate: TripStatus | null,
  ): TripStatus {
    if (current === TripStatus.OUT_OF_SERVICE) return current;
    if (intermediate !== null) {
      const afterThreat = this.stateMachine.transition(current, TripEvent.SECURITY_THREAT);
      return this.stateMachine.transition(afterThreat, TripEvent.DISABLE);
    }
    if (target === TripStatus.IN_TRANSIT) {
      if (
        current === TripStatus.PAUSED_ROUTINE ||
        current === TripStatus.PAUSED_INCIDENT
      ) {
        return this.stateMachine.transition(current, TripEvent.RESUME);
      }
      return current; // Nivel 1 MANTIENE IN_TRANSIT
    }
    if (target === TripStatus.PAUSED_INCIDENT) {
      return this.stateMachine.transition(current, TripEvent.PAUSE_INCIDENT);
    }
    return this.stateMachine.transition(current, TripEvent.SECURITY_THREAT);
  }
}

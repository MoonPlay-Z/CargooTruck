import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CARRIER_COMPANY_MEMBER_REPOSITORY,
  CARRIER_COMPANY_REPOSITORY,
  COMPLIANCE_DOCUMENT_REPOSITORY,
  ACCESS_TOKEN_SIGNER,
  LEGAL_SUBJECT_REPOSITORY,
  OSM_AUTH_REPOSITORY,
  OSM_CONFIG,
  OSM_OAUTH_CLIENT,
  SHIPPER_PROFILE_REPOSITORY,
  TRAILER_REPOSITORY,
  USER_REPOSITORY,
  VEHICLE_REPOSITORY,
  VERIFICATION_QUERY,
} from '../application/tokens';
import type { OsmConfig } from '../application/ports/osm-oauth.interface';
import {
  CarrierCompanyMemberRepository,
  CarrierCompanyRepository,
  ComplianceDocumentRepository,
  LegalSubjectRepository,
  ShipperProfileRepository,
  SqlGateway,
  TrailerRepository,
  UserRepository,
  VehicleRepository,
  VerificationQuery,
} from './persistence/repositories';
import { OsmAuthRepository } from './persistence/osm-auth.repository';
import { HttpOsmOAuthClient, NullOsmOAuthClient } from './osm-oauth.client';
import { JwtAccessTokenSigner } from './jwt-access-token-signer';

const bindings = [
  { provide: LEGAL_SUBJECT_REPOSITORY, useExisting: LegalSubjectRepository },
  { provide: USER_REPOSITORY, useExisting: UserRepository },
  { provide: CARRIER_COMPANY_REPOSITORY, useExisting: CarrierCompanyRepository },
  { provide: CARRIER_COMPANY_MEMBER_REPOSITORY, useExisting: CarrierCompanyMemberRepository },
  { provide: SHIPPER_PROFILE_REPOSITORY, useExisting: ShipperProfileRepository },
  { provide: VEHICLE_REPOSITORY, useExisting: VehicleRepository },
  { provide: TRAILER_REPOSITORY, useExisting: TrailerRepository },
  { provide: COMPLIANCE_DOCUMENT_REPOSITORY, useExisting: ComplianceDocumentRepository },
  { provide: VERIFICATION_QUERY, useExisting: VerificationQuery },
  { provide: ACCESS_TOKEN_SIGNER, useExisting: JwtAccessTokenSigner },
  { provide: OSM_AUTH_REPOSITORY, useExisting: OsmAuthRepository },
];

/** Adaptadores: repositorios SQL nativo + consulta de verificación. */
@Module({
  providers: [
    SqlGateway,
    LegalSubjectRepository,
    UserRepository,
    CarrierCompanyRepository,
    CarrierCompanyMemberRepository,
    ShipperProfileRepository,
    VehicleRepository,
    TrailerRepository,
    ComplianceDocumentRepository,
    VerificationQuery,
    JwtAccessTokenSigner,
    OsmAuthRepository,
    HttpOsmOAuthClient,
    NullOsmOAuthClient,
    {
      // OSM_ENABLED=true SIN credenciales ⇒ deshabilitado: nunca se arma a medias.
      provide: OSM_CONFIG,
      useFactory: (config: ConfigService): OsmConfig => {
        const clientId = (config.get<string>('osm.clientId') ?? '').trim();
        const clientSecret = (config.get<string>('osm.clientSecret') ?? '').trim();
        const scopes = (config.get<string>('osm.scopes') ?? 'openid read_prefs')
          .split(/\s+/)
          .filter((scope) => scope !== '');
        return {
          enabled: Boolean(config.get<boolean>('osm.enabled')) && clientId !== '' && clientSecret !== '',
          clientId,
          clientSecret,
          redirectUri:
            config.get<string>('osm.redirectUri') ?? 'http://localhost:5173/auth/osm/callback',
          authorizeUrl:
            config.get<string>('osm.authorizeUrl') ??
            'https://www.openstreetmap.org/oauth2/authorize',
          tokenUrl:
            config.get<string>('osm.tokenUrl') ?? 'https://www.openstreetmap.org/oauth2/token',
          userInfoUrl:
            config.get<string>('osm.userInfoUrl') ??
            'https://api.openstreetmap.org/api/0.6/user/details.json',
          scopes,
          timeoutMs: Number(config.get<number>('osm.timeoutMs') ?? 8_000),
          stateTtlSeconds: Number(config.get<number>('osm.stateTtlSeconds') ?? 600),
          linkTtlSeconds: Number(config.get<number>('osm.linkTtlSeconds') ?? 900),
          ticketTtlSeconds: Number(config.get<number>('osm.ticketTtlSeconds') ?? 120),
        };
      },
      inject: [ConfigService],
    },
    {
      provide: OSM_OAUTH_CLIENT,
      useFactory: (
        settings: OsmConfig,
        http: HttpOsmOAuthClient,
        nul: NullOsmOAuthClient,
      ) => (settings.enabled ? http : nul),
      inject: [OSM_CONFIG, HttpOsmOAuthClient, NullOsmOAuthClient],
    },
    ...bindings,
  ],
  exports: [...bindings.map((binding) => binding.provide), OSM_CONFIG, OSM_OAUTH_CLIENT],
})
export class IamKycInfrastructureModule {}

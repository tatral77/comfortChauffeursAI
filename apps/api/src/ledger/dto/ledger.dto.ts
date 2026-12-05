import { IsInt, Min, IsString, MaxLength, IsOptional, IsIn, IsBoolean, IsISO8601, IsArray, ValidateNested, Matches, Max } from 'class-validator';
import { Type } from 'class-transformer';
import { ID_PATTERN } from '../../vehicles/id.pipe';

const IDM = { message: 'must be an id' };

export class DeclareCollectionDto {
  /** Whole pence the customer handed over. */
  @IsInt() @Min(1) @Max(100000000) amount_pence!: number;
  @IsIn(['cash', 'card_terminal', 'bank_transfer', 'other']) method!: string;
  @IsOptional() @IsISO8601() collected_on?: string;
  @IsOptional() @Matches(ID_PATTERN, IDM) client_event_id?: string;
  @IsOptional() @IsString() @MaxLength(200) receipt_reference?: string;
}

export class NoteDto {
  @IsOptional() @IsString() @MaxLength(500) note?: string;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class OpeningBalanceDto {
  @IsIn(['supplier_owes', 'company_owes']) direction!: string;
  @IsInt() @Min(1) @Max(100000000) amount_pence!: number;
  @IsISO8601() as_of!: string;
  @IsString() @MaxLength(500) reason!: string;
}

export class AdjustmentDto {
  @IsIn(['supplier_owes_more', 'supplier_owes_less', 'company_owes_more', 'company_owes_less']) effect!: string;
  @IsInt() @Min(1) @Max(100000000) amount_pence!: number;
  @IsString() @MaxLength(500) reason!: string;
  @IsOptional() @Matches(ID_PATTERN, IDM) booking_id?: string;
  @IsOptional() @IsString() @MaxLength(80) idempotency_key?: string;
}

export class AllocationDto {
  @Matches(ID_PATTERN, IDM) job_id!: string;
  @IsInt() @Min(1) @Max(100000000) amount_pence!: number;
  @IsOptional() @IsIn(['owed', 'earned']) side?: string;
}

export class SettlementDto {
  @IsIn(['company_pays_supplier', 'supplier_pays_company', 'offset']) direction!: string;
  @IsInt() @Min(1) @Max(100000000) amount_pence!: number;
  @IsOptional() @IsString() @MaxLength(30) method?: string;
  @IsOptional() @IsString() @MaxLength(120) external_reference?: string;
  @IsOptional() @IsString() @MaxLength(500) notes?: string;
  @IsOptional() @IsString() @MaxLength(100) idempotency_key?: string;
  /** true records money that has already moved; otherwise the settlement is a pending request. */
  @IsOptional() @IsBoolean() completed?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(120) due_in_days?: number;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => AllocationDto) allocations?: AllocationDto[];
}

export class CompleteSettlementDto {
  @IsOptional() @IsString() @MaxLength(30) method?: string;
  @IsOptional() @IsString() @MaxLength(120) external_reference?: string;
}

export class OffsetTermsDto {
  @IsBoolean() permitted!: boolean;
  @IsString() @MaxLength(500) reason!: string;
}

export class HoldDto {
  @IsString() @MaxLength(500) reason!: string;
}

export class SupplierAccountSettingsDto {
  @IsOptional() @IsInt() @Min(1) @Max(365) overdueDays?: number;
  @IsOptional() @IsInt() @Min(0) holdLimitPence?: number;
  @IsOptional() @IsBoolean() autoHold?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(120) remittanceDueDays?: number;
}

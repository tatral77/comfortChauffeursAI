import { Controller, Get, Post, Param, Query, UseGuards, Request, Res, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { DatabaseService } from '../database/database.service';
import { ReportsService, ReportName } from './reports.service';
import { RetentionService } from './retention.service';

/** Operational reports: admin and operations. Reports that show money: admin and finance. Checked per report. */
@Controller(['admin/reports', 'api/v1/admin/reports'])
@UseGuards(JwtAuthGuard)
export class ReportsController {
  constructor(private readonly svc: ReportsService, private readonly db: DatabaseService, private readonly retention: RetentionService) {}

  @Get()
  list(@Request() req: any) {
    const roles: string[] = req.user.roles || [];
    const names = ['unassigned', 'quotation-comparison', 'chauffeur-utilisation', 'completion', 'waiting', 'collections', 'supplier-balances', 'overdue-remittances', 'settlements', 'refunds', 'ratings', 'margin'];
    const visible = names.filter((n) => this.allowed(roles, n));
    if (!visible.length) throw new ForbiddenException('You do not have access to reports.');
    return visible.map((n) => ({ name: n, kind: ReportsService.accessFor(n) }));
  }

  /** Administrators only. Erases old chauffeur positions according to the privacy setting. */
  @Post('privacy/retention/run')
  runRetention(@Request() req: any) {
    if (!(req.user.roles || []).includes('admin')) throw new ForbiddenException('Administrators only.');
    return this.retention.run(req.user.id);
  }

  @Get(':name')
  async run(
    @Param('name') name: string,
    @Query('from') from: string, @Query('to') to: string, @Query('providerId') providerId: string, @Query('chauffeurId') chauffeurId: string, @Query('format') format: string,
    @Request() req: any, @Res() res: Response
  ) {
    if (!ReportsService.accessFor(name)) throw new NotFoundException('Unknown report.');
    if (!this.allowed(req.user.roles || [], name)) throw new ForbiddenException('You do not have access to this report.');
    const rep = await this.svc.run(name as ReportName, { from, to, providerId, chauffeurId });
    // Exports are audited: who took which report out of the system, with which filters.
    await this.db.query(
      `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, metadata) VALUES ($1,$2,'report',$3,$4,$5)`,
      [req.user.id, (req.user.roles || [])[0] || 'staff', name, format === 'csv' ? 'report.exported' : 'report.viewed', JSON.stringify({ from, to, providerId, chauffeurId, rows: rep.rows.length })]
    ).catch(() => undefined);
    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${name}.csv"`);
      return res.send(this.svc.toCsv(rep));
    }
    return res.json(rep);
  }

  private allowed(roles: string[], name: string) {
    const kind = ReportsService.accessFor(name);
    if (roles.includes('admin')) return true;
    if (kind === 'ops') return roles.includes('operations');
    if (kind === 'finance') return roles.includes('finance');
    return false;
  }
}

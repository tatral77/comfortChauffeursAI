'use client';

import React, { useEffect, useState } from 'react';
import { Shield, Clock, User, ArrowRight } from 'lucide-react';
import { getAdminAuditLogs } from '@/lib/api';
import { LoadingState } from '@/components/LoadingState';
import { useLiveTick } from '@/lib/useLiveTick';

export default function AdminAuditPage() {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const tick = useLiveTick();
  useEffect(() => {
    getAdminAuditLogs(100)
      .then((data) => setLogs(data))
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
  }, [tick]);

  return (
    <div>
      <div style={{ marginBottom: '28px' }}>
        <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '2rem', color: '#FFFFFF', marginBottom: '6px' }}>
          System Audit Trail
        </h1>
        <p style={{ color: 'var(--color-text-muted)', fontSize: '0.92rem' }}>
          Authoritative audit ledger of quotation versions, change reviews, notes updates, and authentication events.
        </p>
      </div>

      <div
        style={{
          backgroundColor: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          overflowX: 'auto'
        }}
      >
        {loading ? (
          <LoadingState message="Loading audit records..." />
        ) : logs.length === 0 ? (
          <div style={{ padding: '40px', textAlign: 'center', color: '#888' }}>No audit records found.</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--color-border)', backgroundColor: 'rgba(255,255,255,0.03)' }}>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Timestamp</th>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Actor</th>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Role</th>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Entity</th>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Action</th>
                <th style={{ padding: '12px 16px', color: 'var(--color-gold)' }}>Metadata</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                  <td style={{ padding: '12px 16px', color: '#AAA', whiteSpace: 'nowrap' }}>
                    {new Date(log.createdAt).toLocaleString('en-GB')}
                  </td>
                  <td style={{ padding: '12px 16px', color: '#FFF' }}>
                    {log.actorName || log.actorEmail || 'System'}
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    <span
                      style={{
                        fontSize: '0.7rem',
                        textTransform: 'uppercase',
                        backgroundColor: 'rgba(215, 182, 93, 0.1)',
                        color: 'var(--color-gold)',
                        padding: '2px 6px'
                      }}
                    >
                      {log.actorRole || 'system'}
                    </span>
                  </td>
                  <td style={{ padding: '12px 16px', color: '#DDD', textTransform: 'capitalize' }}>
                    {log.entityType} ({log.entityId ? log.entityId.substring(0, 8) + '...' : ''})
                  </td>
                  <td style={{ padding: '12px 16px', color: 'var(--color-gold)', fontWeight: 600 }}>
                    {log.action}
                  </td>
                  <td style={{ padding: '12px 16px', color: '#888', maxWidth: '300px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {JSON.stringify(log.metadata || {})}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

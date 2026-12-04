import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Users, Briefcase, Clock, ChevronRight } from 'lucide-react';
import { Vehicle } from '@comfort-chauffeurs/contracts';

interface VehicleCardProps {
  vehicle: Vehicle;
}

export const VehicleCard: React.FC<VehicleCardProps> = ({ vehicle }) => {
  const hourlyRateFormatted = `£${(vehicle.publishedHourlyRatePence / 100).toFixed(0)}`;

  return (
    <article
      className="luxury-card"
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        height: '100%',
        backgroundColor: 'var(--t-card-bg)'
      }}
    >
      <div>
        {/* Vehicle Image */}
        <div style={{ position: 'relative', overflow: 'hidden', backgroundColor: 'var(--t-card-bg)', aspectRatio: '800/402' }}>
          <Image
            src={vehicle.publicImagePath}
            alt={vehicle.displayName}
            fill
            sizes="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 300px"
            quality={75}
            style={{ objectFit: 'contain', transition: 'transform 0.4s ease' }}
          />
          <div
            style={{
              position: 'absolute',
              top: '12px',
              right: '12px',
              backgroundColor: 'rgba(14, 18, 21, 0.85)',
              border: '1px solid var(--color-gold-border)',
              padding: '4px 10px',
              fontSize: '0.8rem',
              color: 'var(--color-gold)',
              fontFamily: 'var(--font-serif)',
              textTransform: 'uppercase',
              letterSpacing: '0.05em'
            }}
          >
            {vehicle.category}
          </div>
        </div>

        {/* Vehicle Body */}
        <div style={{ padding: '24px' }}>
          {/* Rate Header */}
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px', marginBottom: '8px' }}>
            <span
              style={{
                fontFamily: 'var(--font-serif)',
                fontSize: '1.75rem',
                fontWeight: 600,
                color: 'var(--t-accent)'
              }}
            >
              {hourlyRateFormatted}
            </span>
            <span style={{ fontSize: '0.88rem', color: 'var(--t-muted)' }}>per hour</span>
          </div>

          {/* Title */}
          <h3 style={{ fontSize: '1.25rem', marginBottom: '10px', color: 'var(--t-heading)' }}>
            {vehicle.displayName}
          </h3>

          {/* Minimum Booking Notice */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontFamily: 'var(--font-serif)',
              fontSize: '0.95rem',
              color: 'var(--t-accent)',
              marginBottom: '16px'
            }}
          >
            <Clock size={15} />
            <span>Min {vehicle.publishedMinHours} Hours Booking</span>
          </div>

          <p style={{ fontSize: '0.88rem', color: 'var(--t-muted)', marginBottom: '20px', lineHeight: 1.6 }}>
            {vehicle.shortDescription}
          </p>

          {/* Spec Badges */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '12px',
              borderTop: '1px solid var(--t-card-line)',
              paddingTop: '16px',
              marginBottom: '20px'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', color: 'var(--t-text)' }}>
              <Users size={16} color="var(--t-accent)" />
              <span>{vehicle.publishedSeatLabel}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', color: 'var(--t-text)' }}>
              <Briefcase size={16} color="var(--t-accent)" />
              <span>{vehicle.publishedBagLabel}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Card Actions */}
      <div
        style={{
          padding: '0 24px 24px 24px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px'
        }}
      >
        <Link
          href={`/book?vehicle=${vehicle.slug}`}
          className="btn btn-primary"
          style={{ width: '100%', textAlign: 'center' }}
        >
          Book Now
        </Link>
        <Link
          href={`/our-fleet/${vehicle.slug}`}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px',
            fontSize: '0.88rem',
            color: 'var(--t-muted)',
            padding: '6px 0',
            textAlign: 'center'
          }}
        >
          <span>View Rates & Specifications</span>
          <ChevronRight size={14} />
        </Link>
      </div>
    </article>
  );
};

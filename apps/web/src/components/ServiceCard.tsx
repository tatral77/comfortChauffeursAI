import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, Plane, Briefcase, Heart, Calendar } from 'lucide-react';

interface ServiceCardProps {
  title: string;
  description: string;
  href: string;
  iconType: 'airport' | 'business' | 'wedding' | 'event';
  image?: string;
}

export const ServiceCard: React.FC<ServiceCardProps> = ({
  title,
  description,
  href,
  iconType,
  image
}) => {
  const getIcon = () => {
    switch (iconType) {
      case 'airport':
        return <Plane size={24} color="var(--color-gold)" />;
      case 'business':
        return <Briefcase size={24} color="var(--color-gold)" />;
      case 'wedding':
        return <Heart size={24} color="var(--color-gold)" />;
      case 'event':
        return <Calendar size={24} color="var(--color-gold)" />;
    }
  };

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
      {image && (
        <div style={{ position: 'relative', height: '200px', overflow: 'hidden' }}>
          <Image
            src={image}
            alt={title}
            fill
            sizes="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 300px"
            quality={75}
            style={{ objectFit: 'cover' }}
          />
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'linear-gradient(180deg, transparent 40%, rgba(20,26,31,0.95) 100%)'
            }}
          />
        </div>
      )}

      <div style={{ padding: '28px', flexGrow: 1 }}>
        <div
          style={{
            width: '48px',
            height: '48px',
            backgroundColor: 'var(--color-gold-muted)',
            border: '1px solid var(--color-gold-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '20px'
          }}
        >
          {getIcon()}
        </div>

        <h3 style={{ fontSize: '1.35rem', marginBottom: '12px', color: 'var(--t-heading)' }}>
          {title}
        </h3>

        <p style={{ fontSize: '0.92rem', color: 'var(--t-muted)', lineHeight: 1.7, marginBottom: '24px' }}>
          {description}
        </p>
      </div>

      <div style={{ padding: '0 28px 28px 28px' }}>
        <Link
          href={href}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            fontFamily: 'var(--font-serif)',
            fontSize: '0.95rem',
            color: 'var(--t-accent)',
            letterSpacing: '0.04em'
          }}
        >
          <span>Explore Service</span>
          <ArrowRight size={16} />
        </Link>
      </div>
    </article>
  );
};

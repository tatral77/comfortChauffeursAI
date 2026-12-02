'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Calendar, ChevronRight, Pause, Play } from 'lucide-react';

interface Slide {
  image: string;
  tagline: string;
  title: string;
  subtitle: string;
}

const SLIDES: Slide[] = [
  {
    image: '/images/hero/slide-1.jpg',
    tagline: 'Comfort Chauffeurs London',
    title: 'Business Travelling',
    subtitle: 'For your success in business. Executive chauffeuring designed for discretion and punctuality.'
  },
  {
    image: '/images/hero/slide-2.jpg',
    tagline: 'London & UK Airport Transfers',
    title: 'Airport Transfers',
    subtitle: 'Premium airport transfers with a personal touch across Heathrow, Gatwick, Luton & Stansted.'
  },
  {
    image: '/images/hero/slide-3.jpg',
    tagline: 'VIP Occasions & Roadshows',
    title: 'Events Ride',
    subtitle: 'Arrive in style. Seamless luxury chauffeuring tailored for functions and summits.'
  },
  {
    image: '/images/hero/slide-4.jpg',
    tagline: 'Bespoke Wedding Chauffeuring',
    title: 'Wedding Transfers',
    subtitle: 'Your dream day, perfectly arrived. Impeccable luxury saloons and MPVs for your celebrations.'
  }
];

export const Hero: React.FC = () => {
  const [currentSlide, setCurrentSlide] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    if (isPaused) return;
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % SLIDES.length);
    }, 6000);
    return () => clearInterval(timer);
  }, [isPaused]);

  const active = SLIDES[currentSlide];

  return (
    <section
      aria-label="Welcome to Comfort Chauffeurs"
      style={{
        position: 'relative',
        minHeight: '82vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        backgroundColor: '#0A0D10'
      }}
    >
      {/* Background Slides */}
      {SLIDES.map((slide, idx) => (
        <div
          key={slide.image}
          style={{
            position: 'absolute',
            inset: 0,
            opacity: idx === currentSlide ? 1 : 0,
            transition: 'opacity 1s ease-in-out',
            zIndex: 1
          }}
          aria-hidden={idx !== currentSlide}
        >
          <Image
            src={slide.image}
            alt=""
            fill
            sizes="100vw"
            quality={70}
            priority={idx === 0}
            loading={idx === 0 ? undefined : 'lazy'}
            style={{ objectFit: 'cover', objectPosition: 'center' }}
          />
        </div>
      ))}

      {/* Dark Luxury Gradient Overlay */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'linear-gradient(180deg, rgba(14,18,21,0.72) 0%, rgba(14,18,21,0.85) 60%, rgba(14,18,21,0.98) 100%)',
          zIndex: 2
        }}
      />

      {/* Hero Content with a Single Semantic H1 */}
      <div className="container" style={{ position: 'relative', zIndex: 3, textAlign: 'center', padding: '60px 20px' }}>
        <div
          style={{
            display: 'inline-block',
            fontFamily: 'var(--font-serif)',
            fontSize: '1rem',
            color: 'var(--color-gold)',
            textTransform: 'uppercase',
            letterSpacing: '0.2em',
            marginBottom: '16px',
            borderBottom: '1px solid var(--color-gold-border)',
            paddingBottom: '4px'
          }}
        >
          {active.tagline}
        </div>

        {/* Single H1 on page */}
        <h1 style={{ marginBottom: '20px', textShadow: '0 2px 10px rgba(0,0,0,0.7)' }}>
          <span style={{ color: 'var(--color-gold)' }}>Comfort Chauffeurs</span>
          <span style={{ display: 'block', color: '#FFFFFF', fontWeight: 300, fontSize: '0.85em', marginTop: '4px' }}>
            {active.title}
          </span>
        </h1>

        <p
          style={{
            maxWidth: '720px',
            margin: '0 auto 36px auto',
            fontSize: 'clamp(1.05rem, 2vw, 1.35rem)',
            fontFamily: 'var(--font-serif)',
            fontWeight: 300,
            fontStyle: 'italic',
            color: '#E2E8F0',
            lineHeight: 1.6
          }}
        >
          {active.subtitle}
        </p>

        {/* Action Buttons */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', justifyContent: 'center' }}>
          <Link href="/book" className="btn btn-primary">
            <Calendar size={18} />
            <span>Book a Journey</span>
          </Link>
          <Link href="/our-fleet" className="btn btn-outline">
            <span>View Our Fleet</span>
            <ChevronRight size={18} />
          </Link>
        </div>

        {/* Slider Controls with Pause/Play for Accessibility */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '12px',
            marginTop: '48px'
          }}
          aria-label="Slide Navigation"
        >
          {SLIDES.map((s, i) => (
            <button
              key={s.title}
              onClick={() => setCurrentSlide(i)}
              aria-label={`Go to slide ${i + 1}: ${s.title}`}
              style={{
                width: i === currentSlide ? '32px' : '10px',
                height: '8px',
                background: i === currentSlide ? 'var(--color-gold)' : 'rgba(255,255,255,0.3)',
                border: 'none',
                cursor: 'pointer',
                transition: 'all 0.3s ease',
                padding: 0
              }}
            />
          ))}

          <button
            type="button"
            onClick={() => setIsPaused(!isPaused)}
            aria-label={isPaused ? 'Resume hero slider' : 'Pause hero slider'}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--color-gold)',
              cursor: 'pointer',
              marginLeft: '8px',
              display: 'flex',
              alignItems: 'center',
              padding: '4px'
            }}
          >
            {isPaused ? <Play size={14} /> : <Pause size={14} />}
          </button>
        </div>
      </div>
    </section>
  );
};

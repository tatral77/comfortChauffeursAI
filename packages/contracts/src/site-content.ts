export const TESTIMONIAL_SOURCES = ['direct', 'google', 'trustpilot', 'tripadvisor', 'email', 'previous_website', 'other'] as const;
export type TestimonialSource = (typeof TESTIMONIAL_SOURCES)[number];

/** A customer review as shown on the public site (only published ones are ever returned publicly). */
export interface Testimonial {
  id: string;
  authorName: string;
  authorDetail: string | null;
  body: string;
  rating: number | null;
  source: TestimonialSource;
  sourceUrl: string | null;
  serviceType: string | null;
  sortOrder: number;
}

/** Staff view of a review, including publishing state. */
export interface AdminTestimonial extends Testimonial {
  consentConfirmed: boolean;
  isPublished: boolean;
}

/** A headline figure, such as "Years trading: 12". */
export interface SiteStat {
  id: string;
  label: string;
  value: string;
  note: string | null;
  sortOrder: number;
}

export interface AdminSiteStat extends SiteStat {
  isPublished: boolean;
}

/** A person shown on the About page. photoUrl is a site-relative path, null when no photo was uploaded. */
export interface TeamMember {
  id: string;
  name: string;
  roleTitle: string | null;
  bio: string | null;
  photoUrl: string | null;
  sortOrder: number;
}

export interface AdminTeamMember extends TeamMember {
  isPublished: boolean;
}

/** A company value or promise shown on the About page. */
export interface SiteValue {
  id: string;
  title: string;
  body: string;
  sortOrder: number;
}

export interface AdminSiteValue extends SiteValue {
  isPublished: boolean;
}

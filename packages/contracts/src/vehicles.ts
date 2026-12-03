export interface VehiclePriceSchedule {
  tenHourDayPence: number;
  excessHourPence: number;
  outsideLondonPerMilePence: number;
  airportTransfersToMayfair: {
    lhrPence: number;
    gatwickPence: number;
    stanstedPence: number;
    lutonPence: number;
  };
}

export const VEHICLE_FUEL_TYPES = ['petrol', 'diesel', 'hybrid', 'plug_in_hybrid', 'electric'] as const;
export const VEHICLE_TRANSMISSIONS = ['automatic', 'manual'] as const;
export type VehicleFuelType = (typeof VEHICLE_FUEL_TYPES)[number];
export type VehicleTransmission = (typeof VEHICLE_TRANSMISSIONS)[number];

export const FUEL_LABELS: Record<string, string> = {
  petrol: 'Petrol',
  diesel: 'Diesel',
  hybrid: 'Hybrid',
  plug_in_hybrid: 'Plug-in hybrid',
  electric: 'Electric'
};
export const TRANSMISSION_LABELS: Record<string, string> = { automatic: 'Automatic', manual: 'Manual' };

/** A titled list of features on the vehicle detail page, e.g. "Safety and Assistance Systems". */
export interface VehicleFeatureGroup {
  title: string;
  items: string[];
}

export interface VehicleImage {
  id: string;
  /** Site-relative URL: a static file under /images or an uploaded image served from /vehicle-media/<id>. */
  url: string;
  altText: string;
  isPrimary: boolean;
  sortOrder: number;
}

export interface Vehicle {
  id: string;
  slug: string;
  displayName: string;
  category: string;
  shortDescription: string;
  fullDescription: string;
  features: string[];
  publicImagePath: string;
  publishedHourlyRatePence: number;
  currency: string;
  publishedMinHours: number;
  publishedSeatLabel: string;
  publishedBagLabel: string;
  verifiedPassengerCapacity: number | null;
  verifiedLuggageRules: string | null;
  /** The most large suitcases and cabin bags a booking can bring. null = no limit set. */
  maxLargeSuitcases?: number | null;
  maxCabinBags?: number | null;
  operationalReviewRequired: boolean;
  active: boolean;
  priceSchedule: VehiclePriceSchedule;
  /** Gallery, primary image first. publicImagePath always equals the primary image URL. */
  images?: VehicleImage[];
  bestFor?: string[];
  featureGroups?: VehicleFeatureGroup[];
  fuelType?: string | null;
  transmission?: string | null;
  displayOrder?: number;
  seoTitle?: string | null;
  seoDescription?: string | null;
}

export const SEED_VEHICLES: Vehicle[] = [
  {
    id: 'f87a31b4-1c4b-4f9e-9b93-875b1419741a',
    slug: 'mercedes-benz-s-class-580-e',
    displayName: 'Mercedes Benz S-Class (580 E)',
    category: 'Luxury Saloon',
    shortDescription: 'Insured, leather interior, air conditioning, rain sensor, panoramic roof.',
    fullDescription: 'Experience the epitome of luxury and sophistication with our Mercedes-Benz S-Class chauffeuring services. Ideal for business transfers, special occasions, or simply indulging in a premium travel experience, our S-Class fleet ensures unparalleled comfort and style.',
    features: [
      'Premium leather seating with heating & ventilation',
      'Spacious, acoustically sealed executive cabin',
      'Burmester 3D surround sound & ambient lighting',
      'Air suspension for serene ride quality',
      'Complimentary onboard Wi-Fi & device charging'
    ],
    publicImagePath: '/images/vehicles/mercedes-benz-s-class-580-e.jpg',
    publishedHourlyRatePence: 7500,
    currency: 'GBP',
    publishedMinHours: 6,
    publishedSeatLabel: '4 Seats',
    publishedBagLabel: '2 Bags',
    verifiedPassengerCapacity: 3,
    verifiedLuggageRules: 'Up to 2 large suitcases or 3 cabin bags subject to chauffeur confirmation.',
    operationalReviewRequired: true,
    active: true,
    priceSchedule: {
      tenHourDayPence: 70000,
      excessHourPence: 7500,
      outsideLondonPerMilePence: 400,
      airportTransfersToMayfair: {
        lhrPence: 15000,
        gatwickPence: 22500,
        stanstedPence: 22500,
        lutonPence: 22500
      }
    }
  },
  {
    id: 'b56e4321-2a3b-4c5d-8e7f-90123456789b',
    slug: 'mercedes-benz-e-class',
    displayName: 'Mercedes Benz E-Class',
    category: 'Executive Saloon',
    shortDescription: 'Insured, leather interior, air conditioning, rain sensor, panoramic roof.',
    fullDescription: 'Elevate your travel experience with our Mercedes-Benz E-Class chauffeuring services. Combining elegance, comfort, and cutting-edge technology, the E-Class is perfect for business trips, airport transfers, or any occasion where you desire a premium travel experience.',
    features: [
      'Ergonomic leather seating & dual-zone climate control',
      'Smooth Agility Control suspension',
      'Quiet executive travel environment',
      'Apple CarPlay & multiple device charging points',
      'Burmester sound system'
    ],
    publicImagePath: '/images/vehicles/mercedes-benz-e-class.jpg',
    publishedHourlyRatePence: 4500,
    currency: 'GBP',
    publishedMinHours: 6,
    publishedSeatLabel: '4 Seats',
    publishedBagLabel: '2 Bags',
    verifiedPassengerCapacity: 3,
    verifiedLuggageRules: 'Up to 2 standard suitcases and 2 small cabin bags.',
    operationalReviewRequired: true,
    active: true,
    priceSchedule: {
      tenHourDayPence: 45000,
      excessHourPence: 4000,
      outsideLondonPerMilePence: 300,
      airportTransfersToMayfair: {
        lhrPence: 9500,
        gatwickPence: 14000,
        stanstedPence: 14000,
        lutonPence: 14000
      }
    }
  },
  {
    id: 'c98f5678-3b4c-5d6e-9f0a-112233445566',
    slug: 'mercedes-benz-s-class-350',
    displayName: 'Mercedes Benz S-Class (S 350)',
    category: 'Luxury Saloon',
    shortDescription: 'Insured, leather interior, air conditioning, rain sensor, panoramic roof.',
    fullDescription: 'Experience the highest standard of refined motoring with our Mercedes-Benz S-Class S 350. Designed for diplomats, executives and discerning travellers who require effortless comfort and timeless presence across London and beyond.',
    features: [
      'Heated and ventilated premium leather upholstery',
      'MBUX infotainment with executive rear comforts',
      'AIRMATIC air suspension for peerless road absorption',
      'Rear privacy shades & customizable ambient illumination',
      'Burmester surround audio'
    ],
    publicImagePath: '/images/vehicles/mercedes-benz-s-class-350.jpg',
    publishedHourlyRatePence: 5500,
    currency: 'GBP',
    publishedMinHours: 6,
    publishedSeatLabel: '4 Seats',
    publishedBagLabel: '2 Bags',
    verifiedPassengerCapacity: 3,
    verifiedLuggageRules: 'Up to 2 large suitcases and 2 cabin bags.',
    operationalReviewRequired: true,
    active: true,
    priceSchedule: {
      tenHourDayPence: 50000,
      excessHourPence: 5000,
      outsideLondonPerMilePence: 350,
      airportTransfersToMayfair: {
        lhrPence: 12000,
        gatwickPence: 17500,
        stanstedPence: 18000,
        lutonPence: 17500
      }
    }
  },
  {
    id: 'd12a6789-4c5d-6e7f-0a1b-223344556677',
    slug: 'mercedes-benz-v-class',
    displayName: 'Mercedes Benz V-Class',
    category: 'Luxury MPV',
    shortDescription: 'Insured, leather interior, air conditioning, rain sensor, panoramic roof.',
    fullDescription: 'Discover the perfect blend of luxury, space, and versatility with our Mercedes-Benz V-Class chauffeuring services. Ideal for group travel, family outings, roadshows or airport arrivals, the V-Class accommodates up to 7 passengers in conference or forward-facing seating.',
    features: [
      'Versatile conference or forward-facing seating for up to 7',
      'Generous luggage capacity for large cases & equipment',
      'Multi-zone rear climate control & privacy glass',
      'Dual electric sliding passenger doors',
      'Burmester surround sound & multiple USB charging points'
    ],
    publicImagePath: '/images/vehicles/mercedes-benz-v-class.jpg',
    publishedHourlyRatePence: 5500,
    currency: 'GBP',
    publishedMinHours: 6,
    publishedSeatLabel: '7 Seats',
    publishedBagLabel: '5 Bags',
    verifiedPassengerCapacity: 6,
    verifiedLuggageRules: 'Up to 5 large suitcases plus cabin bags.',
    operationalReviewRequired: true,
    active: true,
    priceSchedule: {
      tenHourDayPence: 47500,
      excessHourPence: 4000,
      outsideLondonPerMilePence: 375,
      airportTransfersToMayfair: {
        lhrPence: 12000,
        gatwickPence: 17500,
        stanstedPence: 18000,
        lutonPence: 17500
      }
    }
  }
];

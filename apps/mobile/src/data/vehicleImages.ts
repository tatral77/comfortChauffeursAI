import { ImageSourcePropType } from 'react-native';

/**
 * Vehicle photos bundled with the app, keyed by the fleet slug from the API.
 * The API only returns web paths (/images/...), which a native app cannot resolve, so the
 * images ship inside the binary and are matched by slug. Unknown vehicles get no image
 * (the card shows a branded placeholder instead of a broken picture).
 */
const IMAGES: Record<string, ImageSourcePropType> = {
  'mercedes-benz-s-class-580-e': require('../../assets/images/vehicles/mercedes-benz-s-class-580-e.jpg'),
  'mercedes-benz-s-class-350': require('../../assets/images/vehicles/mercedes-benz-s-class-350.jpg'),
  'mercedes-benz-e-class': require('../../assets/images/vehicles/mercedes-benz-e-class.jpg'),
  'mercedes-benz-v-class': require('../../assets/images/vehicles/mercedes-benz-v-class.jpg')
};

export function vehicleImageFor(slug: string): ImageSourcePropType | undefined {
  return IMAGES[slug];
}

export const HERO_IMAGE: ImageSourcePropType = require('../../assets/images/hero-home.jpg');

import React, { useState } from 'react';
import { Image, ImageSourcePropType, ImageStyle, StyleProp } from 'react-native';
import { API_BASE_URL } from '../api/client';
import { vehicleImageFor } from '../data/vehicleImages';

/**
 * Where a vehicle's primary photo (managed in Admin > Fleet) can be loaded from. Uploaded photos are served by the API; a website path
 * such as /images/... cannot be loaded by the app, so it is skipped.
 */
export function remoteVehicleImage(imagePath?: string | null): ImageSourcePropType | undefined {
  if (!imagePath) return undefined;
  const m = imagePath.match(/^\/vehicle-media\/([0-9a-f-]{36})$/i);
  if (m) return { uri: `${API_BASE_URL.replace(/\/+$/, '')}/api/v1/vehicles/media/${m[1]}` };
  if (/^https:\/\//i.test(imagePath)) return { uri: imagePath };
  return undefined;
}

/** True when there is a photo to show: the one set in the admin panel, or the picture bundled with the app. */
export function hasVehicleImage(slug: string, imagePath?: string | null): boolean {
  return !!remoteVehicleImage(imagePath) || !!vehicleImageFor(slug);
}

/** The vehicle's primary photo from the admin panel, falling back to the bundled picture if it cannot be loaded. */
export const VehicleImage: React.FC<{ slug: string; imagePath?: string | null; style: StyleProp<ImageStyle>; resizeMode?: 'cover' | 'contain' }> = ({
  slug, imagePath, style, resizeMode = 'contain'
}) => {
  const [failed, setFailed] = useState(false);
  const remote = remoteVehicleImage(imagePath);
  const source = !failed && remote ? remote : vehicleImageFor(slug);
  if (!source) return null;
  return (
    <Image
      source={source}
      style={style}
      resizeMode={resizeMode}
      accessibilityIgnoresInvertColors
      onError={() => setFailed(true)}
    />
  );
};

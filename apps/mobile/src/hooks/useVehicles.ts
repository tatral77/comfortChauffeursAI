import { useEffect, useState } from 'react';
import { SEED_VEHICLES, Vehicle } from '@comfort-chauffeurs/contracts';
import { api } from '../api/client';

/**
 * Fleet for public screens. Starts with the bundled published fleet so the screen is never empty
 * (and works offline), then replaces it with the live list when the API answers.
 */
export function useVehicles(): { vehicles: Vehicle[]; live: boolean } {
  const [vehicles, setVehicles] = useState<Vehicle[]>(SEED_VEHICLES.filter((v) => v.active));
  const [live, setLive] = useState(false);

  useEffect(() => {
    let mounted = true;
    api
      .getVehicles()
      .then((data) => {
        if (mounted && Array.isArray(data) && data.length > 0) {
          setVehicles(data as Vehicle[]);
          setLive(true);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  return { vehicles, live };
}

export const hourlyLabel = (v: Vehicle) => `£${(v.publishedHourlyRatePence / 100).toFixed(0)}`;

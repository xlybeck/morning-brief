'use client';

import { LocateFixed } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function WeatherLocationButton() {
  const router = useRouter();
  const [status, setStatus] = useState<'idle' | 'locating' | 'error'>('idle');
  const [message, setMessage] = useState<string | null>(null);

  const showTempMessage = (text: string) => {
    setStatus('error');
    setMessage(text);
    setTimeout(() => {
      setStatus('idle');
      setMessage(null);
    }, 3200);
  };

  const handleLocate = () => {
    if (status === 'locating') return;
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      showTempMessage('Location unavailable');
      return;
    }

    setStatus('locating');
    setMessage(null);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords;
          const resolveRes = await fetch(
            `/api/location/resolve?lat=${encodeURIComponent(String(latitude))}&lon=${encodeURIComponent(String(longitude))}`
          );
          if (!resolveRes.ok) {
            throw new Error('Resolve failed');
          }
          const resolved = (await resolveRes.json()) as {
            locationName: string;
            latitude: number;
            longitude: number;
          };

          const timezone =
            Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Helsinki';

          const saveRes = await fetch('/api/preferences', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              locationMode: 'auto',
              locationSource: 'gps',
              locationName: resolved.locationName,
              latitude: resolved.latitude,
              longitude: resolved.longitude,
              timezone,
            }),
          });

          if (!saveRes.ok) {
            throw new Error('Save failed');
          }

          setStatus('idle');
          router.refresh();
        } catch {
          showTempMessage('Unable to detect location');
        }
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          showTempMessage('Location access declined');
        } else {
          showTempMessage('Unable to detect location');
        }
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300_000 }
    );
  };

  return (
    <span className="inline-flex items-center gap-1.5">
      <button
        type="button"
        onClick={handleLocate}
        disabled={status === 'locating'}
        aria-label="Use my current location"
        title="Use my current location"
        className="inline-flex items-center justify-center p-1 -m-1 rounded-sm text-outline hover:text-primary transition-colors duration-120 ease-out focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary cursor-pointer disabled:opacity-60"
      >
        <LocateFixed
          className={`w-3.5 h-3.5 ${status === 'locating' ? 'animate-pulse text-primary' : ''}`}
          aria-hidden="true"
        />
      </button>
      {message ? (
        <span className="font-mono text-label-sm normal-case text-outline">
          {message}
        </span>
      ) : null}
    </span>
  );
}

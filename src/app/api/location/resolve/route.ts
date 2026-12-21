import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const USER_AGENT = 'MorningEdition/1.0 (https://github.com/xlybeck/morning-brief)';

interface NominatimAddress {
  city?: string;
  town?: string;
  municipality?: string;
  village?: string;
  county?: string;
  state?: string;
}

interface NominatimResponse {
  address?: NominatimAddress;
}

interface BigDataCloudResponse {
  city?: string;
  locality?: string;
  principalSubdivision?: string;
}

async function resolveWithNominatim(lat: number, lon: number): Promise<string | null> {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=10`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      'Accept-Language': 'en',
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as NominatimResponse;
  const addr = data.address;
  const name =
    addr?.city ||
    addr?.town ||
    addr?.municipality ||
    addr?.village ||
    addr?.county ||
    addr?.state;
  return name?.trim() || null;
}

async function resolveWithBigDataCloud(lat: number, lon: number): Promise<string | null> {
  const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as BigDataCloudResponse;
  const name = data.city || data.locality || data.principalSubdivision;
  return name?.trim() || null;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const latRaw = searchParams.get('lat');
  const lonRaw = searchParams.get('lon');
  const lat = Number(latRaw);
  const lon = Number(lonRaw);

  if (
    !latRaw ||
    !lonRaw ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    return NextResponse.json(
      { error: 'Valid latitude and longitude are required.' },
      { status: 400 }
    );
  }

  const roundedLat = Math.round(lat * 10000) / 10000;
  const roundedLon = Math.round(lon * 10000) / 10000;

  let locationName: string | null = null;
  try {
    locationName = await resolveWithNominatim(roundedLat, roundedLon);
  } catch {
    locationName = null;
  }

  if (!locationName) {
    try {
      locationName = await resolveWithBigDataCloud(roundedLat, roundedLon);
    } catch {
      locationName = null;
    }
  }

  return NextResponse.json({
    locationName: locationName || 'Current Location',
    latitude: roundedLat,
    longitude: roundedLon,
  });
}

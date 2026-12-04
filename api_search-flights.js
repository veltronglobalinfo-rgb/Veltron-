// /api/search-flights.js
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  const apiKey = process.env.DUFFEL_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      error: 'DUFFEL_API_KEY is not configured in Vercel Environment Variables.'
    });
  }

  try {
    const {
      origin,
      destination,
      departureDate,
      returnDate,
      tripType = 'roundtrip',
      cabinClass = 'business',
      adults = 1,
      children = 0
    } = req.body || {};

    if (!origin || !destination || !departureDate) {
      return res.status(400).json({
        error: 'Missing required fields: origin, destination, and departureDate are required.'
      });
    }

    const cabinMap = {
      economy: 'economy',
      premium: 'premium_economy',
      business: 'business',
      first: 'first'
    };
    const duffelCabin = cabinMap[cabinClass] || 'economy';

    const slices = [
      {
        origin: origin.toUpperCase(),
        destination: destination.toUpperCase(),
        departure_date: departureDate
      }
    ];

    if (tripType === 'roundtrip') {
      let resolvedReturnDate = returnDate;
      if (!resolvedReturnDate) {
        const dep = new Date(departureDate);
        dep.setDate(dep.getDate() + 7);
        resolvedReturnDate = dep.toISOString().split('T')[0];
      }
      slices.push({
        origin: destination.toUpperCase(),
        destination: origin.toUpperCase(),
        departure_date: resolvedReturnDate
      });
    }

    const passengers = [];
    const adultCount = Math.max(1, Math.min(9, Number(adults) || 1));
    const childCount = Math.max(0, Math.min(8, Number(children) || 0));

    for (let i = 0; i < adultCount; i++) {
      passengers.push({ type: 'adult' });
    }
    for (let i = 0; i < childCount; i++) {
      passengers.push({ age: 10 });
    }

    const duffelResponse = await fetch('https://api.duffel.com/air/offer_requests?return_offers=true', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Duffel-Version': 'v2',
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify({
        data: {
          slices,
          passengers,
          cabin_class: duffelCabin,
          max_connections: 2
        }
      })
    });

    const payload = await duffelResponse.json();

    if (!duffelResponse.ok) {
      const firstErr = payload?.errors?.[0];
      return res.status(duffelResponse.status).json({
        error: firstErr?.message || 'Duffel API request failed.',
        details: payload?.errors || null
      });
    }

    const rawOffers = payload?.data?.offers || [];

    const offers = rawOffers
      .map((offer) => {
        const firstSlice = offer.slices?.[0];
        const firstSeg = firstSlice?.segments?.[0];
        const lastSeg = firstSlice?.segments?.[firstSlice.segments.length - 1];

        return {
          id: offer.id,
          totalAmount: parseFloat(offer.total_amount),
          totalCurrency: offer.total_currency,
          airlineName: offer.owner?.name || 'Airline',
          airlineIata: offer.owner?.iata_code || '',
          airlineLogo: offer.owner?.logo_symbol_url || null,
          cabinClass: duffelCabin,
          expiresAt: offer.expires_at,
          outbound: firstSlice
            ? {
                origin: firstSlice.origin?.iata_code || origin,
                destination: firstSlice.destination?.iata_code || destination,
                departingAt: firstSeg?.departing_at || null,
                arrivingAt: lastSeg?.arriving_at || null,
                duration: firstSlice.duration || null,
                stops: Math.max(0, (firstSlice.segments?.length || 1) - 1)
              }
            : null
        };
      })
      .sort((a, b) => a.totalAmount - b.totalAmount)
      .slice(0, 8);

    return res.status(200).json({
      offers,
      meta: {
        origin: origin.toUpperCase(),
        destination: destination.toUpperCase(),
        tripType,
        cabinClass: duffelCabin,
        count: offers.length
      }
    });
  } catch (err) {
    console.error('Duffel search error:', err);
    return res.status(500).json({
      error: 'Unexpected server error while querying Duffel.'
    });
  }
}

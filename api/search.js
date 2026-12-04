export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({error: 'Method not allowed'});
  try {
    const { origin, destination, departure_date, return_date } = req.body;
    const token = process.env.DUFFEL_TOKEN;
    if (!token) return res.status(500).json({error: 'Missing DUFFEL_TOKEN'});
    const duffelRes = await fetch('https://api.duffel.com/air/offer_requests', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + token,
        'Duffel-Version': 'v2',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        data: {
          slices: [
            { origin, destination, departure_date },
            ...(return_date ? [{ origin: destination, destination: origin, departure_date: return_date }] : [])
          ],
          passengers: [{ type: 'adult' }],
          cabin_class: 'economy'
        }
      })
    });
    const data = await duffelRes.json();
    return res.status(duffelRes.status).json(data);
  } catch (e) {
    return res.status(500).json({error: e.message});
  }
}

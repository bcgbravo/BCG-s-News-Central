const SIGNS = ['aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces'];
const urlFor = sign => `https://freehoroscopeapi.com/api/v1/get-horoscope/daily?sign=${sign}&day=TODAY`;

async function getHoroscopes(prev, now = new Date(), fetchImpl = fetch) {
  const today = now.toISOString().slice(0, 10);
  if (prev && prev.date === today) return prev;
  try {
    const signs = {};
    await Promise.all(SIGNS.map(async sign => {
      const res = await fetchImpl(urlFor(sign), { signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const body = await res.json();
      const text = body && body.data && body.data.horoscope;
      if (!text) throw new Error('No horoscope text for ' + sign);
      signs[sign] = String(text);
    }));
    return { date: today, signs };
  } catch (e) {
    return prev || null;
  }
}

module.exports = { getHoroscopes, SIGNS };

import { matchBoq, priceBoq } from '../services/boqService.js';

export async function match(req, res) {
  res.json({ lines: await matchBoq(req.body.lines) });
}

export async function price(req, res) {
  // Merge repeated items (same product on two lines) into one quantity.
  const merged = new Map();
  req.body.lines.forEach((l) => {
    const prev = merged.get(l.masterItemId);
    if (prev) {
      prev.quantity = Math.round((prev.quantity + l.quantity) * 1000) / 1000;
      prev.text = [prev.text, l.text].filter(Boolean).join(' + ');
    } else merged.set(l.masterItemId, { ...l });
  });
  res.json(await priceBoq([...merged.values()], { location: req.body.location, classType: req.body.classType }));
}

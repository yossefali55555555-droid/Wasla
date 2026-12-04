import { answer } from '../services/assistantService.js';

export async function welcome(req, res) {
  const reply = await answer(req.user, 'اهلا');
  res.json({ reply });
}

export async function message(req, res) {
  const reply = await answer(req.user, req.body.message);
  res.json({ reply });
}

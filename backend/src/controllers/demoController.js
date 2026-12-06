import { createDemo, deleteDemo, demoStatus } from '../services/demoService.js';
import { createResetLink, ADMIN_LINK_TTL_MS } from './passwordController.js';
import { User } from '../models/index.js';
import { badRequest } from '../utils/AppError.js';

const ROLE_AR = { supplier: 'مورد', contractor: 'مقاول' };

async function withLinks() {
  const users = await User.find({ isDemo: true }).select('name company role email').sort({ role: 1, email: 1 }).lean();
  const accounts = [];
  for (const u of users) {
    const { url } = await createResetLink(u._id, 'admin', ADMIN_LINK_TTL_MS);
    accounts.push({ id: u._id.toString(), name: u.name, company: u.company, role: u.role, roleLabel: ROLE_AR[u.role], email: u.email, setPasswordUrl: url });
  }
  return accounts;
}

export async function status(req, res) {
  res.json(await demoStatus());
}

/** Creates (or completes) the demo data and returns fresh set-password links. */
export async function create(req, res) {
  let result;
  try {
    result = await createDemo(req.user._id);
  } catch (error) {
    throw badRequest(error.message);
  }
  res.set('Cache-Control', 'no-store');
  res.status(201).json({ createdOffers: result.created, ...(await demoStatus()), accounts: await withLinks() });
}

export async function remove(req, res) {
  res.json(await deleteDemo());
}

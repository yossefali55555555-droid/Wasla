import { contractorReport, supplierReport, adminReport } from '../services/reportService.js';

const range = (req) => req.validatedQuery || {};

export async function contractor(req, res) {
  res.set('Cache-Control', 'no-store');
  res.json(await contractorReport(req.user._id, range(req)));
}

export async function supplier(req, res) {
  res.set('Cache-Control', 'no-store');
  res.json(await supplierReport(req.user._id, range(req)));
}

export async function admin(req, res) {
  res.set('Cache-Control', 'no-store');
  res.json(await adminReport(range(req)));
}

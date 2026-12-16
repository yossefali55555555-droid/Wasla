import mongoose from 'mongoose';
import { Package, MasterItem } from '../models/index.js';
import { listPackages, quotePackage, packageView } from '../services/packageService.js';
import { badRequest, notFound, conflict } from '../utils/AppError.js';

export async function list(req, res) {
  res.json({ packages: await listPackages() });
}

export async function quote(req, res) {
  res.json(await quotePackage(req.params.slug, req.body.size, req.body.location));
}

export async function adminList(req, res) {
  res.json({ packages: await listPackages({ all: true }) });
}

async function toDoc(body) {
  const ids = body.items.map((i) => i.masterItemId);
  const found = await MasterItem.countDocuments({ _id: { $in: ids } });
  if (found !== new Set(ids).size) throw badRequest('فيه منتج في الباقة مش موجود في الكتالوج.');
  if (body.basis.min > body.basis.max) throw badRequest('أقل قيمة لازم تكون أصغر من أكبر قيمة.');
  return {
    slug: body.slug,
    name: body.name,
    description: body.description || '',
    basis: body.basis,
    items: body.items.map((i) => ({ masterItem: i.masterItemId, perUnit: i.perUnit, fixed: i.fixed, note: i.note || '' })),
    active: body.active,
    order: body.order
  };
}

async function viewOf(id) {
  const p = await Package.findById(id).populate('items.masterItem', 'name defaultUnit image imageUrl').lean();
  return packageView(p);
}

export async function create(req, res) {
  try {
    const p = await Package.create(await toDoc(req.body));
    res.status(201).json({ package: await viewOf(p._id) });
  } catch (error) {
    if (error?.code === 11000) throw conflict('فيه باقة بنفس الرابط.');
    throw error;
  }
}

export async function update(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound('الباقة مش موجودة.');
  try {
    const p = await Package.findByIdAndUpdate(req.params.id, await toDoc(req.body), { new: true });
    if (!p) throw notFound('الباقة مش موجودة.');
    res.json({ package: await viewOf(p._id) });
  } catch (error) {
    if (error?.code === 11000) throw conflict('فيه باقة بنفس الرابط.');
    throw error;
  }
}

export async function remove(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound('الباقة مش موجودة.');
  const r = await Package.deleteOne({ _id: req.params.id });
  if (!r.deletedCount) throw notFound('الباقة مش موجودة.');
  res.json({ ok: true });
}

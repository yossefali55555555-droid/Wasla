import mongoose from 'mongoose';
import { Category, MasterItem } from '../models/index.js';
import { imageRef } from '../models/MasterItem.js';
import { badRequest } from '../utils/AppError.js';

export async function listCategories(req, res) {
  const [categories, counts] = await Promise.all([
    Category.find().sort({ name: 1 }).lean(),
    MasterItem.aggregate([{ $group: { _id: '$category', count: { $sum: 1 } } }])
  ]);
  const countMap = new Map(counts.map((row) => [row._id.toString(), row.count]));
  res.json({
    categories: categories.map((category) => ({
      id: category._id.toString(),
      name: category.name,
      icon: category.icon,
      itemCount: countMap.get(category._id.toString()) || 0
    }))
  });
}

export async function listMasterItems(req, res) {
  const filter = {};
  if (req.query.category) {
    if (!mongoose.isValidObjectId(req.query.category)) throw badRequest('القسم مش صحيح.');
    filter.category = req.query.category;
  }
  const items = await MasterItem.find(filter).populate('category', 'name icon').sort({ name: 1 }).lean();
  res.json({
    items: items.map((item) => ({
      id: item._id.toString(),
      name: item.name,
      defaultUnit: item.defaultUnit,
      categoryId: item.category?._id?.toString() || '',
      categoryName: item.category?.name || '',
      imageId: imageRef(item)
    }))
  });
}

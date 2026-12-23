import mongoose from 'mongoose';
import Shop from '../models/Shop.js';
import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

// The only fields a request may change. Anything else is ignored, even if it
// somehow got past validation (for example shopId, ownerId or isActive).
const SHOP_FIELDS = ['name', 'phone', 'businessType'];
const ADDRESS_FIELDS = ['line', 'city', 'state', 'pincode'];
const OWNER_FIELDS = ['name', 'phone'];

// The owner's public details. Never includes the password hash.
const ownerDetails = (owner) =>
  owner ? { id: owner._id, name: owner.name, email: owner.email, phone: owner.phone } : null;

// Copies the allowed fields from the request onto a record.
// - undefined: the field was not sent, so keep the old value
// - null: the field was cleared, so remove it
// - anything else: the new value
const applyChanges = (doc, source, fields, pathPrefix = '') => {
  for (const field of fields) {
    const value = source?.[field];
    if (value === undefined) continue;
    doc.set(pathPrefix + field, value === null ? undefined : value);
  }
};

// GET /api/shop
// The logged-in user's own shop, with the owner's details. Both the owner and
// staff can read it. The shop id comes from the login (req.shopId), never from
// the URL or the request body.
export const getMyShop = asyncHandler(async (req, res) => {
  const shop = await Shop.findById(req.shopId);
  if (!shop) throw new ApiError(404, 'Shop not found');

  const owner = await User.findById(shop.ownerId).select('name email phone role');
  res.json({ shop, owner: ownerDetails(owner) });
});

// PATCH /api/shop (owner only)
// Fills in or changes the shop profile and the owner's name and phone. Send
// only the fields you want to change.
export const updateMyShop = asyncHandler(async (req, res) => {
  // The shop and the owner are saved together: either both change or neither.
  const { shop, owner } = await mongoose.connection.transaction(async (session) => {
    // Found through the logged-in user, so it can only ever be their own shop.
    const shop = await Shop.findOne({ _id: req.shopId, ownerId: req.user._id }).session(session);
    if (!shop) throw new ApiError(404, 'Shop not found');

    const owner = await User.findById(req.user._id).session(session);
    if (!owner) throw new ApiError(404, 'Owner not found');

    applyChanges(shop, req.body, SHOP_FIELDS);
    applyChanges(shop, req.body.address, ADDRESS_FIELDS, 'address.');
    applyChanges(owner, req.body.owner, OWNER_FIELDS);

    // save() runs the model's own validation again before writing.
    if (shop.isModified()) await shop.save({ session });
    if (owner.isModified()) await owner.save({ session });
    return { shop, owner };
  });

  res.json({ shop, owner: ownerDetails(owner) });
});

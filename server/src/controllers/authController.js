import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Shop from '../models/Shop.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { signToken } from '../utils/token.js';

// How much work it takes to hash a password. Higher is safer but slower.
const BCRYPT_ROUNDS = 12;

// Compared against when the email is unknown, so "no such account" and "wrong
// password" take the same time and give the same answer.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_ROUNDS);

const duplicateEmail = () => new ApiError(409, 'An account with this email already exists');

// POST /api/auth/register
// Creates a shop and its owner account together.
export const register = asyncHandler(async (req, res) => {
  const { name, email, password, shopName } = req.body;

  // A friendly early check. The unique index in the database is the real guard.
  if (await User.exists({ email })) throw duplicateEmail();

  // Only the hash is ever stored, never the password itself.
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  // The user and the shop point at each other, so both ids are made first and
  // the two records are saved in one transaction: either both exist or neither.
  const userId = new mongoose.Types.ObjectId();
  const shopId = new mongoose.Types.ObjectId();

  let created;
  try {
    created = await mongoose.connection.transaction(async (session) => {
      const [shop] = await Shop.create([{ _id: shopId, ownerId: userId, name: shopName }], { session });
      const [user] = await User.create(
        [{ _id: userId, shopId, name, email, passwordHash, role: 'owner' }],
        { session }
      );
      return { user, shop };
    });
  } catch (error) {
    // Two people registering the same email at the same moment.
    if (error.code === 11000 && error.keyPattern?.email) throw duplicateEmail();
    throw error;
  }

  const { user, shop } = created;
  res.status(201).json({ token: signToken(user), user, shop });
});

// POST /api/auth/login
export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  // passwordHash is hidden by default, so ask for it explicitly.
  const user = await User.findOne({ email }).select('+passwordHash');
  const passwordMatches = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);

  if (!user || !passwordMatches) throw new ApiError(401, 'Invalid email or password');
  if (!user.isActive) throw new ApiError(403, 'This account has been deactivated');

  await User.updateOne({ _id: user._id }, { lastLoginAt: new Date() }, { timestamps: false });

  const shop = await Shop.findById(user.shopId);
  res.json({ token: signToken(user), user, shop });
});

// GET /api/auth/me (needs the requireAuth middleware, which sets req.user)
export const me = asyncHandler(async (req, res) => {
  const shop = await Shop.findById(req.user.shopId);
  res.json({ user: req.user, shop });
});

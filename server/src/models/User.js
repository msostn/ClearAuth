const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { ROLES, SPECIALTIES } = require('../domain/constants');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // select: false — never returned by queries unless explicitly asked for (+passwordHash).
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: Object.values(ROLES), required: true },

    // Doctors and hospital admins belong to a hospital.
    hospital: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Hospital',
      required() {
        return this.role === ROLES.DOCTOR || this.role === ROLES.HOSPITAL_ADMIN;
      },
    },
    // Doctors and reviewers have a specialty; it drives the "qualified peer" rule.
    specialty: {
      type: String,
      enum: SPECIALTIES,
      required() {
        return this.role === ROLES.DOCTOR || this.role === ROLES.REVIEWER;
      },
    },
    // Patients carry a (fictional) health plan member ID.
    memberId: {
      type: String,
      required() {
        return this.role === ROLES.PATIENT;
      },
    },
    organization: { type: String, trim: true }, // e.g. reviewer's health plan name
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.passwordHash;
        delete ret.__v;
        return ret;
      },
    },
  },
);

userSchema.index({ role: 1, name: 1 });

userSchema.statics.hashPassword = (plain) => bcrypt.hash(plain, 10);

userSchema.methods.comparePassword = function comparePassword(plain) {
  return bcrypt.compare(plain, this.passwordHash);
};

module.exports = mongoose.model('User', userSchema);

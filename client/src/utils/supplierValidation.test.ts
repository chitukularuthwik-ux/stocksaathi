import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSupplierForm } from './supplierValidation';

test('validateSupplierForm accepts a valid Indian supplier record', () => {
  const errors = validateSupplierForm({
    name: 'Lakshmi Wholesale Mart',
    phone: '9848012345',
    email: 'orders@lakshmi.in',
    line: '12 Market Road',
    city: 'Hyderabad',
    state: 'Telangana',
    pincode: '500081',
    leadTimeDays: '2',
    notes: 'Delivers Tue/Fri mornings',
  });
  assert.deepEqual(errors, {});
});

test('validateSupplierForm allows name-only supplier matching backend schema', () => {
  const errors = validateSupplierForm({
    name: 'Sri Sai Traders',
    phone: '',
    email: '',
    line: '',
    city: '',
    state: '',
    pincode: '',
    leadTimeDays: '',
    notes: '',
  });
  assert.deepEqual(errors, {});
});

test('validateSupplierForm rejects invalid phone, email, pincode, lead time, and long notes', () => {
  const errors = validateSupplierForm({
    name: 'A',
    phone: '12345',
    email: 'not-an-email',
    line: '',
    city: '',
    state: '',
    pincode: '5000',
    leadTimeDays: '61',
    notes: 'x'.repeat(501),
  });
  assert.ok(errors.name);
  assert.ok(errors.phone);
  assert.ok(errors.email);
  assert.ok(errors.pincode);
  assert.ok(errors.leadTimeDays);
  assert.ok(errors.notes);
});

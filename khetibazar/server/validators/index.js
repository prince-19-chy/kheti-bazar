// Request validation helpers. Every write route passes its body through pick(),
// so only allowed fields reach the database and each field is checked.

const { fail } = require('../lib');

const PHONE = /^\+?[0-9]{7,15}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const UNITS = ['kg', 'quintal', 'ton', 'crate', 'piece', 'dozen'];
const LANGUAGES = ['ne', 'en'];
const ROLES = ['farmer', 'buyer', 'market_manager', 'admin'];
const CROP_CATEGORIES = ['vegetable', 'fruit', 'grain', 'spice', 'other'];
const REPORT_REASONS = ['fake_listing', 'wrong_price', 'spam', 'abuse', 'other'];
const ENQUIRY_STATUSES = ['pending', 'contacted', 'accepted', 'rejected', 'closed'];
const FARMER_ENQUIRY_STATUSES = ['contacted', 'accepted', 'rejected', 'closed'];
const LISTING_STATUSES = ['active', 'sold', 'expired', 'removed'];

function normalizePhone(value) {
  let phone = String(value).trim().replace(/[\s\-().]/g, '');
  if (phone.startsWith('00')) phone = `+${phone.slice(2)}`;
  return phone;
}

function bad(field, message) {
  return fail(400, 'VALIDATION', message, { field });
}

function validDate(value, field, notFuture) {
  if (!DATE.test(value)) throw bad(field, `${field} must be a date in YYYY-MM-DD format`);
  const d = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) {
    throw bad(field, `${field} must be a real date`);
  }
  if (notFuture) {
    // Allow "today" in Nepal (UTC+5:45).
    const nepalToday = new Date(Date.now() + 345 * 60000).toISOString().slice(0, 10);
    if (value > nepalToday) throw bad(field, `${field} cannot be in the future`);
  }
  return value;
}

/**
 * Validate and whitelist body fields.
 * rules: { field: { type, required, enum, min, max, integer, pattern, notFuture } }
 * types: string, number, integer, boolean, email, phone, uuid, date
 * partial=true is used for updates: missing fields are skipped.
 */
function pick(body, rules, { partial = false } = {}) {
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const out = {};

  for (const [field, rule] of Object.entries(rules)) {
    const raw = input[field];

    if (raw === undefined) {
      if (rule.required && !partial) throw bad(field, `${field} is required`);
      continue;
    }
    if (raw === null) {
      if (rule.required) throw bad(field, `${field} is required`);
      if (partial) out[field] = null;
      continue;
    }

    let value = raw;
    switch (rule.type) {
      case 'string': {
        if (typeof value !== 'string') throw bad(field, `${field} must be text`);
        value = value.trim();
        if (value === '') {
          if (rule.required) throw bad(field, `${field} is required`);
          continue;
        }
        if (rule.max && value.length > rule.max) throw bad(field, `${field} is too long (maximum ${rule.max} characters)`);
        if (rule.min && value.length < rule.min) throw bad(field, `${field} is too short (minimum ${rule.min} characters)`);
        if (rule.enum && !rule.enum.includes(value)) throw bad(field, `${field} is not an allowed value`);
        if (rule.pattern && !rule.pattern.test(value)) throw bad(field, `${field} has an invalid format`);
        break;
      }
      case 'number':
      case 'integer': {
        if (typeof value === 'boolean' || (typeof value === 'string' && value.trim() === '')) {
          throw bad(field, `${field} must be a number`);
        }
        value = Number(value);
        if (!Number.isFinite(value)) throw bad(field, `${field} must be a number`);
        if (rule.type === 'integer' && !Number.isInteger(value)) throw bad(field, `${field} must be a whole number`);
        if (rule.min !== undefined && value < rule.min) throw bad(field, `${field} must be at least ${rule.min}`);
        if (rule.max !== undefined && value > rule.max) throw bad(field, `${field} must be at most ${rule.max}`);
        break;
      }
      case 'boolean': {
        if (typeof value !== 'boolean') throw bad(field, `${field} must be true or false`);
        break;
      }
      case 'email': {
        if (typeof value !== 'string') throw bad(field, `${field} must be an email address`);
        value = value.trim().toLowerCase();
        if (!EMAIL.test(value) || value.length > 254) throw bad(field, 'Enter a valid email address');
        break;
      }
      case 'phone': {
        if (typeof value !== 'string' && typeof value !== 'number') throw bad(field, `${field} must be a phone number`);
        value = normalizePhone(value);
        if (!PHONE.test(value)) throw bad(field, 'Enter a phone number with 7 to 15 digits, for example 9800000000 or +9779800000000');
        break;
      }
      case 'uuid': {
        if (typeof value !== 'string' || !UUID.test(value)) throw bad(field, `${field} is invalid`);
        value = value.toLowerCase();
        break;
      }
      case 'date': {
        if (typeof value !== 'string') throw bad(field, `${field} must be a date`);
        value = validDate(value.trim(), field, rule.notFuture);
        break;
      }
      default:
        throw new Error(`Unknown rule type for ${field}`);
    }
    out[field] = value;
  }
  return out;
}

// Optional integer query parameter.
function intParam(value, field, { min = 1, max = 1e9 } = {}) {
  if (value === undefined || value === '') return undefined;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw bad(field, `${field} must be a whole number`);
  return n;
}

function numberParam(value, field, { min = 0, max = 1e12 } = {}) {
  if (value === undefined || value === '') return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) throw bad(field, `${field} must be a number`);
  return n;
}

function uuidParam(value, field) {
  if (value === undefined || value === '') return undefined;
  if (typeof value !== 'string' || !UUID.test(value)) throw bad(field, `${field} is invalid`);
  return value.toLowerCase();
}

// Comma-separated list of UUIDs (for market filters).
function uuidListParam(value, field, maxItems = 20) {
  if (value === undefined || value === '') return undefined;
  const parts = String(value).split(',').map((s) => s.trim()).filter(Boolean);
  if (!parts.length || parts.length > maxItems) throw bad(field, `${field} has too many values`);
  for (const part of parts) {
    if (!UUID.test(part)) throw bad(field, `${field} is invalid`);
  }
  return parts.map((p) => p.toLowerCase());
}

function dateParam(value, field) {
  if (value === undefined || value === '') return undefined;
  return validDate(String(value), field, false);
}

function enumParam(value, field, allowed) {
  if (value === undefined || value === '') return undefined;
  if (!allowed.includes(value)) throw bad(field, `${field} is not an allowed value`);
  return value;
}

// Clean a search phrase for a PostgREST "or" filter.
function searchTerm(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/[(),%"\\*]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
}

// Pagination from query string. Returns 0-based range bounds for PostgREST.
function pagination(query, { defaultSize = 12, maxSize = 50 } = {}) {
  const rawPage = Number(query.page);
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? Math.min(rawPage, 10000) : 1;
  const rawSize = Number(query.pageSize ?? query.limit);
  const pageSize = Number.isInteger(rawSize) && rawSize >= 1 ? Math.min(rawSize, maxSize) : defaultSize;
  const from = (page - 1) * pageSize;
  return { page, pageSize, from, to: from + pageSize - 1 };
}

module.exports = {
  PHONE, UUID, UNITS, LANGUAGES, ROLES, CROP_CATEGORIES, REPORT_REASONS, ENQUIRY_STATUSES,
  FARMER_ENQUIRY_STATUSES, LISTING_STATUSES,
  normalizePhone, pick, intParam, numberParam, uuidParam, uuidListParam, dateParam, enumParam,
  searchTerm, pagination
};

const router = require('express').Router();
const { randomUUID } = require('node:crypto');
const { wrap, fail } = require('../lib');
const { auth } = require('../middleware/auth');
const { role } = require('../middleware/roles');

const MAX_BYTES = 1500000; // 1.5 MB
const EXT = { jpeg: 'jpg', png: 'png', webp: 'webp' };

// Check the real file signature instead of trusting the declared type.
function detect(buffer) {
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpeg';
  if (buffer.length > 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return 'png';
  if (buffer.length > 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

// POST /api/uploads/image — body: { data_url: "data:image/jpeg;base64,..." }
// The file goes to the "listing-images" bucket under <user id>/<random>.<ext>.
// Storage policies allow writes only inside the caller's own folder.
router.post('/image', auth, role('farmer'), wrap(async (req, res) => {
  const dataUrl = req.body?.data_url;
  if (typeof dataUrl !== 'string') {
    throw fail(400, 'VALIDATION', 'Send the image as data_url.', { field: 'data_url' });
  }
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
  if (!match) {
    throw fail(415, 'UNSUPPORTED_MEDIA', 'Use a JPEG, PNG or WebP image.');
  }

  const declared = match[1];
  const buffer = Buffer.from(match[2], 'base64');
  if (!buffer.length) throw fail(400, 'VALIDATION', 'The image is empty.');
  if (buffer.length > MAX_BYTES) {
    throw fail(413, 'PAYLOAD_TOO_LARGE', 'The image is too large. Use an image smaller than 1.5 MB.');
  }
  const detected = detect(buffer);
  if (!detected || detected !== declared) {
    throw fail(415, 'UNSUPPORTED_MEDIA', 'The file is not a valid JPEG, PNG or WebP image.');
  }

  const path = `${req.profile.id}/${randomUUID()}.${EXT[detected]}`;
  const bucket = req.db.storage.from('listing-images');
  const { error } = await bucket.upload(path, buffer, { contentType: `image/${declared}`, upsert: false });
  if (error) {
    const denied = error.statusCode === '403' || error.statusCode === 403 ||
      /policy|not allowed|unauthorized/i.test(error.message || '');
    if (!denied) console.error('Storage upload error:', error);
    throw fail(denied ? 403 : 500, denied ? 'FORBIDDEN' : 'SERVER_ERROR',
      denied ? 'You can upload only to your own image folder.' : 'The image could not be saved. Please try again.');
  }

  const { data } = bucket.getPublicUrl(path);
  res.status(201).json({ data: { path, url: data.publicUrl } });
}));

module.exports = router;

const { fail } = require('../lib');

// Allow only the listed roles. Must run after auth().
const role = (...roles) => (req, res, next) => {
  if (!req.profile) return next(fail(401, 'UNAUTHORIZED', 'Please log in to continue.'));
  if (!roles.includes(req.profile.role)) {
    return next(fail(403, 'FORBIDDEN', 'You do not have permission to do this.'));
  }
  next();
};

module.exports = { role };

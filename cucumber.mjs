import 'tsx/esm';

// Step imports can load React before the DOM hook. Production React omits act().
if (process.env.NODE_ENV === 'production') process.env.NODE_ENV = 'test';

export default {
  paths: ['tests/**/*.feature'],
  import: ['tests/**/*.steps.ts'],
  format: ['progress'],
  strict: true,
};

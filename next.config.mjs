export default {
  agentRules: false,
  experimental: { agentUpgrade: false },
  poweredByHeader: false,
  outputFileTracingIncludes: {
    '/*': ['./.generated/**/*', './client/**/*'],
  },
};
